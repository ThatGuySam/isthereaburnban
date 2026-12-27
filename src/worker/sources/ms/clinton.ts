import { z } from "zod";
import { MAX_DROP_MS } from "../../../shared/evidence";
import type { CountyStatus } from "../../../shared/types";
import { parseIsoTimestamp, US_ZONES } from "../lib/dates";
import { htmlText } from "../lib/html";
import { getText } from "../lib/http";
import { wpRestUrl } from "../lib/wordpress";
import type { ActiveSource, SourceResult } from "../types";

const HOUR = 3_600_000;
const SITE = "https://clintonms.org/";
const META = {
  id: "ms-clinton-burn-notices", state: "MS", scope: "part", stack: "WordPress / REST notices",
  sourceName: "City of Clinton", officialUrl: new URL("?s=burn", SITE).href,
  sourceUrl: wpRestUrl(SITE, "posts", {
    search: "burn", orderby: "date", order: "desc", per_page: "50", _fields: "id,date_gmt,modified_gmt,link,title,content",
  }),
} as const;

/**
 * Reviewed December 27, 2026. The ban has no end date, and nothing here clears it: any change to this post or any
 * newer burning notice makes the city Unsure until a person reads it and updates this file.
 */
const BAN = {
  id: 5587, url: `${SITE}city-of-clinton-issues-burn-ban/`, published: "2026-10-12T20:18:38.000Z", day: "October 12, 2026", since: "2026-10-12",
  title: "City of Clinton Issues Burn Ban",
  body: [
    "The City of Clinton has issued a burn ban effective immediately due to dry conditions, high winds, and an increase in brush fires throughout the area.",
    "Strong winds and dry vegetation create dangerous conditions that allow fires to ignite and spread rapidly, posing a significant threat to lives, homes, and property.",
    "All outdoor burning is prohibited within Clinton city limits until further notice.",
    "Residents are urged to exercise extreme caution and take necessary precautions to reduce the risk of accidental fires.",
    "The City of Clinton Fire Department continues to monitor conditions and respond to fire-related emergencies throughout the community.",
    "The burn ban will remain in effect until conditions improve and the City officially announces that restrictions have been lifted.",
    "The City of Clinton appreciates the cooperation of residents in helping protect our community, firefighters and emergency personnel.",
  ].join(" "),
};

const ACTIVITY = new Set(["burn", "burns", "burning", "fires", "bonfire", "bonfires", "campfire", "campfires"]);
const RULE = /^(?:(?:ban|bans|banned|banning|allowed|illegal|unlawful)$|prohibit|permit|restrict|forbid|suspend|lift|rescind|reinstat|resum|cancel)/;
/** Words allowed between the burning and the rule about it. */
const REACH = 12;

/** Whether text talks about a rule on burning, in any wording. One pass over the words, so a long post stays cheap. */
export function isBurnNotice(text: string): boolean {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let activity = -Infinity;
  let rule = -Infinity;
  for (const [i, word] of words.entries()) {
    if (word === "burnban" || (word === "no" && ACTIVITY.has(words[i + 1])) || (word === "fire" && RULE.test(words[i + 1] ?? ""))) return true;
    if (ACTIVITY.has(word)) activity = i;
    if (RULE.test(word)) rule = i;
    if (Math.abs(activity - rule) <= REACH) return true;
  }
  return false;
}

const text = z.object({ rendered: z.string() });
const posts = z.array(z.object({ id: z.number().int(), date_gmt: z.string(), modified_gmt: z.string(), link: z.url(), title: text, content: text }));
const instant = (gmt: string) => parseIsoTimestamp(gmt.replace(/Z?$/, "Z"));

/** The reviewed ban while its post is unchanged and is the latest word on burning. Otherwise an explicit unknown, never an empty result. */
export function parseClintonNotices(data: unknown, now: Date): Extract<SourceResult, { rows: CountyStatus[] }> {
  const items = posts.parse(data).map(({ id, date_gmt, modified_gmt, link, title, content }) => {
    const published = instant(date_gmt);
    const modified = instant(modified_gmt);
    if (!published || !modified || published > now.toISOString() || new URL(link).origin !== new URL(SITE).origin) {
      throw new Error("Clinton: invalid post date or link");
    }
    return { id, link, published, modified, title: htmlText(title.rendered), body: htmlText(content.rendered) };
  });
  const ban = items.find(({ id }) => id === BAN.id);
  const unchanged = ban && ban.link === BAN.url && ban.published === BAN.published && ban.modified === BAN.published &&
    ban.title === BAN.title && ban.body === BAN.body;
  // An older post edited since the ban counts as new.
  const newer = items.find((item) => item.id !== BAN.id && (item.published >= BAN.published || item.modified >= BAN.published) &&
    isBurnNotice(`${item.title} ${item.body}`));

  const base = {
    fips: "28049", county: "Hinds County", state: META.state, sourceId: META.id, scope: META.scope, scopeNote: "City of Clinton",
    checked: now.toISOString(), expires: null, sourceName: META.sourceName, sourceUrl: META.sourceUrl,
  };
  if (unchanged && !newer) {
    return { rows: [{
      ...base, status: "ban", label: `City of Clinton burn ban posted ${BAN.day}, until further notice`,
      note: "The city prohibits all outdoor burning within city limits. Its notice gives no end date and says the ban lasts until the city announces it has been lifted. We have not found a lift notice.",
      since: BAN.since, sourceUpdated: BAN.published, officialUrl: BAN.url,
    }] };
  }
  const [problem, detail] = newer ? ["The city has a newer notice about burning that we haven't reviewed.", `review burn notice ${newer.link}`]
    : ban ? ["The city has changed that notice since we reviewed it.", `burn ban post changed: ${BAN.url}`]
    : ["That notice is no longer in the city's posts.", `burn ban post is missing: ${BAN.url}`];
  return {
    rows: [{
      ...base, status: "unknown", label: "City of Clinton burn ban unconfirmed",
      note: `The city posted a burn ban on ${BAN.day}, until further notice. ${problem} Check with the city before burning.`,
      since: null, sourceUpdated: null, officialUrl: newer?.link ?? (ban ? BAN.url : META.officialUrl),
    }],
    pendingReview: { key: newer ? `post-${newer.id}` : ban ? "changed" : "missing", detail: `Clinton, MS: ${detail}` },
  };
}

export const msClintonNotices: ActiveSource = {
  ...META, mode: "positive-only", coverage: "restrictions", reportingFips: ["28049"], keepRowLinks: true, recoveryCheck: true,
  cadence: { kind: "daily", zone: US_ZONES.Central, hours: [3, 9, 15, 21] }, staleMs: 9 * HOUR,
  // Past the default 14-day cutoff the ban would leave the page and the county's all-clear would answer for the city.
  dropAfterMs: MAX_DROP_MS,
  async fetch({ now }) {
    const json = await getText(META.sourceUrl, {
      headers: { accept: "application/json" }, maxBytes: 500_000, maxResponseAgeMs: 2 * HOUR,
    });
    return parseClintonNotices(JSON.parse(json), now);
  },
};
