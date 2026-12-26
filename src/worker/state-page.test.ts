// @ts-nocheck -- bun test types aren't installed.
import { afterAll, beforeAll, expect, setSystemTime, spyOn, test } from "bun:test";
import { countiesInState } from "./counties";
import worker from "./index";
import { INDEX_KEY, stateKey } from "./snapshot-v2";

const NOW = new Date("2026-12-26T19:30:00.000Z");
const FRESH = "2026-12-26T19:07:34.000Z";
const OLDER = "2026-12-26T16:07:34.000Z";
const FAILED = "2026-12-24T22:07:34.000Z";
beforeAll(() => setSystemTime(NOW));
afterAll(() => setSystemTime());

const source = (id, state, extra = {}) => ({ id, state, mode: "full", ok: true, checked: FRESH, lastAttemptedAt: FRESH,
  lastSuccessfulAt: FRESH, counties: 1, bans: 0, ...extra });
const failing = (id, state, extra = {}) => source(id, state, { mode: "positive-only", ok: false, checked: FRESH, lastSuccessfulAt: FAILED,
  failedSince: "2026-12-25T10:00:00.000Z", error: "HTTP 500", ...extra });
const report = (county, status, extra = {}) => ({ fips: county.fips, state: county.state, county: county.name, status, label: "Burn ban",
  since: null, expires: null, sourceUpdated: null, firstSeenAt: null, statusChangedAt: null, checked: FRESH, scope: "county",
  sourceId: county.state.toLowerCase(), sourceName: "Agency", sourceUrl: "https://example.gov/feed", officialUrl: "https://example.gov/", ...extra });

const UNAVAILABLE = "Published report counts are unavailable.";
const template = (state) => `<html><head><title>Burn bans</title></head><body>
  <div data-ban-summary><p>${UNAVAILABLE}</p></div><div data-county-list><ul>${countiesInState(state).map((c) =>
    `<li data-row="${c.name}"><a class="row" href="/x/" data-fips="${c.fips}"><span class="row-name">${c.name}</span></a></li>`).join("")}</ul></div></body></html>`;

/** `heads` are live D1 polls, or an Error when D1 is down. By default every source's last good check is published. */
function site(state, rows, sources, { kv, heads = [], published } = {}) {
  published ??= Object.fromEntries(sources.filter((s) => s.lastSuccessfulAt).map((s) => [s.id, s.lastSuccessfulAt]));
  const sourceVersions = Object.fromEntries(sources.map((s) => [s.id, "h1"]));
  const counties = Object.fromEntries(rows.map((row) => [row.fips, row]));
  const keys = new Map([
    [INDEX_KEY, { version: 2, revision: "r", generated: FRESH, sources, sourceVersions, orderChecks: published, states: { [state]: { revision: "r", cached: true } } }],
    [stateKey(state), { version: 2, revision: "r", state, generated: FRESH, changed: {}, sources, sourceVersions, counties }],
  ]);
  const env = {
    KV: kv ?? { get: async (key) => structuredClone(keys.get(key)) ?? null },
    DB: { prepare: () => ({ bind() { return this; }, all: async () => {
      if (heads instanceof Error) throw heads;
      return { results: heads.map(({ id, hash, ...health }) => ({ id, slot: 1, hash, stored: 1, health: JSON.stringify(health) })) };
    }, first: async () => null }) },
    ASSETS: { fetch: async () => new Response(template(state), { headers: { "content-type": "text/html" } }) },
  };
  return async (path) => worker.fetch(new Request(`https://burn.example${path}`), env, {});
}

/** What a reader without scripts gets. */
async function served(html) {
  const out = { summary: "", linked: [], tagged: {}, times: [], open: false };
  let current;
  const rewriter = new HTMLRewriter()
    .on("[data-ban-summary] strong, [data-ban-summary] p", { text(t) { out.summary += t.text; if (t.lastInTextNode) out.summary += " "; } })
    .on("[data-ban-summary] details", { element(el) { out.open = el.hasAttribute("open"); } })
    .on("[data-ban-summary] li a", { element(el) { out.linked.push(el.getAttribute("href")); } })
    .on("[data-ban-summary] time", { element(el) { out.times.push(el.getAttribute("datetime")); } })
    .on("[data-county-list] a[data-fips]", { element(el) { current = el.getAttribute("data-fips"); } })
    .on("[data-county-list] .tag", { text(t) { if (t.text) out.tagged[current] = (out.tagged[current] ?? "") + t.text; } });
  await rewriter.transform(new Response(html)).text();
  out.summary = out.summary.replace(/\s+/g, " ").replace(/ \./g, ".").trim();
  return out;
}

async function both(get, state) {
  const page = await get(`/us/${state.toLowerCase()}/`);
  const api = await (await get(`/api/v1/bans?state=${state}`)).json();
  expect(page.status).toBe(200);
  const html = await page.text();
  return { page, html, api, out: await served(html) };
}

test("Texas HTML carries the counts, qualifiers, check times and linked list that the bans endpoint reports", async () => {
  const all = countiesInState("TX");
  const rows = all.slice(2).map((c, i) => report(c, i < 80 ? "ban" : "none"));
  rows[100] = report(all[102], "restricted", { scope: "part", scopeNote: "Precinct 1", scopedBan: true, sourceId: "tx-local", checked: OLDER });
  const get = site("TX", rows, [source("tx", "TX"), source("tx-local", "TX", { mode: "positive-only", checked: OLDER, lastAttemptedAt: OLDER, lastSuccessfulAt: OLDER }),
    failing("tx-failing", "TX"), source("tx-manual", "TX", { mode: "manual", ok: false, lastAttemptedAt: null, lastSuccessfulAt: null })]);
  const { html, api, out } = await both(get, "TX");
  expect(out.summary).toContain("80 counties with a reported ban · 1 county with reported restrictions. 2 counties unconfirmed. 1 source check failed.");
  expect(api.unknownCount).toBe(2);
  expect(api.counties).toHaveLength(81);
  expect(out.linked).toHaveLength(81);
  expect(Object.keys(out.tagged).sort()).toEqual(api.counties.map((c) => c.fips).sort());
  for (const c of api.counties) expect(out.tagged[c.fips]).toBe(c.status === "ban" ? "Burn ban" : "Local burn ban");
  // The statewide feed was read at 1:07 PM. The page must not claim that for every source.
  expect(out.times).toEqual([OLDER, FAILED]);
  expect(out.summary).toContain("Oldest check among working sources: Dec 26, 2026, 10:07 AM CST.");
  expect(out.summary).toContain("Reports from the failed source were last checked: Dec 24, 2026, 4:07 PM CST.");
  expect(out.open).toBe(false);
  expect(html).not.toContain(UNAVAILABLE);
});

test("a state with no active reports says so without calling it a clear", async () => {
  const get = site("OK", countiesInState("OK").map((c) => report(c, "none")), [source("ok", "OK")]);
  const { api, html, out } = await both(get, "OK");
  expect(api.counties).toEqual([]);
  expect(out.summary).toBe("No active reports in our sources. Last checked: Dec 26, 2026, 1:07 PM CST.");
  expect(html).not.toMatch(/no burn ban|<details|class="tag/i);
});

test("missing data is counted as unconfirmed", async () => {
  const [kent] = countiesInState("DE");
  const get = site("DE", [report(kent, "unknown")], [source("de", "DE", { mode: "positive-only" }), failing("de-air", "DE", { lastSuccessfulAt: null })]);
  const { api, out } = await both(get, "DE");
  expect(api.unknownCount).toBe(3);
  expect(out.summary).toContain("No active reports in our sources. 3 counties unconfirmed. 1 source check failed.");
  expect(out.summary).toContain("1 failed source has no successful check on record.");
});

test("a failed snapshot read still loads the page and is not cached", async () => {
  const get = site("TX", [], [], { kv: { get: async () => { throw new Error("KV down"); } } });
  const logged = spyOn(console, "error").mockImplementation(() => {});
  const page = await get("/us/tx/");
  expect(logged).toHaveBeenCalledTimes(1);
  logged.mockRestore();
  expect(page.status).toBe(200);
  expect(page.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  const html = await page.text();
  expect(html).toContain(UNAVAILABLE);
  expect(html).not.toContain("No active reports");
});

test("a state no source has ever read is unavailable rather than quiet", async () => {
  const get = site("DE", [], [failing("de", "DE", { lastSuccessfulAt: null })]);
  expect(await (await get("/us/de/")).text()).toContain(UNAVAILABLE);
});

test("the page expires at the next status change or source cutoff", async () => {
  const [kent] = countiesInState("DE");
  const soon = new Date(NOW.getTime() + 20_000).toISOString();
  const ending = site("DE", [report(kent, "ban", { validUntil: soon })], [source("de", "DE")]);
  expect((await ending("/us/de/")).headers.get("cache-control")).toBe("public, max-age=20, must-revalidate");
  const dropsSoon = new Date(NOW.getTime() - 14 * 86_400_000 + 30_000).toISOString();
  const dropping = site("DE", [report(kent, "ban")], [source("de", "DE"), failing("de-air", "DE", { lastSuccessfulAt: dropsSoon })]);
  expect((await dropping("/us/de/")).headers.get("cache-control")).toBe("public, max-age=30, must-revalidate");
  const steady = site("DE", [report(kent, "ban")], [source("de", "DE")]);
  expect((await steady("/us/de/")).headers.get("cache-control")).toBe("public, max-age=60, must-revalidate");
});

test("text from sources is escaped in the list and the tags", async () => {
  const [kent] = countiesInState("DE");
  const attack = `"><script>alert(1)</script>`;
  const get = site("DE", [report(kent, "ban", { label: attack, county: `Kent ${attack}` })], [source("de", "DE")]);
  const { html, out } = await both(get, "DE");
  expect(html).not.toContain("<script>");
  expect(html).toContain("&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;");
  expect(out.linked).toEqual(["/us/de/kent-county/"]);
  expect(out.open).toBe(true);
});

// Published at 1:07 PM CST with revision h1. These are polls since then.
const LATER = "2026-12-26T19:25:00.000Z";
const quiet = (options) => site("OK", countiesInState("OK").map((c) => report(c, "none")), [source("ok", "OK")], options);
const okHealth = async (get) => (await (await get("/api/v1/bans?state=OK")).json()).sources[0];
const countyChecked = async (get) => (await (await get("/api/v1/counties/40143")).json()).checked;

test("a later poll that found the same reports moves the check time forward", async () => {
  const get = quiet({ heads: [{ id: "ok", hash: "h1", checked: LATER, lastGood: LATER }] });
  const { out } = await both(get, "OK");
  expect(out.times).toEqual([LATER]);
  expect(await countyChecked(get)).toBe(LATER);
});

test("a later poll with unpublished reports does not date the published ones", async () => {
  const get = quiet({ heads: [{ id: "ok", hash: "h2", checked: LATER, lastGood: LATER }] });
  const { out } = await both(get, "OK");
  expect(out.summary).toBe("No active reports in our sources. Last checked: Dec 26, 2026, 1:07 PM CST.");
  expect(out.times).toEqual([FRESH]);
  expect(await countyChecked(get)).toBe(FRESH);
  // Source health still describes the latest poll.
  expect((await okHealth(get)).lastSuccessfulAt).toBe(LATER);
});

test("a failure after an unpublished good poll shows the published check", async () => {
  const get = quiet({ heads: [{ id: "ok", hash: "h2", checked: "2026-12-26T19:28:00.000Z", lastGood: LATER, error: "HTTP 500",
    failedSince: "2026-12-26T19:28:00.000Z" }] });
  const { out } = await both(get, "OK");
  expect(out.summary).toContain("1 source check failed. Reports from the failed source were last checked: Dec 26, 2026, 1:07 PM CST.");
  expect(out.times).toEqual([FRESH]);
});

test("without D1 the page uses the check times saved at publication", async () => {
  const warned = spyOn(console, "warn").mockImplementation(() => {});
  // The catalog's health can already hold a poll newer than the reports it published.
  const get = site("OK", countiesInState("OK").map((c) => report(c, "none")), [source("ok", "OK", { lastSuccessfulAt: LATER })],
    { heads: new Error("D1 down"), published: { ok: FRESH } });
  const { out } = await both(get, "OK");
  warned.mockRestore();
  expect(out.times).toEqual([FRESH]);
});

test("an unknown check time is left out and said to be missing", async () => {
  const get = quiet({ heads: [{ id: "ok", hash: "h2", checked: LATER, lastGood: LATER }], published: {} });
  const { out } = await both(get, "OK");
  expect(out.summary).toBe("No active reports in our sources. 1 source has no confirmed check time.");
  expect(out.times).toEqual([]);
});

test("a source polled but never published leaves the counts unavailable", async () => {
  const get = site("DE", [], [source("de", "DE", { mode: "positive-only" })], { heads: [{ id: "de", hash: "h2", checked: LATER, lastGood: LATER }], published: {} });
  expect(await (await get("/us/de/")).text()).toContain(UNAVAILABLE);
});
