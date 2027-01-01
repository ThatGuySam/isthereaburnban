import type { CountyStatus } from "../../../shared/types";
import { expiredReport, parseUsDate, reportWindow } from "./dates";

const DAY_MS = 86_400_000;
/** How long a notice that nobody lifted or renewed keeps its place Unsure. A year takes in the whole next season. */
export const DOUBT_MS = 365 * DAY_MS;

const BAN_WORDS = new RegExp([
  String.raw`\b(?:burn(?:ing)?|(?:camp)?fires?) (?:bans?|restrictions?|prohibitions?|prohibited|banned|suspended)\b`,
  String.raw`\bban on\b[^.]{0,40}\b(?:burning|fires?)\b`,
  String.raw`\bno (?:open |outdoor |recreational )*(?:burning|(?:camp)?fires)\b`,
  String.raw`\b(?:burning|burn(?:ing)? permits?) (?:(?:is|are|has been|have been) )?(?:currently |now )?(?:on hold|halted|unavailable|closed)\b`,
  String.raw`\b(?:burn(?:ing)?|fires?) moratorium\b|\bmoratorium on (?:\w+ )?(?:burning|fires)\b|\bno-burn (?:order|advisory|alert)\b`,
  String.raw`\bno longer (?:allow|permit|issu)(?:s|es|ing)? (?:\w+ )?(?:burning|(?:camp)?fires|burn(?:ing)? permits)\b`,
  String.raw`\b(?:burning|(?:camp)?fires?) (?:(?:is|are|has been|have been|remains?|will be) )?(?:\w+ )?(?:prohibited|banned|disallowed|suspended|not (?:allowed|permitted))\b`,
  String.raw`\bno (?:\w+ )?burn(?:ing)? permits\b`,
  String.raw`\bburn(?:ing)? permits? (?:(?:are|is|have been|has been|will be|will) )?(?:\w+ )?(?:suspended|revoked|not (?:be(?:ing)? )?(?:issued|available))\b`,
  String.raw`^(?!.*\b(?:ordinances?|laws?|codes?|rules?|regulations?|statutes?|section|chapter)\b).*\b(?:bans|prohibits|suspends|halts) (?:all |any |open |outdoor |recreational )*(?:burning|(?:camp)?fires|burn(?:ing)? permits)\b`,
  String.raw`^do not burn[:!.]`,
].join("|"), "i");
/** "Until the ban is lifted" says the ban is on. */
const UNTIL_LIFTED = /\b(?:until|unless|till|when|once|if)\b[^.;!?]{0,60}?\b(?:lifted|rescinded|revoked|repealed|removed|cancell?ed|expired?|ended|ends)\b/gi;
const LIFT_WORDS = /\b(?:lift(?:ed|s|ing)?|rescind(?:ed|s|ing)?|repealed|removed|cancell?ed|expired|ended|(?:is|are|now) over|no longer|no (?:current |active )?(?:county-?wide )?(?:burn|fire) (?:bans?|restrictions?)|not (?:currently |presently )?(?:under|in effect)|bans? (?:status)?:? (?:none|off)|(?:bans?|restrictions?|prohibitions?) (?:is |are |has been |have been |was |were )?(?:now )?revoked)\b/i;
/** The ban is on, whatever else the sentence says about lifting one. */
const STILL_ON = /\b(?:not (?:yet )?(?:been )?(?:lifted|rescinded|removed|ended|expired|cancell?ed)|(?:reinstat|reissu|renew|re-?enact|extend)ed|new (?:burn|fire) (?:ban|restriction)|back in effect|(?<!no longer )remains? in effect|(?:burning|(?:camp)?fires?) (?:is |are )?no longer (?:allowed|permitted)|no longer (?:allow|permit|issu)(?:s|es|ing)? (?:\w+ )?(?:burning|(?:camp)?fires|burn(?:ing)? permits))\b/i;
/** A rule that always holds for some hours, distances or places, or a page about bans. It announces nothing. */
const STANDING_RULE = new RegExp([
  String.raw`\b(?:prohibited|banned|disallowed|not (?:allowed|permitted)|no (?:open |outdoor )*(?:burning|fires)(?: (?:is )?(?:allowed|permitted))?) (?:before|after|between|without|when|within \d|closer|outside (?:of )?(?:a |the )?designated|at (?:the )?(?:\w+ )?(?:landfill|convenience|transfer|collection)|on (?:sundays?|holidays|windy)|from (?:dusk|sunset|sunrise|dawn))`,
  String.raw`\b(?:bans?|restrictions?) (?:information|info|status(?! level)|faqs?|maps?|definitions?|laws?|polic(?:y|ies)|ordinances?|and permits?)\b(?!.*\b(?:in effect|active|on)\b)`,
].join("|"), "i");
/** Words of an order for now. They outweigh anything that reads like a standing rule. */
const FOR_NOW = /\b(?:until further notice|effective|immediately|due to|because of|drought|currently|now|today|issued|enacted|declared)\b/i;

const LIFTING = String.raw`(?:lift(?:ed|s|ing)?|rescind(?:ed|s|ing)?|cancell?(?:ed|s|ing)?|remov(?:ed?|es|ing)|end(?:ed|s|ing)?|expired?|repealed|revoked)`;
const MONTH = String.raw`(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*\.?`;
/** A lift that leaves some of the ban standing, ends it only for a while, or hasn't happened. Each pattern is tied to the lift itself. */
const LIFT_LIMIT = new RegExp([
  String.raw`\?$`,
  String.raw`\b(?:only|except(?:ion|ions|ing)?|excluding|partial(?:ly)?|temporar(?:y|ily)|briefly|overnight|until|in error|by mistake|consider(?:s|ed|ing)?|declin(?:e|es|ed)|refus(?:e|es|ed)|unless|if)\b`,
  String.raw`\b(?:may|might|could|should|can|cannot|can't|won't|would) (?:\w+ ){0,2}?${LIFTING}\b`,
  String.raw`\bnot (?:yet |be |been |being |going to be |currently |being )*${LIFTING}\b`,
  String.raw`\b${LIFTING}\b.{0,40}\b(?:but )?not (?:for|in|on|all|everywhere)\b`,
  String.raw`\b${LIFTING} (?:\w+ )?for (?!now\b|good\b|(?:the )?(?:entire |whole |all (?:of )?|unincorporated )*(?:city|county|town|township|village|borough)\b)`,
  String.raw`\b(?:for|in) (?:the |small |all )?(?:recreational|camp|charcoal|cook|grill|burn barrel|agricultur|farm|tonight|today|one |weekend|week\b|holiday|thanksgiving|\d)`,
  String.raw`\b${LIFTING} (?:from|between) (?:\d|noon|midnight|sun)`,
  String.raw`\b${LIFTING} with (?:[\w-]+ ){0,3}(?:restrictions|conditions|exceptions|limits)\b`,
  String.raw`\b(?:and|then|it|ban|which) (?:will )?(?:resumes?|returns?)\b`,
  String.raw`\b(?:zones?|districts?|wards?|precincts?) (?:\d|[a-d]\b)`,
  String.raw`\b(?:some|parts?|portions?|certain|northern|southern|eastern|western|north|south|east|west|neighboring|day-use) (?:of|areas?|districts?|townships?|county|counties|sections?|zones?)\b`,
  String.raw`\b(?:statewide|state(?:'s|-issued)?|state of \w+|regional|governor|dnr|forest service|division of forestry|department of natural resources)(?: has| have)? (?:lift|rescind|cancel|end|remov|(?:outdoor |open )*(?:burn|fire)|ban|restriction)`,
  String.raw`\blift(?:ed|ing)? (?:was |has been |is )?(?:rescinded|reversed|cancell?ed|postponed|delayed)\b`,
].join("|"), "i");
/** "If you have questions about the lifted ban" puts no condition on the lift. */
const QUESTIONS = /\bif you (?:have|need|would like)\b[^.;]*?,|\bif you (?:have|need|would like)\b.*$/i;
/** A lift announced for later, and when. */
const WILL_LIFT = new RegExp(String.raw`\b(?:will|to) (?:be )?${LIFTING} (?=(?:soon|tomorrow|tonight|later|next|this|at|on|as of|effective|midnight|noon|\d|(?:sun|mon|tues|wednes|thurs|fri|satur)day|${MONTH} \d))(.*)`, "i");
/** The day a lift takes effect. A date after "through" or "until" is something else. */
const LIFT_DAY = new RegExp(String.raw`\b${LIFTING}(?:,? (?:as of|effective|on|at|beginning|starting|midnight|noon|\d{1,2}(?::\d{2})? ?[ap]\.?m\.?))*,? ((?:(?:sun|mon|tues|wednes|thurs|fri|satur)day,? )?(?:${MONTH} \d{1,2}(?:,? \d{4})?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}))\b`, "i");
const ANY_DAY = new RegExp(String.raw`\b(${MONTH} \d{1,2}(?:,? \d{4})?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b`, "i");

/** A day as written. Without a year it is the one nearest to now. Null when it is no real date. */
function writtenDay(raw: string, now: Date): string | null {
  const year = now.getUTCFullYear();
  const near = [year - 1, year, year + 1].flatMap((year) => parseUsDate(raw, year) ?? [])
    .sort((a, b) => Math.abs(Date.parse(a) - now.getTime()) - Math.abs(Date.parse(b) - now.getTime()));
  return near[0] ?? null;
}
/** Today in the westernmost mainland zone, so a lift never counts before its day starts. */
const earliestToday = (now: Date) => new Date(now.getTime() - 8 * 3_600_000).toISOString().slice(0, 10);

/** True when the text gives the lift a day that hasn't come, or says "will be lifted" without a day that has passed. */
function liftsLater(text: string, now: Date): boolean {
  const today = earliestToday(now);
  const plan = WILL_LIFT.exec(text);
  if (plan) {
    const day = writtenDay(ANY_DAY.exec(plan[1])?.[1] ?? "", now);
    return !day || day >= today;
  }
  const named = LIFT_DAY.exec(text)?.[1];
  if (!named) return false;
  const day = writtenDay(named, now);
  return !day || day > today;
}
/** "The ban is not in effect" is a lift, not a refusal to lift. */
const NOT_ON = /\bnot (?:currently |presently |now )?(?:under|in (?:effect|place))\b/gi;
/** Words that keep a ban running now. "The ban that had been in effect" says it ended. */
const RUNNING = /(?<!\b(?:was|were|been|went|going|no longer|not) )\b(?:in (?:effect|place)|under (?:a|the)|prohibited|banned|not (?:allowed|permitted))\b|\b(?:remains?|still|continues?|until further notice)\b/i;

/** Something other than the whole ban that goes on, such as "the city ban continues" or "permits for brush piles remain suspended". */
const CARRIES_ON = /\b(?:bans?|restrictions?|prohibitions?) (?:still )?(?:continues?|remains?|stays?|(?:now |still )?appl(?:y|ies))\b(?! lifted)|\bremains? (?:\w+ )?(?:suspended|prohibited|banned|closed)\b/i;

/** Each sentence on its own, so a lift or a standing rule in one says nothing about the next. "4 p.m." ends no sentence. */
const sentences = (text: string) => text.replace(/\bburn-?ban/gi, "burn ban").replace(/\b([ap])\.\s?m\.(?=\s+[a-z])/gi, "$1m").split(/(?<=[.!?;])\s+/);

/**
 * True when a title or sentence announces a ban in any common wording. Readers match the wording they reviewed. Use this to notice the
 * rest and throw, so a reworded ban fails loudly and never reads as "the publisher has nothing posted".
 */
export function soundsLikeBan(text: string): boolean {
  return sentences(text).some((sentence) => BAN_WORDS.test(sentence) && (!STANDING_RULE.test(sentence) || FOR_NOW.test(sentence)) &&
    (STILL_ON.test(sentence) || !LIFT_WORDS.test(sentence.replace(UNTIL_LIFTED, ""))));
}

/**
 * True when a notice that says "lifted" also leaves part of the ban standing, ends it only for a while, puts the lift off, or speaks of
 * another agency's. Check the title and the text of every lift that isn't matched whole by `soundsLikeLift`, then withhold or throw.
 */
export function limitsLift(text: string, now: Date): boolean {
  return sentences(text).some((sentence) => {
    const plain = sentence.trim().replace(NOT_ON, "over").replace(QUESTIONS, "");
    if (liftsLater(plain, now) || CARRIES_ON.test(plain)) return true;
    if (LIFT_WORDS.test(plain) && LIFT_LIMIT.test(plain)) return true;
    return RUNNING.test(plain) && soundsLikeBan(sentence.trim());
  });
}

/**
 * True only when the whole text is one plain lift, such as "The burn ban has been lifted." Anything more, such as an exception, an area,
 * another agency or a later day, makes it false: a lift misread makes a real ban disappear. `place` is a pattern for the reader's own
 * place, the only one that may be named. When this is false, withhold or throw.
 */
export function soundsLikeLift(text: string, now: Date, place = "(?!)"): boolean {
  if (liftsLater(text, now)) return false;
  const ban = String.raw`(?:(?:${place}) )?(?:(?:outdoor|open) )*burn(?:ing)? ban`;
  const area = String.raw`(?: (?:for|in) (?:the )?(?:${place}))?`;
  const day = String.raw`(?:(?: at)? \d{1,2}(?::\d{2})? [ap]\.?m\.?)?(?: on)?(?: (?:sun|mon|tues|wednes|thurs|fri|satur)day,?)?(?: (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(?:, \d{4})?)?`;
  return new RegExp(`^(?:(?:public notice|update): )?(?:${[
    String.raw`(?:the )?${ban}${area}(?: (?:is|was|has|has been))?(?: now)? (?:lifted|rescinded|cancell?ed|ended)${area}`,
    String.raw`(?:the )?${ban}${area} (?:was|has been) (?:lifted|rescinded|cancell?ed)${day}`,
    String.raw`(?:the )?${ban}${area} (?:lifted|rescinded|cancell?ed|ended)(?: -)?(?: (?:as of|effective))? \d{1,2}[/-]\d{1,2}[/-]\d{2,4}`,
    String.raw`(?:the )?${ban}${area} ended${day}`,
    String.raw`(?:the )?${ban}${area}(?: is)? (?:over|no longer in effect)`,
    String.raw`(?:there is )?(?:currently )?no ${ban}${area} (?:in effect|at this time)`,
    String.raw`(?:the )?(?:${place}) is no longer under (?:a|the) ${ban}`,
  ].join("|")})(?: - thank you)?[.!]?$`, "i").test(text.trim());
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
