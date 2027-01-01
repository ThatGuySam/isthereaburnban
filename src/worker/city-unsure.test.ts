// @ts-nocheck -- bun test types aren't installed.
// A city rule that goes quiet, from the queue and database to every public answer, with no alert along the way.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import worker from "./index";
import { consumeSourceMessage } from "./sources/queue";
import { row, sandbox, source } from "./sources/pipeline-test-fixtures";

const HOUR = 3_600_000;
const START = Date.parse("2026-11-23T17:00Z");
const places = JSON.parse(readFileSync("src/data/places.json", "utf8"));
afterEach(() => setSystemTime());

const OWN = { city: "Bend", county: "Deschutes County", fips: "41017", id: "or-bend-open-burning", scopeNote: "Bend city limits" };
const AREA = { city: "Medford", county: "Jackson County", fips: "41029", id: "or-deq-county-domestic-rules",
  scopeNote: "Medford–Ashland Air Quality Maintenance Area in Jackson County" };

async function pipeline({ city, county, fips, id, scopeNote }) {
  const box = sandbox();
  const place = places.find((p) => p.name === city && p.state === "OR");
  let local = async ({ now }) => ({ rows: [row("restricted", now.toISOString(), { fips, county, scope: "part", scopeNote, label: "Local burning limits",
    validFrom: new Date(+now - HOUR).toISOString(), validUntil: new Date(+now + 30 * HOUR).toISOString() })] });
  let agency = "none";
  const sources = [
    source(id, (context) => local(context), { scope: "part", mode: "positive-only", coverage: "restrictions", recurring: true, expectedFips: undefined }),
    source("or-county-agency", async ({ now }) => ({ rows: [row(agency, now.toISOString(), { fips, county, label: agency === "ban" ? "County burn ban" : "No county burn ban reported" })] }),
      { expectedFips: [fips] }),
  ];
  const page = `<html data-answer-fips="${fips}" data-city="${city}, OR" data-place-id="${place.geoid}"><head><title>x</title><meta name="description" content="x">
    <script type="application/ld+json" data-ld="WebPage">{"@type":"WebPage"}</script></head><body><main data-hero><div data-status-slot data-fips="${fips}"></div></main></body></html>`;
  const env = { ...box.env, SITE_URL: "https://burn.example", ASSETS: { fetch: async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/data/places/")) return new Response(readFileSync(`public${pathname}`, "utf8"));
    if (pathname === "/data/cities/or.json") return Response.json([[place.slug, [fips]]]);
    return new Response(page, { headers: { "content-type": "text/html" } });
  } } };
  return {
    fail: (error) => { local = async () => { throw error; }; },
    agency: (status) => { agency = status; },
    notices: () => box.alerts.flatMap(({ notices }) => notices),
    /** One hourly slot: poll the named sources, then publish. */
    async hour(hours, polled = sources) {
      const slot = START + hours * HOUR;
      const run = (message, clock) => consumeSourceMessage(box.env, message, { sources, now: new Date(clock), sendNotices: box.sendNotices });
      setSystemTime(new Date(slot));
      for (const { id } of polled) await run({ kind: "source", id, slot, retry: 1 }, slot);
      await run({ kind: "merge", slot, due: polled.map(({ id }) => id) }, slot + 120_000);
      while (box.continuations.length) await run(box.continuations.shift(), slot + 120_000);
      setSystemTime(new Date(slot + 180_000));
    },
    sources,
    async read() {
      const get = async (path, init) => (await worker.fetch(new Request(`https://burn.example${path}`, init), env, { waitUntil() {}, passThroughOnException() {} })).text();
      const api = `/api/v1/status?city=${encodeURIComponent(city)}&state=OR`;
      const html = await get(`/us/or/city/${place.slug}/`);
      const mcp = await get("/mcp", { method: "POST", headers: { host: "burn.example", "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_burn_ban", arguments: { city, state: "OR" } } }) });
      return {
        word: html.match(/<p class="status-word[^>]*>([^<]*)</)[1], answer: JSON.parse(await get(api)).answer, text: await get(`${api}&format=text`), mcp,
        structured: html.match(/<script type="application\/ld\+json"[^>]*>([^<]*)</)[1], sitemap: await get("/sitemaps/or.xml"),
      };
    },
  };
}

const gone = Object.assign(new Error("https://www.example.gov/feed -> HTTP 404"), { status: 404 });

for (const rule of [OWN, AREA]) {
  for (const how of ["the page is gone", "the checks stop"]) {
    test(`${rule.city} turns Unsure everywhere when ${how}, and nobody is alerted`, async () => {
      const box = await pipeline(rule);
      await box.hour(0);
      const before = await box.read();
      expect([before.word, before.answer]).toEqual(["Limited", "restricted"]);

      if (how === "the page is gone") box.fail(gone);
      const polled = how === "the page is gone" ? box.sources : box.sources.slice(1);
      for (const hours of [24, 31, 72, 24 * 20]) await box.hour(hours, polled);
      const after = await box.read();
      expect([after.word, after.answer]).toEqual(["Unsure", "unknown"]);
      for (const text of [after.text, after.mcp]) {
        expect(text).toMatch(/can't confirm|might apply/);
        expect(text).not.toContain("Nope");
      }
      expect(box.notices()).toEqual([]);
      expect(after.sitemap).toBe(before.sitemap);
      // Medford's answer is the county's with a doubt added, so it keeps the county row's own change date.
      if (rule === OWN) expect(after.structured).toBe(before.structured);

      box.agency("ban");
      await box.hour(24 * 20 + 1, polled);
      expect((await box.read()).word).toBe("Yes");
    });
  }
}
