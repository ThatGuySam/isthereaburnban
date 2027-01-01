// @ts-nocheck
// Compares the readers' current wording lists with the check in this folder. Run: bun scripts/lift-check/compare.ts
import recorded from "./recorded-lifts.json";
import { readNotice } from "./lift";
import writtenA from "./written-a.json";
import writtenB from "./written-b.json";
import writtenC from "./written-c.json";
import writtenD from "./written-d.json";

const PLACES = {
  solon: "Solon Township", laketown: "Laketown Township", battlecreek: "Battle Creek", grandledge: "Grand Ledge", eastlansing: "East Lansing", spencer: "Spencer Township",
  crawford: "Crawford County", nashville: "Nashville", garland: "Garland County", hotsprings: "Hot Springs", gatlinburg: "Gatlinburg", olmsted: "Olmsted County", carroll: "Carroll Valley",
  menomonee: "Menomonee Falls", nmparks: "Coyote Creek", brunswick: "Brunswick County", mountainview: "Mountain View", island: "Island County",
};
const sentence = (text) => text && text.replace(/[.!?]?$/, (end) => end || ".");
/** Title and text together, for a reader that gets one block of text. */
const whole = ({ title, body }, place) => [sentence(title ?? ""), body ?? ""].filter(Boolean).join(" ").replaceAll("{PLACE}", place);

/** A looser lift sentence, thought of after every set was read. Its scores are only a hint. */
const LOOSE = [
  /\b(?:bans?|restrictions?|prohibition|moratorium|suspension|burn order)\b.*\b(?:lifted|rescinded|repealed|removed|cancell?ed|terminated|ended|over|off|no longer)\b/i,
  /\b(?:lifted|lifts|lifting|rescinded|ended|removed|cancell?ed)\b.*\b(?:bans?|restrictions?|prohibition|moratorium|suspension)\b/i,
  /\bburning\b.*\b(?:now|again)\b.*\b(?:allowed|permitted)\b|\bmay (?:now |again )?(?:resume|burn)\b/i,
];

if (process.env.LIFT_CHECK) {
  const { READERS, read, LIMITED_BODY, PLAIN_BODY } = await import("./readers");
  const own = (truth) => (body) => ({ truth, title: "", body });
  const sets = { tests: [...LIMITED_BODY.map(own("not")), ...PLAIN_BODY.map(own("lifted"))], a: writtenA, b: writtenB, c: writtenC, d: writtenD };
  const result = {};
  for (const [name, place] of Object.entries(PLACES)) for (const [set, notices] of Object.entries(sets)) {
    const count = ((result[name] ??= {})[set] = { wrong: 0, held: 0 });
    for (const notice of notices) {
      const { lift } = READERS[name];
      // Crawford, Olmsted and Menomonee Falls already want their own lift sentence in the text, so each notice follows theirs.
      const lead = ["crawford", "olmsted", "menomonee"].includes(name) ? `${lift.body} ` : "";
      const body = lead + notice.body.replaceAll("{PLACE}", place);
      const post = ["nashville", "spencer", "brunswick"].includes(name) ? { title: whole(notice, place), body: "" } : { title: lift.title, body };
      const clear = await read(name, [{ ...post, age: 1 }]) === "clear";
      if (clear && notice.truth === "not") count.wrong++;
      if (!clear && notice.truth === "lifted") count.held++;
    }
  }
  console.log(JSON.stringify(result));
} else {
  const run = async (which) => JSON.parse(await new Response(Bun.spawn(["bun", import.meta.path], { env: { ...process.env, LIFT_CHECK: which } }).stdout).text());
  const ways = { now: "current", new: "new", text: "text" };
  const results = Object.fromEntries(await Promise.all(Object.entries(ways).map(async ([label, way]) => [label, await run(way)])));
  console.log("Each cell: wrong \"no ban\" answers / full lifts left Unsure.");
  const cell = ({ wrong, held }) => `${wrong} / ${held}`;
  for (const [set, name] of Object.entries({ tests: "the tests", a: "set A", b: "set B", c: "set C", d: "set D" })) {
    console.log(`\n| Reader, ${name} | Current lists | New check | Text rule |\n| --- | --- | --- | --- |`);
    for (const reader in PLACES) console.log(`| ${reader} | ${Object.keys(ways).map((way) => cell(results[way][reader][set])).join(" | ")} |`);
  }

  const { limitsLift } = await import("../../src/worker/sources/lib/withheld");
  const rows = {};
  for (const [set, notices] of Object.entries({ recorded, "set A": writtenA, "set B": writtenB, "set C": writtenC, "set D": writtenD })) for (const notice of notices) {
    const name = notice.place ?? "Solon Township";
    const place = name.replace(/^(?:Town|City) of /, "(?:(?:Town|City) of )?") + (/County/.test(name) ? "(?:, colorado)?|(?:the )?county(?:-?wide)?" : "");
    const posted = notice.posted ?? "2026-11-19";
    const now = notice.posted ? new Date(Date.parse(posted) + 36 * 3_600_000) : new Date("2026-11-20T18:00:00Z");
    const text = whole(notice, name);
    const read = (part) => readNotice(part, { now, place, posted });
    const parts = read(text);
    const isLift = ({ kinds }) => kinds?.includes("lift");
    const current = !limitsLift(text, now, place, posted);
    const own = (notice.body || notice.title).replaceAll("{PLACE}", name);
    const answers = {
      "Current wording lists": current,
      "New check": parts.every(({ kinds }) => kinds) && parts.some(isLift),
      "Current lists, and the text itself must have a lift sentence": current && read(own).some(isLift),
      "Current lists, and the text must mention a lift (looser)": current && own.split(/(?<=[.!?])\s+|\n+/).some((part) => LOOSE.some((pattern) => pattern.test(part))),
    };
    for (const [way, clear] of Object.entries(answers)) {
      const count = ((rows[way] ??= {})[set] ??= { wrong: 0, not: 0, held: 0, full: 0 });
      if (notice.truth === "lifted") { count.full++; if (!clear) count.held++; } else { count.not++; if (clear) count.wrong++; }
    }
  }
  console.log("\n| Way to read, given a plain lift title | Set | Wrong \"no ban\" | Full lifts left Unsure |\n| --- | --- | --- | --- |");
  for (const [way, sets] of Object.entries(rows)) for (const [set, { wrong, not, held, full }] of Object.entries(sets)) console.log(`| ${way} | ${set} | ${wrong} of ${not} | ${held} of ${full} |`);
}
