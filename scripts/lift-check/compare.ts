// @ts-nocheck
// Compares the readers' current wording lists with the check in this folder. Run: bun scripts/lift-check/compare.ts
import recorded from "./recorded-lifts.json";
import { readNotice } from "./lift";
import writtenA from "./written-a.json";
import writtenB from "./written-b.json";

const PLACES = {
  solon: "Solon Township", laketown: "Laketown Township", battlecreek: "Battle Creek", grandledge: "Grand Ledge", eastlansing: "East Lansing", spencer: "Spencer Township",
  crawford: "Crawford County", nashville: "Nashville", garland: "Garland County", hotsprings: "Hot Springs", gatlinburg: "Gatlinburg", olmsted: "Olmsted County", carroll: "Carroll Valley",
  menomonee: "Menomonee Falls", nmparks: "Coyote Creek", brunswick: "Brunswick County", mountainview: "Mountain View", island: "Island County",
};
const sentence = (text) => text && text.replace(/[.!?]?$/, (end) => end || ".");
/** Title and text together, so a limit that only the title gives is seen. */
const whole = ({ title, body }, place) => [sentence(title ?? ""), body ?? ""].filter(Boolean).join(" ").replaceAll("{PLACE}", place);

if (process.env.LIFT_CHECK) {
  const { READERS, read, LIMITED_BODY, PLAIN_BODY } = await import("./readers");
  const own = (truth) => (body) => ({ truth, title: "", body });
  const sets = { tests: [...LIMITED_BODY.map(own("not")), ...PLAIN_BODY.map(own("lifted"))], a: writtenA, b: writtenB };
  const result = {};
  for (const [name, place] of Object.entries(PLACES)) for (const [set, notices] of Object.entries(sets)) {
    const count = ((result[name] ??= {})[set] = { wrong: 0, held: 0 });
    for (const notice of notices) {
      const { lift } = READERS[name];
      const text = whole(notice, place);
      const lead = ["crawford", "olmsted", "menomonee"].includes(name) ? `${lift.body} ` : "";
      const post = ["nashville", "spencer", "brunswick"].includes(name) ? { title: text, body: "" } : { title: lift.title, body: lead + text };
      const clear = await read(name, [{ ...post, age: 1 }]) === "clear";
      if (clear && notice.truth === "not") count.wrong++;
      if (!clear && notice.truth === "lifted") count.held++;
    }
  }
  console.log(JSON.stringify(result));
} else {
  const run = async (which) => JSON.parse(await new Response(Bun.spawn(["bun", import.meta.path], { env: { ...process.env, LIFT_CHECK: which } }).stdout).text());
  const [current, next] = await Promise.all([run("current"), run("new")]);
  console.log("Each cell: wrong \"no ban\" answers / full lifts left Unsure.\n");
  console.log("| Reader | Tests, now | Tests, new | Set A, now | Set A, new | Set B, now | Set B, new |\n| --- | --- | --- | --- | --- | --- | --- |");
  const cell = ({ wrong, held }) => `${wrong} / ${held}`;
  for (const name in current) console.log(`| ${name} | ${["tests", "a", "b"].flatMap((set) => [cell(current[name][set]), cell(next[name][set])]).join(" | ")} |`);

  const { limitsLift } = await import("../../src/worker/sources/lib/withheld");
  const rows = {};
  for (const [set, notices] of Object.entries({ recorded, "set A": writtenA, "set B": writtenB })) for (const notice of notices) {
    const name = notice.place ?? "Solon Township";
    const place = name.replace(/^(?:Town|City) of /, "(?:(?:Town|City) of )?") + (/County/.test(name) ? "(?:, colorado)?|(?:the )?county(?:-?wide)?" : "");
    const posted = notice.posted ?? "2026-11-19";
    const now = notice.posted ? new Date(Date.parse(posted) + 36 * 3_600_000) : new Date("2026-11-20T18:00:00Z");
    const text = whole(notice, name);
    const read = (part) => readNotice(part, { now, place, posted });
    const parts = read(text);
    const isLift = ({ kinds }) => kinds?.includes("lift");
    const current = !limitsLift(text, now, place, posted);
    const answers = {
      "Current wording lists": current,
      "New check": parts.every(({ kinds }) => kinds) && parts.some(isLift),
      "Current lists, and the text itself must have a lift sentence": current && read((notice.body || notice.title).replaceAll("{PLACE}", name)).some(isLift),
    };
    for (const [way, clear] of Object.entries(answers)) {
      const count = ((rows[way] ??= {})[set] ??= { wrong: 0, not: 0, held: 0, full: 0 });
      if (notice.truth === "lifted") { count.full++; if (!clear) count.held++; } else { count.not++; if (clear) count.wrong++; }
    }
  }
  console.log("\n| Way to read, given a plain lift title | Set | Wrong \"no ban\" | Full lifts left Unsure |\n| --- | --- | --- | --- |");
  for (const [way, sets] of Object.entries(rows)) for (const [set, { wrong, not, held, full }] of Object.entries(sets)) console.log(`| ${way} | ${set} | ${wrong} of ${not} | ${held} of ${full} |`);
}
