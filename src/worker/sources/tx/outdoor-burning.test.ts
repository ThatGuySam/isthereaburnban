// @ts-nocheck -- bun test types aren't installed.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import places from "../../../data/places.json";
import { countiesInState } from "../../counties";
import worker from "../../index";
import { cleanText, decodeEntities } from "../lib/html";
import { mergeSources } from "../merge";
import { sandbox } from "../pipeline-test-fixtures";
import { advancePublication, currentRun, planPublication } from "../publication";
import { SOURCES } from "../registry";
import { pollSource, readHeads } from "../state";
import { statutoryFailover } from "../statutory-fallback";
import { parseTxBurnGuide, TX_BURN_GUIDE, TX_BURN_GUIDE_DIGEST, TX_RULE_EVIDENCE, txHouseholdTrashRows, txOutdoorBurning, verifyTxCode } from "./outdoor-burning";

const code = JSON.parse(readFileSync(new URL("./fixtures/outdoor-burning-code-2026-12-27.json", import.meta.url), "utf8"));
const now = new Date("2026-12-28T10:00:00Z");
const DAY = 86_400_000;
const sentence = "Texas prohibits burning household trash outdoors where trash pickup is available, and city rules can be stricter";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; setSystemTime(); });
/** TCEQ's guide and the code copy as the poll sees them. */
function publisher({ guide = () => new Response("Forbidden", { status: 403 }), section = (id) => new Response(code[id], { headers: { "content-type": "text/html" } }) } = {}) {
  globalThis.fetch = async (url) => String(url) === TX_BURN_GUIDE ? guide() : section(String(url).split("SS-")[1]);
}
const pdf = (text) => () => new Response(`%PDF-1.7 ${text}`, { headers: { "content-type": "application/pdf" } });

test("the sentence rests on quoted passages of the code", () => {
  for (const [section, passage] of Object.entries(TX_RULE_EVIDENCE)) {
    expect(cleanText(decodeEntities(code[section].replace(/<[^>]+>/g, "")))).toContain(passage);
  }
  // The exceptions that keep the answer Unsure: most brush burning depends on a local ordinance, not on city limits.
  const text = cleanText(code["111-209"].replace(/<[^>]+>/g, ""));
  expect(text).toContain("subject to local ordinances that prohibit burning inside the corporate limits of a city or town");
  expect(code["111-219"]).toContain("when specified in any section of this subchapter");
});

test("only the reviewed guide edition yields the rule, for every Texas county", () => {
  const rows = parseTxBurnGuide(TX_BURN_GUIDE_DIGEST);
  expect(rows.map(({ fips }) => fips)).toEqual(countiesInState("TX").map(({ fips }) => fips));
  expect(rows[0]).toMatchObject({ status: "restricted", label: sentence, officialUrl: TX_BURN_GUIDE });
  expect(JSON.stringify(rows[0])).not.toMatch(/you (?:may|can) burn|is allowed|are allowed|permitted/i);
  expect(() => parseTxBurnGuide("0".repeat(64))).toThrow("guide changed");
});

test("the note keeps leaves inside the trash rule, as the code does", () => {
  const text = cleanText(decodeEntities(code["111-209"].replace(/<[^>]+>/g, "")));
  expect(text).toMatch(/that can be burned include such things as kitchen garbage, [^.]*grass, leaves, and branch trimmings\./);
  const [{ note }] = txHouseholdTrashRows();
  expect(note).toContain("Leaves, grass and branch trimmings from a home count as household waste too.");
  // No sentence may move yard waste to another part of the rule without saying where that part doesn't reach.
  for (const line of note.split(/(?<=\.) /).filter((line) => /leaves|brush|yard waste|trimmings/i.test(line) && /\bparts?\b/i.test(line))) {
    expect(line).toContain("but not in and around areas that miss federal air standards");
  }
  expect(note).toContain("where the city collects household trash at the home or authorizes a service that does");
  expect(note).toContain("private homes of up to three families");
  expect(note).toContain("City ordinances also apply");
  expect(note).not.toMatch(/\b(?:may|can) (?:be )?burn|allow|permit|legal/i);
});

test("a blocked guide needs all four matching code sections, inside the review window", async () => {
  publisher();
  const reply = await txOutdoorBurning.fetch({ now });
  expect(reply.fallback.reviewedAt).toBe(txOutdoorBurning.review.reviewedAt);
  expect(reply.rows).toHaveLength(254);
  expect(reply.rows[0].sourceUrl).toContain("SS-111-209");
  await expect(txOutdoorBurning.fetch({ now: new Date(reply.fallback.reviewBy) })).rejects.toThrow("outside its review window");
  publisher({ section: (id) => new Response(id === "111-209" ? code[id].replace("not provided or authorized", "not provided") : code[id]) });
  await expect(txOutdoorBurning.fetch({ now })).rejects.toThrow("text changed");
  publisher({ section: () => new Response("", { status: 503, headers: { "retry-after": "0" } }) });
  await expect(txOutdoorBurning.fetch({ now })).rejects.toThrow("503");
  publisher({ guide: pdf("a later edition") });
  await expect(txOutdoorBurning.fetch({ now })).rejects.toThrow("guide changed");
  expect(SOURCES).toContain(txOutdoorBurning);
});

test("the rule never enters a county decision, and a change on either route withholds it", () => {
  const input = { source: txOutdoorBurning, rows: txHouseholdTrashRows(), checked: now.toISOString(), lastGood: now.toISOString() };
  const { snapshot, transitions } = mergeSources(null, [input], now);
  expect([snapshot.counties, snapshot.changed, transitions]).toEqual([{}, {}, []]);
  expect(snapshot.cityRules).toHaveLength(1);
  expect(snapshot.cityRules[0].counties).toHaveLength(254);
  expect(mergeSources(null, [{ ...input, ruleChanged: true }], now).snapshot.cityRules).toBeUndefined();
  expect(mergeSources(null, [{ ...input, lastGood: new Date(+now - 15 * DAY).toISOString(), error: "HTTP 500" }], now).snapshot.cityRules).toBeUndefined();
});

/** One poll and publication of the real pipeline, then what the site serves. */
async function publish(box, source, at) {
  setSystemTime(at);
  await pollSource(box.env, source, +at, at);
  if (await planPublication(box.env, +at, at, [source], await readHeads(box.env.DB), box.sendNotices)) {
    for (let run; (run = await currentRun(box.env.DB));) await advancePublication(box.env, run, [source], box.sendNotices);
  }
}

/** An empty site with the real Austin page, and a reader that sees what a visitor gets. */
function site() {
  const box = sandbox();
  const austin = places.find((p) => p.name === "Austin" && p.state === "TX");
  const page = `<html data-answer-fips="${austin.counties}" data-city="Austin, TX" data-place-id="${austin.geoid}"><body><main data-hero><div data-status-slot data-fips="48453"></div></main></body></html>`;
  box.env.ASSETS = { fetch: async (request) => new URL(request.url).pathname.includes("/data/places/")
    ? new Response(readFileSync("public/data/places/a.json", "utf8")) : new Response(page, { headers: { "content-type": "text/html" } }) };
  const get = async (path) => (await worker.fetch(new Request(`https://burn.example${path}`), { ...box.env, KV: { ...box.env.KV } }, {})).text();
  return { box, get, shown: async () => (await get("/us/tx/city/austin/")).includes(`<strong>State rule</strong> · ${sentence}.`) };
}
const live = { ...txOutdoorBurning, fetch: async () => ({ rows: parseTxBurnGuide(TX_BURN_GUIDE_DIGEST) }) };

test("the published rule reaches the city page and API, and leaves when the guide changes", async () => {
  const { box, get } = site();

  await publish(box, live, now);
  expect(await get("/us/tx/city/austin/")).toContain(`<strong>State rule</strong> · ${sentence}.`);
  const answer = JSON.parse(await get("/api/v1/status?city=Austin&state=TX"));
  expect([answer.answer, answer.city.reports.at(-1).others.at(-1).kind]).toEqual(["unknown", "state rule"]);
  expect(await get("/api/v1/status?city=Austin&state=TX&format=text")).toContain(`State rule: ${sentence}. Source: Texas Commission`);
  const county = JSON.parse(await get("/api/v1/counties/48453"));
  expect([county.status, county.orders, county.sourceOutages]).toEqual(["unknown", undefined, undefined]);
  const bans = JSON.parse(await get("/api/v1/bans?state=TX"));
  expect([bans.counties, bans.sources, bans.unknownCount]).toEqual([[], [], 254]);
  expect(JSON.parse(await get("/api/v1/bans")).sources).toEqual([]);
  expect(JSON.parse(await get("/api/v1/map-status")).counties).toEqual({});

  // The hour the guide's file changes, the page falls back before anything is published again.
  const next = new Date(+now + DAY);
  publisher({ guide: pdf("a later edition") });
  setSystemTime(next);
  await pollSource(box.env, txOutdoorBurning, +next, next);
  expect(await get("/us/tx/city/austin/")).not.toContain("State rule");
  await publish(box, txOutdoorBurning, new Date(+next + 3_600_000));
  expect(await get("/us/tx/city/austin/")).not.toContain("State rule");
  // An unreachable guide can't bring a changed rule back.
  publisher();
  await publish(box, txOutdoorBurning, new Date(+next + 7_200_000));
  expect(await get("/us/tx/city/austin/")).not.toContain("State rule");
});

test("a changed code copy withholds the rule even while the guide still matches", async () => {
  const { box, shown } = site();
  await publish(box, live, now);
  expect(await shown()).toBe(true);
  const next = new Date(+now + DAY);
  // The real failover, with the guide's reviewed bytes standing in for the PDF.
  publisher({ section: (id) => new Response(id === "111-209" ? code[id].replace("not provided or authorized", "not provided") : code[id]) });
  const matching = { ...txOutdoorBurning, fetch: ({ now, monitorRoutes }) => statutoryFailover({
    now, monitorRoutes, reviewedAt: txOutdoorBurning.review.reviewedAt, reviewedRows: txHouseholdTrashRows,
    primary: { id: "tx-tceq-rg-049", fetch: async () => TX_BURN_GUIDE_DIGEST, parse: parseTxBurnGuide },
    secondary: { id: "tx-tac-lii", identity: "copy", changedMessage: "changed", verify: verifyTxCode },
  }) };
  setSystemTime(next);
  await pollSource(box.env, matching, +next, next);
  expect((await readHeads(box.env.DB)).get(txOutdoorBurning.id)).toMatchObject({ ruleChanged: true });
  expect(await shown()).toBe(false);
  await publish(box, matching, new Date(+next + 3_600_000));
  expect(await shown()).toBe(false);
});

test("a guide that stays blocked serves the rule only until the review expires", async () => {
  const { box, shown } = site();
  publisher();
  await publish(box, txOutdoorBurning, now);
  expect(await shown()).toBe(true);
  const { reviewBy } = (await readHeads(box.env.DB)).get(txOutdoorBurning.id).ruleReview;
  await publish(box, txOutdoorBurning, new Date(Date.parse(reviewBy) - 3_600_000));
  expect(await shown()).toBe(true);
  setSystemTime(new Date(reviewBy));
  expect(await shown()).toBe(false);
  await publish(box, txOutdoorBurning, new Date(Date.parse(reviewBy) + DAY));
  expect(await shown()).toBe(false);
});

for (const [name, guide, message] of [
  ["oversized", () => new Response(new Uint8Array(8_000_001), { headers: { "content-type": "application/pdf" } }), "exceeded 8000000 bytes"],
  ["an HTML page", () => new Response("<html><title>Page moved</title></html>", { headers: { "content-type": "text/html" } }), "Expected a PDF"],
]) {
  test(`a guide that comes back as ${name} is never read as the rule, and the last good check ages out`, async () => {
    const { box, shown } = site();
    publisher({ guide });
    await publish(box, txOutdoorBurning, now);
    expect((await readHeads(box.env.DB)).get(txOutdoorBurning.id).error).toContain(message);
    expect(await shown()).toBe(false);
    const good = new Date(+now + DAY);
    await publish(box, live, good);
    expect(await shown()).toBe(true);
    await publish(box, txOutdoorBurning, new Date(+good + 15 * DAY));
    expect(await shown()).toBe(false);
  });
}

test("a missing database row never keeps the rule up past its last good check", async () => {
  const { box, shown } = site();
  await publish(box, live, now);
  box.sqlite.exec("PRAGMA foreign_keys = OFF; DELETE FROM source_refresh; DELETE FROM source_payload;");
  setSystemTime(new Date(+now + 15 * DAY));
  expect(await shown()).toBe(false);
  // A check whose stored rows are gone stops publication rather than publishing an empty rule.
  const later = new Date(+now + 16 * DAY);
  await publish(box, live, later);
  expect(await shown()).toBe(true);
  box.sqlite.exec("DELETE FROM source_payload;");
  const failed = new Date(+later + DAY);
  setSystemTime(failed);
  publisher({ guide: pdf("a later edition") });
  await expect(publish(box, txOutdoorBurning, failed)).rejects.toThrow("source revision missing");
  expect(await shown()).toBe(false);
});
