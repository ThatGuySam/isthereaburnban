import type { CountyStatus } from "../../../shared/types";
import { expiredReport, reportWindow } from "./dates";

const DAY_MS = 86_400_000;
/** How long a notice that nobody lifted or renewed keeps its place Unsure. A year takes in the whole next season. */
export const DOUBT_MS = 365 * DAY_MS;

const BAN_WORDS = new RegExp([
  String.raw`\b(?:burn(?:ing)?|(?:camp)?fires?) (?:bans?|restrictions?|prohibitions?|prohibited|banned|suspended)\b`,
  String.raw`\bban on\b[^.]{0,40}\b(?:burning|fires?)\b`,
  String.raw`\bno (?:open |outdoor )*(?:burning|fires)\b`,
  String.raw`\b(?:burning|fires?) (?:is|are|has been|have been|remains?|will be) (?:\w+ )?(?:prohibited|banned|disallowed|suspended|not (?:allowed|permitted))\b`,
  String.raw`\bno (?:\w+ )?burn(?:ing)? permits\b`,
  String.raw`\bburn(?:ing)? permits? (?:are|is|have been|has been|will be|will) (?:\w+ )?(?:suspended|revoked|not (?:be(?:ing)? )?(?:issued|available))\b`,
].join("|"), "i");
/** "Until the ban is lifted" says the ban is on. */
const UNTIL_LIFTED = /\b(?:until|unless|till|when|once|if)\b[^.;!?]{0,60}?\b(?:lifted|rescinded|revoked|repealed|removed|cancell?ed|expired?|ended|ends)\b/gi;
const LIFT_WORDS = /\b(?:lift(?:ed|s|ing)?|rescind(?:ed|s|ing)?|repealed|removed|cancell?ed|expired|ended|(?:is|are|now) over|no longer|no (?:current |active )?(?:county-?wide )?(?:burn|fire) (?:bans?|restrictions?)|not (?:currently |presently )?(?:under|in effect)|bans? (?:status)?:? (?:none|off)|(?:bans?|restrictions?|prohibitions?) (?:is |are |has been |have been |was |were )?(?:now )?revoked)\b/i;
/** A rule that always holds for some hours, distances, places or fires, or a page about bans. It announces nothing. */
const STANDING_RULE = new RegExp([
  String.raw`\b(?:prohibited|banned|disallowed|not (?:allowed|permitted)|no (?:open |outdoor )*(?:burning|fires)(?: (?:is )?(?:allowed|permitted))?) (?:before|after|between|within|without|when|outside|inside|closer|at (?:the|any|all)|on (?:sundays?|holidays|windy)|from (?:dusk|sunset|sunrise|dawn))\b`,
  String.raw`\b(?:bans?|restrictions?) (?:information|info|status(?! level)|faqs?|maps?|definitions?|laws?|polic(?:y|ies)|ordinances?|and permits?)\b(?!.*\b(?:in effect|active|on)\b)`,
].join("|"), "i");

/** Each sentence on its own, so a lift or a standing rule in one says nothing about the next. "4 p.m." ends no sentence. */
const sentences = (text: string) => text.replace(/\b([ap])\.\s?m\.(?=\s+[a-z])/gi, "$1m").split(/(?<=[.!?;])\s+/);

/**
 * True when a title or sentence announces a ban in any common wording. Readers match the wording they reviewed. Use this to notice the
 * rest and throw, so a reworded ban fails loudly and never reads as "the publisher has nothing posted".
 */
export function soundsLikeBan(text: string): boolean {
  return sentences(text).some((sentence) => BAN_WORDS.test(sentence) && !STANDING_RULE.test(sentence) && !LIFT_WORDS.test(sentence.replace(UNTIL_LIFTED, "")));
}

const BAN = String.raw`(?:(?:outdoor|open|county-?wide|city-?wide|county|city|regional)[ -])*(?:burn(?:ing)?|fire) (?:bans?|restrictions?)`;
const LIFTED = new RegExp([
  String.raw`\b${BAN}(?: (?:for|in|on) [^.,;]{1,50}?)?(?: (?:is|are|was|were|has|have))?(?: now)?(?: been)?(?: (?:officially|now))* (?:lifted|rescinded|removed|cancell?ed|ended|over\b|no longer in effect)`,
  String.raw`\b(?:lifts?|lifted|rescinds?|rescinded|removes|removed|cancels|cancell?ed|ends|ended) (?:the |its |a )?(?:\w+ )?${BAN}\b`,
  String.raw`\bno longer under (?:a|the) ${BAN}\b`,
  String.raw`\bno ${BAN} (?:in effect|at this time|currently)\b`,
  String.raw`\bno ${BAN} in [^.,;]{1,40} (?:at this time|currently|right now)`,
].join("|"), "i");
/** Words that leave part of a ban standing, put its end in the future or take the lift back. */
const NOT_YET = /\b(?:not|partial(?:ly)?|except|remains?|remaining|again|reinstated?|will be|to be|effective|beginning|starting|tomorrow|some|portions?|parts?)\b/i;

/**
 * True when a title or sentence says plainly that a ban is over, in any common wording. A reader may then treat the notice as the lift.
 * A partial, future or conditional lift is not one, and neither is a text that also announces a ban.
 */
export function soundsLikeLift(text: string): boolean {
  return !soundsLikeBan(text) && sentences(text).some((sentence) => {
    const plain = sentence.replace(UNTIL_LIFTED, "");
    return LIFTED.test(plain) && !NOT_YET.test(plain);
  });
}

type Place = Pick<CountyStatus, "fips" | "county" | "state" | "scope" | "scopeNote" | "sourceId" | "sourceName" | "sourceUrl" | "officialUrl"> &
  Partial<CountyStatus>;

/**
 * What a reader publishes for a place whose notice it can't read, can't date, or can't tell is still running. The place shows Unsure.
 * Leaving the row out says the publisher has nothing there, and a county's "no burn ban" then answers for it. Never return `[]` for doubt:
 * publish this when the place is known, and throw when it isn't. Pass the row the reader would have published, so the scope stays the same.
 */
export function withheld(row: Place, now: Date, note = "The publisher has a burning notice here that we can't confirm. Check the official page before burning."): CountyStatus {
  const { fips, county, state, scope, scopeNote, sourceId, sourceName, sourceUrl, officialUrl } = row;
  return {
    fips, county, state, scope, scopeNote, sourceId, sourceName, sourceUrl, officialUrl,
    status: "unknown", withheld: true, label: "Burning notice unconfirmed", note,
    since: null, expires: null, sourceUpdated: row.sourceUpdated ?? null, checked: now.toISOString(),
  };
}

/**
 * Rows for a notice with no end date of its own. It counts for `maxAgeMs` after the publisher's date. From then on it is withheld, because
 * age is no lift. The second row is published from the start, so the change needs no new read. Pass a shorter `doubtMs` only for a publisher
 * known to leave old bans up without a lift.
 */
export function untilDoubtful(row: CountyStatus, posted: string | null, now: Date, maxAgeMs: number, doubtMs = DOUBT_MS): CountyStatus[] {
  const doubt = reportWindow(posted, now, doubtMs);
  if (!doubt) {
    const old = posted && Date.parse(posted) <= now.getTime();
    if (old) return [];
    throw expiredReport(posted, now, doubtMs, `${row.sourceId}: future or undated burning notice`);
  }
  const current = reportWindow(posted, now, maxAgeMs);
  const later = { ...withheld({ ...row, sourceUpdated: posted }, now), validUntil: doubt.validUntil };
  return current ? [{ ...row, ...current }, { ...later, validFrom: current.validUntil }] : [later];
}
