import { CLOSURE_WORDS } from "../lib/closure-words";
import type { DailyDecision } from "../lib/daily-status";
import { localClock, parseLocalDateTime, parseUsDate, parseWeekdayDate, shiftDay } from "../lib/dates";
import { blockAfterHeading, cleanText, extractHtml, htmlStatusBlocks, statusTableRows, type Table } from "../lib/html";
import { californiaDailySource, PACIFIC } from "./daily";

type DailyBase = Pick<DailyDecision, "date" | "county" | "scopeNote">;

const allowed = (base: DailyBase): DailyDecision => ({ ...base, status: "allowed" });
const pending = (base: DailyBase): DailyDecision => ({ ...base, status: "pending" });
const unreadable = (base: DailyBase, reason: string): DailyDecision => ({ ...base, status: "unreadable", reason });
const noBurn = (base: DailyBase, label: string, note: string): DailyDecision => ({ ...base, status: "ban", label, note });
const openWithLimits = (base: DailyBase, label: string, note: string): DailyDecision => ({ ...base, status: "restricted", openToday: true, label, note });

function oneTable(tables: readonly Table[], match: (table: Table) => boolean, name: string) {
  const [table, ...extra] = tables.filter(match);
  if (!table || extra.length) throw new Error(`${name}: missing or duplicate status table`);
  return table;
}

const elDoradoPage = "https://www.eldoradocounty.ca.gov/Services/Burn-Day";
const elDoradoAreas = new Map([
  ["WEST SLOPE EL DORADO COUNTY", "West Slope of El Dorado County, outdoor vegetation burning"],
  ["SOUTH LAKE TAHOE BASIN (EL DORADO COUNTY PORTION)", "El Dorado County portion of the South Lake Tahoe Basin, outdoor vegetation burning"],
]);

export const elDoradoBurnDay = californiaDailySource({
  publisher: {
    id: "ca-el-dorado-burn-day", stack: "Granicus OpenCities / HTML table",
    sourceName: "El Dorado County Air Quality Management District", sourceUrl: elDoradoPage, officialUrl: elDoradoPage,
  },
  counties: ["El Dorado"], hours: [0, 9, 15, 18],
  async read(input) {
    const { tables } = await extractHtml(input);
    const decisions = tables.filter(({ heading, rows }) => heading === "El Dorado County Outdoor Burn Day Status" && rows.length > 0);
    return decisions.flatMap(({ rows: [header, ...areas] }) => {
      const date = header.length === 1 ? parseWeekdayDate(header[0].replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").trim()) : null; // "January 1, 2027 🎉"
      if (!date || areas.length !== elDoradoAreas.size) throw new Error("El Dorado: missing date or incomplete status areas");
      return areas.map(([area, code, ...extra]) => {
        const scopeNote = elDoradoAreas.get(area);
        if (!scopeNote || extra.length) throw new Error("El Dorado: unexpected status area");
        const base = { date, county: "El Dorado", scopeNote };
        if (code === "BURN DAY") return allowed(base);
        if (code === "NO BURN DAY" || code === "NO-BURN DAY") {
          return noBurn(base, "Outdoor vegetation no-burn day", "The district's decision applies to outdoor burning. Check any separate fire agency orders and permit requirements.");
        }
        if (code === "PENDING") return pending(base);
        throw new Error("El Dorado: unrecognized burn decision");
      });
    });
  },
});

const yoloPage = "https://www.ysaqmd.org/";
const yoloAreas = [
  { county: "Yolo", scopeNote: "Open burning covered by the Yolo-Solano air district in Yolo County" },
  { county: "Solano", scopeNote: "Open burning in the northeastern Solano County portion of the Yolo-Solano air district" },
] as const;

/** The homepage widget: one confirmed decision, then the next day's outlook, which the district marks tentative. */
async function yoloWidget(input: Response) {
  const blocks = await htmlStatusBlocks(input, ".burn_widget", "h5, .dropdown-item, p");
  const [currentDate, current, marker, nextDate, outlook] = blocks;
  if (blocks.length !== 5 || marker !== "Tentative Burn Day Status") throw new Error("Yolo-Solano: changed burn widget");
  const date = parseUsDate(currentDate);
  const next = date && shiftDay(date, 1);
  if (!date || !next || parseUsDate(nextDate) !== next) throw new Error("Yolo-Solano: invalid burn widget dates");
  return { date, current, next, outlook };
}

const yoloShared = {
  counties: yoloAreas.map(({ county }) => county), hours: [0, 9, 12, 16, 19], pollGroup: "ca-yolo-solano",
  crawlDelayMs: 10_000, // The district's robots.txt, read December 31, 2026.
} as const;
const yoloPublisher = {
  stack: "WordPress / HTML widget", sourceName: "Yolo-Solano Air Quality Management District", sourceUrl: yoloPage, officialUrl: yoloPage,
};

export const yoloSolanoBurnDay = californiaDailySource({
  ...yoloShared, publisher: { ...yoloPublisher, id: "ca-yolo-solano-burn-day" },
  async read(input) {
    const { date, current } = await yoloWidget(input);
    return yoloAreas.map((area) => {
      const base = { date, ...area };
      if (current === "BURN DAY") return allowed(base);
      if (current === "PENDING") return pending(base);
      if (current === "NO BURN DAY") return noBurn(base, "Air district no-burn day", "The district lists a no-burn day for regulated open burning. Check the district's boundaries and conditions for your activity.");
      if (current === "MARGINAL BURN DAY") return {
        ...base, status: "restricted", label: "Marginal air district burn day", note: "Contact the district for approval and burn limits.",
      };
      throw new Error("Yolo-Solano: unrecognized burn decision");
    });
  },
});

/**
 * Until the district confirms today's decision, its widget may still carry yesterday's outlook for today.
 * A tentative no-burn day shows as an unconfirmed limit. Any other outlook, and any outlook for tomorrow, is ignored.
 * It is a separate `recurring` source, so it never sends an alert and never touches the confirmed decision's alerts.
 */
export const yoloSolanoTentativeDay = californiaDailySource({
  ...yoloShared, recurring: true, publisher: { ...yoloPublisher, id: "ca-yolo-solano-tentative-day" },
  async read(input, now) {
    const { date, next, outlook } = await yoloWidget(input);
    const unconfirmed = next === localClock(now, PACIFIC).date && outlook === "NO BURN DAY";
    return yoloAreas.flatMap((area): DailyDecision[] => [
      pending({ date, ...area }),
      unconfirmed ? { date: next, ...area, status: "restricted", label: "Tentative no-burn day",
        note: "The district listed today as a tentative no-burn day and hasn't confirmed it. Check the district's page for the final decision before burning." }
        : pending({ date: next, ...area }),
    ]);
  },
});

const imperialPage = "https://apcd.imperialcounty.org/";

export const imperialBurnDay = californiaDailySource({
  publisher: {
    id: "ca-imperial-burn-day", stack: "WordPress / Brizy HTML",
    sourceName: "Imperial County Air Pollution Control District", sourceUrl: imperialPage, officialUrl: imperialPage,
  },
  counties: ["Imperial"], hours: [0, 9, 14, 18],
  async read(input) {
    const { blocks } = await extractHtml(input);
    const markers = blocks.filter(({ text }) => text === "Burn Day Status:");
    const index = blocks.indexOf(markers[0]);
    const [decision, stamp] = blocks.slice(index + 1, index + 3).map(({ text }) => text);
    const date = stamp && parseUsDate(stamp);
    if (markers.length !== 1 || !date) throw new Error("Imperial: missing dated status block");
    const base = { date, county: "Imperial", scopeNote: "Agricultural burning regulated by the Imperial County air district" };
    if (decision === "Today is a No Burn Day") return [noBurn(base, "Agricultural no-burn day", "The Imperial County air district lists a no-burn day in its agricultural burning widget.")];
    if (decision === "Today is a Burn Day" || decision === "Today is a Permissive Burn Day") {
      return [openWithLimits(base, "Agricultural burning requires district authorization", "The district lists a burn day and requires prior authorization. Call the district to confirm burn hours and permit conditions.")];
    }
    throw new Error("Imperial: unrecognized burn decision");
  },
});

const colusaPage = "https://countyofcolusaca.gov/461/Air-Pollution-Control-District";

function colusaDates(stamp: string) {
  const day = parseUsDate(stamp);
  if (day) return [day];
  const range = /^([A-Za-z]+) (\d{1,2})\s*[-–]\s*(\d{1,2})(?:st|nd|rd|th)?, (\d{4})$/.exec(stamp);
  if (!range) throw new Error("Colusa: missing burn dates");
  const [, month, first, last, year] = range;
  const start = parseUsDate(`${month} ${first}, ${year}`);
  const end = parseUsDate(`${month} ${last}, ${year}`);
  const days = Number(last) - Number(first);
  if (!start || !end || days < 1 || days > 6) throw new Error("Colusa: invalid burn date range");
  return Array.from({ length: days + 1 }, (_, offset) => shiftDay(start, offset));
}

export const colusaBurnDay = californiaDailySource({
  publisher: {
    id: "ca-colusa-burn-day", stack: "CivicPlus / HTML",
    sourceName: "Colusa County Air Pollution Control District", sourceUrl: colusaPage, officialUrl: colusaPage,
  },
  counties: ["Colusa"], hours: [0, 9, 13, 17],
  async read(input) {
    const { blocks } = await extractHtml(input);
    const headings = blocks.filter(({ tag }) => tag === "h2");
    const index = headings.findIndex(({ text }) => text === "Burn Day Status");
    if (index === -1 || headings.findLastIndex(({ text }) => text === "Burn Day Status") !== index) {
      throw new Error("Colusa: missing or duplicate burn status heading");
    }
    const [stamp, decision] = headings.slice(index + 1, index + 3).map(({ text }) => text);
    if (!stamp || !decision) throw new Error("Colusa: incomplete burn status block");
    return colusaDates(stamp).map((date) => {
      const base = { date, county: "Colusa", scopeNote: "Open burning covered by the Colusa County air district" };
      if (decision === "BURN DAY" || decision === "PERMISSIVE BURN DAY") return allowed(base);
      if (decision === "NO BURN DAY") return noBurn(base, "Air district no-burn day", "The county air district lists a no-burn day. Call its burn line for applicable exceptions and current limits.");
      // Observed 2026-12-12 with forecast north winds gusting above 20 mph.
      if (decision === "BURNING SUSPENDED") return noBurn(base, "Air district burning suspended", "The county air district lists burning as suspended. Call its burn line for applicable exceptions and current limits.");
      throw new Error("Colusa: unrecognized burn decision");
    });
  },
});

// The former /Forecast.aspx address redirects here (HTTP 301 observed 2026-12-13).
const venturaPage = "https://www.vcapcd.org/forecast-report/";
const venturaPeriods = ["Early Morning (7 am - 10 am)", "Late Morning (10 am - noon)", "Afternoon (noon - 4 pm)"];
const venturaRegions = new Set(["1", "2", "3", "4", "5", "6 < 3k ft", "6 > 3k ft"]);
const venturaHeading = "Agricultural Burn Status for ";

/**
 * One weekday-checked date, or a short "Saturday, December 12 through Monday, December 14, 2026"
 * span that the district posts ahead of weekends and holidays. Every day in the span is stated by
 * the publisher; nothing outside it is implied.
 */
function venturaDates(stamp: string): string[] | null {
  const single = parseWeekdayDate(stamp);
  if (single) return [single];
  const span = /^([A-Za-z]+, [A-Za-z]+ \d{1,2}) through ([A-Za-z]+, [A-Za-z]+ \d{1,2}, (\d{4}))$/.exec(stamp);
  if (!span) return null;
  const end = parseWeekdayDate(span[2]);
  const year = Number(span[3]);
  // The first date has no year of its own. A span may cross New Year, so try the prior year too.
  const start = [year, year - 1].map((candidate) => parseWeekdayDate(span[1], candidate))
    .find((day) => day && end && day < end && shiftDay(day, 4) >= end);
  if (!start || !end) return null;
  const days = [start];
  while (days[days.length - 1] < end) days.push(shiftDay(days[days.length - 1], 1));
  return days;
}

export const venturaAgriculturalBurn = californiaDailySource({
  publisher: {
    id: "ca-ventura-ag-burn-day", stack: "WordPress / HTML table",
    sourceName: "Ventura County Air Pollution Control District", sourceUrl: venturaPage, officialUrl: venturaPage,
  },
  counties: ["Ventura"], hours: [0, 8, 12, 17],
  async read(input) {
    const parts = await extractHtml(input);
    const table = oneTable(parts.tables, ({ id }) => id === "table-forecast-burn-3", "Ventura");
    const dates = table.heading.startsWith(venturaHeading) ? venturaDates(table.heading.slice(venturaHeading.length)) : null;
    const rows = statusTableRows(parts, { id: "table-forecast-burn-3", heading: table.heading, columns: ["Burn Region", ...venturaPeriods] });
    if (!dates || rows.length !== venturaRegions.size) throw new Error("Ventura: missing date or incomplete burn regions");
    const seen = new Set<string>();
    for (const [region, ...codes] of rows) {
      if (!venturaRegions.has(region) || seen.has(region) || codes.some((code) => code !== "Yes" && code !== "No")) {
        throw new Error("Ventura: unknown burn region or code");
      }
      seen.add(region);
    }
    return dates.flatMap((date) => rows.map(([region, ...codes]) => {
      const base = { date, county: "Ventura", scopeNote: `Ventura air district burn region ${region}, agricultural burning` };
      if (codes.every((code) => code === "No")) return noBurn(base, "Agricultural no-burn day", "The district lists no agricultural burning in this region during any of its published burn windows.");
      const permitHours = venturaPeriods.filter((_, index) => codes[index] === "Yes").join(", ");
      return openWithLimits(base, "Agricultural burning limited to approved hours", `The district lists: ${permitHours}. Confirm authorization and permit requirements before burning.`);
    }));
  },
});

const featherPage = "https://www.fraqmdca.gov/burn-day-status";
const featherZones = [
  ["1", "2", "3", "4", "5", "6", "7 - SB"],
  ["1", "2", "3", "4 - SRA"],
];
const featherHeader = ["County", "Zone", "District Permits", "Permit Hours*", "", "Residential", "Residential Hours"];

function featherHours(date: string, text: string) {
  const range = /^(\d{1,2}(?::\d{2})?\s*[AP]M)\s*(?:to|[-–])\s*(\d{1,2}(?::\d{2})?\s*[AP]M)( Midnight)?$/i.exec(text);
  if (!range) return false;
  const midnight = /^12(?::00)?\s*AM$/i.test(range[2]);
  if (Boolean(range[3]) !== midnight) return false;
  const start = parseLocalDateTime(date + " " + range[1], PACIFIC);
  const end = parseLocalDateTime((midnight ? shiftDay(date, 1) : date) + " " + range[2], PACIFIC);
  return start && end && start < end;
}

export const featherRiverBurnDay = californiaDailySource({
  publisher: {
    id: "ca-feather-river-burn-day", stack: "Streamline / HTML table",
    sourceName: "Feather River Air Quality Management District", sourceUrl: featherPage, officialUrl: featherPage,
  },
  counties: ["Sutter", "Yuba"], hours: [0, 10, 14, 18],
  async read(input) {
    const { tables } = await extractHtml(input);
    const { heading, rows: [, ...zones] } = oneTable(tables, ({ rows: [header] }) =>
      header?.length === featherHeader.length && header.every((cell, i) => cell === featherHeader[i]), "Feather River");
    const date = parseWeekdayDate(heading);
    const [sutter, yuba] = featherZones;
    if (!date || zones.length !== sutter.length + yuba.length) throw new Error("Feather River: missing date or incomplete zones");
    return zones.flatMap(([name, zone, permit, permitHours, spacer, residential, residentialHours, ...extra], index) => {
      const county = index < sutter.length ? "Sutter" : "Yuba";
      const groupIndex = county === "Sutter" ? index : index - sutter.length;
      const expected = county === "Sutter" ? sutter : yuba;
      if (name !== (groupIndex === 0 ? county : "") || zone !== expected[groupIndex] || spacer || extra.length) {
        throw new Error("Feather River: changed burn zones");
      }
      return [
        { type: "open burning under district permit", code: permit, hours: permitHours },
        { type: "residential open burning", code: residential, hours: residentialHours },
      ].map(({ type, code, hours }) => {
        const base = { date, county, scopeNote: `Feather River air district zone ${zone} in ${county} County, ${type}` };
        // The HTML reader decodes entities once. Only the observed wrapped closure is a decision.
        if (code === "NO" || code === "<p>NO</p>") {
          return noBurn(base, "Air district no-burn day", "The district lists no burning for this zone and activity.");
        }
        if (code !== "YES" || !hours || !featherHours(date, hours)) {
          throw new Error("Feather River: unrecognized decision or burn hours");
        }
        return openWithLimits(base, "Open burning limited to approved hours", `The district lists ${cleanText(hours)} for this activity. Confirm any fire agency permit and notification requirements.`);
      });
    });
  },
});

const buttePage = "https://www.bcaqmd.org/open-burning";
// The district rewords these notes often, and the page shows them in full. Reject only words that take the opening back.
const butteResidential = /^Permissive burn day where burning is allowed\..*\bBurn hours are (?:0?[1-9]|1[0-2]):[0-5]\d\s*AM\s*(?:-|–|to)\s*1 (?:hour|hr) before sunset\b/i;
const butteAgricultural = /^Agricultural burn day with valid district permit\b/i;

export const butteBurnDay = californiaDailySource({
  publisher: {
    id: "ca-butte-burn-day", stack: "Streamline / HTML table",
    sourceName: "Butte County Air Quality Management District", sourceUrl: buttePage, officialUrl: buttePage,
  },
  counties: ["Butte"], hours: [0, 9, 14, 18],
  async read(input) {
    const { blocks, tables } = await extractHtml(input);
    const notices = blockAfterHeading(blocks, "Burn Day Status:", { requireUnique: true });
    const conflicts = notices.filter(({ text }) => CLOSURE_WORDS.test(text) &&
      !/^PLEASE NOTE: \*+The CAL FIRE Burn Ban for backyard, residential burning was lifted on Sunday, November 1st \(link here\)\*+$/i.test(text));
    const { rows } = oneTable(tables, ({ heading, rows }) => heading === "Burn Day Status:" && rows.length > 0, "Butte");
    if (rows.length !== 3 && rows.length !== 6) throw new Error("Butte: incomplete decision table");
    const decisions: DailyDecision[] = [];
    for (let i = 0; i < rows.length; i += 3) {
      const [header, residential, agricultural] = rows.slice(i, i + 3);
      const stamp = /^([A-Za-z]+) \(([^()]+)\)$/.exec(header[1] ?? "");
      const date = stamp && parseWeekdayDate(`${stamp[1]}, ${stamp[2]}`);
      if (!date || header[0] !== "" || header.length !== 2 ||
          residential[0] !== "Residential Burning" || agricultural[0] !== "Agricultural Burning" ||
          residential.length !== 2 || agricultural.length !== 2) {
        throw new Error("Butte: changed date or activity headings");
      }
      for (const [activity, decision] of [residential, agricultural]) {
        const base = { date, county: "Butte", scopeNote: `${activity} regulated by the Butte County air district` };
        if (/^No forecast\b/i.test(decision)) decisions.push(pending(base));
        else if (/^(?:Residential |Agricultural )?No[- ]Burn Day\b/i.test(decision)) {
          decisions.push(noBurn(base, `${activity} no-burn day`, decision));
        } else if (activity === "Residential Burning" && !conflicts.length && butteResidential.test(decision) && !CLOSURE_WORDS.test(decision)) {
          decisions.push(openWithLimits(base, "Residential burning limited to approved hours", decision));
        } else if (activity === "Agricultural Burning" && butteAgricultural.test(decision) && !CLOSURE_WORDS.test(decision) &&
            conflicts.every(({ text }) => /burn ban for backyard, residential burning/i.test(text))) {
          decisions.push(openWithLimits(base, "Agricultural burning requires a district permit", decision));
        } else decisions.push(unreadable(base, "Butte: unrecognized daily decision"));
      }
    }
    return decisions;
  },
});

function validBurnHours(date: string, hours: string) {
  const range = /^(\d{1,2}(?::\d{2})?\s*[AP]M)\s*to\s*(\d{1,2}(?::\d{2})?\s*[AP]M)$/i.exec(hours);
  if (!range) return false;
  const from = parseLocalDateTime(`${date} ${range[1]}`, PACIFIC);
  const to = parseLocalDateTime(`${date} ${range[2]}`, PACIFIC);
  return from && to && from < to;
}

const tehamaPage = "https://www.tehcoapcd.net/todays-burn-day-decision/";

export const tehamaBurnDay = californiaDailySource({
  publisher: {
    id: "ca-tehama-burn-day", stack: "WordPress / HTML notice",
    sourceName: "Tehama County Air Pollution Control District", sourceUrl: tehamaPage, officialUrl: tehamaPage,
  },
  counties: ["Tehama"], hours: [0, 9, 14],
  async read(input) {
    const { blocks } = await extractHtml(input);
    const decisionHeading = /^Burn Decision for \(([^()]+)\):$/;
    const [heading, ...extra] = blocks.filter(({ tag, text }) => tag === "h2" && decisionHeading.test(text));
    const stamp = heading && decisionHeading.exec(heading.text)?.[1];
    const date = stamp && parseUsDate(stamp);
    if (!date || extra.length) throw new Error("Tehama: missing unique dated burn decision");
    const section = blockAfterHeading(blocks, heading.text, { requireUnique: true, headingTag: "h2" });
    const decisionFor = (name: string) => {
      const paragraphs = blockAfterHeading(section, `${name}:`, { requireUnique: true, headingTag: "h3" });
      if (paragraphs.length < 1 || paragraphs[0].tag !== "p") throw new Error(`Tehama: missing ${name} decision`);
      return paragraphs;
    };
    const agricultural = decisionFor("Agricultural Burning");
    const residential = decisionFor("Residential Burning");
    const farm = { date, county: "Tehama", scopeNote: "Agricultural burning covered by the Tehama County air district" };
    const homes = { date, county: "Tehama", scopeNote: "Residential open burning in Tehama County outside Red Bluff" };
    const farmText = agricultural[0].text;
    const cityBan = "Residential burning is banned within the city limits of Red Bluff.";
    const redBluff = residential[0].text.startsWith(cityBan);
    const homesText = redBluff ? residential[0].text.slice(cityBan.length).trim() : residential[0].text;
    const hoursFor = (paragraphs: typeof agricultural, heading: string, pattern: RegExp) => {
      const [, title, hours] = paragraphs;
      if (paragraphs.length !== 3 || title.text !== heading || hours.tag !== "p") return;
      const ranges = pattern.exec(hours.text);
      if (ranges && ranges.slice(1).every((range) => validBurnHours(date, range))) return hours.text;
    };
    const farmHours = hoursFor(agricultural, "Agricultural Burn Hours:",
      /^Burn hours for orchard waste are from (.+?)\. Burn hours for the Capay Fire District are (?:from )?(.+?)\.$/i);
    const homesHours = hoursFor(residential, "Residential Burn Hours:",
      /^Burn hours are (.+?) in the Capay Fire District\. Burn hours are (.+?) in all other state and local response areas of Tehama County\. All fires must be completely out by the end of burn time for your area\.$/i);
    const permitAdvice = /^Please check with your local fire department regarding their permit requirements\. /;
    const farmStatus = farmText.replace(permitAdvice, "");
    const homesStatus = homesText.replace(permitAdvice, "");
    const farmDecision = /\b(?:no[- ]burn day for agricultural burning|no (?:agricultural burning|agricultural burn day))\b/i.test(farmText)
      ? noBurn(farm, "Agricultural no-burn day", farmText)
      : /^Today is a prunings?['’]?(?:s)? only agricultural burn day in Tehama County\.$/i.test(farmStatus) && farmHours
        ? openWithLimits(farm, "Agricultural burning limited to prunings", `${farmText} ${farmHours}`)
        : /^Today is a permissive agricultural burn day in Tehama County\.$/i.test(farmStatus)
          ? allowed(farm) : undefined;
    // Some days the notice names the whole county and leaves out the Red Bluff ban. Its hours still apply
    // only outside the city: nothing says the ban was lifted, so Red Bluff is unconfirmed.
    const homesOpen = redBluff ? /^Today is a permissive residential burn day in all other areas of Tehama County\.$/i
      : /^Today is a permissive residential burn day in Tehama County\.$/i;
    const homesDecision = /\b(?:no[- ]burn day for residential burning|no residential burn(?:ing| day))\b/i.test(homesText)
      ? noBurn(homes, "Residential no-burn day", homesText)
      : homesOpen.test(homesStatus) && homesHours
        ? openWithLimits(homes, "Residential burning limited to approved hours", homesHours) : undefined;
    // The standing Red Bluff ban below must not hide a reading that needs repair.
    const problem = "Tehama: unrecognized daily decision";
    if ((!farmDecision && homesDecision?.status !== "ban") || (!homesDecision && farmDecision?.status !== "ban")) throw new Error(problem);
    const decisions = [farmDecision ?? unreadable(farm, problem), homesDecision ?? unreadable(homes, problem)];
    const city = { date, county: "Tehama", scopeNote: "Red Bluff city limits" };
    decisions.push(redBluff ? noBurn(city, "Residential burning is banned in Red Bluff", cityBan) : { ...city, status: "omitted" });
    return decisions;
  },
});
