import type { CountyStatus } from "../../../shared/types";
import { apptegyArticle, apptegyNews } from "../lib/apptegy";
import { localClock, localDayWindow, parseWeekdayDate, shiftDay, US_ZONES } from "../lib/dates";
import { pacedSourceReader } from "../lib/http";
import { limitsLift, soundsLikeBan, soundsLikeLift, untilDoubtful, withheld } from "../lib/withheld";
import type { ActiveSource } from "../types";

const NEWS = "https://www.gatlinburgtn.gov/news";
const ZONE = US_ZONES.Eastern;
const META = {
  id: "tn-gatlinburg-permit-notices", state: "TN", scope: "part", stack: "Apptegy News / HTML",
  sourceName: "Gatlinburg Fire Department", sourceUrl: NEWS, officialUrl: NEWS,
} as const;

const DAY_MS = 86_400_000;
/** Other headlines that say the city stopped burning or permits. */
const OTHER_HOLD = /\bburn(?:ing)? ban\b|\bburn(?:ing)? permits?\b.*\b(?:not|suspend\w*|halt\w*|paus\w*|stop\w*)\b|\b(?:not|suspend\w*|halt\w*|paus\w*|stop\w*)\b.*\bburn(?:ing)? permits?\b|\bno (?:\w+ )?burn(?:ing)? permits?\b|\bburn(?:ing)? permits? (?:are )?no longer\b|\bno longer (?:issuing|giving)\b.*\bburn(?:ing)? permits?\b/i;
const SUSPENSION = /^(?:GFD|Gatlinburg Fire Department) (?:suspends burn permits|(?:is )?not issuing burn permits)\b/i;
const LIFT = /^(?:GFD|Gatlinburg Fire Department) (?:lifts (?:the )?burn ban|resumes (?:issuing )?burn permits)\b(.*)$/i;
/** A lift in other words. */
const RESUMES = /\b(?:resum\w+|lifts?|lifted)\b.*\bburn(?:ing)? (?:permits?|bans?)\b/i;
/** Another agency's permits and bans say nothing about the city's. */
const OTHER_AGENCY = /^(?:State|Tennessee|Sevier County|Governor|Pigeon Forge|Pittman Center)\b/i;
/** The city's own lift. What follows it must not limit it, or put it off to a bare weekday. A state or regional lift doesn't bring the city's permits back. */
const lifts = (title: string, now: Date) => {
  const rest = LIFT.exec(title)?.[1];
  if (rest !== undefined) return !limitsLift(`Burn ban lifted${rest}`, now) && !/\b(?:tomorrow|next|(?:sun|mon|tues|wednes|thurs|fri|satur)day)\b(?!,? [a-z]+ \d)/i.test(rest);
  return /\bGatlinburg\b/i.test(title) && soundsLikeLift(title, now, "(?:City of )?Gatlinburg");
};
/** Skipped, so the city's own latest notice still decides. */
const STATE_LIFT = /^(?:State|Tennessee|Sevier County) (?:lifts|ends|rescinds) (?:the )?(?:regional |statewide |state )?burn ban$/i;
const END_DAY = /\bthrough (?:at least )?((?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),? [A-Za-z]+ \d{1,2})(?:, (\d{4}))?\b/i;

export async function latestGatlinburgNotice(input: Response | string, now: Date) {
  const today = localClock(now, ZONE).date;
  return (await apptegyNews(input))
    .filter(({ date, title }) => date <= today && (SUSPENSION.test(title) || lifts(title, now) || ((OTHER_HOLD.test(title) || (RESUMES.test(title) && !OTHER_AGENCY.test(title)) || soundsLikeBan(title)) && !STATE_LIFT.test(title))))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
}

export async function parseGatlinburgPermitNotice(
  input: Response | string,
  notice: NonNullable<Awaited<ReturnType<typeof latestGatlinburgNotice>>>,
  now: Date,
): Promise<CountyStatus[]> {
  const article = await apptegyArticle(input);
  if (article.date !== notice.date || article.title !== notice.title || article.author !== "City of Gatlinburg") {
    throw new Error("Gatlinburg: the article differs from the published notice");
  }
  if (lifts(article.title, now) && !article.paragraphs.some((text) => limitsLift(text, now))) return [];
  const checked = now.toISOString();
  const { validFrom } = localDayWindow(article.date, ZONE);
  if (validFrom > checked) return [];
  const place = {
    fips: "47155", county: "Sevier County", state: META.state, scope: META.scope, scopeNote: "City of Gatlinburg burn permit program",
    sourceId: META.id, sourceName: META.sourceName, sourceUrl: NEWS, officialUrl: new URL(notice.path, NEWS).href, sourceUpdated: article.date,
  };
  const summary = article.paragraphs[0];
  const end = END_DAY.exec(summary);
  // A hold in other words, or with no last day, runs until the city says otherwise.
  if (!SUSPENSION.test(article.title) || !end || !/\bburn permits will not be issued by the Gatlinburg Fire Department\b/i.test(summary)) {
    return untilDoubtful(withheld(place, now), validFrom, now, DAY_MS, 60 * DAY_MS);
  }
  // Cross the year boundary only when a January deadline follows December publication.
  const year = Number(notice.date.slice(0, 4)) + Number(notice.date.slice(5, 7) === "12" && /\bJanuary\b/i.test(end[1]));
  const expires = parseWeekdayDate(end[2] ? `${end[1]}, ${end[2]}` : end[1], year);
  if (!expires || expires < notice.date) throw new Error("Gatlinburg: invalid deadline in permit notice");
  const { validUntil } = localDayWindow(expires, ZONE);
  // "Through at least Sunday" is no end. It stays unconfirmed for a month unless the city lifts it.
  const open = /\bthrough at least\b/i.test(end[0])
    ? { ...withheld(place, now), validFrom: validUntil, validUntil: new Date(Date.parse(validUntil) + 30 * DAY_MS).toISOString() } : undefined;
  return [{
    ...place, status: "restricted" as const, label: "Gatlinburg temporarily suspends burn permits",
    note: "The fire department paused burn permits due to fire danger. The displayed end is the last day explicitly covered by the notice. Check with the fire department for extensions.",
    checked, since: article.date, expires, validFrom, validUntil,
  }, ...(open ? [open] : [])].filter((row) => row.validUntil > checked);
}

export const tnGatlinburgPermitNotices: ActiveSource = {
  ...META, mode: "positive-only", coverage: "restrictions", keepRowLinks: true,
  cadence: { kind: "daily", zone: ZONE, hours: [8, 12, 16] },
  async fetch({ now }) {
    const read = pacedSourceReader({ headers: { accept: "text/html" }, maxBytes: 2_000_000 });
    const newsroom = await read(NEWS);
    if (newsroom.notModified) throw new Error("Unexpected Gatlinburg news index 304");
    const notice = await latestGatlinburgNotice(newsroom.response, now);
    // A lift can name what stays closed, so its text is read for as long as a hold would stay in doubt.
    if (!notice || (lifts(notice.title, now) && notice.date < shiftDay(localClock(now, ZONE).date, -60))) return { rows: [] };
    const article = await read(new URL(notice.path, NEWS).href);
    if (article.notModified) throw new Error("Unexpected Gatlinburg news article 304");
    return { rows: await parseGatlinburgPermitNotice(article.response, notice, now) };
  },
};
