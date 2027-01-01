/**
 * The rule under test: a title that says "lifted" is not enough. The notice's own text must say the ban is over too.
 * It only adds doubt. Every current check still applies, so a text that says "lifted" and then limits the lift stays Unsure as before.
 */
const BAN = String.raw`(?:bans?|order (?:prohibiting|banning)(?: \w+){1,3}|restrictions?|prohibitions?|suspensions?|moratorium)`;
const GONE = String.raw`(?:lifted|rescinded|cancell?ed|removed|ended|expired|terminated|repealed|revoked|withdrawn|called off)`;
/** Words that may stand between the ban and its end. None may say that it hasn't happened. */
const BETWEEN = (most: number) => String.raw`(?:\s(?!(?:not|never|be|but|however|\w+n't)\b)[^\s;!?]+){0,${most}}?`;
export const PATTERNS = [
  // "until the ban is lifted", "if the ban has been lifted": marked, up to the next comma. "Lifted once it rains" is no lift.
  /\b(?:until|unless|till|when|whether|if|before|once(?! again))\b[^,;]*/gi,
  // "The burn ban for the county has been lifted", "burn ban lifted as of 1/21", "the ban is over".
  new RegExp(String.raw`\b${BAN}${BETWEEN(12)}\s(?:${GONE}|(?:is|are)(?: now| officially)? (?:over|off)|over|off|(?:no longer|not(?: currently)?) in (?:effect|place))\b(?! CONDITION)`, "i"),
  // "The chief has lifted the burn ban", "commissioners voted to lift the ban".
  new RegExp(String.raw`(?<!\b(?:not|never|be|been|is|are|was|were|about|for|on|consider\w*|discuss\w*)(?: \w+)? )\b(?:lifts|rescinds|cancels|removes|ends|lifting|ending|rescinding|terminating|repealing|(?:voted|decided|agreed|chosen) to (?:lift|rescind|cancel|remove|end)|${GONE})(?:\s(?!(?:but|however|and)\b)[^\s,;!?]+){0,10}?\s${BAN}\b`, "i"),
  // "There is no burn ban in effect", "the county is no longer under a burn ban".
  new RegExp(String.raw`\bno (?:more |longer (?:under|in) (?:a |an |any |the )?)?(?:(?:current|active|county-?wide|local|outdoor|open|burn|burning|fire|stage \w+) ){0,4}${BAN}(?= (?:is|are|in|at|for|currently|now|effective)\b|[.,!]|$)`, "i"),
] as const;
const [CONDITION, ...SAYS] = PATTERNS;

/** True when one sentence of the text says that a ban is over. Questions, conditions, plans and refusals say nothing. */
export function saysLifted(text: string): boolean {
  return text.replace(/[’‘]/g, "'").replace(/[*_“”"]/g, " ").replace(/\bburn-?ban/gi, "burn ban").replace(/\b(bans?|restrictions?)'s\b/gi, "$1 is").replace(/\b(jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\./gi, "$1").replace(/[^\S\n]+/g, " ").split(/(?<=[.!?;])\s+|\n+/)
    .filter((sentence) => !/\?\s*$/.test(sentence))
    .map((sentence) => sentence.trim().replace(CONDITION, "CONDITION"))
    .some((sentence) => SAYS.some((pattern) => pattern.test(sentence)));
}

/** What the rule reads. A notice with no text at all has nothing but its title, so there the title counts. */
export const passes = ({ title, body }: { title?: string; body?: string }) => saysLifted(body?.trim() || title || "");
