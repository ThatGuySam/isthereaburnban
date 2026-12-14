import type { CountyStatus } from "../../../shared/types";
import { readAgency } from "../lib/agency";
import { localClock, parseUsDate, shiftDay, US_ZONES } from "../lib/dates";
import { attributes, blockAfterHeading, extractHtml } from "../lib/html";
import type { ActiveSource } from "../types";

// Hays County Office of Emergency Services (Wix) shows one "Burn Ban Status" block at the top of
// the Fire Marshal page: a status image and one dated sentence. County bans cover unincorporated areas.
const ZONE = US_ZONES.Central;
const PAGE = "https://www.haysinformed.com/fire-marshal";
const FIPS = "48209";
/** Texas county burn ban orders lapse after 90 days unless renewed (Local Government Code 352.081). */
const MAX_BAN_AGE_DAYS = 90;

const LIFT = /^The burn ban in Hays County was lifted on (.+?)\.$/;
const BAN = /^(?:A|The) burn ban (?:is (?:now |currently )?in effect|remains in effect|(?:was|has been) (?:issued|enacted|adopted|approved|ordered|reinstated|renewed|extended)) (?:in|for) (?:the unincorporated areas of )?Hays County\b(.*)\.$/i;
const NEGATION = /\b(?:not|no longer|lifted|rescinded|expired|ended|cancell?ed|terminated)\b/i;

/** Read the one status section, its image and its sentence. */
async function statusBlock(html: string) {
  const sections = await Promise.all(html.split(/<section\b/i).slice(1).map(async (chunk) => ({
    chunk, blocks: (await extractHtml(chunk)).blocks,
  })));
  const found = sections.filter(({ blocks }) => blocks.some(({ tag, text }) => tag === "h2" && text === "Burn Ban Status"));
  if (found.length !== 1) throw new Error("Hays County: expected one Burn Ban Status section");
  const [{ chunk, blocks }] = found;
  const text = blockAfterHeading(blocks, "Burn Ban Status", { requireUnique: true, headingTag: "h2" }).map((block) => block.text);
  const images = [...chunk.matchAll(/<img\b([^>]*)>/gi)].map((match) => attributes(match[1]).alt ?? "");
  if (text.length !== 1 || images.length !== 1) throw new Error("Hays County: Burn Ban Status layout changed");
  return { sentence: text[0], image: images[0].replace(/\.(?:png|jpe?g|gif|webp)$/i, "").replace(/[_-]+/g, " ") };
}

export async function parseHaysStatus(html: string, now: Date): Promise<CountyStatus[]> {
  const { sentence, image } = await statusBlock(html);
  const today = localClock(now, ZONE).date;
  const lift = LIFT.exec(sentence);
  if (lift) {
    const day = parseUsDate(lift[1]);
    if (!day || day > today || !/\bburn ban lifted\b/i.test(image)) {
      throw new Error("Hays County: lift date or status image requires review");
    }
    return [];
  }
  const ban = BAN.exec(sentence);
  if (!ban || NEGATION.test(sentence) || !/\bburn ban\b/i.test(image) || NEGATION.test(image) || /\b(?:off|inactive|no burn ban)\b/i.test(image)) {
    throw new Error(`Hays County: unrecognized burn ban status "${sentence}"`);
  }
  // Optional trailing date, such as "on Dec. 1, 2026" or "effective December 1, 2026".
  const rest = ban[1].replace(/^\s*,/, "").replace(/,? until further notice$/i, "").trim();
  const dated = /^(?:on|as of|effective|since|beginning) (.+)$/i.exec(rest);
  const day = dated ? parseUsDate(dated[1]) : null;
  if ((rest && !day) || (day && (day > today || day < shiftDay(today, -MAX_BAN_AGE_DAYS)))) {
    throw new Error("Hays County: ban date requires review");
  }
  return [{
    state: "TX", fips: FIPS, county: "Hays County", status: "ban", scope: "part", scopeNote: "Unincorporated areas",
    label: "County burn ban", note: "Cities set their own burning rules.",
    since: day, expires: null, sourceUpdated: day, checked: now.toISOString(),
    sourceId: hays.id, sourceName: hays.sourceName, sourceUrl: PAGE, officialUrl: PAGE,
  }];
}

export const hays: ActiveSource = {
  id: "tx-hays-county-fire-marshal", state: "TX", scope: "part", keepRowLinks: true,
  mode: "positive-only", coverage: "restrictions", stack: "Wix / Fire Marshal burn ban status block",
  sourceName: "Hays County Fire Marshal's Office", sourceUrl: PAGE, officialUrl: PAGE,
  cadence: { kind: "daily", zone: ZONE, hours: [10, 16] }, pollGroup: "tx-county-issuers",
  reportingFips: [FIPS], staleMs: 36 * 3_600_000,
  async fetch({ now, monitorRoutes }) {
    // Wix served a 49-hour-old page even after no-cache. Share one cache key per hour.
    const url = PAGE + "?check=" + now.toISOString().slice(0, 13).replace(/[-T]/g, "");
    return readAgency(now, monitorRoutes, [{ id: "fire-marshal", url, parse: parseHaysStatus, maxBytes: 1_500_000 }]);
  },
};
