import { z } from "zod";
import type { CountyStatus } from "../../../shared/types";
import { countyByName } from "../../counties";
import { msToIso } from "../lib/arcgis";
import { atLocalTime, localClock, parseUsDate, US_ZONES } from "../lib/dates";
import { blockAfterHeading, extractHtml, htmlText, parseHtml, type HtmlParts } from "../lib/html";
import { fetchSource } from "../lib/http";
import { monitorPdf } from "../lib/pdf";
import { parseWpPageBlocks, wpRestUrl } from "../lib/wordpress";
import type { ActiveSource } from "../types";

const DOUGLAS_URL = "https://dcsheriff.net/sheriffs-office/divisions/emergency-management/fire-restrictions/";
const EL_PASO_URL = "https://epcsheriffsoffice.com/services/fire-information/";
const BOULDER_URL = "https://bouldercounty.gov/safety/fire/fire-restrictions/";
const ARAPAHOE_PATH = "/your_county/county_departments/sheriffs_office/how_do_i/learn_about_the_burn_ban.php";
const WP_FIELDS = { _fields: "id,slug,status,link,modified_gmt,content,title" };
const DOUGLAS = { id: "co-douglas-fire", sourceName: "Douglas County Sheriff", officialUrl: DOUGLAS_URL,
  sourceUrl: wpRestUrl(new URL(DOUGLAS_URL).origin, "pages/5828", WP_FIELDS), stack: "WordPress REST / HTML" };
const EL_PASO = { id: "co-el-paso-fire", sourceName: "El Paso County Sheriff", officialUrl: EL_PASO_URL,
  sourceUrl: wpRestUrl(new URL(EL_PASO_URL).origin, "pages/108", WP_FIELDS), stack: "WordPress REST / HTML" };
const BOULDER = { id: "co-boulder-fire", sourceName: "Boulder County Sheriff", officialUrl: BOULDER_URL,
  sourceUrl: BOULDER_URL, stack: "WordPress / HTML" };
const ARAPAHOE = { id: "co-arapahoe-fire", sourceName: "Arapahoe County Sheriff",
  officialUrl: `https://arapahoeco.gov${ARAPAHOE_PATH}`, sourceUrl: `https://files.arapahoeco.gov${ARAPAHOE_PATH}`,
  stack: "Revize / HTML table" };
const ESTES_URL = "https://www.estesvalleyfire.org/fire-restrictions-bans";
const ESTES = { id: "co-estes-valley-fire", sourceName: "Estes Valley Fire Protection District", officialUrl: ESTES_URL,
  sourceUrl: ESTES_URL, stack: "Streamline / HTML" };
// The December 30 page gives the stage only in this signed order, so its link and file are both pinned.
const ESTES_ORDER = { updated: "2026-12-30", href: "/files/8b929c406/2026.12.30+EVFPD+Burn+Restrictions+-+Signed.pdf",
  sha256: "a5ac16910786ae6209c08557a520a96e610c73a84710ca4f5efbd4ba4b7f3429" };
const ESTES_FILES = [ESTES_ORDER.href, "/files/b8ac03a60/Fire+Restrictions+%26+Bans+Info+Sheets+Updated+9.4.24.pdf",
  "/files/6b060a86c/2023-10+Resolution+to+Adopt+2021+IFC.pdf"].map((href) => new URL(href, ESTES_URL).href);
const LARIMER = { id: "co-larimer-aegis", sourceName: "Larimer County Emergency Management",
  officialUrl: "https://aegis.larimer.gov/pages/fire-danger", stack: "ArcGIS Experience / JSON",
  sourceUrl: "https://www.arcgis.com/sharing/rest/content/items/4cdd565d89044505b9e41042222e4e7c/data?f=pjson" };
const SCHEDULE = {
  state: "CO", scope: "part", coverage: "restrictions", mode: "positive-only",
  cadence: { kind: "daily", zone: US_ZONES.Mountain, hours: [0, 8, 16] },
  staleMs: 24 * 3_600_000,
} as const;
const NO_CACHE = { "cache-control": "no-cache" };

type Publisher = Pick<ActiveSource, "id" | "sourceName" | "sourceUrl" | "officialUrl" | "stack">;
type Decision = Pick<CountyStatus, "scopeNote" | "status" | "label" | "note" | "sourceUpdated" | "since" | "validFrom" | "validUntil">;

function countyReport(publisher: Publisher, name: string, now: Date, decision: Decision): CountyStatus[] {
  const county = countyByName("CO", name);
  if (!county) throw new Error(`Colorado county not found: ${name}`);
  return [{
    state: "CO", scope: "part", county: county.name, fips: county.fips, sourceId: publisher.id,
    sourceName: publisher.sourceName, sourceUrl: publisher.sourceUrl, officialUrl: publisher.officialUrl,
    checked: now.toISOString(), expires: null, ...decision,
    // Only the current order label may say the agency lifted a restriction.
    // An unknown county's explanatory note can outlive this check.
    ...(decision.status === "unknown" && { openToday: true as const }),
  }];
}

export async function parseDouglasFire(data: unknown, now: Date): Promise<CountyStatus[]> {
  const { blocks, modified } = await parseWpPageBlocks(data, { id: 5828, url: DOUGLAS_URL }, now);
  const scope = /^Fire Restrictions For Unincorporated Douglas County, Colorado$/i;
  const headings = blocks.filter(({ tag, text }) => tag === "h2" && scope.test(text));
  if (headings.length !== 1) throw new Error("Douglas County: expected one jurisdiction heading");
  const [date, status, guide] = blocks.slice(blocks.indexOf(headings[0]) + 1);
  const stamp = date?.tag === "p" && /^updated on (.+)$/i.exec(date.text);
  const updated = stamp && parseUsDate(stamp[1]);
  if (!updated || updated > localClock(new Date(modified), US_ZONES.Mountain).date) {
    throw new Error("Douglas County: missing or future status date");
  }
  const decision = status?.tag === "h2" && /^Stage ([12]) Fire Restrictions (Have Been Lifted|Are in Effect) for Unincorporated Douglas County, Colorado\.? (This includes Larkspur and Castle Pines\.)$/i.exec(status.text);
  // An added sentence can qualify a lift. It cannot cancel an active stage.
  if (!decision || (/lifted/i.test(decision[2]) && (guide?.tag !== "h2" || !/^These are the two stages of fire restrictions\s*:$/i.test(guide.text)))) {
    throw new Error("Douglas County: unrecognized restriction status or scope");
  }
  const [, stage, change] = decision;
  const lifted = /lifted/i.test(change);
  return countyReport(DOUGLAS, "Douglas", now, {
    scopeNote: "Douglas County Sheriff orders for unincorporated Douglas County, Larkspur and Castle Pines",
    status: lifted ? "unknown" : stage === "2" ? "ban" : "restricted",
    label: lifted ? `Sheriff lifted Stage ${stage}` : `Stage ${stage} fire restrictions`,
    note: lifted
      ? "Check the sheriff, your local fire authority and land manager for rules at the burn location."
      : "Check the sheriff’s order for the activities it covers and any exceptions.",
    sourceUpdated: updated, since: null,
  });
}

export async function parseElPasoFire(data: unknown, now: Date): Promise<CountyStatus[]> {
  const { blocks, modified } = await parseWpPageBlocks(data, { id: 108, url: EL_PASO_URL }, now);
  const heading = /^Current Fire Restrictions$/i;
  if (blocks.filter(({ tag, text }) => tag === "h2" && heading.test(text)).length !== 1 ||
      !blocks.some(({ tag, text }) => tag === "p" && /^Note: Fire Restriction information .* for the unincorporated area of El Paso County, Colorado, pursuant to Ordinance No\. 22-001/i.test(text))) {
    throw new Error("El Paso County: missing status heading or jurisdiction");
  }
  const [current, ...guides] = blockAfterHeading(blocks, heading);
  const clear = current?.tag === "p" && /^There are no fire restrictions at this time\.$/i.test(current.text);
  const stage = current?.tag === "p"
    ? /^Stage (I{1,2}|[12]) Fire Restrictions(?: (?:are )?in effect)?\.?$/i.exec(current.text)?.[1]
    : undefined;
  // The page repeats its negative in a banner above the current decision.
  if ((!clear && !stage) || (clear && (!blocks.some(({ tag, text }) => tag === "h3" && text === current.text) ||
      guides.some(({ tag, text }) => tag !== "li" || !/^(?:Full Text of Ordinance #22-001|Stage II? (?:Infographic|Text Version))$/.test(text))))) {
    throw new Error("El Paso County: unrecognized current fire restrictions");
  }
  const stageTwo = stage === "2" || stage?.toUpperCase() === "II";
  return countyReport(EL_PASO, "El Paso", now, {
    scopeNote: "Sheriff fire restrictions in unincorporated El Paso County",
    status: clear ? "unknown" : stageTwo ? "ban" : "restricted",
    label: clear ? "No current El Paso County Sheriff restrictions" : `Stage ${stageTwo ? "2" : "1"} fire restrictions`,
    note: clear ? "Check the sheriff’s current order, open burn permits and local rules for unincorporated El Paso County."
      : "See the sheriff’s Fire Information page for activity limits, exceptions and open burn permits.",
    sourceUpdated: modified, since: null,
  });
}

export function parseBoulderFire({ blocks }: HtmlParts, now: Date): CountyStatus[] {
  const heading = /^Fire Restrictions$/i;
  if (blocks.filter(({ tag, text }) => tag === "h1" && heading.test(text)).length !== 1) {
    throw new Error("Boulder County: missing fire restrictions page heading");
  }
  const section = blockAfterHeading(blocks, heading);
  const [current] = section;
  const areas = section.findIndex(({ tag, text }) => tag === "h2" && /^Fire Restrictions in Boulder County$/i.test(text));
  if (areas < 0) {
    throw new Error("Boulder County: missing county restrictions section");
  }
  const clear = current?.tag === "p" && /^There are currently no fire restrictions in place in unincorporated Boulder County\.$/i.test(current.text);
  const stage = current?.tag === "p" && /^Stage ([12]) fire restrictions are (?:currently )?in (?:effect|place) (?:throughout|in all of) unincorporated Boulder County\.$/i.exec(current.text)?.[1];
  if (!clear && !stage) throw new Error("Boulder County: unrecognized status or geographic split");
  if (clear) {
    if (areas !== 3 || !section[1].text.startsWith("Seasonal Fire Restrictions are put in place when ") ||
        !section[2].text.startsWith("When a fire ban is active, ")) {
      throw new Error("Boulder County: missing county restrictions section");
    }
    const weather = blockAfterHeading(section, "When is Open Burning Not Allowed?", { requireUnique: true });
    const alerts = ["Red Flag Warning", "High Wind Warning", "High Wind Watch", "Fire Weather Watch"];
    if (weather.length !== 6 ||
        weather[0].text !== "Open burning is not allowed anywhere in unincorporated Boulder County during certain weather alerts from the National Weather Service. These alerts include:" ||
        alerts.some((alert, i) => weather[i + 1].tag !== "li" || !weather[i + 1].text.startsWith(alert + ":")) ||
        weather[5].text !== "If any of these alerts are active, open burning is not allowed from midnight to midnight on the date of the event.") {
      throw new Error("Boulder County: unrecognized weather restrictions");
    }
  }
  return countyReport(BOULDER, "Boulder", now, {
    scopeNote: "Seasonal fire orders in unincorporated Boulder County",
    status: clear ? "unknown" : stage === "2" ? "ban" : "restricted",
    label: clear ? "No current Boulder County seasonal fire restrictions" : `Stage ${stage} seasonal fire restrictions`,
    note: clear ? "Check National Weather Service alerts. In unincorporated Boulder County, a Red Flag Warning, High Wind Warning, High Wind Watch or Fire Weather Watch prohibits open burning from midnight to midnight on the event date. Check county orders and permits too."
      : "Check the county’s current order and burn permit page for activities covered and weather-triggered restrictions.",
    sourceUpdated: null, since: null,
  });
}

export function parseArapahoeFire({ blocks, tables }: HtmlParts, now: Date): CountyStatus[] {
  const title = "Learn about the burn ban";
  if (blocks.filter(({ tag, text }) => tag === "h1" && text === title).length !== 1 ||
      !blocks.some(({ text }) => text.includes("Arapahoe County Ordinance #2026-03"))) {
    throw new Error("Arapahoe County: missing current status section or county ordinance");
  }
  // The decision itself is an h2 inside the first table. A second
  // adjoining table inherits that decision as its heading.
  const statusTables = tables.filter(({ heading }) => heading === title ||
    /^(?:No Burn Ban|Stage \d+ (?:Burn Ban|Fire Restrictions)) Effective /i.test(heading));
  const statusRows = statusTables[0]?.heading === title ? statusTables[0].rows : undefined;
  const status = statusRows?.length === 1 && statusRows[0].length === 1 &&
    /^(No Burn Ban|Stage ([12]) (?:Burn Ban|Fire Restrictions)) Effective (.+)$/i.exec(statusRows[0][0]);
  const effective = status && parseUsDate(status[3]);
  if (!status || (!status[2] && statusTables.length !== 1) || !effective || effective > localClock(now, US_ZONES.Mountain).date) {
    throw new Error("Arapahoe County: unrecognized burn status or effective date");
  }
  const stage = status[2];
  return countyReport(ARAPAHOE, "Arapahoe", now, {
    scopeNote: "Sheriff fire restrictions for unincorporated Arapahoe County",
    status: stage === "2" ? "ban" : stage === "1" ? "restricted" : "unknown",
    label: stage ? `Stage ${stage} fire restrictions` : "No current Arapahoe County Sheriff burn ban",
    note: stage ? "The sheriff lists fire restrictions for the unincorporated area. Check the current order for exceptions."
      : "Check the sheriff’s current status. Fire districts and municipalities can have separate orders, and permits may still be required.",
    sourceUpdated: null, since: stage ? effective : null,
  });
}

const estesStage1 = (now: Date, order: Pick<Decision, "note" | "sourceUpdated" | "since" | "validFrom" | "validUntil">) =>
  countyReport(ESTES, "Larimer", now, {
    scopeNote: "Estes Valley Fire Protection District", status: "restricted", label: "Stage 1 outdoor fire restrictions", ...order,
  });
const ESTES_SEPTEMBER = { sourceUpdated: "2026-09-04", since: "2026-09-04",
  validFrom: atLocalTime("2026-09-04", 8 * 60, US_ZONES.Mountain)!,
  note: "The district order bars unenclosed wood fires, pile burning and other prescribed fire. Check the order for exceptions and short-term rental rules." };

export function parseEstesFire({ blocks, links }: HtmlParts, now: Date): CountyStatus[] {
  const heading = /^Current Fire Restrictions$/i;
  if (blocks.filter(({ tag, text }) => tag === "h3" && heading.test(text)).length !== 1) {
    throw new Error("Estes Valley: missing current restrictions heading");
  }
  const [stamp, , current] = blocks.slice(blocks.findIndex(({ tag, text }) => tag === "h3" && heading.test(text)) + 1);
  const date = stamp?.tag === "h3" && /^\(last updated (.+)\)$/i.exec(stamp.text);
  const updated = date && parseUsDate(date[1]);
  if (!updated || updated > localClock(now, US_ZONES.Mountain).date) throw new Error("Estes Valley: invalid update date");
  if (current?.tag === "p" && /^Estes Valley Fire Protection District$/i.test(current.text)) {
    // No stage in the text. Only the reviewed order can answer, and it must be the only one linked.
    const files = links.map(({ href }) => new URL(href, ESTES_URL).href).filter((href) => href.startsWith(new URL("/files/", ESTES_URL).href));
    const guide = blocks[blocks.indexOf(current) + 1];
    if (updated !== ESTES_ORDER.updated || files.join() !== ESTES_FILES.join() ||
        guide?.text !== "Restrictions & Bans Information Guides") {
      throw new Error("Estes Valley: a new order or page edition needs review");
    }
    const starts = atLocalTime("2027-01-01", 8 * 60, US_ZONES.Mountain)!;
    return [
      // The September order stays in effect until changed, which happens when this one starts.
      ...(now.toISOString() < starts ? estesStage1(now, { ...ESTES_SEPTEMBER, validUntil: starts }) : []),
      ...estesStage1(now, { sourceUpdated: updated, since: "2027-01-01", validFrom: starts,
        note: "The district order bars wood recreational fires outside a permanent enclosure or a portable device made to contain fire. Pile burning needs an approved Larimer County burn permit, at least 3 inches of snow around the piles and winds under 10 mph. Follow the permit's other conditions. Short-term rentals can't have wood fires or charcoal or pellet grills." }),
    ];
  }
  const status = current?.tag === "p" && /^Estes Valley Fire Protection District: (Stage ([12]) Restrictions|No (?:Current )?Restrictions)$/i.exec(current.text);
  if (!status || (!status[2] && blocks.filter(({ text }) => /^Estes Valley Fire Protection District:/i.test(text)).length !== 1)) {
    throw new Error("Estes Valley: unrecognized current district restrictions");
  }
  const stage = status[2];
  // Use the effective hour only for the signed order linked from this edition.
  const signed = stage === "1" && updated === "2026-09-04" &&
    links.some(({ href }) => href === "/files/fb3961042/2026.09.03+EVFPD+Burn+Restriction.pdf");
  if (signed) return estesStage1(now, ESTES_SEPTEMBER);
  return countyReport(ESTES, "Larimer", now, {
    scopeNote: "Estes Valley Fire Protection District",
    status: stage === "2" ? "ban" : stage === "1" ? "restricted" : "unknown",
    label: stage ? `Stage ${stage} outdoor fire restrictions` : "No current Estes Valley district restrictions",
    note: "Check the district’s current restrictions and permit rules at your address.",
    sourceUpdated: updated, since: null,
  });
}

const widget = z.object({ uri: z.literal("widgets/common/text/"), config: z.object({ text: z.string().min(1) }) });
const larimerPage = z.object({
  publishTimestamp: z.number(),
  pages: z.object({ page_0: z.object({ label: z.literal("Fire Danger") }) }),
  widgets: z.object({
    widget_1190: widget, widget_1142: widget, widget_1168: widget, widget_1179: widget,
  }),
});

export function parseLarimerFire(data: unknown, now: Date): CountyStatus[] {
  const page = larimerPage.safeParse(data);
  const updated = page.success && msToIso(page.data.publishTimestamp);
  if (!page.success || !updated || updated > now.toISOString()) throw new Error("Larimer County: invalid fire danger publication");
  const { widget_1190: overview, ...elevations } = page.data.widgets;
  const [heading, reminder, ...extra] = parseHtml(overview.config.text).blocks;
  if (heading?.tag !== "h3" || heading.text !== "No Restrictions Are In Effect Throughout Unincorporated Larimer County" ||
      reminder?.tag !== "p" || reminder.text !== "Check back for updates." || extra.length ||
      Object.values(elevations).some(({ config }) => htmlText(config.text) !== "No restrictions are in place.")) {
    throw new Error("Larimer County: unrecognized county or elevation-zone status");
  }
  return countyReport(LARIMER, "Larimer", now, {
    scopeNote: "Larimer County orders for unincorporated areas",
    status: "unknown", label: "No current Larimer County fire restrictions",
    note: "Check Larimer Aegis for the current restrictions at your elevation. Fire districts, municipalities and federal land managers can have separate orders.",
    sourceUpdated: updated, since: null,
  });
}

function jsonSource(publisher: Publisher, parse: (data: unknown, now: Date) => CountyStatus[] | Promise<CountyStatus[]>): ActiveSource {
  return {
    ...publisher, ...SCHEDULE,
    async fetch({ now }) {
      const reply = await fetchSource(publisher.sourceUrl, { headers: { ...NO_CACHE, accept: "application/json" } });
      if (reply.notModified) throw new Error(`Unexpected status response for ${publisher.sourceName}: HTTP 304`);
      return { rows: await parse(await reply.response.json(), now) };
    },
  };
}

function htmlSource(publisher: Publisher, parse: (parts: HtmlParts, now: Date) => CountyStatus[], links = false): ActiveSource {
  return {
    ...publisher, ...SCHEDULE,
    async fetch({ now }) {
      const reply = await fetchSource(publisher.sourceUrl, { headers: { ...NO_CACHE, accept: "text/html" } });
      if (reply.notModified) throw new Error(`Unexpected status response for ${publisher.sourceName}: HTTP 304`);
      return { rows: parse(await extractHtml(reply.response, { links }), now) };
    },
  };
}

export const coDouglasFire = jsonSource(DOUGLAS, parseDouglasFire);
export const coElPasoFire = jsonSource(EL_PASO, parseElPasoFire);
export const coBoulderFire = htmlSource(BOULDER, parseBoulderFire);
export const coArapahoeFire = htmlSource(ARAPAHOE, parseArapahoeFire);
const estesPage = htmlSource(ESTES, parseEstesFire, true);
export const coEstesFire: ActiveSource = {
  ...estesPage,
  async fetch(context) {
    const result = await estesPage.fetch(context);
    if (!("rows" in result) || !result.rows.some(({ sourceUpdated }) => sourceUpdated === ESTES_ORDER.updated)) return result;
    const order = await monitorPdf(new URL(ESTES_ORDER.href, ESTES_URL).href);
    if (order.notModified || order.document.sha256 !== ESTES_ORDER.sha256) throw new Error("Estes Valley: the signed order file changed");
    return result;
  },
};
export const coLarimerFire = jsonSource(LARIMER, parseLarimerFire);
