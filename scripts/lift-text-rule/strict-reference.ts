import { parseUsDate } from "../../src/worker/sources/lib/dates";

/**
 * Reads a notice that a burn ban is over. It lists what is safe, never what is dangerous: one sentence must end this place's whole ban by now,
 * and every other sentence must be one of the ordinary kinds in `SAFE`. A word nobody listed leaves the place Unsure.
 * To add wording, take it from a real notice in `recorded-lifts.json` and add the notice there first.
 */
export type Notice = {
  now: Date;
  /** A pattern for the reader's own place, the only one a lift may name. A county's reader may add "the county" and "countywide". */
  place?: string;
  /** The notice's own date. Days without a year are read against it. */
  posted?: string;
};

const words = (list: string) => new Set(list.trim().split(/\s+/));
const phrase = (body: string) => new RegExp(`^(?:${body})(?= |$)`);

// --- The lift itself ---
const KIND = "(?:(?:temporary|seasonal|recent|current|local|outdoor|open|emergency|all|stage 1|stage one|stage i|ourplace) )*";
const BAN = `(?:the |our |a |its |their |this )?${KIND}(?:ban on (?:all )?(?:(?:open|outdoor) )*burning|(?:(?:burn|burning|fire) )?bans?|(?:burn|burning|fire) (?:restrictions?|moratorium|prohibition|permit suspension))(?: (?:issued|adopted|declared|ordered|(?:that )?(?:began|has been in place)|in place)(?: (?:on|since))? pastday)?`;
const ENDED = "(?:lifted|rescinded|cancell?ed|ended|removed|terminated)";
const OFFICE = "(?:the )?(?:ourplace )?(?:fire (?:chief|department|marshal|warden|district|officials|rescue)(?: someone)?|chief(?: someone)?|(?:board of )?commissioners|officials|authorities|board|council)|ourplace(?: (?:sheriff|judge|commissioners)(?: someone)?)?|we";
const AREA = "(?:for|in|within|throughout|across) (?:(?:all|of|the|entire|unincorporated|areas|residents) )*ourplace|for (?:all residents|everyone)";
const CAUSE = "(?:(?:the|this|last|past|recent|recently|and|of|on|in|a|to|some|cessation|significant|substantial|heavy|steady|widespread|welcome|much-needed|needed|good|overnight|high|wet|wetter|improved|improving|favorable|reduced|lower|decreased|fire|weather|week's|weekend's|number|inches|days|rain|snow|rainfall|moisture|received) )*(?:rains?|rainfall|snow|snowfall|showers|moisture|precipitation|conditions|weather|danger|risk|winds|received|week|weekend|pastday)";
const DAY = "(?:(?:effective|as of|on|at|beginning|starting) )*(?:immediately|today|yesterday|now|this morning|this afternoon|this time|(?:pastday ?)+)";
/** What may come before or after the lift, in any order. */
const AROUND = [AREA, `by (?:order of )?(?:${OFFICE})`, DAY, `(?:due to|because of|thanks to|following|after|with|given) ${CAUSE}`].map(phrase);
const OPENING = phrase("(?:undated|update|notice|public notice|good news|announcement):?|please note that|please be advised that");
const LIFT = [
  `(?:${BAN}|all restrictions|stage 1 restrictions)(?: (?:${AREA}))?(?: (?:is|are|was|were|has|have|been|now|officially|hereby|fully|finally))* (?:${ENDED}|over|off(?! this| today)|no longer in (?:effect|place)|not (?:currently )?in effect)`,
  `(?:${OFFICE})(?: (?:has|have|is|are|now|officially|hereby))* (?:lifts|lifting|ends|rescinds|cancels|${ENDED}|(?:decided|voted)(?: ${DAY})? to lift) ${BAN}`,
  `(?:there (?:is|are) )?(?:currently |now )?no ${BAN}(?: (?:is|are))?(?: (?:currently )?in (?:effect|place))?`,
  `ourplace is no longer (?:under|in) ${BAN}`,
].map(phrase);

/** Takes the phrases in `list` off the front for as long as one fits. Each pass shortens the text, so the work stays small. */
function trim(text: string, list: readonly RegExp[]): string {
  for (;;) {
    const found = list.map((item) => item.exec(text)?.[0]).find(Boolean);
    if (!found) return text;
    text = text.slice(found.length).trim();
  }
}
const isLift = (text: string) => {
  const start = trim(text, [OPENING, ...AROUND]);
  const found = LIFT.map((item) => item.exec(start)?.[0]).find(Boolean);
  return found !== undefined && trim(start.slice(found.length).trim(), AROUND) === "";
};

// --- Ordinary sentences beside a lift ---
const COMMON = "a an the and or of to for our your their we you they all is are be been have has in on at with this that please as by from ourplace residents everyone public community area any";
/** Each kind is a start and every word it may use. Left out on purpose: not, no, only, but, until, except, once, next, will, weekdays, and kinds of fire or fuel. */
const SAFE: readonly (readonly [kind: string, start: RegExp, allowed: Set<string>])[] = ([
  ["thanks", /\b(?:thank|thanks|appreciates?|appreciation)\b/,
    "thank thanks appreciate appreciates cooperated did part appreciation extends his her behalf chief chiefs department sheriff someone fire who followed following complying compliance patience cooperation cooperating understanding help helping support attention during burn ban dry period time weather conditions keeping keep protecting protect reduce reducing wildfire risk safe safety homes property neighbors firefighters everyone's"],
  ["thanks", /^thank you for your continued (?:cooperation|support|help)\b/, "thank continued cooperation support help protecting keeping local forests homes property neighbors safe"],
  ["weather", /\b(?:rain|rainfall|snow|moisture|precipitation|danger|rating|humidity|winds|conditions)\b/,
    "thanks rain rains rainfall snow moisture precipitation humidity winds wind recent recently received we've recorded measured picked up got since pastday fell fallen inch inches number over past last few days week weekend significant enough some much needed has reduced lowered improved eased decreased raised fire danger rating index level risk conditions weather still remains remain low moderate medium high dry wet today morning now drought status across throughout"],
  ["permits", /\bpermits?\b/,
    "burn burning open outdoor recreational fire fires permit permits permitted process system valid required requirements still always necessary needed available again now online obtain obtained issued issuing being get may can must call calling city town township hall department station office website number link officehours free before every normal usual regular re-enabled remind reminded picked up phone same good days rules apply process"],
  ["burning is open again", /\bburning\b.*\b(?:allowed|permitted)\b|\bresume\b.*\bburning\b|\bmay (?:now )?(?:again |resume )?burn(?:ing)?\b/,
    "burn burning open outdoor debris now again allowed permitted may resume normal usual regular valid permit rules under per process"],
  ["contact", /^(?:for (?:more|further|additional|information|questions|details)|if you have (?:any )?(?:questions|concerns)|with|questions|please (?:call|contact|visit|see|check)|call|contact|visit|more|see|click|report)\b/,
    "if questions question concerns information info more further additional details call contact visit see check click here below news report reported full cancellation pdf office department fire station chief marshal website page facebook number link officehours non-emergency line phone email about regarding burn burning permits rules regulations ordinance unattended out-of-control fires call911"],
  ["safety", /\b(?:caution|careful|cautious|responsible|responsibly|safely|safe|unattended|attended|extinguish|extinguished|water|call911|precautions)\b/,
    "caution common extreme great charged good common sense careful cautious responsible responsibly safely safe safety burn burning fire fires open flame flames anytime outdoor use using used exercise practice take standard precautions apply when while always times should must still stay remain continue keep have water source hose rake shovel extinguisher hand site nearby clear around it its make sure fully completely out cold touch before leaving leave left never them extinguish extinguished attended unattended call911 can quickly get hand if escapes control asked urged encouraged reminded remind advise encourages urges conducting kind type"],
  ["who pays", /\b(?:responsible|liable)\b/, "reminded remain legally financially responsible liable held may damages damage costs fire fires they start set caused escapes"],
  ["change", /^(?:weather |environmental |fire |and )*conditions can change (?:quickly|rapidly)/, "weather environmental fire conditions can change quickly rapidly"],
  ["may return", /^(?:the |another |a )?(?:burn |new )?ban (?:may|can|could|will) be (?:reinstated|reissued|issued|put back in place) (?:if|should) /,
    "another new burn ban may can could will reinstated reissued issued put back place if should conditions weather become becomes get gets turn turns dry drier worsen change warrant return again it necessary needed"],
  ["never burn", /^(?:burning|as always|please do not|do not|it is)\b.*\b(?:trash|garbage|plastics?|tires|treated (?:lumber|wood)|windy days)\b/,
    "burning burn as always do not it is never illegal prohibited against law allowed trash garbage household waste plastic plastics tires treated lumber wood windy days"],
  ["always the rule", /^burning is limited to only natural vegetation$/, "burning limited only natural vegetation"],
  ["always the rule", /^(?:all )?(?:normal|usual|regular) (?:burn |burning |permit )*rules(?: (?:still )?apply)?$/, "normal usual regular burn burning permit rules still apply"],
] as const).map(([kind, start, list]) => [kind, start, words(`${COMMON} ${list}`)] as const);

const kindOf = (text: string) => isLift(text) ? "lift" : SAFE.find(([, start, allowed]) => start.test(text) && text.split(" ").every((word) => allowed.has(word)))?.[0];

// --- Reading the text ---
const MONTH = "(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]*\\.?";
const WEEKDAY = "(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?\\b\\.?";
const CLOCK = "(?:\\d{1,2}(?::\\d{2})? ?[ap]\\.?m\\b\\.?|noon\\b)";
const STAMP = new RegExp(`(?:(?:at )?(${CLOCK}),? (?:on )?)?(?:\\b${WEEKDAY},? )?\\b(${MONTH} \\d{1,2}(?:st|nd|rd|th)?\\b(?:,? \\d{4}\\b)?|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?\\b)(?:,? (?:at )?(${CLOCK}))?`, "gi");
const DAY_MS = 86_400_000;

/** A day without a year is the one that fits the notice's date, from 90 days before it to 275 after. With no date, it is the nearest one. */
function dayOf(raw: string, { now, posted }: Notice): string | null {
  const base = posted ? Date.parse(posted) : now.getTime();
  const last = base + (posted ? 275 : 182) * DAY_MS;
  const year = new Date(base).getUTCFullYear();
  const clean = raw.replace(/(\d)(?:st|nd|rd|th)\b/i, "$1").replace(".", "").replace(/^(\d{1,2})-(\d{1,2})/, "$1/$2");
  return [year + 1, year, year - 1].flatMap((guess) => parseUsDate(clean, guess) ?? []).find((day) => Date.parse(day) <= last) ?? null;
}
/** True when the day, and the hour if one is given, has come in the westernmost mainland zone. */
function hasCome(raw: string, clock: string | undefined, notice: Notice): boolean {
  const day = dayOf(raw, notice);
  if (!day) return false;
  const [, hour = "0", minute = "0", half] = /(\d{1,2})(?::(\d{2}))? ?([ap])/i.exec(clock?.replace(/noon/i, "12 pm") ?? "") ?? [];
  const hours = clock ? Number(hour) % 12 + (half?.toLowerCase() === "p" ? 12 : 0) : 0;
  return Date.parse(day) + (hours + 8) * 3_600_000 + Number(minute) * 60_000 <= notice.now.getTime();
}

/** Sentences in plain lower-case words. Days that have come become "pastday". A day that hasn't keeps a word no list has. */
function sentences(text: string, notice: Notice): string[] {
  // Nothing past this length would be read, so the whole notice stays unknown.
  if (text.length > 6000) return ["toolong"];
  return text
    .replace(/[’‘]/g, "'").replace(/[“”"*]|\p{Extended_Pictographic}|\uFE0F/gu, " ")
    .replace(/\bburn-?ban/gi, "burn ban")
    .replace(/\b(Chief|Marshal|Sheriff|Judge|Warden),? (?:(?!Has|Have|Lift|End|Rescind|Cancel|Remove)[A-Z][a-z]+ ?\b){1,2}/g, "$1 someone ")
    .replace(new RegExp(`\\b(?:${notice.place || "(?!)"})(?:'s)?(?![\\w-])`, "gi"), "ourplace")
    .replace(STAMP, (_, before, day, after) => hasCome(day, before ?? after, notice) ? " pastday" : " laterday")
    .replace(new RegExp(`\\b${CLOCK}(?: today| this (?:morning|afternoon|evening))?`, "gi"), (clock) => notice.posted && hasCome(notice.posted.slice(0, 10), clock, notice) ? "pastday" : "laterday")
    .replace(new RegExp(`\\b${WEEKDAY} ?(?:through|thru|to|-|–) ?${WEEKDAY}|\\b(?:during )?(?:normal |regular )?(?:business|office) hours`, "gi"), "officehours")
    .replace(/(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:gov|org|com|net|us)\b\S*|\S+@\S+/gi, "link")
    .replace(/\(?\b\d{3}\)?[-. ·]\d{3}[-. ·]\d{4}\b|\b\d{3}-\d{4}\b/g, "number")
    .replace(/\b(dept|st|no|ext|twp|co)\./gi, "$1").replace(/\b([ap])\.m\./gi, "$1m").replace(/\bonce again\b/gi, "again").replace(/\bcall(?:ing)? 911(?: immediately)?/gi, "call911")
    .split(/(?<=[.!?])\s+|[;•¶]|\s[-–—]\s/)
    .map((sentence) => sentence.toLowerCase().replace(/(?<!\d)[.]|[.](?!\d)|[!()]/g, " ").replace(/\?/g, " ? ").replace(/\b\d+(?:\.\d+)?\b(?<!\b911)(?<!\bstage \d)/g, "number").replace(/\s+/g, " ").replace(/ ,/g, ",").trim().replace(/^while /, ""))
    .filter(Boolean);
}

/** The kinds of every part of a sentence, or null when a part is unknown. A sentence may be joined from known parts by a comma or "and". */
function parts(sentence: string): string[] | null {
  const pieces = sentence.split(/,\s*|\s(?=(?:and|but|so|however)\s)/);
  if (pieces.length > 24) return null;
  const known: (string[] | null)[] = [[]];
  for (let end = 1; end <= pieces.length; end++) {
    known[end] = null;
    for (let start = 0; start < end && !known[end]; start++) {
      const text = pieces.slice(start, end).join(" ").replace(/^(?:and|but|so|however) /, "").trim();
      const kind = known[start] && (text ? kindOf(text) : "empty");
      if (kind) known[end] = [...known[start]!, kind];
    }
  }
  return known[pieces.length];
}

/** Every pattern built here, for the timing test. */
export const PATTERNS = [...AROUND, OPENING, ...LIFT, ...SAFE.map(([, start]) => start), STAMP];

/** What each sentence is, for tests and comparisons. Null marks one nobody has listed. */
export const readNotice = (text: string, notice: Notice) => sentences(text, notice).map((sentence) => ({ sentence, kinds: parts(sentence) }));
/** True when nothing in the text is unknown. Use it for the text under a title that is a lift by itself. */
export const onlySafe = (text: string, notice: Notice) => readNotice(text, notice).every(({ kinds }) => kinds);
/** True when the text ends this place's whole ban by now and says nothing unknown. */
export const endsBan = (text: string, notice: Notice) => {
  const read = readNotice(text, notice);
  return read.every(({ kinds }) => kinds) && read.some(({ kinds }) => kinds!.includes("lift"));
};
/** True when nothing but a place, day, cause or safe sentence follows a headline that already said "lifts burn ban". */
export const plainEnding = (text: string, notice: Notice) => endsBan(`The burn ban is lifted${text}`, notice);
