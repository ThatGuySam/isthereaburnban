// @ts-nocheck -- bun test types are not installed.
import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import places from "../../../data/places.json";
import { cityAnswer } from "../../city-answer";
import { SNAPSHOT_KEY } from "../../env";
import worker from "../../index";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { SOURCES } from "../registry";
import { sourceInputs } from "../state";
import { isBurnNotice, msClintonNotices, parseClintonNotices } from "./clinton";

const text = readFileSync(new URL("./fixtures/clinton-posts-2026-12-27.json", import.meta.url), "utf8");
const posts = () => JSON.parse(text);
const captured = new Date("2026-12-27T09:11:12Z");
const HOUR = 3_600_000;
const later = (hours) => new Date(captured.getTime() + hours * HOUR);
const post = (title, content, over = {}) => ({ id: 6000, date_gmt: "2026-12-20T15:00:00", modified_gmt: "2026-12-20T15:00:00",
  link: "https://clintonms.org/new-post/", title: { rendered: title }, content: { rendered: `<p>${content}</p>` }, ...over });
const statusOf = (data) => parseClintonNotices(data, captured).rows.map(({ status }) => status);
const edit = (change) => { const data = posts(); change(data[0]); return data; };

const hinds = places.filter(({ state, counties }) => state === "MS" && counties.includes("28049"));
const cityOf = ({ geoid, name, counties }) => ({ id: geoid, name, counties });
const clinton = cityOf(hinds.find(({ name }) => name === "Clinton"));
const forestry = (at) => ({ source: SOURCES.find(({ id }) => id === "ms"), checked: at.toISOString(),
  rows: [...new Set(hinds.flatMap(({ counties }) => counties))].map((fips) => ({
    fips, state: "MS", county: statusFor({ counties: {}, sources: [] }, fips).county, status: "none", label: "No county burn ban listed", since: null, expires: null,
    sourceUpdated: null, sourceName: "Mississippi Forestry Commission", sourceUrl: "https://www.mfc.ms.gov/", officialUrl: "https://www.mfc.ms.gov/",
  })) });
const forestryOnly = (at = captured) => mergeSources(null, [forestry(at)], at).snapshot;
/** Poll the real source, with the city's site returning `reply`, and publish it beside the forestry feed. */
async function publish(reply, at = captured, prev = null) {
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => reply === null ? new Response("down", { status: 503 }) :
    new Response(JSON.stringify(reply), { headers: { date: new Date().toUTCString(), "content-type": "application/json" } }));
  try {
    return mergeSources(prev, [forestry(at), ...await sourceInputs([msClintonNotices], prev, at)], at).snapshot;
  } finally {
    fetch.mockRestore();
  }
}
const ask = (snapshot, at = captured, city = clinton) => cityAnswer(city, () => snapshot, at.getTime());

test("the reviewed ban is reported with its date and no end date", () => {
  const { rows, pendingReview } = parseClintonNotices(posts(), captured);
  expect(rows).toEqual([expect.objectContaining({
    fips: "28049", status: "ban", scope: "part", scopeNote: "City of Clinton", since: "2026-10-12", expires: null,
    label: "City of Clinton burn ban posted October 12, 2026, until further notice",
    officialUrl: "https://clintonms.org/city-of-clinton-issues-burn-ban/",
  })]);
  expect(rows[0].validUntil).toBeUndefined();
  expect(pendingReview).toBeUndefined();
});

test("newer unrelated posts and older bans change nothing", () => {
  const marker = posts().find(({ title }) => title.rendered.includes("Historical Markers"));
  const recent = { id: 6000, date_gmt: "2026-12-20T15:00:00", modified_gmt: "2026-12-20T15:00:00" };
  for (const item of [
    { ...marker, ...recent },
    { ...posts().find(({ title }) => title.rendered.includes("Election Day")), ...recent },
    post("Winter Safety Tips", "Dry leaves allow fires to spread. Never leave burning candles unattended. The food bank and the school band need volunteers."),
    post("Fire Department Responds", "Crews found a burning car on Auburn Drive. No one was hurt."),
  ]) expect([item.title.rendered, statusOf([item, ...posts()])]).toEqual([item.title.rendered, ["ban"]]);
  expect(statusOf(posts().slice(0, 1))).toEqual(["ban"]);
  // Without the ban post, the expired March ban and the 2023 bans don't stand in for it.
  expect(statusOf(posts().slice(1))).toEqual(["unknown"]);
});

test("any newer notice about burning is unconfirmed and asks for a review", () => {
  for (const [title, body] of [
    ["City of Clinton Lifts Burn Ban", "The City of Clinton burn ban has been lifted, effective immediately."],
    ["Burn Ban Lifted", "The Hinds County burn ban has been lifted, but the City of Clinton burn ban continues."],
    ["Burn Ban Lifted", "The burn ban has been lifted in part."],
    ["Burn Ban Lifted", "The burn ban is lifted on January 2, 2027."],
    ["Burn Ban Lifted", "Reports that the burn ban has been lifted are false."],
    ["Burn Ban Lifted", "The burn ban has been lifted. Update: the ban is reinstated."],
    ["Burn Ban Extended Through January 15", "The ban stays in place."],
    ["Fire Department News", "Burn permits are available again."],
    ["Fire Department News", "The City of Clinton has banned all burning until further notice."],
    ["Fire Department News", "All burning is prohibited within city limits."],
    ["Fire Department News", "Outdoor burning isn&#8217;t allowed this week."],
    ["Fire Department News", "No burning until it rains."],
    ["Burning Leaves", "This is <strong>prohibited</strong>."],
    ["City of Clinton Issues Burn Ban", posts()[0].content.rendered],
  ]) {
    const { rows, pendingReview } = parseClintonNotices([post(title, body), ...posts()], captured);
    expect([title, body, rows.map(({ status }) => status)]).toEqual([title, body, ["unknown"]]);
    expect(pendingReview).toEqual({ key: "post-6000", detail: "Clinton, MS: review burn notice https://clintonms.org/new-post/" });
  }
  // The notice still counts after an unrelated post, and an older ban post edited since October counts as new.
  expect(statusOf([post("Parade", "See the burning torch.", { id: 6001 }), post("Notice", "Burn ban lifted."), ...posts()])).toEqual(["unknown"]);
  const edited = posts();
  edited[1].modified_gmt = "2026-12-20T15:00:00";
  expect(statusOf(edited)).toEqual(["unknown"]);
});

test("a changed or missing ban post is unconfirmed, never Yes or Nope", () => {
  for (const data of [
    edit((ban) => { ban.content.rendered += "<p>UPDATE: lifted</p>"; }),
    edit((ban) => { ban.content.rendered = ban.content.rendered.replace("until further notice", "in some areas"); }),
    edit((ban) => { ban.title.rendered = "Burn Ban Lifted"; }),
    // An edit that only swaps an image leaves the words alone.
    edit((ban) => { ban.modified_gmt = "2026-12-20T15:00:00"; }),
  ]) expect(parseClintonNotices(data, captured)).toMatchObject({ rows: [{ status: "unknown" }], pendingReview: { key: "changed" } });
  expect(parseClintonNotices([], captured)).toMatchObject({ rows: [{ status: "unknown" }], pendingReview: { key: "missing" } });
  expect(() => parseClintonNotices({ code: "rest_no_route" }, captured)).toThrow();
  expect(() => parseClintonNotices([post("Burn Ban", "", { link: "https://example.com/" })], captured)).toThrow("date or link");
  expect(() => parseClintonNotices([post("Burn Ban", "", { date_gmt: "2027-01-01T00:00:00" })], captured)).toThrow("date or link");
});

test("Clinton answers Yes, Hinds County is Limited, and other cities in the county keep their answers", async () => {
  const [before, after] = [forestryOnly(), await publish(posts())];
  expect(ask(after)).toMatchObject({ status: "ban", sentence: "City of Clinton burn ban posted October 12, 2026, until further notice",
    reports: [{ basis: "city", since: "2026-10-12", expires: null, sourceName: "City of Clinton", officialUrl: "https://clintonms.org/city-of-clinton-issues-burn-ban/" }] });
  expect(statusFor(after, "28049", captured.getTime())).toMatchObject({ status: "restricted", scopedBan: true, label: "Burn ban in City of Clinton",
    countywide: { status: "none" }, orders: [{ sourceId: "ms-clinton-burn-notices", status: "ban" }] });
  const others = hinds.filter(({ geoid }) => geoid !== clinton.id);
  expect(others.map(({ name }) => name)).toContain("Jackson");
  for (const place of others) {
    expect(ask(after, captured, cityOf(place))).toEqual(ask(before, captured, cityOf(place)));
    expect(JSON.stringify(ask(after, captured, cityOf(place)))).not.toContain("Clinton");
  }
});

test("a Clinton ZIP answers Limited and names the city's ban", async () => {
  const now = new Date();
  const zip = async (snapshot) => {
    const env = { SITE_URL: "https://burn.example", DB: { prepare: () => ({ first: async () => null }) },
      KV: { get: async (key) => key === SNAPSHOT_KEY ? snapshot : null },
      ASSETS: { fetch: async () => new Response(readFileSync("public/zip/390.json", "utf8")) } };
    return (await worker.fetch(new Request("https://burn.example/api/v1/status?zip=39056"), env, {})).json();
  };
  expect((await zip(forestryOnly(now))).answer).toBe("none");
  expect(await zip(await publish(posts(), now))).toMatchObject({ answer: "restricted",
    results: [{ fips: "28049", status: "restricted", label: "Burn ban in City of Clinton", officialUrl: "https://clintonms.org/city-of-clinton-issues-burn-ban/" }] });
});

test("no later check turns Clinton back to Nope", async () => {
  const banned = await publish(posts());
  // Within the freshness window the last verified ban stands. After that it is Unsure.
  for (const [hours, status] of [[6, "ban"], [12, "unknown"], [24 * 15, "unknown"], [24 * 179, "unknown"]]) {
    expect([hours, ask(await publish(null, later(hours), banned), later(hours)).status]).toEqual([hours, status]);
  }
  for (const reply of [[], posts().slice(1), [post("Burn Ban Lifted", "The burn ban has been lifted."), ...posts()]]) {
    const answer = ask(await publish(reply, later(6), banned), later(6));
    expect([answer.status, answer.sentence]).toEqual(["unknown", "We can't confirm Clinton's rule right now."]);
  }
});

test("the captured posts parse under SPEED_LIMIT_MS p95", () => {
  const run = () => parseClintonNotices(posts(), captured);
  for (let i = 0; i < 10; i++) run();
  const samples = Array.from({ length: 30 }, () => {
    const start = process.threadCpuUsage();
    run();
    const { user, system } = process.threadCpuUsage(start);
    return (user + system) / 1_000;
  }).sort((a, b) => a - b);
  expect(samples[28]).toBeLessThan(SPEED_LIMIT_MS);
});

test("a very long post is read in one pass", () => {
  // A quadratic scan of these 400,000 words would take minutes.
  const start = performance.now();
  expect(isBurnNotice("burn lawn ".repeat(200_000))).toBe(false);
  expect(performance.now() - start).toBeLessThan(2_000);
});
