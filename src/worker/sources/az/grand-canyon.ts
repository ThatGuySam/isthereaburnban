import type { CountyStatus } from "../../../shared/types";
import { countyByName } from "../../counties";
import { atLocalTime, parseUsDate, expiredReport, reportWindow, US_ZONES } from "../lib/dates";
import { decodeFeed } from "../lib/feeds";
import { extractHtml, type HtmlParts } from "../lib/html";
import { fetchSource } from "../lib/http";
import { parseNpsNewsReleases } from "../lib/nps";
import type { ActiveSource } from "../types";

const URL = "https://www.nps.gov/grca/learn/management/fireinformation.htm";
const NEWS = "https://www.nps.gov/feeds/getnewsrss.htm?id=grca";
const META = {
  id: "az-nps-grand-canyon", state: "AZ", scope: "part", stack: "CommonSpot / HTML headings",
  sourceName: "National Park Service, Grand Canyon National Park", sourceUrl: URL, officialUrl: URL,
} satisfies Pick<ActiveSource, "id" | "state" | "scope" | "stack" | "sourceName" | "sourceUrl" | "officialUrl">;
const MAX_BULLETIN_AGE_MS = 30 * 24 * 3_600_000;
const RIM_STAGE = /^(North Rim|South Rim): (?:Stage ([12]) Fire Restrictions|No (?:Current )?Fire Restrictions(?: in Effect)?)[.!]?$/i;
const FIRE_RELEASE = /\b(?:fire restrictions?|campfires?|burn bans?)\b/i;

function coconino() {
  const county = countyByName(META.state, "Coconino");
  if (!county) throw new Error("Coconino County is missing from the county list");
  return county;
}

/** The bulletin's single "Last updated" day, without judging freshness. */
function bulletinDay(parts: HtmlParts) {
  const stamps = parts.blocks.filter(({ tag, text }) => tag === "p" && /^Last updated: /i.test(text));
  const day = stamps.length === 1 ? parseUsDate(stamps[0].text.replace(/^Last updated: /i, "")) : null;
  return { day, stamp: day && atLocalTime(day, 0, US_ZONES.Arizona) };
}

/** Rim headings with a stage. A rim with no restrictions is recognized but omitted. */
function rimStages(parts: HtmlParts) {
  const seen = new Set<string>();
  const stages: { rim: string; stage: string }[] = [];
  for (const { tag, text } of parts.blocks) {
    const match = tag === "h2" ? RIM_STAGE.exec(text) : null;
    if (!match) continue;
    const [, rim, stage] = match;
    const key = rim.toLowerCase();
    if (seen.has(key)) throw new Error("Grand Canyon fire bulletin: conflicting rim decisions");
    seen.add(key);
    if (stage) stages.push({ rim: key === "north rim" ? "North Rim" : "South Rim", stage });
  }
  if (!seen.size) throw new Error("Grand Canyon fire bulletin: no recognized rim decision");
  return stages;
}

export function parseGrandCanyonFire(parts: HtmlParts, now: Date): CountyStatus[] {
  const { day, stamp } = bulletinDay(parts);
  const window = reportWindow(stamp, now, MAX_BULLETIN_AGE_MS);
  if (!day || !window) throw expiredReport(stamp, now, MAX_BULLETIN_AGE_MS, "Grand Canyon fire bulletin: missing, future or stale update date");
  const county = coconino();
  return rimStages(parts).map(({ rim, stage }) => ({
    state: META.state, scope: META.scope, sourceId: META.id, county: county.name, fips: county.fips,
    sourceName: META.sourceName, sourceUrl: URL, officialUrl: URL, status: "restricted",
    scopeNote: `Grand Canyon National Park, ${rim}`,
    label: `Stage ${stage} fire restrictions`,
    note: "See the park's fire bulletin for campfire rules and exceptions.",
    checked: now.toISOString(), sourceUpdated: day, since: null, expires: null, validUntil: window.validUntil,
  }));
}

/**
 * The park leaves its bulletin untouched between changes, so in the quiet season it outlives the 30-day limit.
 * Its news releases announce each fire-restriction change. When none is newer than the bulletin, publish an
 * explicit unknown for the park instead of a failure: the old stages are not reported as current, and no
 * all-clear is inferred. A newer fire release, or a feed that does not reach back to the bulletin, still fails.
 */
export function expiredGrandCanyonBulletin(parts: HtmlParts, newsXml: string, now: Date): CountyStatus[] {
  const { day, stamp } = bulletinDay(parts);
  if (!day || !stamp || Date.parse(stamp) > now.getTime() || reportWindow(stamp, now, MAX_BULLETIN_AGE_MS)) {
    throw new Error("Grand Canyon fire bulletin: not an expired, dated bulletin");
  }
  rimStages(parts);
  const releases = parseNpsNewsReleases(newsXml, "grca");
  if (!releases.some(({ published }) => published < stamp)) {
    throw expiredReport(stamp, now, MAX_BULLETIN_AGE_MS, "Grand Canyon news feed does not reach back to the fire bulletin");
  }
  const newer = releases.find(({ title, published }) => published >= shiftedDay(stamp) && FIRE_RELEASE.test(title));
  if (newer) {
    throw expiredReport(stamp, now, MAX_BULLETIN_AGE_MS, `Grand Canyon fire bulletin predates the release "${newer.title}"`);
  }
  const county = coconino();
  return [{
    state: META.state, scope: META.scope, sourceId: META.id, county: county.name, fips: county.fips,
    sourceName: META.sourceName, sourceUrl: URL, officialUrl: URL, status: "unknown",
    scopeNote: "Grand Canyon National Park",
    label: "Park fire restrictions unconfirmed",
    note: `The park's fire bulletin was last updated ${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" })}, more than 30 days ago, and no later fire-restriction release has been published. Its earlier stages are not shown as current. Check with the park before any campfire.`,
    checked: now.toISOString(), sourceUpdated: day, since: null, expires: null,
  }];
}

/** Releases dated on the bulletin day describe that same update. */
function shiftedDay(stamp: string) {
  return new Date(Date.parse(stamp) + 24 * 3_600_000).toISOString();
}

export const azGrandCanyonFire: ActiveSource = {
  ...META,
  coverage: "restrictions", mode: "positive-only",
  cadence: { kind: "daily", zone: US_ZONES.Arizona, hours: [0, 12] },
  async fetch({ now }) {
    const reply = await fetchSource(URL, { headers: { accept: "text/html" } });
    if (reply.notModified) throw new Error("Unexpected Grand Canyon fire bulletin 304");
    const parts = await extractHtml(reply.response);
    try {
      return { rows: parseGrandCanyonFire(parts, now) };
    } catch (error) {
      if (!(error instanceof Error) || !error.message.startsWith("Expired publisher report")) throw error;
      const news = await fetchSource(NEWS, { headers: { accept: "application/rss+xml, text/xml" }, maxBytes: 1_000_000 });
      if (news.notModified) throw new Error("Unexpected Grand Canyon news feed 304");
      return { rows: expiredGrandCanyonBulletin(parts, decodeFeed(await news.response.arrayBuffer(), "iso-8859-1"), now) };
    }
  },
};
