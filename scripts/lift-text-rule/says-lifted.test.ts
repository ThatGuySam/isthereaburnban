// @ts-nocheck -- bun test types aren't installed.
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { passes, saysLifted } from "./says-lifted";

test.each([
  "The burn ban has been lifted.", "The Fire Chief has lifted the burn ban.", "Commissioners voted to lift the burn ban.", "BURN BAN LIFTED AS OF 1/21/2026.",
  "There is no burn ban in effect.", "The county is no longer under a burn ban.", "The ban we set on Oct. 22 has been removed.", "Rain came. The ban's off.",
])("says lifted: %s", (text) => expect(saysLifted(text)).toBe(true));
test.each([
  "", "Click here for the full CANCELLATION (pdf)", "Burn permits are available again.", "Burning is now allowed.", "The burn ban has not been lifted.", "The burn ban will be lifted Monday.",
  "No burning until the ban is lifted.", "Is the burn ban lifted?", "The ban is lifted once we get an inch of rain.", "The burn ban has been extended.",
])("doesn't say lifted: %s", (text) => expect(saysLifted(text)).toBe(false));
test("the title counts only when there is no text", () => {
  expect(passes({ title: "Burn Ban Lifted", body: " " })).toBe(true);
  expect(passes({ title: "Burn Ban Lifted", body: "See our Facebook page." })).toBe(false);
});

const TIMING = `
import { PATTERNS, saysLifted } from ${JSON.stringify(join(import.meta.dir, "says-lifted.ts"))};
const bits = ["a", "a ", "-", "a-", "a.", "the ", "ban ", "burn ban ", "no ", "no open ", "order prohibiting ", "order banning a ", "lifted ", "lifting ", "is ", "if ", "once ", "ends ", "voted to ", "ban is ", "stage 1 ", "not in ", "'", "called ", "fire ", " ", "\\n", "ban a ", "lifts a "];
const long = bits.flatMap((bit) => [bit.repeat(Math.ceil(5900 / bit.length)), "the burn ban " + bit.repeat(Math.ceil(5900 / bit.length)) + "!", ...bits.map((next) => (bit + next).repeat(Math.floor(5900 / (bit + next).length)))]);
const timed = (run) => { const start = performance.now(); run(); return performance.now() - start; };
// A slow first run can be the machine's, so only a time that repeats counts.
const slowest = (run) => Math.max(...long.map((text) => Math.min(timed(() => run(text)), timed(() => run(text)), timed(() => run(text)))));
console.log(JSON.stringify({ texts: long.length, patterns: Math.max(...PATTERNS.map((pattern) => slowest((text) => text.match(pattern)))), whole: slowest(saysLifted) }));
`;
test.each(["node", "bun"])("stays fast on long and awkward text under %s", async (runtime) => {
  const folder = await mkdtemp(join(tmpdir(), "lift-rule-timing-"));
  try {
    await Bun.write(join(folder, "entry.ts"), TIMING);
    expect((await Bun.build({ entrypoints: [join(folder, "entry.ts")], outdir: folder, naming: "timing.mjs", target: "node" })).success).toBe(true);
    const run = Bun.spawn([runtime, join(folder, "timing.mjs")], { stdout: "pipe", stderr: "inherit" });
    const times = JSON.parse(await new Response(run.stdout).text());
    if (process.env.SHOW_TIMES) console.log(runtime, times);
    expect(times.patterns).toBeLessThan(50);
    expect(times.whole).toBeLessThan(50);
  } finally {
    await rm(folder, { recursive: true });
  }
}, 60_000);
