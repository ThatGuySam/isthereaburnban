// @ts-nocheck -- loads a test file, and bun test types aren't installed.
// The real readers, each with a made-up page to post notices on, as `lift-wording.test.ts` builds them. With `LIFT_CHECK=new` in the
// environment they all use the check in this folder. Nothing in src changes: the swap happens while Bun loads the files.
import { plugin } from "bun";

const lib = `${import.meta.dir}/lift.ts`;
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
    if (process.env.LIFT_CHECK === "new") build.onLoad({ filter: /sources\/lib\/withheld\.ts$/ }, async ({ path }) => ({
      loader: "ts",
      contents: `import { endsBan, onlySafe, plainEnding } from ${JSON.stringify(lib)};\n${(await Bun.file(path).text())
        .replace(/export (const|function) (limitsLift|soundsLikeLift|liftsInText|plainLiftEnding)\b/g, "export $1 current_$2")}${swap}`,
    }));
  },
});
export const { READERS, read, LIMITED_BODY, PLAIN_BODY } = await import("../../src/worker/sources/lift-wording.test.ts");
