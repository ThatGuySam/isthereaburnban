// @ts-nocheck -- bun test types aren't installed.
import { afterEach, describe, expect, setSystemTime, test } from "bun:test";
import { readFileSync } from "node:fs";
import orderPlaces from "../data/order-places.json";
import { renderCityHtml } from "../shared/render";
import worker from "./index";
import { cityAnswer } from "./city-answer";
import { COUNTY_BY_FIPS } from "./counties";
import { SNAPSHOT_KEY } from "./env";
import { statusFor } from "./lookup";
import { shardKey } from "./places";
import { sha256 } from "./sources/lib/hash";
import { reviewInventory, reviewPacket } from "./sources/review-inventory";
import { SOURCES } from "./sources/registry";
import { STANDING_REVIEWS, TEXAS_TRASH_RULE as RULE, texasCityRule } from "./sources/tx/city-rule";

const DAY = 86_400_000;
const NOW = Date.parse(RULE.reviewedAt) + DAY;
const EXPIRY = Date.parse(RULE.reviewedAt) + 90 * DAY;
const SENTENCE = "Texas doesn't allow burning household trash where the city provides or authorizes home trash pickup";
const places = JSON.parse(readFileSync("src/data/places.json", "utf8"));
const texas = places.filter((p) => p.state === "TX");
const city = (name, state = "TX") => {
  const p = places.find((place) => place.name === name && place.state === state);
  return { id: p.geoid, name: p.name, counties: p.counties };
};
const iso = (at) => new Date(at).toISOString();
const report = (sourceId, status, label, over = {}) => ({ status, label, scope: "county", sourceId, sourceName: `${sourceId} agency`,
  sourceUrl: `https://example.gov/${sourceId}/data`, officialUrl: `https://example.gov/${sourceId}`,
  since: null, expires: null, sourceUpdated: null, checked: iso(NOW), ...over });
const countyBan = report("tx", "ban", "County burn ban (unincorporated areas)", { scopeNote: "Unincorporated areas" });
const row = (fips, reports) => {
  const { name: county, state } = COUNTY_BY_FIPS.get(fips);
  return { ...reports[0], fips, county, state, candidates: reports.filter((r) => r.scope !== "part"), orders: reports.filter((r) => r.scope === "part") };
};
const snapshot = (rows = []) => ({ version: 1, generated: iso(NOW), changed: {}, sources: [], counties: Object.fromEntries(rows.map((r) => [r.fips, r])) });
const ask = (place, rows = [], at = NOW) => cityAnswer(place, () => snapshot(rows), at);
const ruleLines = (answer) => answer.reports.flatMap((r) => r.others).filter((o) => o.kind === "state rule");

afterEach(() => setSystemTime());

describe("Texas household trash rule", () => {
  test("a city with nothing held stays Unsure and shows the state rule", () => {
    const got = ask(city("Abilene"));
    expect(got.status).toBe("unknown");
    expect(ruleLines(got)).toHaveLength(1);
    expect(ruleLines(got)[0]).toMatchObject({ sentence: SENTENCE, sourceId: "tx-tceq-household-trash", checked: RULE.reviewedAt });
    expect(renderCityHtml(got, undefined, NOW).replaceAll("&#39;", "'")).toContain(`<strong>State rule</strong> · ${SENTENCE}.`);
  });

  test("a county ban still never answers for the city", () => {
    for (const [status, label] of [["ban", countyBan.label], ["none", "No county burn ban reported"]]) {
      const got = ask(city("El Paso"), [row("48141", [{ ...countyBan, status, label }])]);
      expect(got.status).toBe("unknown");
      expect(got.sentence).toContain("normally apply only outside city limits".slice(status === "ban" ? 14 : 0));
      expect(ruleLines(got)).toHaveLength(1);
    }
  });

  test("a city's own rule leads and the state rule follows it", () => {
    const own = report("tx-el-paso-city", "restricted", "Open burning restricted", { scope: "part", scopeNote: "City of El Paso" });
    // No Texas city has a reviewed link yet, so this one is added for the test.
    orderPlaces["tx-el-paso-city"] = { "City of El Paso": [city("El Paso").id] };
    try {
      const got = ask(city("El Paso"), [row("48141", [own])]);
      expect([got.status, got.sentence]).toEqual(["restricted", "El Paso: Open burning restricted"]);
      expect(got.reports[0].others.map((o) => o.kind)).toEqual(["state rule"]);
      const ban = ask(city("El Paso"), [row("48141", [{ ...own, status: "ban", label: "City burn ban" }])]);
      expect([ban.status, ruleLines(ban).length]).toEqual(["ban", 0]);
    } finally {
      delete orderPlaces["tx-el-paso-city"];
    }
  });

  test("a statewide ban leads alone", () => {
    const got = ask(city("El Paso"), [row("48141", [report("tx-governor", "ban", "Statewide burn ban", { scope: "state" })])]);
    expect(got.status).toBe("ban");
    expect(ruleLines(got)).toHaveLength(0);
  });

  test("a city in several counties shows the rule once", () => {
    const dallas = city("Dallas");
    expect(dallas.counties.length).toBeGreaterThan(1);
    for (const rows of [[], [row(dallas.counties[0], [countyBan])], dallas.counties.map((fips) => row(fips, [countyBan]))]) {
      const got = ask(dallas, rows);
      expect([got.status, ruleLines(got).length]).toEqual(["unknown", 1]);
      // Last in the list, so it doesn't read as part of one county's report.
      expect(got.reports.at(-1).others.at(-1).kind).toBe("state rule");
    }
  });

  test("every Texas place gets the rule once and none gets an answer from it", () => {
    expect(texas).toHaveLength(495);
    for (const p of texas) {
      const got = ask(city(p.name));
      expect([p.name, got.status, ruleLines(got).length]).toEqual([p.name, "unknown", 1]);
    }
  });

  test("places outside Texas are unaffected", () => {
    for (const p of places.filter((place) => place.state !== "TX")) {
      if (ruleLines(ask({ id: p.geoid, name: p.name, counties: p.counties })).length) throw new Error(`${p.name}, ${p.state}`);
    }
    expect(texasCityRule("OK", NOW)).toBeUndefined();
  });

  test("the rule disappears 90 days after its review and is not used before it", () => {
    expect(ruleLines(ask(city("Abilene"), [], EXPIRY - 1))).toHaveLength(1);
    expect(ruleLines(ask(city("Abilene"), [], EXPIRY))).toHaveLength(0);
    expect(ruleLines(ask(city("Abilene"), [], Date.parse(RULE.reviewedAt) - 1))).toHaveLength(0);
    expect(ask(city("Abilene"), [], EXPIRY).status).toBe("unknown");
  });

  test("county answers never carry the rule", () => {
    const status = statusFor(snapshot([row("48141", [countyBan])]), "48141", NOW);
    expect(JSON.stringify(status)).not.toContain("household trash");
    expect(SOURCES.some(({ id }) => id === RULE.sourceId)).toBe(false);
  });

  test("the page and the API show it, and neither says burning is allowed", async () => {
    setSystemTime(new Date(NOW));
    const p = texas.find(({ name }) => name === "Abilene");
    const page = `<html data-answer-fips="${p.counties.join(",")}" data-city="Abilene, TX" data-place-id="${p.geoid}"><body><main data-hero><div data-status-slot data-fips="${p.counties[0]}"></div></main></body></html>`;
    const shard = readFileSync(`public/data/places/${shardKey("Abilene")}.json`, "utf8");
    const env = { SITE_URL: "https://burn.example", KV: { get: async (key) => key === SNAPSHOT_KEY ? snapshot() : null },
      DB: { prepare: () => ({ first: async () => null }) },
      ASSETS: { fetch: async (request) => new URL(request.url).pathname.includes("/data/places/") ? new Response(shard)
        : new Response(page, { headers: { "content-type": "text/html" } }) } };
    const get = async (path) => (await worker.fetch(new Request(`https://burn.example${path}`), env, {})).text();
    const [html, json, text] = await Promise.all(["/us/tx/city/abilene/", "/api/v1/status?city=Abilene&state=TX", "/api/v1/status?city=Abilene&state=TX&format=text"].map(get));
    expect(html.replaceAll("&#39;", "'")).toContain(SENTENCE);
    expect(html).toContain('<p class="status-word status-word--long">Unsure</p>');
    expect(html).toContain(RULE.officialUrl);
    expect(JSON.parse(json).answer).toBe("unknown");
    expect(text).toContain(`State rule: ${SENTENCE}.`);
    for (const out of [html, json, text]) expect(out).not.toMatch(/you (?:may|can) burn|burning is (?:allowed|permitted)/i);
  });
});

describe("the review behind the rule", () => {
  const fixture = JSON.parse(readFileSync(`src/worker/sources/${RULE.fixture}`, "utf8"));

  test("each quoted passage is in the saved official text, and the text matches its fingerprint", async () => {
    for (const { section, url, quote } of RULE.passages) {
      expect(fixture.sections[section].text).toContain(quote);
      expect(fixture.sections[section].url).toBe(url);
    }
    const text = RULE.passages.map(({ section }) => fixture.sections[section].text).join("\n");
    expect(await sha256(text)).toBe(RULE.fingerprint);
  });

  test("the review is in the inventory with its 90-day date and reminders", () => {
    const at = EXPIRY - 20 * DAY;
    const [entry] = reviewInventory([], new Map(), at, STANDING_REVIEWS);
    expect(entry).toMatchObject({ id: RULE.sourceId, reviewBy: iso(EXPIRY), verifiedCopy: false, reminder: 30, atRisk: true });
    expect(reviewPacket(entry)).toContain("tx/city-rule.ts");
    expect(reviewInventory([], new Map(), at)).toHaveLength(0);
  });
});
