// @ts-nocheck
// The real readers, with the rule wired into every reader that can take a lift from a title, when RULE=on. Nothing in src changes:
// the edits happen while Bun loads the files, and a reader that no longer matches its edit stops the run.
import { plugin } from "bun";

const rule = `import { passes } from ${JSON.stringify(`${import.meta.dir}/says-lifted.ts`)};\n`;
const EDITS = {
  "mi/local-notices.ts": [["if (lifts && !limitsLift(", "if (lifts && passes(notice) && !limitsLift("], ['"Laketown(?: Township)?", notice.published)) && !', '"Laketown(?: Township)?", notice.published)) && passes(notice) && !']],
  "mi/civicplus-notices.ts": [["if (lifts && !limitsLift(", "if (lifts && passes(article) && !limitsLift("]],
  "mi/east-lansing-news.ts": [["latest.published) && !limitsLift(", "latest.published) && passes({ title, body }) && !limitsLift("]],
  "ar/county-alerts.ts": [["if (lift.test(alert.title) && !", "if (lift.test(alert.title) && passes({ title: alert.title, body: alert.text }) && !"]],
  "tn/gatlinburg.ts": [["if (lifts(article.title, now, article.date) && !", 'if (lifts(article.title, now, article.date) && passes({ title: article.title, body: article.paragraphs.join("\\n") }) && !']],
  "mo/mountain-view.ts": [["|| limitsLift(text,", "|| !passes({ title, body: text }) || limitsLift(text,"]],
  "il/crawford.ts": [["|\\bcounty-?wide\\b/i.test(title)));", "|\\bcounty-?wide\\b/i.test(title))) && passes({ title, body });"]],
  "wa/county-status.ts": [["US_ZONES.Pacific).date && !limitsLift(notice.text", "US_ZONES.Pacific).date && passes({ title: notice.title, body: notice.text }) && !limitsLift(notice.text"]],
};
plugin({
  name: "readers",
  setup(build) {
    // The made-up page for each reader comes from `lift-wording.test.ts`.
    build.onLoad({ filter: /lift-wording\.test\.ts$/ }, async ({ path }) => {
      const [head] = (await Bun.file(path).text()).replace(/^import .* from "bun:test";$/m, "").split("/** Every place each reader wrongly says");
      return { loader: "ts", contents: `${head}\nexport { READERS, read };` };
    });
    if (process.env.RULE === "on") build.onLoad({ filter: new RegExp(`sources/(?:${Object.keys(EDITS).join("|").replaceAll(".", "\\.")})$`) }, async ({ path }) => {
      let text = await Bun.file(path).text();
      for (const [from, to] of EDITS[path.split("/sources/")[1]]) {
        if (text.split(from).length !== 2) throw new Error(`${path}: the edit no longer fits`);
        text = text.replace(from, () => to);
      }
      return { loader: "ts", contents: rule + text };
    });
  },
});

/** Runs a script once with each setting and returns what each printed last. */
export async function both(script) {
  return Promise.all(["off", "on"].map(async (RULE) => {
    const run = Bun.spawn(["bun", script], { env: { ...process.env, RULE }, stdout: "pipe", stderr: "inherit" });
    const text = await new Response(run.stdout).text();
    if (await run.exited) throw new Error(`${script} failed with the rule ${RULE}`);
    return JSON.parse(text.trim().split("\n").at(-1));
  }));
}
