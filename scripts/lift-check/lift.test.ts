// @ts-nocheck -- bun test types aren't installed.
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { endsBan } from "./lift";
import recorded from "./recorded-lifts.json";

const now = new Date("2026-11-20T18:00:00Z");
const ends = (text, posted = "2026-11-19", place = "Solon(?: Township)?") => endsBan(text, { now, place, posted });

test.each([
  "The burn ban has been lifted.", "Burn Ban Lifted!", "Due to recent rain, the Fire Chief has lifted the burn ban for Solon Township.",
  "The burn ban is lifted effective November 18. Burn permits are now available.", "The burn ban has been lifted. Thank you for your patience.",
  "The burn ban has been lifted as of 8 a.m. today.",
])("ends the ban: %s", (text) => expect(ends(text)).toBe(true));
test.each([
  "The burn ban has been lifted effective November 30.", "The burn ban is lifted effective March 1.", "The burn ban has been lifted as of 11 a.m. November 20.", "The burn ban will be lifted.",
  "The burn ban has been lifted for Nelson Township.", "The state burn ban has been lifted.", "The burn ban has been lifted for campfires.", "Is the burn ban lifted?",
  "The burn ban has been lifted. Burn permits will be available again.", "If you have permits, the burn ban has been lifted.", "Thank you for following the burn ban.",
  "The burn ban has been lifted. Anything nobody listed.", `The burn ban has been lifted. ${"Thank you. ".repeat(600)}Campfires only.`,
])("leaves it Unsure: %s", (text) => expect(ends(text)).toBe(false));

test("no recorded partial lift ends a ban", () => {
  for (const { place, posted, title, body } of recorded.filter(({ truth }) => truth === "not")) {
    expect([place, endsBan(`${title}. ${body}`, { now: new Date(Date.parse(posted) + 36 * 3_600_000), place, posted })]).toEqual([place, false]);
  }
});

/** Runs each pattern and the whole check over long, awkward text. Prints the slowest time of each in milliseconds. */
const TIMING = `
import { PATTERNS, readNotice } from ${JSON.stringify(join(import.meta.dir, "lift.ts"))};
const bits = ["a", "a ", "-", "a-", "a.", "1", "1/", "1:", "(", "*", "the ", "all ", "outdoor ", "open burn ", "the rain ", "due to the rain and ", "ourplace ", "for all of the ourplace ", "burn ban is now ", "the ban has been ",
  "no open burning ", "burning allowe ", "effective on ", "at 1 pm ", "Nov 1, ", "Monday Nov 1 ", "Mon - ", "Chief Aa ", "555-", "555 555 ", "and ", "a, ", "weather and ", "the burn ban is lifted due to rain and "];
const long = bits.flatMap((bit) => [bit.repeat(Math.ceil(5900 / bit.length)), "the burn ban is lifted " + bit.repeat(Math.ceil(5800 / bit.length)) + "!"]).concat(
  bits.flatMap((a) => bits.map((b) => (a + b).repeat(Math.floor(2900 / (a + b).length)))));
const timed = (run) => { const start = performance.now(); run(); return performance.now() - start; };
// A slow first run can be the machine's, so only a time that repeats counts.
const slowest = (run) => Math.max(...long.map((text) => { const first = timed(() => run(text)); return first < 20 ? first : Math.min(first, timed(() => run(text)), timed(() => run(text))); }));
const notice = { now: new Date("2026-11-20T18:00:00Z"), posted: "2026-11-19", place: "Solon(?: Township)?" };
console.log(JSON.stringify({ patterns: Math.max(...PATTERNS.map((pattern) => slowest((text) => text.match(pattern)))), whole: slowest((text) => readNotice(text, notice)) }));
`;
test.each(["node", "bun"])("every pattern stays fast on long and awkward text under %s", async (runtime) => {
  const folder = await mkdtemp(join(tmpdir(), "lift-timing-"));
  try {
    await Bun.write(join(folder, "entry.ts"), TIMING);
    const built = await Bun.build({ entrypoints: [join(folder, "entry.ts")], outdir: folder, naming: "timing.mjs", target: "node" });
    expect(built.success).toBe(true);
    const run = Bun.spawn([runtime, join(folder, "timing.mjs")], { stdout: "pipe", stderr: "inherit" });
    const { patterns, whole } = JSON.parse(await new Response(run.stdout).text());
    if (process.env.SHOW_TIMES) console.log(runtime, { patterns, whole });
    expect(patterns).toBeLessThan(100);
    expect(whole).toBeLessThan(250);
  } finally {
    await rm(folder, { recursive: true });
  }
}, 60_000);
