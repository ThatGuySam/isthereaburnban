// @ts-nocheck -- bun test types are not installed.
import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SOURCES } from "./registry";
import { blockedReason } from "./lib/http";
import sections from "./nm/fixtures/bernalillo-sections-2026-12-13.json";
import { RuleChangedError } from "./statutory-fallback";
import { liftBlocks } from "./lib/lift-blocks";

// Replays captures from publishers on the blocked list.
let restoreBlocks;
beforeAll(() => { restoreBlocks = liftBlocks(); });
afterAll(() => restoreBlocks());

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const now = new Date("2026-12-14T17:00:00Z");
/** Defaults to `now`, or an hour after the source's review once that is renewed past it. */
const poll = (id, time) => {
  const source = SOURCES.find(s => s.id === id);
  return source.fetch({ now: time ?? new Date(Math.max(+now, Date.parse(source.review?.reviewedAt ?? 0) + 3_600_000)) });
};
const widget = '<div class="cf-turnstile"></div>';
const challenge = () => new Response("<title>Verify you are human</title>" + widget,
  { headers: { date: new Date().toUTCString() } });
const miami = "fl-miami-dade-residential-burning";
const county = "nm-bernalillo-open-burning";
function copy(url, suffix = "") {
  const k = String(url).match(/21-(\d+)-NMAC$/)[1];
  return new Response(`<span class="codesec">20.11.21.${k}</span><div class="statereg-text">${sections[k]}${suffix}</div>`);
}

test("a normal form widget alone never selects a fallback", () => {
  expect(blockedReason(200, new Headers(), "<title>Burn Permit</title>" + widget)).toBeUndefined();
});

test("challenged publishers retain only scoped, time-limited restrictions", async () => {
  const pdf = readFileSync(new URL("./nm/fixtures/nmed-2026-12-13.pdf", import.meta.url));
  globalThis.fetch = async url => {
    if (String(url).includes("www.law.cornell.edu")) return copy(url);
    if (String(url).includes("www.env.nm.gov")) return new Response(pdf, { headers: { "content-type": "application/pdf" } });
    return challenge();
  };
  for (const id of [
    miami, county, "nm-nmed-open-burning", "tn-seasonal-burn-permits", "wi-racine-city-burning-rule",
    "ak-haines-fire-service-permit", "ut-fayette-residential-burning-season", "ny-chenango-permits",
    "va-james-city-local-rule", "va-roanoke-city-local-rule", "va-waynesboro-local-rule", "va-hampton-local-rule",
  ]) {
    const result = await poll(id);
    expect(result.routes[0].status).toBe("unavailable");
    expect(result.fallback.reason).toContain("verification challenge");
    expect(result.rows.every(row => row.status === "restricted" && row.note.includes("could not be verified"))).toBe(true);
    if (id === county || id === miami) {
      expect(result.rows.map(row => row.fips)).toEqual([id === county ? "35001" : "12086"]);
      await expect(poll(id, new Date(result.fallback.reviewBy))).rejects.toThrow("outside its review window");
    }
  }
  await expect(poll("az-navajo-nation-stage")).rejects.toThrow("blocked");
});

test("changed or missing Miami-Dade guidance revokes the review", async () => {
  for (const status of [200, 404, 410]) {
    globalThis.fetch = async () => new Response("Withdrawn", { status });
    await expect(poll(miami)).rejects.toBeInstanceOf(RuleChangedError);
  }
});

test("a changed Bernalillo section takes precedence over a concurrent outage", async () => {
  globalThis.fetch = async url => {
    if (!String(url).includes("cornell.edu") || String(url).includes("21-2-")) return challenge();
    return copy(url, String(url).includes("21-14-") ? "amended" : "");
  };
  await expect(poll(county)).rejects.toThrow("code copy changed");
});

test("a changed Racine FAQ cannot fall back to the older ordinance review", async () => {
  globalThis.fetch = async url => String(url).includes("faqs")
    ? new Response('<div aria-label="Can I burn leaves or rubbish within the city limits? Answer"><div class="accordion-body">Amended</div></div>')
    : challenge();
  await expect(poll("wi-racine-city-burning-rule")).rejects.toThrow("burning guidance changed");
});

test("Virginia code and city guidance copies serve while CivicPlus is challenged", async () => {
  const jcc = readFileSync(new URL("./va/fixtures/jcc-code-9-3-2026-12-15.html", import.meta.url), "utf8");
  const guide = readFileSync(new URL("./va/fixtures/roanoke-parks-burning-2026-12-15.pdf", import.meta.url));
  const serve = (edit = s => s) => async url => {
    if (String(url).includes("encodeplus.com")) return new Response(edit(jcc));
    if (String(url).includes("playroanoke.com")) return new Response(guide, { headers: { "content-type": "application/pdf" } });
    return challenge();
  };
  globalThis.fetch = serve();
  for (const [id, route, fips] of [
    ["va-james-city-local-rule", "jcc-code-9-3", "51095"], ["va-roanoke-city-local-rule", "roanoke-parks-burning-guide", "51770"],
  ]) {
    const result = await poll(id);
    expect(result.routes).toEqual([{ id: "publisher", status: "unavailable" }, { id: route, status: "reviewed" }]);
    expect(result.rows.length).toBeGreaterThan(0);
    expect(result.rows.every(row => row.fips === fips && row.status === "restricted" && row.note.includes("could not be verified"))).toBe(true);
  }
  globalThis.fetch = serve(s => s.replace("Bonfires&mdash;$25.00", "Bonfires&mdash;$40.00"));
  await expect(poll("va-james-city-local-rule")).rejects.toThrow("section 9-3 changed");
});

test("Michigan's state rule backs Midland County's page and revokes the backup when it changes", async () => {
  const rule = readFileSync(new URL("./mi/fixtures/local/mi-r-336-part-3-2026-12-31.pdf", import.meta.url));
  const serve = body => async url => String(url).includes("lara.state.mi.us") ? new Response(body) : challenge();
  globalThis.fetch = serve(rule);
  const result = await poll("mi-midland-debris-burning");
  expect(result.routes).toEqual([{ id: "publisher", status: "unavailable" }, { id: "mi-r-336-1310", status: "reviewed" }]);
  expect(result.rows).toEqual([expect.objectContaining({ fips: "26111", status: "restricted", label: "Yard-debris burning prohibited" })]);
  expect(result.rows[0].note).toContain("trees, logs, brush and stumps");
  expect(result.rows[0].note).toContain("last read November 26, 2026");
  globalThis.fetch = serve(Buffer.concat([rule, Buffer.from("\n")]));
  await expect(poll("mi-midland-debris-burning")).rejects.toThrow("Part 3 air rules changed");
  globalThis.fetch = async () => challenge();
  expect((await poll("mi-midland-debris-burning")).routes.at(-1)).toEqual({ id: "reviewed-local-rule", status: "reviewed" });
});
