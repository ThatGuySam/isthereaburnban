// @ts-nocheck -- bun test types are not installed.
import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import places from "../../../data/places.json";
import { cityAnswer } from "../../city-answer";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { SOURCES } from "../registry";
import { sourceInputs } from "../state";
import { msClintonNotices, parseClintonNotices } from "./clinton";

const text = readFileSync(new URL("./fixtures/clinton-posts-2026-12-27.json", import.meta.url), "utf8");
const posts = () => JSON.parse(text);
const captured = new Date("2026-12-27T08:28:22Z");
const HOUR = 3_600_000;
const later = (hours) => new Date(captured.getTime() + hours * HOUR);
const post = (title, content, over = {}) => ({ id: 6000, date_gmt: "2026-12-20T15:00:00", link: "https://clintonms.org/new-post/",
  title: { rendered: title }, content: { rendered: `<p>${content}</p>` }, ...over });
const lift = post("City of Clinton Lifts Burn Ban", "The City of Clinton burn ban has been lifted, effective immediately. A burn permit is still required.");
const statusOf = (data) => parseClintonNotices(data, captured).rows.map(({ status }) => status);
const edit = (change) => { const data = posts(); change(data[0]); return data; };

const hinds = places.filter(({ state, counties }) => state === "MS" && counties.includes("28049"));
const cityOf = ({ geoid, name, counties }) => ({ id: geoid, name, counties });
const clinton = cityOf(hinds.find(({ name }) => name === "Clinton"));
const forestry = (status, at) => ({ source: SOURCES.find(({ id }) => id === "ms"), checked: at.toISOString(), rows: [...new Set(hinds.flatMap(({ counties }) => counties))].map((fips) => ({
  fips, state: "MS", county: statusFor({ counties: {}, sources: [] }, fips).county, status, label: status === "none" ? "No county burn ban listed" : "County burn ban", since: null, expires: null,
  sourceUpdated: null, sourceName: "Mississippi Forestry Commission", sourceUrl: "https://www.mfc.ms.gov/", officialUrl: "https://www.mfc.ms.gov/",
})) });
/** Poll the real source, with the city's site returning `reply`, and publish it beside the forestry feed. */
async function publish(reply, at = captured, prev = null, county = "none") {
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => reply === null ? new Response("down", { status: 503 }) :
    new Response(JSON.stringify(reply), { headers: { date: new Date().toUTCString(), "content-type": "application/json" } }));
  try {
    const own = await sourceInputs([msClintonNotices], prev, at);
    return mergeSources(prev, [forestry(county, at), ...own], at).snapshot;
  } finally {
    fetch.mockRestore();
  }
}
const ask = (snapshot, at = captured, city = clinton) => cityAnswer(city, () => snapshot, at.getTime());

test("the city's open-ended ban is reported with its date and no end date", () => {
  expect(parseClintonNotices(posts(), captured)).toEqual({ rows: [expect.objectContaining({
    fips: "28049", status: "ban", scope: "part", scopeNote: "City of Clinton", since: "2026-10-12", expires: null,
    label: "City of Clinton burn ban posted October 12, 2026, until further notice",
    officialUrl: "https://clintonms.org/city-of-clinton-issues-burn-ban/",
  })] });
  expect(parseClintonNotices(posts(), captured).rows[0].validUntil).toBeUndefined();
});

test("unrelated posts and older bans change nothing", () => {
  const [ban, ...older] = posts();
  const unrelated = post("Historical Marker Unveiled", "The marker recalls the burning of the Moss Hill home in 1863.");
  expect(statusOf([ban])).toEqual(["ban"]);
  expect(statusOf([unrelated, ban, ...older])).toEqual(["ban"]);
  // Without the ban post, the expired March ban and the 2023 bans neither stand in for it nor clear it.
  expect(statusOf(older)).toEqual(["unknown"]);
});

test("only an explicit lift clears the ban", () => {
  expect(statusOf([lift, ...posts()])).toEqual([]);
  expect(statusOf([lift, ...posts().slice(1)])).toEqual([]);
  expect(statusOf([post("Burn Ban Lifted", "The burn ban for the City of Clinton has been officially lifted."), ...posts()])).toEqual([]);
  expect(statusOf([post("Burn Ban Lifted", "The City of Clinton has lifted the burn ban."), ...posts()])).toEqual([]);
  for (const [title, body] of [
    ["Burn Ban Update", "The burn ban has been lifted."],
    ["Hinds County Burn Ban Lifted", "The Hinds County burn ban has been lifted."],
    ["Burn Ban Lifted", "The Hinds County burn ban has been lifted."],
    ["Burn Ban Lifted", "The burn ban will be lifted once we have enough rain."],
    ["Burn Ban Lifted", "The burn ban has been lifted beginning Friday."],
    ["Burn Ban Lifted", "The burn ban has been partially lifted."],
    ["Burn Ban Lifted", "The county's ban is over. The city's burn ban remains in effect."],
    ["Burn Ban Lifted", "The burn ban has not been lifted."],
    ["Burn Ban Extended Through January 15", "The burn ban will remain in effect through January 15."],
    ["Fire Department News", "Burn permits are available again."],
  ]) expect([title, body, statusOf([post(title, body), ...posts()])]).toEqual([title, body, ["unknown"]]);
});

test("a later ban in the same words replaces an earlier lift", () => {
  const again = { ...posts()[0], id: 6001, date_gmt: "2026-12-26T15:00:00", link: "https://clintonms.org/burn-ban-again/" };
  expect(parseClintonNotices([again, lift, ...posts()], captured).rows).toMatchObject([{ status: "ban", since: "2026-12-26", officialUrl: again.link }]);
});

test("a missing or reworded ban post is unconfirmed and asks for a review", () => {
  expect(parseClintonNotices([], captured)).toMatchObject({ rows: [{ status: "unknown" }], pendingReview: { key: "missing" } });
  const reworded = [
    edit((ban) => { ban.content.rendered = ban.content.rendered.replace("until further notice", "in some areas"); }),
    edit((ban) => { ban.content.rendered += "<p>Update: the ban has been lifted.</p>"; }),
    edit((ban) => { ban.title.rendered = "Burn Ban Information"; }),
  ];
  for (const data of reworded) {
    expect(parseClintonNotices(data, captured)).toMatchObject({ rows: [{ status: "unknown" }], pendingReview: { key: "5587" } });
  }
  expect(() => parseClintonNotices({ code: "rest_no_route" }, captured)).toThrow();
  expect(() => parseClintonNotices([{ ...lift, link: "https://example.com/" }], captured)).toThrow("date or link");
  expect(() => parseClintonNotices([{ ...lift, date_gmt: "2027-01-01T00:00:00" }], captured)).toThrow("date or link");
  expect(() => parseClintonNotices([{ ...lift, date_gmt: posts()[0].date_gmt }, ...posts()], captured)).toThrow("ambiguous");
});

test("Clinton answers Yes while Hinds County and its other cities keep their answers", async () => {
  const before = mergeSources(null, [forestry("none", captured)], captured).snapshot;
  const after = await publish(posts());
  expect(ask(after)).toMatchObject({ status: "ban", sentence: "City of Clinton burn ban posted October 12, 2026, until further notice",
    reports: [{ basis: "city", since: "2026-10-12", expires: null, sourceName: "City of Clinton", officialUrl: "https://clintonms.org/city-of-clinton-issues-burn-ban/" }] });
  for (const status of ["none", "ban"]) {
    const [old, next] = [mergeSources(null, [forestry(status, captured)], captured).snapshot, await publish(posts(), captured, null, status)];
    const answer = ({ status, label, sourceId, sourceOutages }) => ({ status, label, sourceId, sourceOutages });
    expect(answer(statusFor(next, "28049", captured.getTime()))).toEqual(answer(statusFor(old, "28049", captured.getTime())));
  }
  const others = hinds.filter(({ geoid }) => geoid !== clinton.id);
  expect(others.length).toBeGreaterThan(1);
  for (const place of others) expect(ask(after, captured, cityOf(place))).toEqual(ask(before, captured, cityOf(place)));
  // The county page still lists the city's ban.
  expect(statusFor(after, "28049", captured.getTime()).orders).toMatchObject([{ sourceId: "ms-clinton-burn-notices", status: "ban" }]);
});

test("the city's ban never stands in for a missing county report", async () => {
  const own = (await publish(posts())).counties["28049"].orders;
  const { snapshot } = mergeSources(null, [{ source: msClintonNotices, checked: captured.toISOString(), rows: own.map((row) => ({ ...row, fips: "28049", state: "MS", county: "Hinds County" })) }], captured);
  expect(statusFor(snapshot, "28049", captured.getTime())).toEqual(statusFor({ ...snapshot, counties: {} }, "28049", captured.getTime()));
  expect(ask(snapshot).status).toBe("ban");
});

test("a lift clears the city, and a failed, stale or missing check never does", async () => {
  const banned = await publish(posts());
  expect(ask(await publish([lift, ...posts()], later(6), banned), later(6)).status).toBe("none");

  // Within the freshness window the last verified ban stands. After that it is Unsure, even past the public cutoff.
  for (const [hours, status] of [[6, "ban"], [12, "unknown"], [24 * 15, "unknown"], [24 * 400, "unknown"]]) {
    const failed = await publish(null, later(hours), banned);
    expect([hours, ask(failed, later(hours)).status]).toEqual([hours, status]);
  }
  for (const reply of [[], posts().slice(1), [post("Burn Ban News", "Call the fire department."), ...posts()]]) {
    const answer = ask(await publish(reply, later(6), banned), later(6));
    expect([answer.status, answer.sentence]).toEqual(["unknown", "We can't confirm Clinton's rule right now."]);
  }
  // Nothing was ever read: the first check failed, or the source hasn't been polled yet.
  const never = ask(await publish(null));
  expect(never).toMatchObject({ status: "unknown", reports: [{ sourceName: "City of Clinton", officialUrl: msClintonNotices.officialUrl }] });
  expect(ask(mergeSources(null, [forestry("none", captured)], captured).snapshot).status).toBe("unknown");
});

test("the captured posts parse under SPEED_LIMIT_MS p95", () => {
  const run = () => parseClintonNotices(JSON.parse(text), captured);
  for (let i = 0; i < 10; i++) run();
  const samples = Array.from({ length: 30 }, () => {
    const start = process.threadCpuUsage();
    run();
    const { user, system } = process.threadCpuUsage(start);
    return (user + system) / 1_000;
  }).sort((a, b) => a - b);
  expect(samples[28]).toBeLessThan(SPEED_LIMIT_MS);
});
