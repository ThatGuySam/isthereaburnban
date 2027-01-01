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
const WEEKDAY = String.raw`(?:sun|mon|tues?|wed|wednes|thu|thurs?|fri|sat|satur)(?:days?)?\b`;
const DATE = String.raw`(?:${MONTH} \d{1,2}(?:st|nd|rd|th)?\b(?:,? \d{4})?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)`;
const WET = String.raw`(?:rain(?:fall|s)?|showers|snow(?:fall)?|moisture|precipitation)`;
/** A lift that is announced, and the words that say when. */
const WILL_LIFT = new RegExp(String.raw`\b(?:will|to) (?:\w+ )?(?:be )?(?:\w+ )?${LIFTING}\b(.*)`, "i");
const WHEN = String.raw`(?:,? (?:as of|effective|on|at|by|beginning|starting|midnight|noon|this|${WEEKDAY}|\d{1,2}(?::\d{2})? ?[ap]\.?m\.?))*`;
const PLANNED = new RegExp(String.raw`^(?: the (?:\w+ ){0,3}ban)?${WHEN},? (${DATE})`, "i");
const LATER = new RegExp(String.raw`[, ](?:following|pending|soon|today|tomorrow|tonight|when|once|after|later|next|this|at|on|as of|by|in|effective|midnight|noon|\d|${WEEKDAY}\b|${MONTH} \d)`, "i");
/** A lift given for a bare weekday could be last week's or next week's. */
const BARE_DAY = new RegExp(String.raw`\b(?:effective|as of|starting|beginning|by|ends|expires|lifts|(?:is|being) lifted)(?: (?:on|at))?(?: \d{1,2}(?::\d{2})? ?[ap]\.?m\.?)?(?: on)?(?: the)? (?:this |first |second |third |last )?(?:coming )?(?:tomorrow|next|${WEEKDAY}\b(?!,? ${DATE}))`, "i");
const BEGAN = new RegExp(String.raw`\b(?:since|issued|began|begun|started|enacted|imposed|declared|reinstated)(?: on)? ${DATE}`, "gi");
const ANY_DATE = new RegExp(String.raw`\b${DATE}`, "gi");
const ANY_DATE_AT = new RegExp(ANY_DATE.source, "i");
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
const BAN_NOUN = String.raw`(?:bans?|restrictions?|prohibitions?|moratorium|suspensions?|orders?)`;
const LIFTED = /\b(?:lift(?:ed|s|ing)?|rescind(?:ed|s|ing)?|cancell?ed|ended|expired|repealed|revoked|removed|terminated)\b/i;
const BAN = new RegExp(String.raw`\b${BAN_NOUN}\b`, "i");
const TIME = String.raw`(?:\d{1,2}(?::\d{2})? ?(?:[ap]\.?m\b\.?|o'clock)|noon|midnight)`;
const KIND = String.raw`(?:camp ?fires?|bon ?fires?|recreational|fire ?pits?|burn(?:ing)?|barrels?|brush|piles?|debris|lea(?:f|ves)|yard|waste|fields?|agricultural|ceremonial|cooking|grills?|open|outdoor|residential|small|fires?)`;
const KINDS = String.raw`${KIND}(?:(?:,? and|,? or|,)? ${KIND})*`;
const THING = String.raw`(?:[a-z]+ ){0,2}(?:structures?|buildings?|homes?|houses?|property lines?|woods|wooded areas?|trees|fences?|combustibles?|vegetation|dwellings?|roads?|lines?)`;

/**
 * Phrases that are safe as a whole though some word in them isn't: when the lift came, why, how to reach the office, and rules that hold
 * with or without a ban. Each is taken out before the words that are left are checked. Add one only for a sentence seen in a real lift.
 */
const SAFE_PHRASES = [
  // How to reach the office. An address can hold any word.
  String.raw`https?:\/\/\S+|\bwww\.\S+|\S+@\S+|\b[\w-]+\.(?:com|org|gov|net|us)\b\S*`,
  String.raw`(?:\(?\b\d{3}\)?[-. ]?)?\b\d{3}[-.]\d{4}\b(?:,? (?:ext\.?|extension|option) \d+)?|\b9-?1-?1\b`,
  // When it came. `liftsLater` has already refused a day that is still ahead.
  String.raw`(?:,? (?:effective|as of|at|on|since|beginning|starting|from))*(?: (?:the (?:morning|afternoon|evening) of|${TIME}(?: on)?))*,? (?:${WEEKDAY},? )?(?:the )?\b${DATE}(?:,? (?:at |as of )?${TIME})?`,
  String.raw`\b(?:at|as of|effective(?: at)?) ${TIME}(?:,? (?:today|this morning|(?:on )?${WEEKDAY}))?(?! (?:to|until|daily|only)\b)`,
  String.raw`(?<=\b(?:effective|as of|lifted|lifts?|rescinded|ended|cancell?ed|removed|gone|dropped|off|voted|decided|ban|early|and),?) (?:today|yesterday|now|(?:earlier |late |early |on )*(?:this (?:morning|afternoon|evening|week|writing)|(?:last|yesterday|${WEEKDAY})(?: (?:morning|afternoon|evening|night))?)|at (?:its|our|a|the|their) (?:(?:${WEEKDAY}|special|regular|board|last|recent|night) )*meeting(?: (?:today|${WEEKDAY}|(?:last|${WEEKDAY}) night))?)\b(?! only)`,
  String.raw`(?:^|(?<=\b(?:lifted|rescinded|ended|removed)\b.*\b(?:ban|restrictions|readersplace)\b),?(?: on)? )(?:today|yesterday|this (?:morning|afternoon|evening)|(?:${WEEKDAY})(?: (?:morning|afternoon|evening|night))?)(?=[.,!]?(?: |$))(?! (?:only|through|until|to|and)\b)`,
  String.raw`(?<=\bburning )today(?=[.!]?$)|\bas of \d{1,2} this morning\b`,
  // When the ban began: "the ban issued on June 15 has been lifted".
  String.raw`(?<=\bban),?(?: (?:that|which))?(?: (?:was|had been|has been|went))? (?:first |originally |previously )?(?:(?:re)?(?:issued|imposed|enacted|declared|implemented|instituted|announced|ordered|instated)|put in(?:to)? (?:place|effect)|placed|in (?:place|effect)|into effect|began|started|set to run until)(?: (?:since|for|on|in|by|back|earlier|last|this|the|our|fire|chief|sheriff|board|past|several|few|two|three|four|five|six|months?|weeks?|weekend|labor day|memorial day|independence day|due|to|because|of|drought|dry|conditions|readersplace|${WEEKDAY}|${DATE}|${MONTH}))*,?(?= (?:has|have|is|was) |[.!]?$)`,
  String.raw`(?<=\bban )issued last week(?=[.]?$)`,
  String.raw`(?<=\b(?:ban|order)) (?:that (?:was )?)?(?:prohibit(?:ed|ing)|banning) (?:all |any |open |outdoor )*burning(?= (?:has|is|was)\b|[.]?$)`,
  String.raw`\b(?:for|in|throughout|covering) (?:the |all )*(?:un)?incorporated(?: and (?:un)?incorporated)? areas(?: of(?: the)?)?(?= readersplace| county|[.]?$)|\bcovering(?= readersplace)`,
  String.raw`\bin all precincts\b|\bon (?:all )?(?:public and private|private and public) (?:land|property)\b|\bper (?:the )?(?=(?:fire |county )?(?:chief|judge|sheriff|marshal)\b)|\bwithin (?:the )?(?=(?:town of |city of )?readersplace\b)`,
  String.raw`\b(?:with|there are|and) no (?:exceptions|exclusions|plans to bring it back)\b|, no exceptions\b`,
  // Why.
  String.raw`\b(?:over|during|in|for|from) (?:the )?(?:last|past|previous)(?: (?:few|several|couple|couple of|two|three|24|48))? (?:hours|days?|weeks?|weekend|month)\b`,
  String.raw`\b(?:weekend|weekend's|thanksgiving|overnight|last night's|yesterday's|today's|this week's|this morning's|${WEEKDAY}(?:'s)?) (?=(?:[a-z]+ ){0,2}${WET}\b)`,
  String.raw`(?<=\b${WET})(?: (?:we|that|the area|our area|has|have|had|was|been|received|got|fell))* (?:(?:over|on|this|last|the|during|from|and|through|late|early|past|few|several|couple|of|two|three|days|hours|another inch) |(?:${DATE}|${WEEKDAY}|weekend|week|night|morning|afternoon|evening)\b,? ?)+`,
  String.raw`\b(?:\d+(?:\.\d+)?|an?|one|two|three|half an?|nearly|almost|about|over|more than|up to|another) (?:(?:\d+(?:\.\d+)?|an?|one|two|three|half|and|a half|to|full|quarter|of an?) )*(?:inch(?:es)?|")(?: of)?`,
  String.raw`\b(?:after|following) (?:a |much |further )?(?:discussions?|consultation|consulting|meeting) with [^.;]{1,160}?,(?= [^,;]*\b(?:lifted|rescinded|ended)\b)`,
  String.raw`\bin (?:consultation|coordination|cooperation|conjunction) with [^.;]{1,160}?,(?= ha(?:s|ve)\b)`,
  String.raw`\bthe red flag warning has expired\b|\bstage (?:\d|i{1,3}|one|two|three) (?=(?:fire |burn )?restrictions\b)`,
  String.raw`\b(?:fire )?(?:danger|risk) has gone down\b|\b(?:fire )?(?:danger|risk|rating|potential)(?: levels?| rating)? (?:(?:is|are|remains?|still|now|currently|has|been|dropped|lowered|reduced|moved|to) )+(?:very )?(?:low|moderate|high|elevated|medium)\b`,
  String.raw`\b(?:elevated|high|low|moderate) (?:fire )?(?:danger|risk)\b`,
  // Who.
  String.raw`\b(?:(?:at|from|by|with|through) (?:the |our )?)?(?:town|city|township|village|borough|county) (?:hall|office|offices|clerk|website|dispatch)\b`,
  String.raw`\b(?:on|from|at) (?:the|our) (?:county|city|town|township|village|borough)(?:'s)? (?:website|web site|facebook page|page)\b`,
  String.raw`\b(?:(?:at|from) (?:the|our|any) )?(?:fire|police) (?:station|hall)(?: (?:\d|one|two|three))?\b|\bstation \d\b|\bfire (?:&|and) rescue\b`,
  String.raw`\b(?:during |in )?(?:our |normal |regular )*(?:business|office) hours\b|\bpick(?:ed)? up (?:at|from) (?=(?:the |our )?(?:fire|police|town|city|township|village|county))|\b(?:have been|were|been) waiting\b|\bright away\b|\bat once\b|\bat today's meeting\b`,
  String.raw`,? including (?:all )?(?:the )?unincorporated (?:areas|portions|parts)\b(?: of(?: the)? (?:readersplace|county))?`,
  String.raw`\b(?:after )?(?:several|many|a few|two|three|four|five|six) (?:days|weeks|months) of (?:very |extremely |unusually )?(?:dry|hot|warm)(?: and (?:dry|windy))? (?:weather|conditions)\b`,
  String.raw`\bif you(?:'re| are) (?:not sure|unsure)(?: about (?:something|anything|the rules))?(?: (?:if|whether) you need (?:a |one|a burn )*(?:permit)?)?\b|\b(?:if|should) (?:a|your|the|any) fire (?:gets? (?:away(?: from you)?|out of (?:hand|control))|escapes?)\b|\bif it (?:gets away(?: from you)?|escapes)\b`,
  String.raw`\bhaven't changed\b|\b(?:is|are) still (?=(?:required|asking|reminding|responsible|needed)\b)|\b(?:where|when|if) (?:normally |still )?required\b|\b(?:normal|standard|regular|usual|all)(?: (?:normal|standard|state|local|and|county|town|open|outdoor))* burning (?:regulations|rules|laws|ordinances)(?: still apply| (?:are |is )?(?:now |back |again )*in effect)?(?:, including obtaining any permit normally required)?`,
  // Rules that always hold.
  String.raw`\b(?:if|when|while|whenever|before|after|before and after|should) you (?:do |are |plan to |choose to |decide to |must |intend to |get a permit to )*burn(?:ing)?(?: and decide to do so)?\b|\b(?:when|while|before|after|before and after) (?:conducting |doing )?(?:any |your |open |outdoor )*burning\b|\bwhen conducting any type of fire, controlled or not\b`,
  String.raw`(?<=\b(?:residents|everyone|people|citizens|homeowners|you|fires|caution|folks)) (?:should|must|can|needs?)(?: still| always| also| continue to)*(?= (?:to )?(?:be |use|exercise|practice|keep|call|check|have|notify|contact|stay|follow|remember|burn responsibly))`,
  String.raw`\b(?:for )?(?:any|a|the) fires? (?:they|you) (?:start|set|light)\b|\bunder constant supervision\b|\baround (?:any|the|your) (?:fire|burn)\b|\bin its entirety\b|\bat all times\b|\bbased on (?:that|this|these conditions)\b|\bon the recommendation of\b|\b(?:clear|sure)(?= (?:a safe|to|your|the))|\bstandard(?= (?:fire|burn|safety|precautions))|\bclose by\b|\bregarding permits\b|\b(?:as |which is )?(?:our |the )?(?:usual|normal) (?:rule|rules)\b`,
  String.raw`\b(?:may|can|could|will) (?:result in|face|be subject to|be) (?:a |an )?(?:fines?|citations?|billed|charged|cited|fined)(?: for (?:the )?(?:response|costs?|damages?))?\b`,
  String.raw`\b(?:not burning|not) (?:during|while) the ban(?: was (?:on|in effect))?\b|\bwhile the ban was (?:on|in effect)\b`,
  String.raw`\bdo not call 9-?1-?1 to report a burn\b|\btook effect\b|\binstead(?=[.]?$)`,
  String.raw`\b(?:do|doing|did) (?:your|our|their|his|her) part\b`,
  String.raw`\b(?:prior|permits (?:that were )?issued before the ban|new ones are being issued)\b`,
  String.raw`\b(?:\d+|a|one|two|three|four|five|six|no|only \w+) (?:grass |brush |wild)fires?\b`,
  String.raw`\b(?:call|contact|visit|stop by) (?:the|your)(?: local)? station\b|\bacross the (?:region|area)\b|\bstate forestry (?:office|department|commission)\b|\bpermit is still required for (?:brush|debris|leaf|open|outdoor) burning\b|\bkeep (?:the|your) piles?\b|\ba few (?=(?:friendly )?reminders)|^just in from the fire hall: |\ball other burning ordinances still apply\b|\bdo not use gasoline to start a fire\b`,
  String.raw`\b(?:are|is|be|were) (?:still |always |reminded and )?(?:asked|urged|advised|encouraged|reminded|required) (?:to|that)\b`,
  String.raw`\b(?:the |a |your |all |any )?(?:burn(?:ing)? )?permits? (?:is|are|may be|will be)? ?(?:still |always |also )?(?:required|needed|necessary)(?: (?:for|before|prior to|to) (?:all |any |each |you |open |outdoor |conduct |conducting )*(?:burn(?:ing|s)?|fires?)\b)?`,
  String.raw`\b(?:no (?:burn )?permits? (?:is |are )?(?:required|needed|necessary)|(?:permits? (?:is|are) not|(?:does|do) not) (?:required?|needed?|necessary)(?: a permit)?)(?: for (?:${KINDS}))?`,
  String.raw`\bno permit needed\b`,
  String.raw`\bwithout (?:a |an |the )?(?:valid |proper )?(?:burn(?:ing)? )?permit(?: is| remains)?(?: still| always)? (?:prohibited|illegal|not (?:allowed|permitted)|against the law|unlawful)`,
  String.raw`\b(?:never|do not|don't|please do not|not be|never be) (?:leave|left) (?:a |your |any |the |open )*(?:fires? |burning |burn |piles? )*unattended\b|\bwhile unattended\b`,
  String.raw`\b(?:do not|don't|never|avoid|not|please do not) (?:to )?burn(?:ing)?(?: anything)? (?:on|in|during|when|if)(?: it is| it's| there are| the)? (?:winds? (?:is|are|exceeds?|above|over|are above|is above|gusts?)|windy|wind|high winds?|strong winds?)(?: (?:days?|conditions|above|over|high|strong|\d+|mph|miles per hour))*`,
  String.raw`\b(?:at least|minimum of|no closer than|more than|within) \w+(?:-\w+)? (?:feet|ft\.?|foot|yards)(?: (?:away )?(?:from|of) ${THING}(?:(?:,? and|,? or|,) ${THING})*)?`,
  String.raw`\b(?:until|till|unless|before|and) (?:it is |it's |they are |you leave|the fire is |leaving|your fire is )?(?:completely |fully |dead |all the way |cold )?(?:out|extinguished|cold)(?: and cold)?\b|\b(?:put|out) (?:completely |fully )?out\b|\b(?:is|are) (?:completely |fully |dead )out\b|\bbefore (?:leaving|you (?:burn|light|go|leave|start)|burning|lighting|starting|igniting)(?: (?:the site|it|a fire|any fire|your fire))?\b`,
  String.raw`\bonly (?:burn )?(?:natural|clean|dry|untreated|vegetative) (?:vegetation|wood|materials?|vegetative materials?|debris)(?: (?:such as|like) [a-z]+(?:(?:,| and|, and) [a-z]+)*)?(?: (?:may|can) be burned)?`,
  String.raw`\b(?:normal|regular|usual|standard|existing|routine)(?: (?:open|outdoor|seasonal))? (?:burn(?:ing)? )?(?:permit )?(?:restrictions|ordinances?|rules|regulations|laws|requirements|procedures)(?: (?:are )?(?:now |back |again |still |remain |remains |once again )*in effect)?\b`,
  String.raw`\b(?:burn(?:ing)? )?(?:ordinances?|rules|regulations|laws?)(?: on open burning)? (?:still |remains? |are (?:still )?|is (?:still )?)+in effect\b|\b(?:still|remain|remains) (?:apply|applies|legally|responsible|careful|cautious|vigilant|alert|diligent|our top priority|a (?:top )?priority|a persistent threat)\b|\brules continue to apply\b`,
  String.raw`\bfor all (?:types of |outdoor |open )*(?:burning|fires),? including(?: both)?:? ${KINDS}(?! only)`,
  String.raw`\b(?:no|\d+) fires were reported\b(?: over the weekend)?|\bthe \d{1,2} ?[ap]\.?m\.? burning law remains in effect`,
  String.raw`\b(?:no longer|not) (?:prohibited|banned|suspended)\b|\b(?:that were|were|previously) suspended(?: (?:during|by|under) the(?: burn)? ban)?\b|\bsuspended during the(?: burn)? ban\b`,
  String.raw`\b(?:for )?(?:following|followed|observing|respecting|complying with|abiding by|during|under|about)(?: with)? (?:the|this|our)(?: recent)? (?:burn(?:ing)? |fire )?(?:ban|restrictions?)(?: being lifted)?\b`,
  String.raw`\bhave a (?:safe|great|good|wonderful)(?: and (?:happy|safe|enjoyable))? (?:day|week|weekend|fall|holiday|season|evening|one|thanksgiving)\b|\b(?:happy|safe) thanksgiving\b`,
  String.raw`\b(?:if|should) you (?:have|need|would like|see|are unsure)(?: any| more| further)*(?: (?:questions?|concerns?|information|details|smoke))(?: or (?:concerns?|questions?))?\b`,
  String.raw`\b(?:can|may|could) (?:still )?(?:change|spread|escape|get out of (?:hand|control)|dry out) ?(?:very )?(?:quickly|rapidly|fast|at any time)?(?: and frequently)?\b|\bget out of (?:hand|control)\b`,
  String.raw`\b(?:we'll|we will|updates will be|will) (?:continue to )?(?:monitor|be posted|post|share|keep you|update|let you know)(?: (?:updates|posted|updated|here|informed))*(?: (?:if|as|when|should) (?:the )?(?:weather |fire )?(?:conditions|anything|things|that|this) changes?)?`,
];
/** Rules for some hours, places, winds or materials. They hold all year, so they count only in a sentence that doesn't speak of a ban. */
const STANDING = new RegExp([
  String.raw`\b(?:only )?(?:allowed |permitted )?(?:only )?(?:during |in |between )?(?:daylight|daytime)(?: hours)?(?: only)?\b|\b(?:from )?(?:dawn|sunrise) (?:to|until|till) (?:dusk|sunset)\b`,
  String.raw`\b(?:burn(?:ing)? )?hours (?:are|is) (?:from )?(?:${TIME} (?:to|until|-) ${TIME}|sunrise to sunset|dawn to dusk)(?: under)?`,
  String.raw`\b(?:only )?(?:from |between |during |only )*${TIME} (?:to|until|and|-) ${TIME}(?: (?:daily|only))?`,
  String.raw`\b(?:no (?:open |outdoor )*burning(?: is)? (?:allowed|permitted)?|(?:is |are )?(?:prohibited|illegal|not (?:allowed|permitted))) ?(?:after (?:dark|sunset)|before (?:dawn|sunrise)|at night|without an? (?:\w+ )?permit|(?=at least |within \w+ (?:feet|ft))|when(?:ever)? winds? (?:speeds? )?(?:exceeds?|are|is|above|over) [\w ]{1,16}(?:mph|miles per hour))`,
  String.raw`\b(?:not )?burn(?:ing)?(?: of)? leaves (?:in|on) (?:the |a |any )?(?:street|streets|roadway|road|sidewalk)s?(?: or (?:sidewalk|street|roadway|road)s?)?(?: is (?:prohibited|illegal|never allowed|not allowed))?|\b(?:city|town|township|village) ordinance has never allowed burning of leaves in the street`,
  String.raw`\bonly clean,? (?:dry )?wood(?: may be burned)?`,
  String.raw`\b(?:out|extinguished) (?:by|before) (?:dark|sunset|dusk|nightfall)\b|\b(?:put out|away) (?:before dark|from (?:buildings|structures|homes))\b`,
  String.raw`\b(?:${WEEKDAY}) (?:through|thru|to|-) (?:${WEEKDAY})\b`,
  String.raw`\b(?:burn|burning) (?:brush|leaves|yard waste|debris)(?: (?:or|and) (?:brush|leaves|yard waste|debris))*(?=[.]?$)`,
  String.raw`\bthe (?:dnr|state) website\b|\bif burning is allowed on a given day\b|\bdaily\b(?= burn conditions)`,
].join("|"), "gi");
/** An official's name after the title. Capitals matter here: "the chief wants" is no name. */
const TITLED = /\b([Cc]hief|[Ss]heriff|[Jj]udge|[Mm]arshal|[Mm]ayor|[Ss]upervisor|[Dd]irector|[Cc]ommissioner|[Aa]dministrator|[Mm]anager|[Cc]lerk|[Ww]arden|CHIEF|SHERIFF|JUDGE|MAYOR),? (?!(?:Has|Have|Is|Was|And|For|The|Of|In|To|On|At|By|Not|No|Only|Will|May|Says?|Said|Lifts?|Lifted|Office|January|February|March|April|May|June|July|August|September|October|November|December|[A-Z][a-z]+day)\b)[A-Z][a-z]+(?: [A-Z]\.)?(?: (?!(?:Has|Have|Is|Was|And|County|Lifts?|Lifted)\b)[A-Z][a-zA-Z'-]+)?\b,?/g;
const SAFE_PHRASE = new RegExp(SAFE_PHRASES.join("|"), "gi");

/**
 * Words that can stand beside a lift and limit nothing. Any other word keeps the doubt, because a limit needs a word that isn't here: a kind
 * of burning ("barrels"), a part of the place ("lakefront"), or a turn such as "only", "not", "until", "still" or "paused". Never add one of those.
 */
const SAFE_WORDS = new Set(`
a an the this that these those it its it's is are was were be been being has have had having do does did and or but however although though while also so as of by for
from in on at to with into our ours your you we us i he she they them their his her who whom which what all any every each everyone everybody anyone entire whole both
am i'm we're we've you're there here now currently officially formally hereby finally unanimously once again immediately effective recently earlier previously just already
lift lifts lifted lifting rescind rescinds rescinded rescinding cancelled canceled ended expired repealed revoked removed terminated
ban bans restriction restrictions prohibition moratorium order burn-ban burning burn burns burned fire fires open outdoor outdoors
countywide county-wide citywide city-wide townwide town-wide township-wide villagewide village-wide boroughwide temporary seasonal emergency recent current previous local full
readersplace resident residents citizen citizens people public community communities neighbor neighbors neighborhood folks homes property properties lives families member members
chief chiefs marshal department departments dept district firefighter firefighters crew crews volunteer volunteers responders sheriff mayor council board trustees supervisor supervisors
commissioners commission judge administrator manager director clerk officials official officers authorities office staff management dispatch dispatcher team agency agencies
rain rains rainfall showers snow snowfall moisture precipitation weather conditions condition dry drought wet wetter humidity wind winds temperatures cooler cool calmer calm fuel fuels
vegetation grass grasses ground soil forecast danger risk level levels rating index improved improve improving improvement improvements better eased easing reduced reduction
decreased diminished lowered lower low moderate high significant significantly sufficient enough adequate much much-needed needed good great heavy steady soaking widespread welcome beneficial helped
received receiving seen got due because thanks settling thank thankful after following given since based given cessation
consulting consultation consulted determined decided decision decisions evaluation evaluated reviewing discussion agreed announce announces announced announcement announcing advise advises
tourists says say said extends extend pleased happy glad news report update updates updated notice note inform informed let know like want
allowed permitted legal permissible okay ok may can able permit permits permitting available resume resumed system re-enabled enabled active valid reactivated obtain obtained obtaining get getting apply
application applications apply issue issued issuing free normal normally usual regular
required requirements must rules rule regulations regulation guidelines ordinance ordinances law laws follow followed following comply complied compliance
please remember reminder remind reminds reminded ask asks asked urge urges urged encourage encourages encouraged continue continued use using used exercise exercising practice practicing practices take taking
caution cautious cautiously care careful carefully common sense judgment judgement extreme extra always ever safe safely safety responsible responsibly responsibility legally financially liable mindful aware
precaution precautions diligent vigilant smart stay keep keeping kept water hose source sources extinguisher shovel rake tool tools bucket nearby hand ready on-hand attend attended
supervise supervised supervision constant constantly adult adults present control controlled manageable completely fully extinguish extinguished smoke
call calls calling contact contacting visit visiting check checking see watch page website web site online facebook media social email phone number non-emergency information info more details detail
question questions concern concerns about post posted posting notify notified notifying change changes how
patience cooperation understanding support help helping assistance effort efforts appreciate appreciates appreciated appreciation grateful continued complying protect protecting doing
time according along throughout across quickly rapidly service forests voted agreed approved vote passed increased period types high warden trustee recommendation signed yes true association higher new day
means morning court friendly reminders size courteous eye name address made link relieved met share especially tall starts damages escapes plan anything considerably select glad summer spring winter lord handy somebody during ashes start starting daily so even around  recieved commisioners temps handy took asking writing acting smart time times  fall autumn season year
mr mrs ms bill undated
`.split(/\s+/).filter(Boolean));

/** Anything that could touch burning or limit a lift. A sentence with none of it, such as news of the budget, says nothing about the ban. */
const ON_TOPIC = new RegExp([
  String.raw`\b(?:burn\w*|(?:camp|bon|wild)?fires?|fire\w*|flames?|ignit\w*|light|lit|smok\w*|permits?|bans?|banned|restrict\w*|prohibit\w*|forbid\w*|allow\w*|permitt\w*|orders?|lift\w*|rescind\w*|grills?|barrels?|brush|piles?|leaves|leaf|debris|pits?|torch\w*|stage|red flag|warnings?|effect|yard|another|matter)\b`,
  String.raw`\b(?:not|nor|never|cannot|only|except\w*|exclud\w*|exempt\w*|but|unless|until|till|yet|still|instead|rather|however|otherwise|other|others|rest|wait\w*|hold|held|pending|paus\w*|suspend\w*|postpon\w*|delay\w*|defer\w*|stop\w*|halt\w*|closed?|off|back|again|return\w*|resum\w*|revers\w*|remain\w*|continu\w*|stays?|stands?|stood|correct\w*|error|mistake\w*|disregard|ignore|retract\w*|void|premature\w*|false|incorrect|wrong|appl\w*|includ\w*|cover\w*|limit\w*|partial\w*|temporar\w*|expire\w*|end\w*|begin\w*|start\w*|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekend|midnight|noon|soon|later|next|then|after|before|side|north\w*|south\w*|east\w*|west\w*|areas?|zones?|districts?|wards?|part|parts|portions?|sections?|outside|inside|within|beyond|unincorporated|limits|this|that|it|same)\b|n['’]t\b`,
].join("|"), "i");

/** The last day of a permit or a season, which says that burning is open now. */
const OPEN_THROUGH = new RegExp(String.raw`\bpermits (?:are |expire |good |valid |available |issued |on )*(?:(?:through|until|for) (?:the year|the season|${DATE}|\w+ days?)|(?<=expire |expire on )${DATE})|\bseason (?:ends|runs|closes|is open)(?: (?:on|through|until|to))? ${DATE}|,? and (?:leaf|brush|yard waste) (?:pick-?up|collection)[^.;,]*`, "gi");

/** News, weather and office hours. Words that touch burning, or make anything wait, aren't news. */
const NEWS = /\b(?:parades?|meetings?|meets|agenda|budget|tax(?:es)?|bids?|breakfast|supper|dinner|raffle|fundraiser|drive|open house|library|school|football|game|parking|sirens?|hydrants?|training|hunt(?:ers?|ing)|deer|turkey|veterans|thanksgiving|christmas|holiday|election|town hall|city hall|township hall|village hall|county offices?|offices?|pick-?up|collection|drop-?off|recycling|garbage|trash|batteries|road (?:work|closure)|resurfacing|water (?:main|bills?)|wells|fireworks|rains?|rainfall|inches|drought|moisture|smokey)\b/i;
const NOT_NEWS = /n['’]t\b|\b(?:not|no|nor|never|cannot|it|them|they|rest|rules?|includ\w*|remain\w*|stays?|stands?|under|keeps?|limits?|matter|off|place|same|yet|later|burn\w*|(?:camp|bon)?fires?|fire pits?|flames?|ignit\w*|permits?|bans?|banned|restrict\w*|prohibit\w*|allow\w*|permitted|lift\w*|rescind\w*|grills?|barrels?|piles?|debris|orders?|stage|hold|held|wait\w*|until|unless|once|when|except\w*|only|exclud\w*|exempt\w*|pending|paus\w*|suspend\w*|postpon\w*|delay\w*|resum\w*|reinstat\w*|back (?:on|in\b)|still (?:on|in)|in effect|appl\w*|disregard|error|mistake\w*|correct\w*|premature\w*|retract\w*|instead|however|but)\b/i;
/** Names that hold "fire" or "burn" and say nothing about burning. */
const NEUTRAL = /\b(?:(?:fire|police) (?:stations?|halls?|department|trucks?|extinguishers?|prevention|safety|drills?)|(?:grass|brush|wild) ?fires?|brush trucks?|smoke alarms?|(?:leaf|brush|yard waste) (?:pick-?up|collection|drop-?off)|open house)\b/gi;

/** Sentences recorded beside real lifts that hold other words, or name another agency without limiting anything. */
const RECORDED = [
  /^burn ban (?:update|news|notice|lifted)[.!:]*$/i,
  /^(?:the|this) (?:lift|lifting|order|change|action|decision) (?:is effective|takes effect|took effect|was effective) (?:immediately|today|at once)(?: and covers the (?:whole|entire) (?:county|township|town|city|village))?\.?$/i,
  /^So for now the burn ban will be lifted\.?$/i,
  /^Burn permit holders in readersplace are required to check the DNR website for current burn restrictions before igniting a fire\.$/i,
  /^Residents of readersplace who are considering campfires and recreational fires are encouraged to practice safeguards to ensure the spread of those fires does not happen\.$/i,
  /^Any member of the public can access burn restriction information at the web link above\.$/i,
  /^What we need is one of those .?all night soakers.? If you do get a permit to burn and decide to do so, please use great caution!$/i,
  /^With all of your help readersplace has only responded to \w+ .?grass fires.? so far this year\.$/i,
  /^(?:The fire rating|That being said|After a record amount of time)\b(?!.*\b(?:permits?|not|only|still|today|brush)\b).*(?:\bcould bring it down to Medium|\bif we don't receive enough rain|\bthe burn ban had been lifted)\.$/i,
  /^WTAY\/WTYE continues to be an official weather recording and reporting station for the National Weather Service\.$/i,
  /^Weather and environmental conditions can change rapidly, and the risk of accidental wildfires remains a persistent threat\.$/i,
  /^When you are done burning please remember to make sure your fire is out, really out\.$/i,
  /^If you sprinkle water on it for a half hour it will still be dry and brown tomorrow\.$/i,
  /^Fine Fuels absorb moisture quickly, and just as fast as they absorb the moisture they evaporate it\.$/i,
  /^That is an incredible feat considering the weather we have been have\.$/i,
  /^Your yard is probably as brown as you have ever seen it\.$/i,
  /^If we don't get the rains they predict, it very well could get back into the Very High as soon as tomorrow\.$/i,
  /^Please burn with caution, predictions as of \d{2}\/\d{2} at \d{1,2}:\d{2}[ap]m still have the fire danger for today, [a-z]+ and [a-z]+ as high ?\.$/i,
];
const NEVER_ALLOWED = /\b(?:trash|garbage|refuse|rubbish|plastics?|tires|treated (?:wood|lumber)|household|unattended|hazardous)\b/i;
const YARD_KIND = /\b(?:brush|lea(?:f|ves)|yard|debris|camp ?fires?|limbs|stumps|piles?|recreational|barrels?)\b/i;
/** Words of an order for now, which no rule that always holds has. */
const AT_THIS_TIME = /\b(?:until|currently|temporar\w+|at this time|for now|this week|today|tonight|weekend|due to|because|extended|still in effect)\b/i;
/** "The ban may be reinstated if it turns dry" ends many real lifts. The ban must be what comes back, and nothing may say when. */
const MAY_RETURN = new RegExp(String.raw`^(?!.*\b(?:lift\w*|not|n't|tomorrow|tonight|today|next|later|weekend|${WEEKDAY}|expected|likely|probably|burning (?:may|will|can|could))\b)(?=.*\b(?:if|should|as)\b.*\b(?:dry|dryer|drier|conditions?|weather|drought|rain|winds?|danger|change\w*|necessary|needed|warrant\w*|worsen\w*|reinstated|reissued)\b)(?=.*\b(?:${BAN_NOUN}|it)\b)(?=.*\b(?:may|might|could|can|will|would|should)\b)(?:[\w',-]+ )*(?:re-?(?:instate|issue|impose|enact|implement|establish|visit|evaluate)d?|back in(?:to)? (?:place|effect)|another|a new|issued|necessary|return)\b.*$`, "i");
/** Both the small fires and the big ones, so the sentence opens everything: "campfires and debris burning are permitted". */
const ALL_KINDS = (text: string) => !BAN.test(text) && /\b(?:camp ?fires?|recreational fires?|bon ?fires?|fire ?pits?)\b/i.test(text) &&
  /\b(?:brush|debris|yard|leaf|open burning|outdoor burning|barrels?)\b/i.test(text) && /\b(?:allowed|permitted|resume|ok|okay|legal)\b/i.test(text);

/** "The ban is off", "came off", "is gone", "has come to an end". "Burning is off" says the opposite, so the ban must come first. */
const GONE = /\b(ban\b(?: (?:for|in|on|readersplace|open|outdoor|burning|the|our|county|township|city|all|of)\b)*) (?:(?:is|are|has been|was) (?:now )?(?:called off|dropped|off|gone|over and done with|over|done)|came off|has come to an end)\b(?! (?:the|at|on|next|tomorrow|soon)\b)/i;
/** A sentence that ends a ban. `harmless` has already refused every one that hedges. */
const PROVEN = new RegExp(String.raw`\b${BAN_NOUN}\b.*\b(?:lifted|rescinded|cancell?ed|ended|repealed|over|no longer)\b|\b(?:lifted|rescinded|cancell?ed|ended|repealed|lifts|lifting)\b.*\b${BAN_NOUN}\b|\bno longer (?:under|in)\b.*\bban\b|\bno (?:\w+ ){0,2}ban\b`, "i");
/** Safe words in an unsafe order: a lift that may come, a question, a ban that is active again, or a lift for somebody and not for all. */
const HEDGED = /\b(?:may|might|could|can|should|must) (?:\w+ )?(?:be )?(?:lift|rescind|end|remov|cancel)|^(?:is|are|has|have|did|does|was)\b|\bactive\b|\b(?:ban|it) (?:\w+ )?(?:can|may|must|resumes?)\b|\bfor (?!(?:all|everyone|everybody|readersplace|now|this|our|your|every|good|following|residents|the (?:whole|entire|season|year|public|county|city|town|township|village|borough|area|full|rain))\b)|\bfor (?:all |the )*(?:city|town|township|village|borough|county|readersplace) (?:residents|citizens|homes|propert|park|neighborhood|people|public)/i;
const OFFICIAL = "(?:chiefs?|departments?|dept|districts?|marshal|warden|sheriff|judge|board|council|commissioners?|commission|supervisors?|trustees|mayor|officials?|officers?|authorities|administrator|manager|director|association|agency|agencies|staff|team|dispatch)";
/**
 * Where, for whom and why: each "for", "in", "by", "with" or "after" beside a lift must lead to one of these, which take in the whole place or
 * only give a reason. "For residents with permits" and "in our fire district" don't.
 */
const wholeOf = (town: boolean) => new RegExp([
  String.raw`\b(?:for|in|throughout|across|on)(?: (?:all|the|entire|whole|of|our|every|this|both))* (?:readersplace|area|${town ? "city|town|township|village|borough" : "county"})\b(?! (?:residents|citizens|homes|propert\w+|parks?|neighborhoods?|people|public|districts?|departments?|officials?|lives|families|members)\b)`,
  String.raw`\bfor (?:(?:all|the|our|of)\b ?)*(?:residents|everyone|everybody|citizens|public)(?=\s*(?:[.!;]|$|in |of |throughout |across |effective |due |thanks |because |and (?:burning|outdoor|open|permits?)\b))`,
  String.raw`\b(?:for|on|of) (?:all (?:types of |kinds of )?(?:open |outdoor )*(?:burning|burns|fires)|(?:open |outdoor )*burning)\b(?! (?:permits?|by|with)\b)|\bfor (?:the|this) (?:season|year)\b(?! (?:of|in)\b)|\bfor every department in the (?:county|township)\b|\bfor now\b(?!,? and an? )|\b(?:at|for) this time\b|\bon-hand\b|\bon hand\b`,
  String.raw`\bfor (?:[\w'-]+ ){0,6}(?:patience|cooperation|understanding|support|help|assistance|efforts?|compliance|complying|helping|keeping|following|doing|information|info|details|updates?|questions?)\b`,
  String.raw`\b(?:by|with|from|per)(?: (?:order of|the|our|all|local|area|county|city|town|township|village|borough|readersplace|fire|emergency|management|volunteer|and))* ${OFFICIAL}\b(?: (?:and|of) (?:the |local |fire |readersplace )*${OFFICIAL}\b)*`,
  String.raw`\bwith (?:extreme |extra |great |the )*(?:caution|care|utmost care)\b|(?<!\bban\b.*)with (?:a |the |an )?(?:valid |proper |burn(?:ing)? )*permits?\b|(?<=\b(?:allowed|permitted|resume burning|resume) )with (?:a )?permits?\b`,
  String.raw`\b(?:improve\w*|decrease\w*|reduction|reduced|change|increase\w*) in (?:the |fire |weather |fuel |soil )*(?:danger|risk|conditions?|humidity|rainfall|moisture|drought|temperatures)\b`,
  String.raw`\b(?:after|following) (?:much |careful |a |the |further |reviewing |recent )*(?:consult\w+|discussion|evaluat\w+|consideration|review|reviewing|meeting)\b`,
  String.raw`(?:(?<=\b(?:lifted|rescinded|ended|removed|cancell?ed)\b.*)|(?=.*\b(?:lifted|rescinded|ended|removed|cancell?ed)\b))\b(?:with|after|following|from|in|by)(?: (?:the|this|a|an|some|all|recent|weekend|thanksgiving|good|steady|heavy|soaking|widespread|much-needed|much|needed|enough|sufficient|adequate|significant|welcome|beneficial|received|receiving|more|cooler|wet|wetter|improved|higher|lower|better|calmer|and|of|temps|temperatures|humidity|weather))* (?:${WET}|conditions|humidity|weather|temperatures|temps|cessation)\b`,
  String.raw`\bfor the (?:county|township) and every (?:town|village|community) in it\b`,
  String.raw`\b(?:after|now that|following) the (?:burn |fire )?ban(?= (?:was|has been|is) (?:lifted|removed|rescinded|ended))`,
  String.raw`\baccording to\b|\balong with\b`,
].join("|"), "gi");
const WHOLE_OF = { true: wholeOf(true), false: wholeOf(false) };
const LEADS = /\b(?:for|in|on|at|by|with|from|after|following|into|during|across|throughout|per)\b/i;
/** One ban, lifted once, for the whole place. Safe words in any other order prove nothing. */
function whole(left: string, town: boolean): boolean {
  const count = (pattern: RegExp) => (left.match(new RegExp(pattern.source, "gi")) ?? []).length;
  if (count(BAN) > 1 || count(LIFTED) > 1) return false;
  // A county judge doesn't lift a town's ban, or a mayor the county's.
  if (count(LIFTED) && (town ? /\b(?:judge|sheriff|commissioners?|county-?wide)\b/i : /\b(?:mayor|council|trustees|(?:city|town|township|village|borough)-?wide)\b/i).test(left)) return false;
  if (/\b(?:neighbors?|wants?|new)\b(?! (?:day|year)\b)|\bto be\b|\bhave to\b|\bnot\b|\bbut readersplace\b|\b(?:ban|restrictions?) (?:[a-z]+ )?lifts\b|\b(?:is|are|be) (?:now )?lifted (?:after|following|with|by|in) (?!the (?:fire|county|sheriff|judge|board))(?!.*\b(?:rec[ei]+ved|got)\b)/i.test(left)) return false;
  return !LEADS.test(left.replace(WHOLE_OF[`${town}`], " "));
}
/** True when a sentence beside a lift, or the lift itself, is known to limit nothing. Wording nobody thought of is false. */
function harmless(sentence: string, now: Date, own: RegExp, town: boolean, posted?: string): boolean {
  let text = sentence.trim().replace(/[’‘]/g, "'").replace(own, "readersplace").replace(NOT_ON, "no longer in effect")
    .replace(/^(?:\((?:undated)\)|[A-Z][A-Z .,'-]{3,40}, [A-Z][a-z]+\.) ?[-–—] ?/, "");
  const later = (text.match(ANY_DATE) ?? []).some((date) => (writtenDay(date, now, posted) ?? "") > earliestToday(now));
  if (later && /\b(?:effective|takes? effect)\b/i.test(text)) return false;
  if (!ON_TOPIC.test(text)) return true;
  if (RECORDED.some((pattern) => pattern.test(text))) return true;
  const neutral = text.replace(NEUTRAL, " ");
  if (NEWS.test(text) && !NOT_NEWS.test(neutral)) return true;
  text = text.replace(OPEN_THROUGH, " ");
  text = text.replace(TITLED, "$1").replace(/^(?:readersplace )?(?:burn ban )?(?:update|news|notice|announcement|alert): /i, "").replace(/\bby order of\b/gi, "by").replace(/^on behalf of [^,.;]{3,80}, /i, "").replace(/^ban's off(?=[.!]?$)/i, "ban is off").replace(/^((?:the )?(?:readersplace )?(?:burn |fire )?ban) off(?=(?: (?:for|in) (?:all of )?readersplace)?[.!]?$)/i, "$1 is off").replace(/\b(ban|restrictions) orders?\b/gi, "$1").replace(/\bcounty mayor\b/gi, "county director");
  // "Voted to lift the ban" is a lift. With a bare weekday behind it, the vote or the lift could be meant.
  text = text.replace(new RegExp(String.raw`\b(decided|voted|agreed|time)((?: (?:\d-\d|today|yesterday|last night|unanimously|${WEEKDAY}(?: night)?))*) to (?:lift|rescind|end|terminate)\b(?! (?:\w+ ){0,5}ban (?:on )?${WEEKDAY})`, "gi"), "$1$2 and lifted");
  if (liftsLater(text, now, posted) || MAY_RETURN.test(text)) return !liftsLater(text, now, posted);
  const ahead = !BAN.test(text) && later && ANY_DATE_AT.test(text);
  if (NEVER_ALLOWED.test(text) && !YARD_KIND.test(text) && !AT_THIS_TIME.test(text) && !BAN.test(text)) return true;
  if (ALL_KINDS(text)) text = text.replace(new RegExp(String.raw`\b${KIND}\b`, "gi"), "burning");
  text = text.replace(/\bcalled an end to\b|\bsigned an order (?:(?:today|(?:mon|tues|wednes|thurs|fri|satur|sun)day(?: (?:morning|afternoon|evening|night))?|this morning) )?(?:removing|lifting|ending|rescinding)(?= (?:the|its|our) (?:readersplace |county |city |town )?(?:burn |fire )?ban\b)/gi, "lifted");
  // The ways to say that there is no ban now read as a lift.
  text = text.replace(GONE, "$1 lifted ").replace(/\bout of (?=(?:the|our) (?:burn |fire )?ban\b)/i, "lifted ");
  text = text.replace(new RegExp(String.raw`\b(?:no longer (?:(?:under|in) (?:an?|the|any|effect|place|force)|needed|necessary|active|applies)|(?:is|are) (?:now )?over(?=[.,;! ]|$)|no (?:longer )?(?=(?:[a-z-]+ )?(?:burn(?:ing)? |fire )${BAN_NOUN}\b(?! (?:has|have|is|are|was|were) (?:been )?(?:lifted|rescinded|removed))))`, "gi"), " lifted ")
    .replace(/\b(?:called off|drop(?:ped)?)(?= (?:the|its|our) (?:burn |fire )?ban\b)/gi, "lifted")
    .replace(/(?<=\blifted (?:[\w-]+ ){0,4}(?:bans?|restrictions?)(?: (?:in|for) (?:the )?[a-z]+)?) (?:(?:is |are )?in effect|at this time|in place)\b/gi, "");
  if (!BAN.test(text)) text = text.replace(STANDING, " ");
  // `liftsLater` has refused every day ahead.
  if (/\bwill be lifted\b/i.test(text) && (text.match(ANY_DATE) ?? []).length) text = text.replace(/\bwill be (?=lifted)/i, "was ");
  const left = text.replace(SAFE_PHRASE, " ").replace(/\s+/g, " ");
  const ban = BAN.test(left), lifted = LIFTED.test(left);
  // A ban with no lift, a lift of something else, a question, or a lift that was itself undone.
  if (ban !== lifted && !(lifted && /\b(?:it|this)\b|^\s*lifted\s*[.!]*$/i.test(left) && !/\bpermits?\b/i.test(left))) return false;
  if (ban && (/\?\s*$/.test(text) || /\blift(?:ed|ing)?\b.*\b(?:rescinded|revoked|cancell?ed|expired|repealed|ended|terminated)\b/i.test(left) || /\b(?:issued|issuing|ordered|announced a|active|available)\b.*\bban\b|\bban (?:\w+ ){0,3}(?:issued|ordered|active)\b|^(?!.*\b(?:burning|permits?|residents) (?:may|can|has|have)(?: \w+)? resumed?\b).*\bresumed?\b/i.test(left))) return false;
  // Somebody may only have asked for the lift.
  if (ban && (/\b(?:asks?|asked|urges?|urged|want|like|reviewing|discussion)\b/i.test(left) || (/\bto (?:lift|rescind|end|cancel)\b/i.test(left) && !/\b(?:decided|voted|agreed|determined|approved|(?:rec[ei]+ved|got|gotten|had|seen|been)\b.*\b(?:enough|sufficient|adequate)|time|able|happy|pleased)\b/i.test(left)))) return false;
  if (ban && HEDGED.test(left)) return false;
  // "This notice has been rescinded" and "it has expired" may be about the lift.
  if (!ban && lifted && !/\blift/i.test(left)) return false;
  if (/^\s*lifted\s*[.!]*$/i.test(left)) return true;
  if ((ban || lifted || /^(?:it|this|that) (?:is|was|applies)\b|\b(?:allowed|permitted|permissible|legal|ok|okay|resumed?)\b/i.test(left)) && !whole(left, town)) return false;
  if (/\b(?:keep|refrain) from\b/i.test(left)) return false;
  // A day ahead is a limit when it belongs to burning. Lifts were checked above.
  if (ahead && /\b(?:burn\w*|fires?|permits?)\b/i.test(left)) return false;
  return (left.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? []).every((word) => SAFE_WORDS.has(word.replace(/'s$|'$/, "")) || (/^[a-z]$/.test(word)) ||
    (town ? /^(?:city|town|township|village|borough|area)(?:'s)?$/ : /^(?:county|area)(?:'s)?$/).test(word));
}

/** Spells "burn-ban" one way, turns "the 30th of November" into "November 30", and drops the period of "Dec.", "Mon." and "Dept.", which ends no sentence. */
const DAY_FIRST = new RegExp(String.raw`(?<!\b${MONTH} )\b(?:the )?(\d{1,2})(?:st|nd|rd|th)? (?:of )?(?!may\b(?! \d{4}))(${MONTH})\b(?! \d{1,2}\b)`, "gi");
const tidy = (text: string) => text.replace(/\b([Ll]ifted)(?=[A-Z][a-z])/g, "$1. ").replace(/\bDept\.(?= [a-z])/g, "Department").replace(DAY_FIRST, "$2 $1").replace(/\bburn-?ban/gi, "burn ban").replace(/\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\.(?=,? )/gi, "$1");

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
 * True unless every sentence of a lift is known to limit nothing. Check the text of every lift that isn't matched whole by `soundsLikeLift`,
 * then withhold or throw. `place` is a pattern for the reader's own place, the only one that may be named. Pass the notice's date as `posted`
 * when it has one, because most lifts name a day without a year.
 *
 * It lists what is safe and not what is a limit, so wording nobody thought of stays in doubt. When it doubts a real, full lift, add the words
 * from that notice to `SAFE_WORDS`, or its phrase to `SAFE_PHRASES`, and the notice to the tests.
 */
export function limitsLift(text: string, now: Date, place = "(?!)", posted?: string): boolean {
  const own = new RegExp(String.raw`\b(?:${place})\b`, "gi");
  // A county's lift says nothing about a town's own ban, or a town's about the county's.
  const town = place !== "(?!)" && !/count(?:y|ies)/i.test(place);
  return sentences(text).some((sentence) => !harmless(sentence, now, own, town, posted));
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
/** True when the text says that the ban is over and nothing in it limits the lift. For a publisher whose title doesn't prove the lift. */
export function liftsInText(text: string, now: Date, place?: string, posted?: string): boolean {
  return !limitsLift(text, now, place, posted) && !soundsLikeBan(text) && sentences(text).some((sentence) => PROVEN.test(sentence.replace(NOT_ON, "no longer under")));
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
