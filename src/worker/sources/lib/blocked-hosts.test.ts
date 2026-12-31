// @ts-nocheck -- bun test types are not installed.
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { classifyFailure } from "../failure";
import { SOURCES } from "../registry";
import { pollSource, readHeads } from "../state";
import { RuleChangedError } from "../statutory-fallback";
import { sandbox } from "../pipeline-test-fixtures";
import { BLOCKED_HOSTS, blockedHost, isHeld } from "./blocked-hosts";
import { BlockedError, fetchSource } from "./http";
import { liftBlocks } from "./lift-blocks";

const now = new Date("2026-12-31T18:00:00Z");
const find = (id) => SOURCES.find((source) => source.id === id);
const fixture = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
let network;
beforeEach(() => { network = spyOn(globalThis, "fetch").mockImplementation(async () => new Response("ok")); });
afterEach(() => network.mockRestore());

test("a listed host is never requested, and any other host is read as usual", async () => {
  for (const [host, { since }] of Object.entries(BLOCKED_HOSTS)) {
    const error = await fetchSource(`https://${host}/robots.txt`).catch((reason) => reason);
    expect(error, host).toBeInstanceOf(BlockedError);
    expect(error.message).toBe(`https://${host}/robots.txt -> blocked (HTTP 403): check not made. This site has refused our checks since ${since}`);
    expect(classifyFailure(error.message, { sourceUrl: `https://${host}/` })).toBe("blocked");
  }
  expect(network).not.toHaveBeenCalled();
  // Exact hosts only: a neighbour, a subdomain and the outage at the New Mexico code site stay live.
  for (const url of ["https://cityofracinewi.gov/faqs/", "https://legistar.com/", "https://data.fs.usda.gov/", "https://www.srca.nm.gov/parts/"]) {
    expect(await (await fetchSource(url)).response.text()).toBe("ok");
  }
  expect(network).toHaveBeenCalledTimes(4);
});

test("every listed host belongs to a registered source, and deleting its line resumes checks", async () => {
  const hosts = new Set(SOURCES.filter(({ mode }) => mode !== "manual").map(({ sourceUrl }) => new URL(sourceUrl).hostname));
  for (const [host, { since, note }] of Object.entries(BLOCKED_HOSTS)) {
    expect(hosts, host).toContain(host);
    expect(since).toMatch(/^2026-\d\d-\d\d$/);
    expect(note).toBeTruthy();
  }
  const url = "https://www.fs.usda.gov/r05/tahoe/alerts";
  const restore = liftBlocks();
  try { expect((await fetchSource(url)).response.ok).toBe(true); } finally { restore(); }
  expect(blockedHost(url)?.since).toBe("2026-12-22");
});

test("no source on the list reaches its site, and each serves a restriction or fails as blocked", async () => {
  network.mockImplementation(async () => new Response("Forbidden", { status: 403 }));
  const listed = SOURCES.filter(({ mode, sourceUrl }) => mode !== "manual" && blockedHost(sourceUrl));
  expect(listed).toHaveLength(30);
  for (const source of listed) {
    const result = await source.fetch({ now }).catch((reason) => reason);
    if (result instanceof Error) expect(classifyFailure(result, source), source.id).toBe("blocked");
    else {
      expect(result.fallback.reason, source.id).toContain("check not made");
      expect(result.rows.every(({ status }) => status === "restricted"), source.id).toBe(true);
    }
  }
  expect(network.mock.calls.filter(([url]) => blockedHost(String(url)))).toEqual([]);
}, 30_000);

test("a verified copy on another official host is still read and still revokes a changed rule", async () => {
  const source = find("va-roanoke-city-local-rule");
  network.mockImplementation(async () => new Response(fixture("va/fixtures/roanoke-parks-burning-2026-12-15.pdf")));
  const { routes, fallback } = await source.fetch({ now });
  expect(routes).toEqual([{ id: "publisher", status: "unavailable" }, { id: "roanoke-parks-burning-guide", status: "reviewed" }]);
  expect(fallback.reviewBy).toBe("2027-05-23T00:00:00.000Z");
  expect(network.mock.calls.map(([url]) => blockedHost(url))).toEqual([undefined]);

  network.mockImplementation(async () => new Response(fixture("va/fixtures/rule-roanoke-city-2026-11-24.pdf")));
  const changed = await source.fetch({ now }).catch((reason) => reason);
  expect(changed).toBeInstanceOf(RuleChangedError);
  // A changed rule is a live problem even though the first site is listed.
  expect(isHeld(source.sourceUrl, classifyFailure(changed, source))).toBe(false);
});

test("the New Hampshire, Nevada and Jesup backups restrict until their review ends, then fail as blocked", async () => {
  for (const [id, fips, url, live] of [
    ["nh-usfs-town-hall-road", "33003", "https://www.fs.usda.gov/r09/whitemountain/alerts", "2031-06-01"],
    ["nv-usfs-spring-mountains", "32003", "https://www.fs.usda.gov/r04/humboldt-toiyabe/fire/fire-restrictions", "2027-09-30"],
    ["ga-jesup-local-rule", "13305", "https://www.jesupga.gov/DocumentCenter/View/1114", null],
  ]) {
    const source = find(id);
    const box = sandbox();
    const poll = async (date) => {
      const at = new Date(date);
      await pollSource(box.env, source, at.getTime(), at);
      return (await readHeads(box.env.DB)).get(id);
    };
    const held = await poll("2026-12-31T18:00:00Z");
    expect(held.error, id).toStartWith(`${url} -> blocked (HTTP 403): check not made`);
    expect(held).toMatchObject({ failure: "blocked", ruleReview: { reviewedAt: "2026-11-24T00:00:00.000Z", reviewBy: "2027-02-22T00:00:00.000Z" } });
    expect(held.ruleChanged).toBeUndefined();
    const { rows } = JSON.parse(box.sqlite.query("SELECT payload FROM source_payload WHERE id = ?").get(id).payload);
    expect(new Set(rows.map((row) => row.fips))).toEqual(new Set([fips]));
    for (const row of rows) {
      expect(row).toMatchObject({ status: "restricted", scope: "part", expires: live });
      expect(row.note).toContain("Current guidance could not be verified. The statutory rule was last reviewed on");
      expect(Date.parse(row.validUntil ?? held.ruleReview.reviewBy)).toBeLessThanOrEqual(Date.parse("2027-02-22T00:00:00Z"));
    }

    const lapsed = await poll("2027-02-22T00:07:00Z");
    expect(lapsed.error, id).toContain("outside its review window");
    expect(lapsed.failure).toBe("blocked");
    expect(isHeld(source.sourceUrl, lapsed.failure)).toBe(true);
  }
  expect(network).not.toHaveBeenCalled();
});

test("the New Hampshire and Nevada captures still parse live, and a delisted order cannot return from the backup", async () => {
  const restore = liftBlocks();
  const serve = (pages) => network.mockImplementation(async (url) => new Response(pages[url], { headers: { date: new Date().toUTCString() } }));
  const nh = find("nh-usfs-town-hall-road"), nv = find("nv-usfs-spring-mountains");
  const captured = new Date("2026-11-24T18:00:00Z");
  const listing = fixture("nh/fixtures/usfs-alerts-2026-11-24.html").toString();
  const detail = fixture("nh/fixtures/usfs-town-hall-road-2026-11-24.html").toString();
  const table = fixture("nv/fixtures/usfs-current-fire-restrictions-2026-11-24.html").toString();
  try {
    serve({ [nh.sourceUrl]: listing, [nh.officialUrl]: detail, [nv.sourceUrl]: table });
    for (const source of [nh, nv]) {
      const live = await source.fetch({ now: captured });
      expect(live.fallback).toBeUndefined();
      network.mockImplementation(async () => new Response("Forbidden", { status: 403 }));
      const held = await source.fetch({ now: captured });
      expect(held.rows).toEqual(live.rows.map((row) => ({ ...row, validUntil: "2027-02-22T00:00:00.000Z",
        note: expect.stringContaining("could not be verified") })));
      serve({ [nh.sourceUrl]: listing, [nh.officialUrl]: detail, [nv.sourceUrl]: table });
    }
    serve({ [nh.sourceUrl]: listing.replaceAll("town-hall-road", "other-road").replace("R9‑22‑05‑26‑04", "R9‑22‑05‑26‑99"),
      [nh.officialUrl]: detail, [nv.sourceUrl]: table.replace("04-17-24-01", "04-17-26-99") });
    for (const source of [nh, nv]) await expect(source.fetch({ now: captured })).rejects.toThrow("no longer listed");
  } finally { restore(); }
});
