import type { CountyStatus } from "../../../shared/types";
import { countyByName } from "../../counties";
import { parseLocalDateTime, parseWeekdayDate, US_ZONES } from "../lib/dates";
import { blockAfterHeading, blocksBetweenMarkers, extractHtml, type HtmlParts } from "../lib/html";
import { fetchSource } from "../lib/http";
import { soundsLikeBan } from "../lib/withheld";
import type { ActiveSource } from "../types";

const URL = "https://health.hawaii.gov/cab/";
const ZONE = US_ZONES.Hawaii;
const HOUR = 3_600_000;
const META = {
  id: "hi-cab-no-burn-periods", state: "HI", scope: "part",
  stack: "WordPress / HTML notice panel", sourceName: "Hawaiʻi Department of Health Clean Air Branch",
  sourceUrl: URL, officialUrl: URL,
} satisfies Pick<ActiveSource, "id" | "state" | "scope" | "stack" | "sourceName" | "sourceUrl" | "officialUrl">;

// The county zoning map identifies these Hawaiʻi Island districts.
// https://www.planning.hawaiicounty.gov/resources/zone-maps
const DISTRICTS = new Map([
  ["north kona", "North Kona"], ["south kona", "South Kona"], ["kau", "Kaʻū"],
  ["north hilo", "North Hilo"], ["south hilo", "South Hilo"], ["hamakua", "Hāmākua"],
  ["north kohala", "North Kohala"], ["south kohala", "South Kohala"], ["puna", "Puna"],
]);
const GROUPS = new Map([
  ["north and south kona", ["north kona", "south kona"]],
  ["north and south hilo", ["north hilo", "south hilo"]],
  ["north and south kohala", ["north kohala", "south kohala"]],
  ["north and south hilo, kohala, and hamakua", ["north hilo", "south hilo", "north kohala", "south kohala", "hamakua"]],
  ["hamakua, north and south hilo, and puna", ["hamakua", "north hilo", "south hilo", "puna"]],
  ["north and south kohala, north and south hilo, hamakua, and puna",
    ["north kohala", "south kohala", "north hilo", "south hilo", "hamakua", "puna"]],
]);
const AREA = /^HAWAI[ʻ‘’']?I ISLAND [–—-] (.+?) Districts?$/i;
const CURRENT = /^The [“"]NO BURN[”"] is currently in effect (?:from (.+?),? )?until (.+)\.$/i;
const INSTANT = /^(12 noon|\d{1,2}(?::\d{2})? ?[ap]\.?m\.?), (.+, \d{4})$/i;
const TITLE = "NO BURN PERIODS:";
const INTRO = "The Clean Air Branch is issuing a mandatory No Burn Period for the following areas:";
const TERMS = "Agricultural and conditionally allowed open burning is prohibited while a No Burn Period is in effect unless a waiver is provided by the Director.";

/** The county and the places within it that one notice heading covers. */
function noticeAreas(text: string) {
  if (/^MAUI COUNTY$/i.test(text)) return { countyName: "Maui", places: ["Maui County"] };
  return { countyName: "Hawaii", places: districtNames(text).map((name) => `${name} District`) };
}

function districtNames(text: string) {
  const name = AREA.exec(text)?.[1].normalize("NFD").replace(/[\p{M}ʻ‘’']/gu, "").toLowerCase();
  if (!name) throw new Error(`Hawaiʻi Clean Air Branch: unrecognized notice area "${text}"`);
  return (GROUPS.get(name) ?? [name]).map((key) => {
    const district = DISTRICTS.get(key);
    if (!district) throw new Error(`Hawaiʻi Clean Air Branch: unmapped district "${key}"`);
    return district;
  });
}

/** "9:00 a.m., Sunday, December 27, 2026". The branch sometimes puts a comma after the month. */
function instant(text: string) {
  const match = INSTANT.exec(text);
  const day = match && parseWeekdayDate(match[2].replace(/([a-z]), (\d{1,2}, \d{4})$/i, "$1 $2"));
  const at = day && parseLocalDateTime(`${day} ${match[1].toLowerCase() === "12 noon" ? "12 p.m." : match[1]}`, ZONE);
  return at ? { day, at } : null;
}

function period(text: string) {
  const [, from, until] = CURRENT.exec(text) ?? [];
  const start = from ? instant(from) : undefined;
  const end = until?.toLowerCase() === "further notice" ? undefined : until ? instant(until) : null;
  if (start === null || end === null || (start && end && end.at <= start.at)) {
    throw new Error(`Hawaiʻi Clean Air Branch: unrecognized notice deadline "${text}"`);
  }
  return { since: start?.day ?? null, expires: end?.day ?? null, ...(start && { validFrom: start.at }), ...(end && { validUntil: end.at }) };
}

export function parseHiNoBurnPeriods({ blocks }: HtmlParts, now: Date): CountyStatus[] {
  const home = blockAfterHeading(blocks, /^Clean Air Branch$/, { requireUnique: true, headingTag: "h2" });
  if (home[0]?.text !== "Mission Statement") throw new Error("Hawaiʻi Clean Air Branch: homepage changed or is missing");

  const panel = blocksBetweenMarkers(home, {
    start: ({ tag, text }) => tag === "p" && text === TITLE,
    end: ({ tag, text }) => tag === "p" && text === TERMS,
  });
  if (!panel) {
    if (home.some(({ text }) => text === INTRO || CURRENT.test(text) || soundsLikeBan(text))) {
      throw new Error("Hawaiʻi Clean Air Branch: incomplete no-burn panel");
    }
    return [];
  }

  const [intro, ...entries] = panel;
  if (intro?.tag !== "p" || intro.text !== INTRO || !entries.length || entries.length % 2) {
    throw new Error("Hawaiʻi Clean Air Branch: invalid no-burn panel");
  }

  const checked = now.toISOString();
  const rows: CountyStatus[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < entries.length; i += 2) {
    const [area, notice] = entries.slice(i, i + 2);
    if (area.tag !== "p" || notice.tag !== "li") throw new Error("Hawaiʻi Clean Air Branch: invalid no-burn entry");
    const window = period(notice.text);
    const { countyName, places } = noticeAreas(area.text);
    const county = countyByName(META.state, countyName);
    if (!county) throw new Error(`Missing Hawaiʻi county ${countyName}`);
    for (const place of places) {
      if (seen.has(place)) throw new Error(`Hawaiʻi Clean Air Branch: duplicate notice for ${place}`);
      seen.add(place);
      if (window.validUntil && window.validUntil <= checked) continue;
      rows.push({
        ...window, fips: county.fips, county: county.name, state: META.state, sourceId: META.id,
        scope: META.scope, scopeNote: `${place}, agricultural and conditionally approved burning`,
        status: "ban", label: "Clean Air Branch no-burn period",
        note: "The Clean Air Branch prohibits agricultural burning and conditionally allowed burning under HAR § 11-60.1-52(e) during this period unless the director grants a waiver.",
        checked, sourceUpdated: null,
        sourceName: META.sourceName, sourceUrl: URL, officialUrl: URL,
      });
    }
  }
  return rows;
}

export const hiCabNoBurnPeriods: ActiveSource = {
  ...META, mode: "positive-only", coverage: "restrictions",
  cadence: { kind: "daily", zone: ZONE, hours: [0, 7, 11, 15, 19] },
  staleMs: 10 * HOUR,
  async fetch({ now }) {
    const reply = await fetchSource(URL, {
      headers: { accept: "text/html" }, maxBytes: 180_000, maxResponseAgeMs: 2 * HOUR,
    });
    if (reply.notModified) throw new Error("Unexpected Hawaiʻi no-burn periods 304");
    return { rows: parseHiNoBurnPeriods(await extractHtml(reply.response), now) };
  },
};
