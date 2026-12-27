import type { CountyStatus } from "../../../shared/types";
import { localClock, parseIsoTimestamp, US_ZONES } from "../lib/dates";
import { getText } from "../lib/http";
import { parseWpItems, wpRestUrl } from "../lib/wordpress";
import type { ActiveSource, SourceResult } from "../types";

const HOUR = 3_600_000;
const ZONE = US_ZONES.Central;
const SITE = "https://clintonms.org/";
const META = {
  id: "ms-clinton-burn-notices", state: "MS", scope: "part", stack: "WordPress / REST notices",
  sourceName: "City of Clinton", officialUrl: new URL("?s=burn", SITE).href,
  sourceUrl: wpRestUrl(SITE, "posts", {
    search: "burn", orderby: "date", order: "desc", per_page: "50", _fields: "id,date_gmt,link,title,content",
  }),
} as const;

/**
 * Reviewed December 27, 2026. This ban has no end date, so only a later lift notice clears it. If the post
 * disappears, that is not a lift. Notices from before it can't change the answer.
 */
const OPEN_BAN = { url: `${SITE}city-of-clinton-issues-burn-ban/`, published: "2026-10-12T20:18:38.000Z", day: "October 12, 2026" };

const BURN_TITLE = /\bburn(?:s|ing)?\b/i;
const BURN_BODY = /\b(?:burn(?:ing)?|fire)[ -](?:bans?|permits?|restrictions?)\b|\b(?:outdoor|open|debris|controlled) (?:burn(?:s|ing)?|fires?)\b|\bno[- ]burn/i;

const BAN_TITLE = /^(?:the )?city of clinton (?:issues|remains in|is under) (?:a )?burn ban[.!]?$/i;
const PROHIBITS = "All outdoor burning is prohibited within Clinton city limits until further notice.";
const UNTIL_LIFTED = "The burn ban will remain in effect until conditions improve and the City officially announces that restrictions have been lifted.";
const CHANGED = /\b(?:lift(?:s|ed|ing)?|rescind(?:s|ed)?|expire[sd]?|ended|no longer|update[d]?)\b/i;

const LIFT_TITLE = /^(?:update: )?(?:(?:(?:the )?city of )?clinton(?:['’]s)? )?(?:city(?:wide)? )?burn ban (?:(?:has been|is|now|officially) )*(?:lifted|rescinded)(?: (?:for|in) (?:(?:the )?city of )?clinton)?[.!]?$|^(?:update: )?(?:(?:the )?city of )?clinton (?:has )?(?:officially )?(?:lifts|lifted|rescinds|rescinded) (?:the |its )?(?:city(?:wide)? )?burn ban[.!]?$/i;
const LIFT_SENTENCE = /\bburn ban\b.*\b(?:has been|is|was) (?:(?:now|officially) )*(?:lifted|rescinded)\b|\b(?:lifted|rescinded) (?:the|its|our) (?:city(?:wide)? )?burn ban\b/i;
/** A lift that is conditional, partial or dated later. */
const NOT_YET = /\b(?:will|would|once|until|unless|if|when|not|partial(?:ly)?|temporar(?:y|ily)|tomorrow|midnight|beginning|starting|(?:effective|as of) (?!immediately|today|now)|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
const STILL_BANNED = /\bremains? in (?:effect|place)\b|\bstill (?:in effect|under)\b|\bprohibited\b|\bnot (?:yet )?(?:been )?lifted\b/i;

type Notice = { title: string; body: string };

function isOpenBan({ title, body }: Notice): boolean {
  return BAN_TITLE.test(title) && body.includes(PROHIBITS) && body.includes(UNTIL_LIFTED) &&
    !CHANGED.test(body.replace(UNTIL_LIFTED, ""));
}

function isLift({ title, body }: Notice): boolean {
  const said = body.split(/(?<=[.!?])\s+/).filter((sentence) => LIFT_SENTENCE.test(sentence));
  const otherArea = (text: string) => /\bcounty\b/i.test(text) && !/\bclinton\b/i.test(text);
  return LIFT_TITLE.test(title) && said.length > 0 && !said.some((sentence) => NOT_YET.test(sentence) || otherArea(sentence)) &&
    !STILL_BANNED.test(body);
}

/** Only an explicit lift returns no rows. A notice we can't read, or a missing ban post, leaves the city unconfirmed. */
export function parseClintonNotices(data: unknown, now: Date): Extract<SourceResult, { rows: CountyStatus[] }> {
  const notices = parseWpItems(data).filter(({ title, body }) => BURN_TITLE.test(title) || BURN_BODY.test(body)).map((item) => {
    const published = parseIsoTimestamp(item.published);
    if (!published || published > now.toISOString() || new URL(item.url).origin !== new URL(SITE).origin) {
      throw new Error("Clinton: invalid burn notice date or link");
    }
    return { ...item, published };
  }).filter(({ published }) => published >= OPEN_BAN.published).sort((a, b) => b.published.localeCompare(a.published));
  const [latest, next] = notices;
  if (latest && latest.published === next?.published) throw new Error("Clinton: ambiguous latest burn notice");
  if (latest && isLift(latest)) return { rows: [] };

  const base = {
    fips: "28049", county: "Hinds County", state: META.state, sourceId: META.id, scope: META.scope, scopeNote: "City of Clinton",
    checked: now.toISOString(), expires: null, sourceName: META.sourceName, sourceUrl: META.sourceUrl,
  };
  if (latest && isOpenBan(latest)) {
    const since = localClock(new Date(latest.published), ZONE).date;
    const posted = new Date(`${since}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
    return { rows: [{
      ...base, status: "ban", label: `City of Clinton burn ban posted ${posted}, until further notice`,
      note: "The city prohibits all outdoor burning within city limits. Its notice gives no end date and says the ban lasts until the city announces it has been lifted. We have not found a lift notice.",
      since, sourceUpdated: latest.published, officialUrl: latest.url,
    }] };
  }
  const problem = latest ? "We can't tell what the city's newest burn notice means for that ban." : "That notice is no longer in the city's posts, and we found no lift notice.";
  return {
    rows: [{
      ...base, status: "unknown", label: "City of Clinton burn ban unconfirmed",
      note: `The city posted a burn ban on ${OPEN_BAN.day}, until further notice. ${problem} Check with the city before burning.`,
      since: null, sourceUpdated: null, officialUrl: latest?.url ?? META.officialUrl,
    }],
    pendingReview: { key: latest ? String(latest.id) : "missing", detail: `Clinton, MS: ${latest ? `review burn notice ${latest.url}` : `burn ban post is missing: ${OPEN_BAN.url}`}` },
  };
}

export const msClintonNotices: ActiveSource = {
  ...META, mode: "positive-only", coverage: "restrictions", cityOnly: true, keepRowLinks: true, recoveryCheck: true,
  cadence: { kind: "daily", zone: ZONE, hours: [3, 9, 15, 21] }, staleMs: 9 * HOUR,
  async fetch({ now }) {
    const json = await getText(META.sourceUrl, {
      headers: { accept: "application/json" }, maxBytes: 500_000, maxResponseAgeMs: 2 * HOUR,
    });
    return parseClintonNotices(JSON.parse(json), now);
  },
};
