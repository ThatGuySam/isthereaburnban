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
  String.raw`\bno (?:\w+ )?burn(?:ing)? permits\b(?! (?:are |is )?(?:required|needed|necessary))`,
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
  String.raw`\b(?:prohibited|banned|disallowed|not (?:allowed|permitted)|no (?:open |outdoor )*(?:burning|fires)(?: (?:is )?(?:allowed|permitted))?) (?:before|after|between|without|when\b|within \d|closer|outside (?:of )?(?:a |the )?designated|at (?:the )?(?:\w+ )?(?:landfill|convenience|transfer|collection)|on (?:sundays?|holidays|windy)|from (?:dusk|sunset|sunrise|dawn))`,
  String.raw`\b(?:bans?|restrictions?) (?:information|info|status(?! level)|faqs?|maps?|definitions?|laws?|polic(?:y|ies)|ordinances?|and permits?)\b(?!.*\b(?:in effect|active|on)\b)`,
].join("|"), "i");
/** Words of an order for now. They outweigh anything that reads like a standing rule. */
const FOR_NOW = /\b(?:until further notice|effective|immediately|due to|because of|drought|currently|now|today|issued|enacted|declared)\b/i;

const LIFTING = String.raw`(?:lift(?:ed|s|ing)?|rescind(?:ed|s|ing)?|cancell?(?:ed|s|ing)?|remov(?:ed?|es|ing)|end(?:ed|s|ing)?|expired?|expires|repealed|revoked)`;
const MONTH = String.raw`(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*`;
const WEEKDAY = String.raw`(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*`;
const DATE = String.raw`(?:${MONTH} \d{1,2}(?:st|nd|rd|th)?\b(?:,? \d{4})?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)`;
/** The reader's whole place and nothing narrower: "the county", but not "county parks". `limitsLift` puts "readersplace" where the reader's own place stood. */
const WHOLE_PLACE = String.raw`(?:the )?(?:entire |whole |all (?:of )?|unincorporated (?:areas of )?)*(?:the )?(?:city|county|town|township|village|borough|area|park|readersplace|season|year|residents)(?=$|[.,;:!(]| (?:and|but|as|effective|after|following|due|thanks|because|on|at|by|today|now|with|is|has)\b)`;
const WET = String.raw`(?:rain(?:fall|s)?|showers|snow(?:fall)?|moisture|precipitation)`;
/**
 * A lift that leaves some of the ban standing, ends it only for a while, or hasn't happened. The words are broad on purpose: doubt costs an
 * Unsure, and a limit nobody heard costs a wrong "nothing posted". Ordinary advice goes in `HARMLESS`. Never narrow a word here for it.
 */
const LIFT_LIMIT = new RegExp([
  String.raw`\?$`,
  String.raw`\b(?:only|except(?:ion|ions|ing)?|excluding|partial(?:ly)?|temporar(?:y|ily)|briefly|overnight|until|in error|by mistake|consider(?:s|ed|ing)?|declin(?:e|es|ed)|refus(?:e|es|ed)|not|can't|cannot|may(?! \d)|might|could|should|would|unless|if|pending|soon|tomorrow|tonight|weekend|will (?:vote|decide|discuss|review|meet)|to get|(?:has|have) asked|asked the|tabled|motion|intends?|recommend(?:s|ed|ing)?|anticipates?|expected|false)\b`,
  String.raw`\bbans? on (?!(?:all |any |the |open |outdoor )*(?:burning|fires)\b)`,
  String.raw`\b(?!(?:the|our|this|your)\b)\w+ county (?:\w+ ){1,4}(?:has |have )?(?:lift|rescind|cancel|end)(?:s|ed)\b|\bbans? (?:in|for|of) (?:\w+ )?(?!(?:the|our|this|entire|whole)\b)\w+ (?:county|township|city|village)\b`,
  String.raw`\b(?:forestry(?: \w+)?|department of (?:agriculture|environment|natural resources|conservation)[\w ,]{0,50}) (?:has |have )?(?:lift|rescind|cancel|end)(?:s|ed)\b`,
  String.raw`\b(?:everywhere|anywhere|all|areas|places|burning|fires) but\b`,
  String.raw`\b${LIFTING}\b.{0,300}\b(?:prohibited|banned|forbidden|suspended|restricted|reinstated?s?|no (?:\w+ )?(?:permits|burning|fires))\b`,
  String.raw`\b${LIFTING} (?:\w+ )?for (?!now\b|good\b|${WHOLE_PLACE})`,
  String.raw`\b(?:for|in) (?:the |small |all )?(?:recreational|camp|charcoal|cook|grill|burn barrel|agricultur|farm|today|one |week\b|holiday|thanksgiving|\d)`,
  String.raw`\b${LIFTING}(?: (?:the|its|our) (?:\w+ )?bans?)? (?:from|between|within|inside|outside|along|near|during|through|thru|daily|to|other than|apart from|minus|but|provided|as long as|subject to)\b`,
  String.raw`\b${LIFTING},? (?:allowing|provided|as long as|subject to|other than|apart from|minus)\b`,
  String.raw`\b${LIFTING} (?:at|on) (?!\d|noon|midnight|${WEEKDAY}\b|${MONTH} \d)`,
  String.raw`\b${LIFTING} in (?!effect|place|${WHOLE_PLACE})`,
  String.raw`n't\b|\bnever\b|\b(?:yet to|against|reject(?:s|ed)?|den(?:y|ies|ied)|delay(?:s|ed)?|hopes?|plans?|expects?|shall)\b`,
  String.raw`\b(?:national park service|usfs|blm|bureau of land management|department of forestry)\b|\bby the (?:state|governor|dnr)\b`,
  String.raw`\b(?!(?:the|our|this|your)\b)\w+ (?:county|township|city|village) (?:has |have )?(?:lift|rescind|cancel|end)(?:s|ed)\b|\b${LIFTING} after \d`,
  String.raw`\b(?!(?:the|our|this|your|and)\b)\w+ (?:county|township|city|village)(?:['’]s)? (?:\w+ ){0,2}(?:bans?|restrictions?)\b`,
  String.raw`\b(?:replaced (?:by|with)|reduced to|downgraded)\b`,
  String.raw`\b${LIFTING} with (?:[\w-]+ ){0,3}(?:restrictions|conditions|exceptions|limits)\b`,
  String.raw`\b(?:and|then|it|ban|which|but) (?:will )?(?:resumes?|returns?)\b`,
  String.raw`\b(?:zones?|districts?|wards?|precincts?) (?:\d|[a-d]\b)`,
  String.raw`\b(?:some|parts?|portions?|certain|northern|southern|eastern|western|north|south|east|west|neighboring|day-use) (?:of|areas?|districts?|townships?|county|counties|sections?|zones?)\b`,
  String.raw`\b(?:statewide|state(?:'s|-issued)?|state of \w+|regional|governor(?: \w+)?|dnr|forest service|division of forestry|department of natural resources)(?: has| have)? (?:lift|rescind|cancel|end|remov|(?:outdoor |open )*(?:burn|fire)|ban|restriction)`,
  String.raw`\blift(?:ed|ing)? (?:of .{0,50}?)?(?:was |has been |is )?(?:rescinded|reversed|cancell?ed|postponed|delayed)\b`,
].join("|"), "i");
/** Whole phrases that often come with a full lift and limit nothing. */
const HARMLESS = new RegExp([
  String.raw`\bif you (?:have|need|would like) (?:any |more |further )?(?:questions?|concerns?|information|details)\b(?:(?!\b(?:still|banned|prohibited)\b)[^.;,])*`,
  String.raw`,? (?:but|and|however,?) (?:we ask that )?(?:all )?(?:residents|everyone|people|citizens) (?:should|are (?:asked|urged|encouraged|reminded) to) (?:still |please |always |continue to )*(?:use|using|exercise|practice) (?:extreme )?(?:caution|care)(?: when burning)?(?=[.!;]?$)`,
  String.raw`,? and (?:burn(?:ing)? )?permits (?:may|can) (?:now )?(?:again )?be (?:obtained|issued)(?: again)?(?: at(?: (?!for\b|only\b|next\b|tomorrow\b|noon\b|${WEEKDAY}\b)\w+)+)?(?=[.!;]?$)`,
  String.raw`,? and residents may (?:now |once )?(?:again burn|burn again|resume burning)(?: with a permit)?(?=[.!;]?$)`,
  String.raw`\b(?:due to|thanks to|after|following|because of|with) (?!(?:the )?(?:next|more|enough|any)\b)(?:[\w'-]+ ){0,4}?${WET}(?: (?:this|last|over the) (?:week|weekend))?(?: (?:on|of|from) ${DATE})?`,
  String.raw`,? and (?:all )?(?:normal|regular|usual) (?:burn(?:ing)? )?(?:permit )?rules (?:are (?:back |again )?in effect|apply)(?: again)?(?=[.!;]?$)`,
  String.raw`,? and (?:leaf|brush|yard waste) (?:pickup|collection)[^.;,]*`,
  String.raw`\btemporary (?=(?:\w+ ){0,2}(?:bans?|restrictions?|orders?)\b)`,
  String.raw`\bfor all (?:types of |outdoor |open )*(?:burning|fires)(?:,? including(?:,? (?!(?:but|not|except|only|other|without|if|when|until|in|on|at|for)\b)[\w-]+)+)?(?=[.!;]?$)`,
  String.raw`\bpermits (?:are|will be) (?:available|valid|required|issued) (?:through|until) ${DATE}`,
].join("|"), "gi");
/** A lift that is announced, and the words that say when. */
const WILL_LIFT = new RegExp(String.raw`\b(?:will|to) (?:\w+ )?(?:be )?(?:\w+ )?${LIFTING}\b(.*)`, "i");
const WHEN = String.raw`(?:,? (?:as of|effective|on|at|by|beginning|starting|midnight|noon|this|${WEEKDAY}|\d{1,2}(?::\d{2})? ?[ap]\.?m\.?))*`;
const PLANNED = new RegExp(String.raw`^(?: the (?:\w+ ){0,3}ban)?${WHEN},? (${DATE})`, "i");
const LATER = new RegExp(String.raw`[, ](?:following|pending|soon|today|tomorrow|tonight|when|once|after|later|next|this|at|on|as of|by|in|effective|midnight|noon|\d|${WEEKDAY}\b|${MONTH} \d)`, "i");
/** A lift given for a bare weekday could be last week's or next week's. */
const BARE_DAY = new RegExp(String.raw`\b(?:effective|as of|starting|beginning|by|ends|expires|lifts|(?:is|being) lifted)(?: (?:on|at))?(?: \d{1,2}(?::\d{2})? ?[ap]\.?m\.?)?(?: on)?(?: the)? (?:this |first |second |third |last )?(?:coming )?(?:tomorrow|next|${WEEKDAY}\b(?!,? ${DATE}))`, "i");
const BEGAN = new RegExp(String.raw`\b(?:since|issued|began|begun|started|enacted|imposed|declared|reinstated)(?: on)? ${DATE}`, "gi");
const ANY_DATE = new RegExp(String.raw`\b${DATE}`, "gi");
/** The sentence is about a ban, not about permits, a season or leaf collection that ends. */
const ABOUT_BAN = /\b(?:bans?|restrictions?|prohibitions?|moratorium|orders?|suspensions?|holds?|closures?|it)\b/i;

/**
 * A day as written. Without a year it is the one that fits the notice's own date, from 90 days before it to 275 after, or the last one when the
 * text says "was". On a page with no dates it is the nearest one. Null when it is no real date.
 */
function writtenDay(raw: string, now: Date, posted?: string, past = false): string | null {
  const text = raw.replace(/(\d)(?:st|nd|rd|th)\b/i, "$1");
  const base = posted ? Date.parse(posted) : now.getTime();
  const last = base + (past ? 1 : posted ? 275 : 182) * DAY_MS;
  const year = new Date(base).getUTCFullYear();
  return [year + 1, year, year - 1].flatMap((year) => parseUsDate(text, year) ?? []).find((day) => Date.parse(day) <= last) ?? parseUsDate(text, year);
}
/** Today in the westernmost mainland zone, so a lift never counts before its day starts. */
const earliestToday = (now: Date) => new Date(now.getTime() - 8 * 3_600_000).toISOString().slice(0, 10);

/** True when a sentence about a ban names any day that hasn't come, or says "will be lifted" without a day that has passed. */
function liftsLater(text: string, now: Date, posted?: string): boolean {
  if (!ABOUT_BAN.test(text) || !new RegExp(String.raw`\b(?:${LIFTING}|no longer|over)\b`, "i").test(text)) return false;
  // The day a ban began says nothing about its end.
  text = text.replace(BEGAN, "");
  const today = earliestToday(now);
  const plan = WILL_LIFT.exec(text)?.[1];
  if (plan && LATER.test(plan)) {
    const day = writtenDay(PLANNED.exec(plan)?.[1] ?? "", now, posted);
    if (!day || day >= today) return true;
    // On a page with no dates, "will be lifted June 1" read in November is as likely next June.
    if (!posted && !/\d{4}|\/\d{2}$/.test(PLANNED.exec(plan)?.[1] ?? "") && Date.parse(day) < now.getTime() - 90 * DAY_MS) return true;
  }
  const past = /\b(?:was|were) (?:\w+ )?(?:lifted|rescinded|cancell?ed|removed)\b/i.test(text);
  return BARE_DAY.test(text) || (text.match(ANY_DATE) ?? []).some((date) => {
    const day = writtenDay(date, now, posted, past);
    return day !== null && day > today;
  });
}

const RAIN = String.raw`(?:(?:after|following|due to|thanks to|because of) (?:(?:the|recent|heavy|overnight|weekend|significant|soaking|widespread|steady|welcome|much-needed) )*${WET})`;
const PLAIN_ENDING = new RegExp(String.raw`^(?:,? ${RAIN}|,? effective immediately|,? today|[;,] (?:burn )?permits (?:now )?available(?: online| again)?|[;,] urges caution|,?(?: (?:as of|effective|on))?(?: ${WEEKDAY},?)? ${DATE})?[.!]?$`, "i");
/** True when nothing but a reason, plain advice or a day that has come follows "lifts burn ban" in a headline. Only these endings are safe. */
export function plainLiftEnding(rest: string, now: Date, posted?: string): boolean {
  const text = tidy(rest);
  return PLAIN_ENDING.test(text) && !liftsLater(`ban lifted${text}`, now, posted);
}

/** "The ban is not in effect" is a lift, not a refusal to lift. */
const NOT_ON = /\bnot (?:currently |presently |now )?(?:under|in (?:effect|place))\b/gi;
/** Words that keep a ban running now. "The ban that had been in effect" says it ended. */
const RUNNING = /(?<!\b(?:was|were|been|went|going|no longer|not) )\b(?:in (?:effect|place)|under (?:a|the)|prohibited|banned|not (?:allowed|permitted))\b|\b(?:remains?|still|continues?|until further notice)\b/i;

/** Something other than the whole ban that goes on, such as "the city ban continues", "we are now in Stage 1" or "residents may not burn brush". */
const CARRIES_ON = /\b(?:bans?|prohibitions?|(?<!\b(?:normal|usual|regular|standard|seasonal) (?:\w+ )?)restrictions?) (?:still )?(?:continues?|remains?|stays?|(?:now |still )?appl(?:y|ies))\b(?! lifted)|\bremains? (?:\w+ )?(?:suspended|prohibited|banned|closed)\b|(?<!\bno (?:\w+ ){0,2})\b(?:restrictions?|limits) (?:are|is) (?:now |still )?in effect\b|\bstill (?:banned|prohibited)\b|\bmust wait\b|\b(?:restrictions?|bans?|limits) on [\w ]{1,40} remain\b|\b(?:now )?(?:in|under|to) (?:stage|level) \d\b|\b(?:may|can|must|do) not burn\b(?! (?:trash|garbage|plastics?|tires|treated wood|household|on windy days))|\bpermits (?:will|are) not\b(?! (?:be )?(?:required|needed|necessary))|\b(?:level|stage) \d (?:is|are)\b|\bbans? (?:is|are) still\b|\b(?:does|do) not (?:include|apply)\b|\b(?:new|another) (?:\w+ )?bans?\b(?! (?:may|might|could)\b.*\bif\b)|\bno (?:\w+ )?permits will\b|\bstill under\b/i;

/** Words that close something now, whatever the noun. "May not be left unattended" and "permits that were suspended" close nothing. */
const CLOSED = String.raw`(?:prohibited|banned|forbidden|illegal|restricted|suspended(?! (?:during|under|by)\b)|off[- ]limits|on hold|not (?:\w+ )?(?:allowed|permitted|issued|issuing|recommended))`;
const CLOSES = new RegExp([
  String.raw`(?<!\b(?:was|were|had been|no longer) )(?<!\bthat (?:(?:is|are) )?)\b${CLOSED}\b`,
  String.raw`\b(?:may|can|must|should) not be (?:burned|burnt|lit)\b|\bhold off\b|\bwait to burn|\bpostponed\b|\bno-burn\b|\b(?:don't|not to|refrain from) (?:\w+ )?burn`,
  String.raw`\bonly (?:small |enclosed )?(?:camp|recreational|cook|fire pit|charcoal|grill)|\bthe only (?:\w+ )?(?:burning|fires)\b|\blimited to\b|\ball other (?:\w+ )?(?:burning|fires)\b`,
  String.raw`\bno (?:\w+ ){0,2}(?:burning|(?:camp)?fires|permits)\b(?! (?:bans?|restrictions?|prohibitions?|orders?|were|(?:(?:is|are) )?(?:required|needed|necessary))\b)`,
  String.raw`\b(?:burning|season|permits?) (?:is |are |remains? |stays? )?closed\b|\bseason (?:opens?|starts?|begins?|will|doesn't|does not|hasn't|has not)\b`,
].join("|"), "i");
const BURNING = /\b(?:burn(?:ing|s|ed)?|(?:camp|bon)?fires?|permits?)\b/i;
/** Things nobody may burn or do even without a ban. Naming yard waste too makes the sentence a limit again. */
const NEVER_ALLOWED = /\b(?:trash|garbage|refuse|rubbish|plastics?|tires|treated (?:wood|lumber)|household|unattended|windy days|construction|hazardous)\b(?!.*\b(?:brush|leaves|yard|debris|campfires?)\b)(?<!\b(?:brush|leaves|yard|debris|campfires?)\b.*)/i;
/** The ban came back. "It may be reinstated if dry conditions return" is a warning that often ends a real lift. */
const BACK = /\b(?:has|have|was|been) re-?(?:issu|instat|establish|impos|enact)ed (?:the|its|our|a) (?:\w+ )?bans?\b|\b(?:bans?|restrictions?|it)\b(?:(?!\brules\b).)*\b(?:back (?:on|in|into)|on again|again (?:active|in (?:effect|place|force))|re-?(?:issu|instat|establish|impos|enact|activat)ed)\b(?!.*\b(?:is|has been|have been) (?:now )?(?:lifted|rescinded)\b)/i;
const WARNING = /\b(?:may|might|could|can|would|should)\b (?:\w+ ){0,3}(?:back|again|re-?\w+ed)\b|\bwill be\b.*\bif\b/i;
/** Words that close burning for now, so nothing in the sentence makes it a standing rule. */
const UNTIL_THEN = new RegExp(`${FOR_NOW.source}|\\b(?:until|this (?:time|week|weekend)|through)\\b`, "i");
const EASED = /\b(?:bans?|restrictions?) (?:(?:has|have|is|are|was|were) )?(?:now )?(?:been |being )?(?:eased|relaxed|loosened|modified|reduced|downgraded|scaled back)\b/i;
/**
 * A sentence beside the lift that closes some burning now, brings the ban back or only eases it. One rule: anything about burning that is
 * closed counts, unless it is a rule that always holds.
 */
const keepsSomeClosed = (text: string) => EASED.test(text) || (BACK.test(text) && !WARNING.test(text)) ||
  (BURNING.test(text) && CLOSES.test(text) && (UNTIL_THEN.test(text) || !(NEVER_ALLOWED.test(text) || STANDING_RULE.test(text) || /\bwithout (?:an? )?(?:\w+ )?permit\b/i.test(text))));
/** "Permits will be issued beginning Monday" and "burning may resume November 14" say that burning is closed until then. */
const RESUMES_ON = new RegExp(String.raw`\b(?:will|may|can) (?:\w+ )?(?:be (?:\w+ )?(?:issued|allowed|permitted|available|obtained)|begin|resume|start)\b.*\b(?:next|tomorrow|${WEEKDAY}\b(?! (?:through|thru|to|-)|,? ${DATE}))`, "i");
function opensLater(text: string, now: Date, posted?: string): boolean {
  if (!BURNING.test(text) || !/\b(?:will|may|can)\b.*\b(?:issued|allowed|permitted|available|obtained|begin|resume|start)\b/i.test(text) || /\b(?:through|until) /i.test(text)) return false;
  return RESUMES_ON.test(text) || (text.match(ANY_DATE) ?? []).some((date) => (writtenDay(date, now, posted) ?? "") > earliestToday(now));
}

/** Spells "burn-ban" one way, turns "the 30th of November" into "November 30", and drops the period of "Dec." and "Mon.", which ends no sentence. */
const DAY_FIRST = new RegExp(String.raw`(?<!\b${MONTH} )\b(?:the )?(\d{1,2})(?:st|nd|rd|th)? (?:of )?(?!may\b(?! \d{4}))(${MONTH})\b(?! \d{1,2}\b)`, "gi");
const tidy = (text: string) => text.replace(DAY_FIRST, "$2 $1").replace(/\bburn-?ban/gi, "burn ban").replace(/\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\.(?=,? )/gi, "$1");

/** Each sentence on its own, so a lift or a standing rule in one says nothing about the next. "4 p.m." ends no sentence. */
const sentences = (text: string) => tidy(text).replace(/\b([ap])\.\s?m\.(?=\s+[a-z])/gi, "$1m").split(/(?<=[.!?;])\s+/);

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
 * another agency's. Check the title and the text of every lift that isn't matched whole by `soundsLikeLift`, then withhold or throw. `place`
 * is a pattern for the reader's own place, so "lifted for Solon Township" is a full lift there and nowhere else. Pass the
 * notice's date as `posted` when it has one, because most lifts name a day without a year.
 */
export function limitsLift(text: string, now: Date, place = "(?!)", posted?: string): boolean {
  const own = new RegExp(String.raw`\b(?:${place})`, "gi");
  // A county's lift says nothing about a town's own ban.
  const town = place !== "(?!)" && !/count(?:y|ies)/i.test(place);
  return sentences(text).some((sentence) => {
    const whole = sentence.trim().replace(own, "readersplace").replace(NOT_ON, "over");
    const plain = whole.replace(HARMLESS, "");
    // "Will be lifted after Friday's rain" keeps its rain.
    if (liftsLater(WILL_LIFT.test(whole) ? whole : plain, now, posted) || opensLater(plain, now, posted) || CARRIES_ON.test(plain)) return true;
    if (town && LIFT_WORDS.test(plain) && /\bcount(?:y|ies)\b/i.test(plain)) return true;
    if (LIFT_WORDS.test(plain) && LIFT_LIMIT.test(plain)) return true;
    return keepsSomeClosed(plain) || (RUNNING.test(plain) && soundsLikeBan(plain));
  });
}

/**
 * True only when the whole text is one plain lift, such as "The burn ban has been lifted." Anything more, such as an exception, an area,
 * another agency or a later day, makes it false: a lift misread makes a real ban disappear. `place` is a pattern for the reader's own
 * place, the only one that may be named. When this is false, withhold or throw.
 */
export function soundsLikeLift(text: string, now: Date, place = "(?!)", posted?: string): boolean {
  if (liftsLater(tidy(text), now, posted)) return false;
  const ban = String.raw`(?:(?:${place}) )?(?:(?:outdoor|open) )*burn(?:ing)? ban`;
  const area = String.raw`(?: (?:for|in) (?:the )?(?:${place}))?`;
  const day = String.raw`(?:(?: at)? \d{1,2}(?::\d{2})? [ap]\.?m\.?)?(?: on)?(?: (?:sun|mon|tues|wednes|thurs|fri|satur)day,?)?(?: (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(?:, \d{4})?)?`;
  const by = "(?: by the fire (?:chief|department|marshal))?";
  const why = `(?: ${RAIN}|,? effective immediately|,? (?:effective|as of)(?: today|${day}))?`;
  return new RegExp(`^(?:(?:public notice|update): )?(?:${[
    String.raw`(?:the )?${ban}${area}(?: (?:is|was|has|has been))?(?: now)? (?:lifted|rescinded|cancell?ed|ended)${area}`,
    String.raw`(?:the )?${ban}${area} (?:was|has been) (?:lifted|rescinded|cancell?ed)${day}`,
    String.raw`(?:the )?${ban}${area} (?:lifted|rescinded|cancell?ed|ended)(?: -)?(?: (?:as of|effective))? \d{1,2}[/-]\d{1,2}[/-]\d{2,4}`,
    String.raw`(?:the )?${ban}${area} ended${day}`,
    String.raw`(?:the )?${ban}${area}(?: is)? (?:over|no longer in effect)`,
    String.raw`(?:there is )?(?:currently )?no ${ban}${area} (?:in effect|at this time)`,
    String.raw`(?:the )?(?:${place}) is no longer under (?:a|the) ${ban}`,
    String.raw`(?:${RAIN}, )?(?:the )?${ban}${area} (?:is|was|has been) (?:lifted|rescinded|cancell?ed)${by}${why}`,
    String.raw`(?:${RAIN}, )?the (?:fire (?:chief|department|marshal)|${place}) has (?:lifted|rescinded|cancell?ed) (?:the|its) ${ban}${area}${why}`,
  ].join("|")})(?: - thank you)?[.!]?$`, "i").test(text.trim());
}

/** Any sentence about a burn ban or hold, whether it starts, goes on or ends. */
export const BURN_NOTICE = /\bburn(?:ing)? (?:permits? )?(?:bans?|suspensions?|restrictions?|orders?|moratorium)\b|\bfire (?:bans?|restrictions?)\b|\b(?:ban|suspension|moratorium) (?:on|of) (?:\w+ ){0,3}(?:burn(?:ing)?|(?:camp|bon)?fires|burn(?:ing)? permits)\b/i;
/** Courtesies that say nothing about what may burn. */
const COURTESY = /^(?:thank you(?: (?:for your (?:patience|cooperation|understanding)|to everyone who followed it)(?: and (?:patience|cooperation|understanding))?)?|(?:please )?(?:stay safe|be (?:safe|careful)|burn (?:safely|responsibly)|use caution(?: when burning)?)|(?:burn(?:ing)? )?permits are (?:now |once )?(?:again )?available(?: again| online)?|(?:burn(?:ing)? )?permits are still required|(?:open |outdoor )?burning is (?:now |once )?(?:again )?(?:allowed|permitted)|have a (?:safe|great|good) (?:and happy )?(?:day|week|weekend)|(?:for more information|if you have (?:any )?questions|should you have any questions), (?:please )?(?:call|contact) [\w -]{1,60})[.!]*$/i;
/**
 * True when every sentence is a whole plain lift or a known courtesy, with at least one lift. For a publisher whose title or text
 * doesn't prove the lift by itself. It lists what is safe, so wording nobody thought of stays in doubt.
 */
export function liftsInText(text: string, now: Date, place?: string, posted?: string): boolean {
  const said = sentences(text.trim());
  const lifts = said.filter((sentence) => soundsLikeLift(sentence, now, place, posted));
  return lifts.length > 0 && said.every((sentence) => lifts.includes(sentence) || COURTESY.test(sentence));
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
