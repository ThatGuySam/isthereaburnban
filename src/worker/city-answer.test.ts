// @ts-nocheck -- bun test types aren't installed.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import worker from "./index";
import { reach } from "./city-reach";
import { COUNTY_BY_FIPS } from "./counties";
import { SNAPSHOT_KEY } from "./env";
import { shardKey } from "./places";
import { SOURCES } from "./sources/registry";

const DAY = 86_400_000;
const now = Date.now();
const iso = (days) => new Date(now + days * DAY).toISOString();
const places = JSON.parse(readFileSync("src/data/places.json", "utf8"));
const placeOf = (name, state) => places.find((p) => p.name === name && p.state === state);

const report = (sourceId, scopeNote, label, over = {}) => ({
  status: "restricted", label, scope: "part", scopeNote, sourceId, sourceName: `${scopeNote} office`,
  sourceUrl: `https://example.gov/${sourceId}/rule`, officialUrl: `https://example.gov/${sourceId}`,
  since: null, expires: null, sourceUpdated: null, checked: iso(0), validFrom: iso(-1), validUntil: iso(1), ...over,
});
const countyReport = (sourceId, status, label, over = {}) =>
  report(sourceId, undefined, label, { status, scope: "county", validFrom: undefined, validUntil: undefined, sourceName: `${sourceId} agency`, ...over });

/** A stored row, headed by its first local order the way the publisher writes it. */
function row(fips, reports) {
  const { name: county, state } = COUNTY_BY_FIPS.get(fips);
  const candidates = reports.filter((r) => r.scope !== "part");
  const lead = candidates[0] ?? { ...reports[0], label: `${reports[0].label} (${reports[0].scopeNote})` };
  return { ...lead, fips, state, county, firstSeenAt: iso(-3), statusChangedAt: iso(-2), candidates,
    orders: reports.filter((r) => r.scope === "part") };
}

/** What a visitor and an API caller get for one city. */
async function ask(name, state, counties, sources = []) {
  const p = placeOf(name, state);
  const page = `<html data-answer-fips="${p.counties.join(",")}" data-city="${name}, ${state}" data-place-id="${p.geoid}">
    <head><title>${name}, ${state} burn ban status</title><meta name="description" content="Look up reports.">
    <script type="application/ld+json" data-ld="WebPage">{"@type":"WebPage"}</script></head>
    <body><main data-hero><div data-status-slot data-fips="${p.counties[0]}"></div></main></body></html>`;
  const snapshot = { version: 1, generated: iso(0), changed: {}, sources, counties: Object.fromEntries(counties.map((c) => [c.fips, c])) };
  const shard = readFileSync(`public/data/places/${shardKey(name)}.json`, "utf8");
  const env = {
    SITE_URL: "https://burn.example",
    KV: { get: async (key) => key === SNAPSHOT_KEY ? snapshot : null },
    DB: { prepare: () => ({ first: async () => null }) },
    ASSETS: { fetch: async (request) => new URL(request.url).pathname.includes("/data/places/")
      ? new Response(shard) : new Response(page, { headers: { "content-type": "text/html" } }) },
  };
  const get = async (path) => (await worker.fetch(new Request(`https://burn.example${path}`), env, {})).text();
  const html = await get(`/us/${state.toLowerCase()}/city/${p.slug}/`);
  const api = `/api/v1/status?city=${encodeURIComponent(name)}&state=${state}`;
  return {
    html, word: html.match(/<p class="status-word[^>]*>([^<]*)</)[1], sentence: html.match(/<p class="status-sentence">([^<]*)</)[1].replace(/&#39;/g, "'"),
    json: JSON.parse(await get(api)), text: await get(`${api}&format=text`),
  };
}

const westAllis = report("wi-west-allis-burning-rule", "City of West Allis", "Open burning restricted");
const ypsilanti = report("mi-ypsilanti-city-open-burning", "City of Ypsilanti", "Open burning generally prohibited");
const annArbor = report("mi-ann-arbor-bonfires", "City of Ann Arbor", "Bonfire permit required");
const elPasoBan = (status = "ban") => row("48141", [countyReport("tx", status, status === "ban" ? "County burn ban (unincorporated areas)" : "No county burn ban reported",
  status === "ban" ? { scopeNote: "Unincorporated areas" } : {})]);

describe("city answers", () => {
  test("Milwaukee never repeats West Allis's order", async () => {
    const got = await ask("Milwaukee", "WI", [row("55079", [westAllis])]);
    expect(got.word).toBe("Unsure");
    expect(got.sentence).toBe("We haven't confirmed a burning rule for Milwaukee. Check with the local fire department.");
    expect(got.html).not.toContain("West Allis");
    expect(got.html).not.toContain("dateModified");
    expect(got.text).not.toContain("West Allis");
    expect(got.json.answer).toBe("unknown");
    expect(JSON.stringify(got.json.city)).not.toContain("West Allis");
    // County rows stay as they were.
    expect(got.json.results[0]).toMatchObject({ fips: "55079", status: "restricted", scopeNote: "City of West Allis" });
  });

  test("West Allis still gets its own order", async () => {
    const got = await ask("West Allis", "WI", [row("55079", [westAllis])]);
    expect([got.word, got.sentence]).toEqual(["Limited", "West Allis: Open burning restricted"]);
  });

  test("Ann Arbor leads with its own rule", async () => {
    const got = await ask("Ann Arbor", "MI", [row("26161", [ypsilanti, annArbor])]);
    expect([got.word, got.sentence]).toEqual(["Limited", "Ann Arbor: Bonfire permit required"]);
    expect(got.html).toContain("https://example.gov/mi-ann-arbor-bonfires");
    expect(got.html).not.toContain("psilanti");
    expect(got.json.answer).toBe("restricted");
    expect(got.text.split("\n")[0]).toStartWith("Limited: Ann Arbor: Bonfire permit required.");
    expect(got.text).not.toContain("Ypsilanti");
  });

  test("Ashland, MO does not get Columbia's permit rule", async () => {
    const got = await ask("Ashland", "MO", [row("29019", [report("mo-columbia-local-rule", "City of Columbia", "Open-burning permit required")])]);
    expect(got.word).toBe("Unsure");
    expect(got.html + got.text).not.toContain("Columbia");
  });

  test("El Paso does not answer Yes or No from the county order", async () => {
    const ban = await ask("El Paso", "TX", [elPasoBan()]);
    expect(ban.word).toBe("Unsure");
    expect(ban.sentence).toBe("El Paso County has a burn ban that normally applies only outside city limits. We haven't confirmed El Paso's own rule.");
    expect(ban.html).toContain("https://example.gov/tx");
    expect(ban.json.answer).toBe("unknown");
    expect(ban.json.results[0].status).toBe("ban");
    expect(ban.text).not.toMatch(/^Yes/m);
    const none = await ask("El Paso", "TX", [elPasoBan("none")]);
    expect(none.word).toBe("Unsure");
    expect(none.sentence).toBe("No El Paso County burn ban is reported, but county burn bans normally apply only outside city limits. We haven't confirmed El Paso's own rule.");
  });

  test("a Texas statewide ban still reaches the city", async () => {
    const state = countyReport("tx-governor", "ban", "Statewide burn ban", { scope: "state" });
    const got = await ask("El Paso", "TX", [row("48141", [state])]);
    expect(got.word).toBe("Yes");
  });

  test("the City of Burlington does not inherit the Town of Burlington's rule", async () => {
    const town = report("wi-burlington-town-burning-rule", "Town of Burlington", "Open burning limited to noon–7 p.m.");
    const got = await ask("Burlington", "WI", [row("55101", [town])]);
    expect(got.word).toBe("Unsure");
    expect(got.html).not.toContain("noon");
  });

  test("a countywide ban reaches every city, ahead of a milder city rule", async () => {
    const ban = countyReport("wi-dnr", "ban", "County burn ban");
    const milwaukee = await ask("Milwaukee", "WI", [row("55079", [ban, westAllis])]);
    expect([milwaukee.word, milwaukee.sentence]).toEqual(["Yes", "Burn ban reported for Milwaukee County, WI"]);
    const own = await ask("West Allis", "WI", [row("55079", [ban, westAllis])]);
    expect(own.word).toBe("Yes");
    expect(own.html).toContain("West Allis: Open burning restricted");
  });

  test("a city's own ban says Yes even when the county reports none", async () => {
    const cityBan = { ...annArbor, status: "ban", label: "Burn ban" };
    const got = await ask("Ann Arbor", "MI", [row("26161", [countyReport("mi", "none", "No burn ban"), cityBan])]);
    expect([got.word, got.sentence]).toEqual(["Yes", "Ann Arbor: Burn ban"]);
  });

  test("a city rule that bans one activity is Limited, not a citywide Yes", async () => {
    const debris = report("or-lrapa-outdoor", "Eugene city limits, residential woody yard debris", "Yard debris burning prohibited", { status: "ban" });
    const got = await ask("Eugene", "OR", [row("41039", [debris])]);
    expect([got.word, got.sentence]).toEqual(["Limited", "Eugene: Yard debris burning prohibited (Eugene city limits, residential woody yard debris)"]);
  });

  test("a county ban outside city limits is mentioned beside the city's own rule", async () => {
    const got = await ask("Mandan", "ND", [row("38059", [
      report("nd-morton-county-order", "Unincorporated Morton County", "Burn ban", { status: "ban" }),
      report("nd-mandan-open-burning", "City of Mandan", "Open burning prohibited except in portable outdoor fireplaces")])]);
    expect([got.word, got.sentence]).toEqual(["Limited", "Mandan: Open burning prohibited except in portable outdoor fireplaces"]);
    expect(got.html).toContain("<strong>Outside the city</strong> · Morton County&#39;s burn ban covers land outside city limits.");
  });

  test("an expired city rule is unconfirmed, not replaced by a neighbor or a clear answer", async () => {
    const expired = { ...annArbor, validUntil: iso(-0.1) };
    for (const extra of [[], [countyReport("mi", "none", "No burn ban")]]) {
      const got = await ask("Ann Arbor", "MI", [row("26161", [...extra, ypsilanti, expired])]);
      expect([got.word, got.sentence]).toEqual(["Unsure", "We can't confirm Ann Arbor's rule right now."]);
      expect(got.html).not.toContain("psilanti");
    }
  });

  test("a district or partial ban is shown as a possibility with its own scope", async () => {
    const fire = report("mo-battlefield-local-rule", "Battlefield Fire Protection District", "District burn ban", { status: "ban" });
    const got = await ask("Springfield", "MO", [row("29077", [countyReport("mo", "none", "No burn ban"), fire])]);
    expect(got.word).toBe("Unsure");
    expect(got.html).toContain("Might apply");
    expect(got.html).toContain("District burn ban (Battlefield Fire Protection District)");
  });

  test("a city in several counties keeps each county's answer, and its own rule answers once", async () => {
    const holland = placeOf("Holland", "MI");
    expect(holland.counties).toEqual(["26139", "26005"]);
    const split = await ask("Holland", "MI", [
      row("26139", [report("mi-georgetown-yard-waste", "Georgetown Charter Township", "Yard waste burning limited")]),
      row("26005", [countyReport("mi", "ban", "County burn ban")])]);
    expect([split.word, split.sentence]).toEqual(["Depends", "Depends on your county"]);
    expect(split.html).toContain("Burn ban reported for Allegan County, MI");
    expect(split.html).not.toContain("Georgetown");
    const links = JSON.parse(readFileSync("src/data/order-places.json", "utf8"));
    const multi = places.find((p) => p.counties.length > 1 && Object.entries(links).some(([, scopes]) =>
      Object.entries(scopes).some(([scope, ids]) => ids.includes(p.geoid) && !scope.includes("County"))));
    const [sourceId, scopes] = Object.entries(links).find(([, scopes]) => Object.entries(scopes).some(([s, ids]) => ids.includes(multi.geoid) && !s.includes("County")));
    const scope = Object.keys(scopes).find((s) => scopes[s].includes(multi.geoid));
    const own = await ask(multi.name, multi.state, [row(multi.counties[0], [report(sourceId, scope, "Permit required")])]);
    expect([own.word, own.sentence.startsWith(`${multi.name}: Permit required`)]).toEqual(["Limited", true]);
    expect(own.html).not.toContain("Depends");
  });

  test("a failed check of another city's source is not blamed on this city", async () => {
    const failed = { id: "wi-west-allis-burning-rule", state: "WI", ok: false, checked: iso(-1), lastAttemptedAt: iso(0), lastSuccessfulAt: iso(-1),
      failedSince: iso(0), counties: 0, bans: 0, mode: "positive-only", officialUrl: "https://example.gov/west-allis" };
    const got = await ask("Milwaukee", "WI", [], [failed]);
    expect(got.word).toBe("Unsure");
    expect(got.html).not.toContain("west-allis");
    expect(got.html).not.toContain("couldn&#39;t check");
  });
});

/** One stored report as the publisher writes it, asked about from a city in that county. */
async function askOne(name, state, sourceId, scopeNote, label, over = {}, also = []) {
  const p = placeOf(name, state);
  return ask(name, state, [row(p.counties[0], [...also, report(sourceId, scopeNote, label, over)])]);
}

describe("rules that cover a group of places", () => {
  const rule444 = report("ca-south-coast-open-burning", "South Coast AQMD jurisdiction, outdoor residential waste burning", "Outdoor residential waste burning prohibited by Rule 444");
  const basin = (name) => ["pa-dep-local-air-basins", `Municipalities listed in the ${name} air basin in § 121.1`, "Air basin open-burning restrictions"];
  const unified = ["ut-unified-residential-open-burning", "Residential vegetation burning in Unified Fire Authority's Salt Lake County service area", "Residential vegetation burning prohibited"];

  test.each([
    ["Newport", "WA", "wa-ferry-pend-oreille-stevens-urban", "Listed Pend Oreille towns and their urban growth areas", "Residential and land-clearing burning prohibited in listed areas"],
    ["Los Angeles", "CA", rule444.sourceId, rule444.scopeNote, rule444.label],
    ["Seattle", "WA", "wa-puget-urban-yard-waste", "Urbanized areas of King County", "Yard-waste burning prohibited in urbanized areas"],
    ["Florissant", "MO", "mo-st-louis-metro-yard-waste", "Yard-waste burning in the St. Louis metro area", "Yard-waste burning limits"],
    ["Allentown", "PA", ...basin("Allentown, Bethlehem, Easton")],
    ["Aliquippa", "PA", ...basin("Lower Beaver Valley")],
    ["Holladay", "UT", ...unified],
    ["Medford", "OR", "or-deq-county-domestic-rules", "Medford–Ashland Air Quality Maintenance Area in Jackson County", "Winter residential debris-burning restriction"],
  ])("%s, %s leads with the rule that covers it", async (name, state, sourceId, scope, label) => {
    const got = await askOne(name, state, sourceId, scope, label);
    expect([got.word, got.sentence]).toEqual(["Limited", `${label} (${scope})`]);
    expect(got.json.answer).toBe("restricted");
  });

  test.each([
    ["Economy", "PA", ...basin("Lower Beaver Valley")],
    ["Hanover", "PA", ...basin("York")],
    ["Sandy", "UT", ...unified],
    ["Palmdale", "CA", rule444.sourceId, rule444.scopeNote, rule444.label],
    ["Blythe", "CA", rule444.sourceId, rule444.scopeNote, rule444.label],
  ])("%s, %s is outside the area, so the rule is left off", async (name, state, sourceId, scope, label) => {
    const got = await askOne(name, state, sourceId, scope, label);
    expect(got.word).toBe("Unsure");
    expect(got.html).not.toContain(label);
  });

  test("a district no-burn day covers Davis", async () => {
    const got = await askOne("Davis", "CA", "ca-yolo-solano-burn-day", "Open burning covered by the Yolo-Solano air district in Yolo County", "Air district no-burn day", { status: "ban" });
    expect([got.word, got.sentence]).toEqual(["Limited", "Air district no-burn day (Open burning covered by the Yolo-Solano air district in Yolo County)"]);
  });

  test("a stricter rule that covers Fontana leads its milder city rule, and both show", async () => {
    const fire = report("ca-san-bernardino-fire-divisions", "County Fire Division 1: All unincorporated West Valley areas, including the Cities of Fontana and Upland.", "Permit required for open burning");
    const got = await ask("Fontana", "CA", [row("06071", [fire, rule444])]);
    expect(got.sentence).toStartWith("Outdoor residential waste burning prohibited by Rule 444");
    expect(got.html).toContain("Also applies");
    expect(got.html).toContain("Fontana: Permit required for open burning");
  });

  test("a milder covering rule stays beside a stricter city rule", async () => {
    const air = report("wa-yakima-residential-burning", "Outdoor burning regulated by Yakima Regional Clean Air Agency", "Permits and location limits for outdoor burning");
    const p = placeOf("Bend", "OR");
    const bend = report("or-bend-open-burning", "Bend city limits", "Yard-debris burning prohibited in Bend");
    const district = countyReport("or", "restricted", "Permit required");
    const got = await ask("Bend", "OR", [row(p.counties[0], [district, bend, air])]);
    expect(got.sentence).toBe("Bend: Yard-debris burning prohibited in Bend");
    expect(got.html).toContain("Permit required in Deschutes County, OR");
    expect(got.html).toContain("Might apply");
  });

  // Neither has a page of its own, so ask the link directly.
  test.each([
    ["Douglas", "MI", "2622740", "mi-saugatuck-district-open-burning", "Cities of Saugatuck and the Village of Douglas and Saugatuck Township"],
    ["Carson City", "NV", "3209700", "nv-named-residential-burning-areas", "Single-family residences within the consolidated municipality of Carson City"],
  ])("%s, %s gets the rule that names it", (name, state, id, sourceId, scopeNote) => {
    expect(reach({ state, scope: "part", sourceId, scopeNote }, { id, name })).toBe("own");
  });

  test("one rule stored in each of a city's counties is one answer", async () => {
    const zone = report("or-deq-county-domestic-rules", "DEQ-mapped Portland-area backyard burning prohibition zones", "Backyard burning requires special DEQ authorization");
    const portland = placeOf("Portland", "OR");
    expect(portland.counties.length).toBeGreaterThan(1);
    const got = await ask("Portland", "OR", portland.counties.map((fips) => row(fips, [zone])));
    expect(got.sentence).toBe("Backyard burning requires special DEQ authorization (DEQ-mapped Portland-area backyard burning prohibition zones)");
  });
});

describe("rules nobody has placed yet are shown, not dropped", () => {
  const place = { id: "5553000", name: "Milwaukee" };
  const at = (scopeNote, over = {}) => reach({ state: "WI", scope: "part", scopeNote, sourceId: "wi-new-source", ...over }, place);

  test.each([
    "Listed Milwaukee County towns and their urban growth areas", "Lakeside Township", "Town of Granville", "Milwaukee city limits", "City of Milwaukee",
    "Cities of Greenfield and Milwaukee", "Milwaukee County park system", "Single-family residences within the consolidated municipality of Milwaukee",
    "North Shore Fire District, excluding the City of Glendale", "City of Glendale and surrounding area", "Mapped burn zone",
  ])("%s", (scope) => expect(at(scope)).toBe("unclear"));

  test("only a scope that clearly leaves the city out is hidden", () => {
    expect(at("City of West Allis")).toBe("elsewhere");
    expect(at("Milwaukee County outside the City of Milwaukee")).toBe("elsewhere");
    expect(at("Unincorporated Milwaukee County")).toBe("outside");
    expect(at("Fire district excluding the City of Milwaukee Heights")).toBe("unclear");
    expect(at("Fire district excluding the City of South Milwaukee")).toBe("unclear");
  });

  test("an unplaced rule shows beside the city's own rule", async () => {
    const zone = report("wi-new-source", "Mapped burn zone", "Burn permit required");
    const got = await ask("West Allis", "WI", [row("55079", [westAllis, zone])]);
    expect(got.sentence).toBe("West Allis: Open burning restricted");
    expect(got.html).toContain("Burn permit required (Mapped burn zone)");
  });
});

describe("reviewed links from local reports to places", () => {
  const links = JSON.parse(readFileSync("src/data/order-places.json", "utf8"));
  const shards = "abcdefghijklmnopqrstuvwxyz".split("").flatMap((k) => JSON.parse(readFileSync(`public/data/places/${k}.json`, "utf8")));
  const byId = new Map(shards.map((r) => [r[5], r]));
  const entries = Object.entries(links).flatMap(([source, scopes]) => Object.entries(scopes).map(([scope, ids]) => ({ source, scope, ids })));

  test("every link names a known source and a place in that source's state", () => {
    const sources = new Map(SOURCES.map((s) => [s.id, s]));
    const problems = entries.flatMap(({ source, scope, ids }) => [
      ...(sources.has(source) ? [] : [`unknown source ${source}`]),
      ...ids.filter((id) => byId.get(id)?.[1] !== sources.get(source)?.state).map((id) => `${source} "${scope}" -> ${id}`)]);
    expect(problems).toEqual([]);
  });

  test("a scope that gives a municipality's name and type links to exactly that place", () => {
    const types = new Map(places.map((p) => [p.geoid, p.lsad]));
    // Reviewed: the Census name or type differs from what the publisher writes.
    const reviewed = new Set(["City of Utqiaġvik", "City of Boise", "City of Coeur d’Alene", "Town of Carrollton", "City of Hayti"]);
    // Anything after the name has to be ordinary words, so "City of Lake City" can't link to a place called Lake.
    const namesPlace = (text, name) => text.startsWith(name) && /^(?: [a-z]|$)/.test(text.slice(name.length));
    const problems = entries.flatMap(({ source, scope, ids }) => {
      const match = scope.match(/^(City|Town|Village|Borough) of ([^,(]+)$/);
      if (!match || reviewed.has(scope)) return [];
      return ids.filter((id) => (!namesPlace(match[2], byId.get(id)[0]) || (types.has(id) && types.get(id) !== match[1].toLowerCase())))
        .map((id) => `${source} "${scope}" -> ${byId.get(id)[0]} ${types.get(id)}`);
    });
    expect(problems).toEqual([]);
  });

  test("every place in a reviewed area is real, in that state, and listed once", () => {
    const coverage = JSON.parse(readFileSync("src/data/order-coverage.json", "utf8"));
    const sources = new Map(SOURCES.map((s) => [s.id, s]));
    const problems = Object.entries(coverage).flatMap(([source, scopes]) => Object.entries(scopes).flatMap(([scope, { covers = [], maybe = [] }]) => {
      const ids = [...covers, ...maybe];
      return [...(sources.has(source) ? [] : [`unknown source ${source}`]), ...(ids.length ? [] : [`${source} "${scope}" lists nothing`]),
        ...(new Set(ids).size === ids.length ? [] : [`${source} "${scope}" repeats a place`]),
        ...ids.filter((id) => byId.get(id)?.[1] !== sources.get(source)?.state).map((id) => `${source} "${scope}" -> ${id}`)];
    }));
    expect(problems).toEqual([]);
  });

  test("townships never link to a city", () => {
    expect(entries.filter(({ scope, ids }) => ids.length && /township/i.test(scope) && !/\b(?:city|village|borough) of\b/i.test(scope)).map(({ scope }) => scope)).toEqual([]);
  });
});
