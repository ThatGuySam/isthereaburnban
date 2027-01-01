// @ts-nocheck -- loads a test file, and bun test types aren't installed.
// Scores the real readers as they are, and the rule in `says-lifted.ts` added to them. Run: bun scripts/lift-text-rule/compare.ts
import { limitsLift } from "../../src/worker/sources/lib/withheld";
import ordinary from "./ordinary.json";
import recorded from "./recorded-lifts.json";
import { passes } from "./says-lifted";
import { readNotice } from "./strict-reference";
import tricky from "./tricky.json";
import { both } from "./with-rule";

const { READERS, read } = await import("../../src/worker/sources/lift-wording.test.ts");

const PLACES = {
  solon: "Solon Township", laketown: "Laketown Township", battlecreek: "Battle Creek", grandledge: "Grand Ledge", eastlansing: "East Lansing", garland: "Garland County", hotsprings: "Hot Springs",
  gatlinburg: "Gatlinburg", mountainview: "Mountain View", island: "Island County", nmparks: "Coyote Creek", crawford: "Crawford County", olmsted: "Olmsted County", menomonee: "Menomonee Falls",
  carroll: "Carroll Valley", spencer: "Spencer Township", nashville: "Nashville", brunswick: "Brunswick County",
};
/** These get title and text as one block, so the rule can only read the block. */
const ONE_BLOCK = ["spencer", "nashville", "brunswick"];
/** Readers the rule can change: they take a lift from a title. */
const BY_TITLE = ["solon", "laketown", "battlecreek", "grandledge", "eastlansing", "garland", "hotsprings", "gatlinburg", "mountainview", "island", "crawford"];
const DAY = 86_400_000, NOW = Date.parse("2026-11-20T18:00:00Z");
const sentence = (text) => text && text.replace(/[.!?]?$/, (end) => end || ".");
const named = (notice, place) => {
  const fill = (text) => (text ?? "").replaceAll("{PLACE}", place).replaceAll(notice.place ?? "{PLACE}", place);
  const title = fill(notice.title), body = fill(notice.body);
  return { title, body, whole: [sentence(title), body].filter(Boolean).join(" ") };
};
const sets = { ordinary, tricky, recorded };
const tally = (rows, key, set, truth, clear) => {
  const count = ((rows[key] ??= {})[set] ??= { wrong: 0, not: 0, held: 0, full: 0 });
  if (truth === "lifted") { count.full++; if (!clear) count.held++; } else { count.not++; if (clear) count.wrong++; }
};
const table = (head, rows) => console.log(`\n| ${head} | ${Object.keys(sets).map((set) => `${set[0].toUpperCase()}${set.slice(1)}`).join(" | ")} |\n| --- |${" --- |".repeat(3)}\n${
  Object.entries(rows).map(([key, row]) => `| ${key} | ${Object.keys(sets).map((set) => row[set] ? `${row[set].wrong} of ${row[set].not} / ${row[set].held} of ${row[set].full}` : "").join(" | ")} |`).join("\n")}`);

if (process.env.RULE) {
  // As posted: the notice under its own title, above a ban the same office posted three days before. "No ban" here means the reader took the notice as the end of it.
  const own = {}, answers = {};
  for (const [set, notices] of Object.entries(sets)) for (const notice of notices) for (const reader of BY_TITLE) {
    const posted = notice.posted ?? "2026-11-19";
    const now = notice.posted ? new Date(Date.parse(posted) + 1.5 * DAY) : new Date(NOW);
    const age = (NOW - 3_600_000 - Date.parse(posted) - DAY / 2) / DAY;
    const answer = await read(reader, [{ ...named(notice, PLACES[reader]), age }, { ...READERS[reader].ban, age: age + 3 }], now);
    tally(own, reader, set, notice.truth, answer === "clear");
    answers[`${reader} ${notice.id ?? notice.source}`] = answer;
  }
  await Bun.write(Bun.stdout, `\n${JSON.stringify({ own, answers })}\n`);
  process.exit(0);
}

const lists = {}, readers = {}, changed = {};
for (const [set, notices] of Object.entries(sets)) for (const [index, notice] of notices.entries()) {
  const posted = notice.posted ?? "2026-11-19";
  const now = notice.posted ? new Date(Date.parse(posted) + 1.5 * DAY) : new Date(NOW);
  const name = notice.place ?? "Solon Township";
  const text = named(notice, name);
  const place = name.replace(/^(?:Town|City) of /, "(?:(?:Town|City) of )?") + (/County/.test(name) ? "(?:, colorado)?|(?:the )?county(?:-?wide)?" : "");
  const current = !limitsLift(text.whole, now, place, posted);
  const strict = readNotice(text.body.trim() || text.title, { now, place, posted }).some(({ kinds }) => kinds?.includes("lift"));
  tally(lists, "Current checks", set, notice.truth, current);
  tally(lists, "With the rule", set, notice.truth, current && passes(text));
  tally(lists, "With the stricter earlier sentence", set, notice.truth, current && strict);
  if (current && (notice.truth === "not" || !passes(text))) (changed[set] ??= []).push(`${notice.truth === "not" ? passes(text) ? "STILL WRONG" : "fixed" : "newly unsure"} ${notice.id ?? notice.source}: ${notice.title} | ${notice.body.slice(0, 220).replace(/\n/g, " ")}`);

  for (const [reader, where] of Object.entries(PLACES)) {
    const own_ = named(notice, where);
    const block = ONE_BLOCK.includes(reader);
    // The reader sees the notice's title in front of its text, so a limit that only the title gives is still seen. The rule sees the text alone.
    const post = block ? { title: own_.whole, body: "" } : { title: READERS[reader].lift.title, body: own_.whole };
    const age = (NOW - 3_600_000 - Date.parse(posted) - DAY / 2) / DAY;
    const obeys = passes(block ? { body: own_.whole } : own_);
    const clear = await read(reader, [{ ...post, age }], now) === "clear";
    tally(readers, `${reader}, now`, set, notice.truth, clear);
    tally(readers, `${reader}, with the rule`, set, notice.truth, clear && obeys);
  }
}
console.log("Each cell: wrong \"no ban\" answers / full lifts left Unsure.");
table("The wording lists alone, given a plain lift title", lists);
table("Each reader, under its own plain lift title", readers);
const [off, on] = await both(import.meta.path);
table("As posted: own title, above an earlier ban", Object.fromEntries(BY_TITLE.flatMap((reader) => [[`${reader}, now`, off.own[reader]], [`${reader}, with the rule`, on.own[reader]]])));
if (process.env.SHOW) for (const key in off.answers) if (off.answers[key] !== on.answers[key]) console.log(`${key}: ${off.answers[key]} -> ${on.answers[key]}`);
if (process.env.SHOW) for (const [set, lines] of Object.entries(changed)) console.log(`\n${set}\n${lines.join("\n")}`);
process.exit(0);
