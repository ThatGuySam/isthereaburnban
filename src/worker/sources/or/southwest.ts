import type { CountyStatus, RouteHealth } from "../../../shared/types";
import { COUNTY_BY_FIPS } from "../../counties";
import { atLocalTime, parseUsDate, reportWindow, US_ZONES } from "../lib/dates";
import { parseFeed } from "../lib/feeds";
import { htmlText } from "../lib/html";
import { isSourceUnavailable, pacedTextReader } from "../lib/http";
import type { ActiveSource } from "../types";

const ZONE = US_ZONES.Pacific;
const PAGE_URL = "https://swofire.com/public-fire-restrictions/";
const FEED_URL = "https://swofire.com/feed/";
const FIPS = ["41029", "41033"] as const; // Jackson, Josephine
const MAX_TEXT = 20_000;
const MAX_ITEMS = 50;
const SKEW_MS = 10 * 60_000;
/** A restriction post can stand in for the page only this long, and only during a page outage. */
const FALLBACK_MS = 10 * 86_400_000;

const META = {
  id: "or-southwest-odf-district", state: "OR", stack: "WordPress page + RSS",
  sourceName: "ODF Southwest Oregon District", sourceUrl: PAGE_URL, officialUrl: PAGE_URL,
  scope: "part", mode: "positive-only", coverage: "restrictions",
} satisfies Pick<ActiveSource, "id" | "state" | "stack" | "sourceName" | "sourceUrl" | "officialUrl" | "scope" | "mode" | "coverage">;

const SCOPE_NOTE = "ODF Southwest Oregon District-protected land in Jackson and Josephine counties";
const DISTRICT = /\bSouthwest Oregon District\b/;
const COUNTIES = /\bJackson (?:and|&) Josephine counties\b/i;
const DEBRIS_PROHIBITED = /\bdebris burning\b[^.]{0,120}?\b(?:is|remains|are) (?:now )?prohibited\b/i;
const DEBRIS_ALLOWED = /\bdebris burning\b[^.]{0,120}?\bis now allowed\b/i;
const SEASON_ENDED = /\bfire season (?:has )?(?:officially )?ended\b|\bdeclaring an end to the \d{4} fire season\b/i;
const RELEVANT_TITLE = /fire season|debris|burn ban|restriction|fire danger|regulated use/i;

export type SouthwestPage = { state: "active" } | { state: "ended"; effective: string };
export type SouthwestEvidence = { kind: "restrict" | "lift"; published: string; url: string; title: string };

function clockMinutes(raw: string): number | null {
  const match = /^(\d{1,2}):(\d{2}) ([ap])\.m\.$/i.exec(raw);
  if (!match || +match[1] < 1 || +match[1] > 12 || +match[2] > 59) return null;
  return (+match[1] % 12 + (match[3].toLowerCase() === "p" ? 12 : 0)) * 60 + +match[2];
}

/** Classify the district's public restrictions page. Throws on drift or mixed signals. */
export function parseSouthwestPage(html: string): SouthwestPage {
  if (!html.includes(`<link rel="canonical" href="${PAGE_URL}" />`) ||
      !/<h1 class="entry-title main_title">Public Fire Restrictions<\/h1>/.test(html)) {
    throw new Error("SW Oregon: missing Public Fire Restrictions page identity");
  }
  const content = /<div class="entry-content">([\s\S]*?)<\/div>\s*<\/article>/.exec(html)?.[1];
  if (!content || content.length > MAX_TEXT * 4) throw new Error("SW Oregon: missing or oversized page content");
  const text = htmlText(content);
  if (text.length > MAX_TEXT) throw new Error("SW Oregon: oversized page text");
  if (!DISTRICT.test(text) || !COUNTIES.test(text)) throw new Error("SW Oregon: page lacks district and county scope");

  const ended = /As of (\d{1,2}:\d{2} [ap]\.m\.) on ((?:[A-Z][a-z]+day, )?[A-Z][a-z]+ \d{1,2}, \d{4}), fire season has officially ended on [^.]*Southwest Oregon District-protected lands in Jackson and Josephine counties\./.exec(text);
  const prohibited = DEBRIS_PROHIBITED.test(text);
  const allowed = DEBRIS_ALLOWED.test(text);
  if (ended && allowed && !prohibited) {
    const day = parseUsDate(ended[2]);
    const minute = clockMinutes(ended[1]);
    const effective = day && minute !== null ? atLocalTime(day, minute, ZONE) : null;
    if (!effective) throw new Error("SW Oregon: invalid fire season end date");
    return { state: "ended", effective };
  }
  if (prohibited && !ended && !allowed && !SEASON_ENDED.test(text)) return { state: "active" };
  throw new Error("SW Oregon: unrecognized or contradictory debris-burning status");
}

/** Latest scoped season/debris post in the district feed, or null. Throws on drift or ambiguity. */
export function southwestFeedEvidence(xml: string, now: Date): SouthwestEvidence | null {
  if (!/<channel>\s*<title>SWO Fire<\/title>\s*<atom:link href="https:\/\/swofire\.com\/feed\/" rel="self"/.test(xml) ||
      !xml.includes("<description>Official Blog of Southwest Oregon District, Oregon Dept. of Forestry</description>") ||
      !/<\/channel>\s*<\/rss>\s*$/.test(xml)) {
    throw new Error("SW Oregon: unexpected or truncated feed");
  }
  const count = [...xml.matchAll(/<item\b/g)].length;
  if (count > MAX_ITEMS) throw new Error("SW Oregon: oversized feed");
  const items = parseFeed(xml, { includeText: () => false });
  const bodies = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(([, body]) => body);
  if (items.length !== count || bodies.length !== count) throw new Error("SW Oregon: incomplete feed");

  const evidence: SouthwestEvidence[] = [];
  for (const [index, item] of items.entries()) {
    if (!RELEVANT_TITLE.test(item.title)) continue;
    // The <description> excerpt is truncated; decisions live in the full post body.
    const encoded = /<content:encoded>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/content:encoded>/.exec(bodies[index])?.[1];
    if (!encoded) throw new Error(`SW Oregon: missing post body for ${item.url}`);
    let link: URL | null = null;
    try { link = new URL(item.url); } catch { /* rejected below */ }
    if (!link || !item.published || Date.parse(item.published) > now.getTime() + SKEW_MS ||
        link.origin !== "https://swofire.com") {
      throw new Error("SW Oregon: invalid feed item date or link");
    }
    if (encoded.length > MAX_TEXT * 4) throw new Error("SW Oregon: oversized post body");
    const text = htmlText(encoded);
    if (text.length > MAX_TEXT) throw new Error("SW Oregon: oversized post text");
    if (!DISTRICT.test(text) || !COUNTIES.test(text)) continue;
    const lift = SEASON_ENDED.test(text) || DEBRIS_ALLOWED.test(text);
    const restrict = DEBRIS_PROHIBITED.test(text);
    if (lift && restrict) throw new Error(`SW Oregon: mixed debris-burning signals in ${item.url}`);
    if (lift || restrict) evidence.push({ kind: lift ? "lift" : "restrict", published: item.published, url: link.href, title: item.title });
  }
  evidence.sort((a, b) => b.published.localeCompare(a.published));
  const [latest, next] = evidence;
  if (latest && next?.published === latest.published && next.kind !== latest.kind) {
    throw new Error("SW Oregon: ambiguous latest feed evidence");
  }
  return latest ?? null;
}

function rows(now: Date, extra: Partial<CountyStatus> & { sourceUrl: string }): CountyStatus[] {
  return FIPS.map((fips) => ({
    fips, county: COUNTY_BY_FIPS.get(fips)!.name, state: META.state, sourceId: META.id,
    status: "restricted" as const, scope: "part" as const, scopeNote: SCOPE_NOTE,
    label: "ODF Southwest Oregon District prohibits debris burning",
    note: "Fire season rules prohibit debris burning, including burn piles and burn barrels, on ODF-protected land. Local fire districts and county burn lines may add rules.",
    since: null, expires: null, checked: now.toISOString(), sourceUpdated: null,
    sourceName: META.sourceName, officialUrl: META.officialUrl, ...extra,
  }));
}

/** Combine the page decision with the feed. A newer contradicting post fails closed; nothing grants clearance. */
export function southwestRows(page: SouthwestPage, feed: SouthwestEvidence | null, now: Date): CountyStatus[] {
  if (page.state === "ended") {
    if (Date.parse(page.effective) > now.getTime()) throw new Error("SW Oregon: future season end");
    if (feed?.kind === "restrict" && feed.published > page.effective) {
      throw new Error("SW Oregon: newer feed restriction contradicts the ended-season page");
    }
    return [];
  }
  if (feed?.kind === "lift") throw new Error("SW Oregon: newer feed post lifts restrictions the page still lists");
  return rows(now, { sourceUrl: PAGE_URL, sourceUpdated: feed?.published ?? null });
}

/** Page outage only: a fresh, scoped restriction post. A lift or old post never substitutes. */
export function southwestFallbackRows(feed: SouthwestEvidence | null, now: Date): CountyStatus[] | null {
  if (feed?.kind !== "restrict") return null;
  const window = reportWindow(feed.published, now, FALLBACK_MS);
  return window ? rows(now, { sourceUrl: feed.url, ...window }) : null;
}

type Reader = (url: string) => Promise<string>;

export async function readSouthwest(now: Date, read: Reader, monitorRoutes?: (routes: RouteHealth[]) => void) {
  const routes: RouteHealth[] = [];
  monitorRoutes?.(routes);
  let page: SouthwestPage | undefined;
  let pageError: unknown;
  try {
    page = parseSouthwestPage(await read(PAGE_URL));
    routes.push({ id: "page", status: "ok" });
  } catch (error) {
    routes.push({ id: "page", status: isSourceUnavailable(error) ? "unavailable" : "invalid" });
    if (!isSourceUnavailable(error)) throw error;
    pageError = error;
  }
  let feed: SouthwestEvidence | null = null;
  try {
    feed = southwestFeedEvidence(await read(FEED_URL), now);
    routes.push({ id: "feed", status: "ok" });
  } catch (error) {
    routes.push({ id: "feed", status: isSourceUnavailable(error) ? "unavailable" : "invalid" });
    // Feed drift blinds the contradiction check, so fail closed. A feed outage leaves the page authoritative.
    if (!isSourceUnavailable(error) || !page) throw pageError ?? error;
  }
  if (page) return { rows: southwestRows(page, feed, now), routes };
  const fallback = southwestFallbackRows(feed, now);
  if (!fallback) throw pageError;
  return { rows: fallback, routes };
}

export const orSouthwestOdfDistrict: ActiveSource = {
  ...META,
  reportingFips: FIPS,
  staleMs: 36 * 3_600_000,
  cadence: { kind: "daily", zone: ZONE, hours: [8, 12, 18] }, pollGroup: "or-regional-burning",
  async fetch({ now, monitorRoutes }) {
    const read = pacedTextReader({ maxBytes: 400_000, maxResponseAgeMs: 6 * 3_600_000, timeoutMs: 10_000 });
    return readSouthwest(now, read, monitorRoutes);
  },
};
