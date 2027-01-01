// @ts-nocheck -- loads a test file, and bun test types aren't installed.
// Scores the real readers as they are, and the rule in `says-lifted.ts` added to them. Run: bun scripts/lift-text-rule/compare.ts
import { plugin } from "bun";
import { limitsLift } from "../../src/worker/sources/lib/withheld";
import ordinary from "./ordinary.json";
import recorded from "./recorded-lifts.json";
import { passes } from "./says-lifted";
import { readNotice } from "./strict-reference";
import tricky from "./tricky.json";

// The readers and the made-up pages that `lift-wording.test.ts` posts notices on.
plugin({
  name: "readers",
  setup(build) {
    build.onLoad({ filter: /lift-wording\.test\.ts$/ }, async ({ path }) => {
      const [head] = (await Bun.file(path).text()).replace(/^import .* from "bun:test";$/m, "").split("/** Every place each reader wrongly says");
      return { loader: "ts", contents: `${head}\nexport { READERS, read };` };
    });
  },
});
const { READERS, read } = await import("../../src/worker/sources/lift-wording.test.ts");

const PLACES = {
  solon: "Solon Township", laketown: "Laketown Township", battlecreek: "Battle Creek", grandledge: "Grand Ledge", eastlansing: "East Lansing", garland: "Garland County", hotsprings: "Hot Springs",
  gatlinburg: "Gatlinburg", mountainview: "Mountain View", island: "Island County", nmparks: "Coyote Creek", crawford: "Crawford County", olmsted: "Olmsted County", menomonee: "Menomonee Falls",
  carroll: "Carroll Valley", spencer: "Spencer Township", nashville: "Nashville", brunswick: "Brunswick County",
};
/** These get title and text as one block, so the rule can only read the block. */
const ONE_BLOCK = ["spencer", "nashville", "brunswick"];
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

const lists = {}, readers = {}, own = {}, changed = {};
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
    if (block) continue;
    const asPosted = await read(reader, [{ title: own_.title, body: own_.body, age }], now) === "clear";
    tally(own, `${reader}, now`, set, notice.truth, asPosted);
    tally(own, `${reader}, with the rule`, set, notice.truth, asPosted && obeys);
  }
}
console.log("Each cell: wrong \"no ban\" answers / full lifts left Unsure.");
table("The wording lists alone, given a plain lift title", lists);
table("Each reader, under its own plain lift title", readers);
table("Each reader, under the notice's own title", own);
if (process.env.SHOW) for (const [set, lines] of Object.entries(changed)) console.log(`\n${set}\n${lines.join("\n")}`);
process.exit(0);
