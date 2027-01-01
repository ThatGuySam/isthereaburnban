// @ts-nocheck -- loads a test file, and bun test types aren't installed.
// The real readers, each with a made-up page to post notices on, as `lift-wording.test.ts` builds them. `LIFT_CHECK` in the environment picks
// how they read a lift: "new" is the check in this folder, and "text" keeps the current lists but also wants a sentence in the notice's own text that
// lifts the ban. Nothing in src changes: the swap happens while Bun loads the files.
import { plugin } from "bun";

const lib = `${import.meta.dir}/lift.ts`;
/** Gatlinburg and Olmsted test one paragraph at a time and Crawford tests its title too, so each gets the new condition on its whole text. */
const WHOLE_TEXT = {
  "gatlinburg.ts": [["lifts(article.title, now, article.date) && !article", 'lifts(article.title, now, article.date) && liftSentence(article.paragraphs.join(" "), now, "(?:City of )?Gatlinburg", article.date) && !article']],
  "olmsted.ts": [["&& !limited);", '&& !limited && liftSentence(text.map(({ text }) => text).join(" "), now, "Olmsted County", notice.day));']],
  "crawford.ts": [["!limitsLift(body, now,", '!textLimits(body, now,']],
};
const swap = `
export const limitsLift = (text, now, place, posted) => !onlySafe(text, { now, place, posted });
export const soundsLikeLift = (text, now, place, posted) => endsBan(text, { now, place, posted });
export const liftsInText = soundsLikeLift;
export const plainLiftEnding = (text, now, posted) => plainEnding(text, { now, posted });
`;
plugin({
  name: "lift-check",
  setup(build) {
    build.onLoad({ filter: /lift-wording\.test\.ts$/ }, async ({ path }) => {
      const [head] = (await Bun.file(path).text()).replace(/^import .* from "bun:test";$/m, "").split("/** Every place each reader wrongly says");
      return { loader: "ts", contents: `${head}\nexport { READERS, read, LIMITED_BODY, PLAIN_BODY };` };
    });
    if (process.env.LIFT_CHECK === "text") {
      build.onLoad({ filter: /sources\/lib\/withheld\.ts$/ }, async ({ path }) => ({
        loader: "ts",
        contents: `import { readNotice } from ${JSON.stringify(lib)};\n${await Bun.file(path).text()}
export const liftSentence = (text, now, place, posted) => readNotice(text, { now, place, posted }).some(({ kinds }) => kinds?.includes("lift"));
export const textLimits = (text, now, place, posted) => limitsLift(text, now, place, posted) || !liftSentence(text, now, place, posted);`,
      }));
      build.onLoad({ filter: /sources\/[a-z]{2}\/[\w-]+\.ts$/ }, async ({ path }) => {
        let contents = await Bun.file(path).text();
        const own = WHOLE_TEXT[path.split("/").at(-1)];
        for (const [from, to] of own ?? []) {
          if (contents.split(from).length !== 2) throw new Error(`${path}: changed since this comparison was written`);
          contents = contents.replace(from, to);
        }
        // Everywhere else the one use of limitsLift reads the notice's whole text.
        contents = own ? contents.replace(/^import \{(.*\blimitsLift\b)/m, "import { liftSentence, textLimits,$1") : contents.replace(/\blimitsLift\b/g, "textLimits");
        return { loader: "ts", contents };
      });
    }
    if (process.env.LIFT_CHECK === "new") build.onLoad({ filter: /sources\/lib\/withheld\.ts$/ }, async ({ path }) => ({
      loader: "ts",
      contents: `import { endsBan, onlySafe, plainEnding } from ${JSON.stringify(lib)};\n${(await Bun.file(path).text())
        .replace(/export (const|function) (limitsLift|soundsLikeLift|liftsInText|plainLiftEnding)\b/g, "export $1 current_$2")}${swap}`,
    }));
  },
});
export const { READERS, read, LIMITED_BODY, PLAIN_BODY } = await import("../../src/worker/sources/lift-wording.test.ts");
