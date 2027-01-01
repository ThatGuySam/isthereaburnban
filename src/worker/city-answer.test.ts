// @ts-nocheck -- bun test types aren't installed.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import worker from "./index";
import { cityAnswer } from "./city-answer";
import { coveringSources, linkedSources, reach } from "./city-reach";
import { COUNTY_BY_FIPS } from "./counties";
import { SNAPSHOT_KEY } from "./env";
import { shardKey } from "./places";
import { statusFor } from "./lookup";
import { mergeSources } from "./sources/merge";
import { paPikeWebCad, parsePikeWebCad } from "./sources/pa/pike-webcad";
import { SOURCES } from "./sources/registry";
import { txHouseholdTrashRows, txOutdoorBurning } from "./sources/tx/outdoor-burning";
import { wiLocalStatuses } from "./sources/wi/local-status";

const DAY = 86_400_000;
const now = Date.now();
const iso = (days) => new Date(now + days * DAY).toISOString();
const places = JSON.parse(readFileSync("src/data/places.json", "utf8"));
const linked = (link) => Array.isArray(link) ? link : link.places;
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
async function ask(name, state, counties, sources = [], cityRules) {
  const p = placeOf(name, state);
  const page = `<html data-answer-fips="${p.counties.join(",")}" data-city="${name}, ${state}" data-place-id="${p.geoid}">
    <head><title>${name}, ${state} burn ban status</title><meta name="description" content="Look up reports.">
    <script type="application/ld+json" data-ld="WebPage">{"@type":"WebPage"}</script></head>
    <body><main data-hero><div data-status-slot data-fips="${p.counties[0]}"></div></main></body></html>`;
  const snapshot = { version: 1, generated: iso(0), changed: {}, sources, cityRules, counties: Object.fromEntries(counties.map((c) => [c.fips, c])) };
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

  test("Missoula's outdoor burning closure reaches the city as a Yes and the county as Limited", async () => {
    const closure = report("mt-missoula-outdoor-burning-seasons", "Missoula County, including the city of Missoula", "Outdoor burning closed for the season", { status: "ban" });
    const debris = report("mt-rule-flathead-reservation-debris", "Debris burning on the Flathead Indian Reservation", "Flathead Reservation seasonal debris-burning restrictions");
    const got = await ask("Missoula", "MT", [row("30063", [closure, debris])]);
    expect([got.word, got.json.answer]).toEqual(["Yes", "ban"]);
expect(got.sentence).toContain("Outdoor burning closed for the season");
    // When the page can't be read, the reservation's rule alone never answers for the city.
    expect((await ask("Missoula", "MT", [row("30063", [debris])])).word).toBe("Unsure");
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
      Object.entries(scopes).some(([scope, link]) => linked(link).includes(p.geoid) && !scope.includes("County"))));
    const [sourceId, scopes] = Object.entries(links).find(([, scopes]) => Object.entries(scopes).some(([s, link]) => linked(link).includes(multi.geoid) && !s.includes("County")));
    const scope = Object.keys(scopes).find((s) => linked(scopes[s]).includes(multi.geoid));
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
    ["Sacramento", "CA", "ca-sacramento-rural-yard-burning", "Sacramento County, rural yard and open vegetation burning under Rule 407", "Yard burning limited to permitted rural areas"],
    ["Citrus Heights", "CA", "ca-sacramento-rural-yard-burning", "Sacramento County, rural yard and open vegetation burning under Rule 407", "Yard burning limited to permitted rural areas"],
    ["Folsom", "CA", "ca-sacramento-rural-yard-burning", "Sacramento County, rural yard and open vegetation burning under Rule 407", "Yard burning limited to permitted rural areas"],
    ["Galt", "CA", "ca-sacramento-rural-yard-burning", "Sacramento County, rural yard and open vegetation burning under Rule 407", "Yard burning limited to permitted rural areas"],
    ["Rancho Cordova", "CA", "ca-sacramento-rural-yard-burning", "Sacramento County, rural yard and open vegetation burning under Rule 407", "Yard burning limited to permitted rural areas"],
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

  test("a tentative no-burn day covers Davis and says it is tentative", async () => {
    const got = await askOne("Davis", "CA", "ca-yolo-solano-tentative-day", "Open burning covered by the Yolo-Solano air district in Yolo County", "Tentative no-burn day");
    expect([got.word, got.sentence]).toEqual(["Limited", "Tentative no-burn day (Open burning covered by the Yolo-Solano air district in Yolo County)"]);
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
    expect(got.sentence).toBe("Yard-debris burning prohibited in Bend");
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
  const at = (scopeNote, over = {}) => reach({ state: "WI", fips: "55079", scope: "part", scopeNote, sourceId: "wi-new-source", ...over }, place);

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

const shards = "abcdefghijklmnopqrstuvwxyz".split("").flatMap((k) => JSON.parse(readFileSync(`public/data/places/${k}.json`, "utf8")));
const cityOf = (name, state) => {
  const [, , , counties, , id] = shards.find((r) => r[0] === name && r[1] === state);
  return { id, name, counties };
};
/** Every source with a reviewed link to the city, read on time and with nothing to report. */
const healthyFor = (city) => [...linkedSources(city.id), ...coveringSources(city.id)].map((id) => ({ id, ok: true, checked: iso(0), lastSuccessfulAt: iso(0) }));
/** Any incorporated place, with or without a page. */
const answerFor = (city, rows, at = now, sources = healthyFor(city)) => cityAnswer(city, () => ({ version: 1, generated: iso(0), changed: {}, sources,
  counties: Object.fromEntries(rows.map((r) => [r.fips, r])) }), at);
/** A local ban beside a county all-clear, the case that must never read as "no ban". */
const besideAllClear = (city, state, local) => answerFor(city, [row(city.counties[0],
  [countyReport(`${state.toLowerCase()}-county`, "none", "No county burn ban reported"), local])]);

describe("a city's own ban is a Yes", () => {
  test("bans read by the real Pike County parser", async () => {
    const at = new Date("2026-11-25T20:00:00Z");
    const page = readFileSync("src/worker/sources/pa/fixtures/local/pike-webcad.html", "utf8");
    for (const [listed, name] of [["MILFORD BORO", "Milford"], ["MATAMORAS", "Matamoras"]]) {
      const rows = await parsePikeWebCad(page.replace(/PALMYRA[^<]*/, listed), at);
      const local = rows.find((r) => r.scopeNote === `${name} Borough in Pike County`);
      expect(local?.status).toBe("ban");
      const { snapshot } = mergeSources(null, [{ source: paPikeWebCad, rows, checked: at.toISOString() }], at);
      const got = cityAnswer(cityOf(name, "PA"), () => snapshot, at.getTime());
      expect([name, got.status]).toEqual([name, "ban"]);
      expect(got.sentence).toContain(local.label);
      // The county page still calls it limited.
      expect(statusFor(snapshot, "42103", at.getTime()).status).toBe("restricted");
    }
  });

  test("a ban read by the real Somerset parser", async () => {
    const at = new Date("2026-11-25T06:00:00Z");
    const page = readFileSync("src/worker/sources/wi/fixtures/somerset-permits.html", "utf8").replace("ae-visibility-hidden ", "")
      .replace('class="has_ae_slider elementor-section elementor-inner-section elementor-element elementor-element-db31733',
        'class="ae-visibility-hidden has_ae_slider elementor-section elementor-inner-section elementor-element elementor-element-db31733');
    const district = wiLocalStatuses[1];
    const rows = await district.parse(page, at);
    const { snapshot } = mergeSources(null, [{ source: district.source, rows, checked: at.toISOString() }], at);
    expect(cityAnswer(cityOf("Somerset", "WI"), () => snapshot, at.getTime()).status).toBe("ban");
  });

  test("shared orders and names that end in City are whole-city bans", () => {
    for (const [name, state, source, scope] of [
      ["Leadville", "CO", "co-lake-current", "City of Leadville and unincorporated Lake County"],
      ["Castle Pines", "CO", "co-douglas-fire", "Douglas County Sheriff orders for unincorporated Douglas County, Larkspur and Castle Pines"],
      ["Larkspur", "CO", "co-douglas-fire", "Douglas County Sheriff orders for unincorporated Douglas County, Larkspur and Castle Pines"],
      ["Oil City", "PA", "pa-oil-city-burn-permit", "City of Oil City"],
      ["Valley City", "ND", "nd-valley-city-open-burning", "City of Valley City"],
      ["Fontana", "CA", "ca-san-bernardino-fire-divisions", "County Fire Division 1: All unincorporated West Valley areas, including the Cities of Fontana and Upland."],
    ]) expect([name, besideAllClear(cityOf(name, state), state, report(source, scope, "Burn ban", { status: "ban" })).status]).toEqual([name, "ban"]);
  });

  test("a ban on one kind of burning stays Limited and says what it covers", () => {
    const scope = "City of Auburn, residential open burning";
    const got = besideAllClear(cityOf("Auburn", "CA"), "CA", report("ca-placer-burn-days", scope, "No-burn day", { status: "ban" }));
    expect([got.status, got.sentence]).toEqual(["restricted", `Auburn: No-burn day (${scope})`]);
  });

  test("the city's name is not repeated", () => {
    const got = besideAllClear(cityOf("Lincoln", "NE"), "NE", report("ne-lincoln-lancaster-air", "City of Lincoln, under Lincoln Municipal Code § 8.06.140", "Lincoln open-burning limits"));
    expect(got.sentence).toBe("Lincoln open-burning limits");
    const boston = besideAllClear(cityOf("Boston", "MA"), "MA", report("ma-residential-brush-burning", "Municipality of Boston, Suffolk County", "Residential brush burning prohibited"));
    expect(boston.sentence).toBe("Boston: Residential brush burning prohibited");
  });
});

describe("the text answer keeps what the county line would have said", () => {
  test("weather alerts, dates, failed checks and short check times", async () => {
    const failed = { id: "mn-olmsted-sheriff-orders", state: "MN", ok: false, checked: iso(-1), lastAttemptedAt: iso(0), lastSuccessfulAt: iso(-1),
      failedSince: iso(0), counties: 0, bans: 0, mode: "positive-only", officialUrl: "https://example.gov/county-check" };
    const own = { ...report("mn-olmsted-rochester-local-rule", "City of Rochester", "Open burning restricted"), since: "2026-01-02", expires: "2099-01-02", checked: "2099-01-01T21:07:36.985Z" };
    const got = await ask("Rochester", "MN", [{ ...row("27109", [own]),
      alerts: [{ event: "Red Flag Warning", ends: iso(1), expires: iso(1) }] }], [failed]);
    expect(got.text).toContain("Limited: Rochester: Open burning restricted.");
    expect(got.text).toContain("Effective 2026-01-02.");
    expect(got.text).toContain("Expires 2099-01-02.");
    expect(got.text).toContain("NWS fire weather: Red Flag Warning until");
    expect(got.text).toContain("https://example.gov/county-check");
    expect(got.text).toContain("checked 2099-01-01T21:07Z.");
  });

  test("a rule stored in both of a city's counties is listed once", () => {
    const city = cityOf("Elizabeth City", "NC");
    const zone = report("nc-new-zone", "Mapped burn zone", "Burn permit required");
    const got = answerFor(city, city.counties.map((fips, i) => row(fips, [countyReport(`nc-${i}`, "restricted", `Rule ${i}`), zone])));
    expect(got.reports.length).toBe(2);
    expect(got.reports.flatMap((r) => r.others).filter((o) => o.kind === "might apply").length).toBe(1);
  });
});

describe("no all-clear while a local ban might reach the city", () => {
  const annArbor = cityOf("Ann Arbor", "MI");
  test("changed scope text and unknown sources", () => {
    for (const [source, scope] of [["mi-ann-arbor-open-burning", "City of Ann Arbor, Michigan"], ["mi-ann-arbor-open-burning", "Ann Arbor city limits"],
      ["mi-new-source", "City of Ann Arbor"], ["mi-new-source", "Ann Arbor"], ["mi-new-source", "Unincorporated Washtenaw County and Ann Arbor"]]) {
      const got = besideAllClear(annArbor, "MI", report(source, scope, "Burn ban in effect", { status: "ban" }));
      expect([scope, got.status]).toEqual([scope, "unknown"]);
      expect(got.reports[0].others.map((o) => [o.kind, o.status])).toEqual([["might apply", "ban"]]);
      expect(got.reports[0].others[0].sentence).toContain("Burn ban in effect");
    }
  });

  test("spelling differences do not hide an unlinked rule", () => {
    for (const [name, state, scope] of [["St. Louis", "MO", "City of Saint Louis"], ["Boise City", "ID", "City of Boise"], ["Coeur d'Alene", "ID", "City of Coeur d’Alene"]])
      expect([scope, besideAllClear(cityOf(name, state), state, report("new-source", scope, "Burn ban", { status: "ban" })).status]).toEqual([scope, "unknown"]);
  });

  test("a misspelled city rule is never taken for another city's", () => {
    for (const [name, state, scope] of [["Mount Pleasant", "IA", "City of Mt. Pleasant"], ["Fort Wayne", "IN", "City of Ft. Wayne"],
      ["La Porte", "IN", "City of LaPorte"], ["DeLand", "FL", "City of De Land"], ["DuBois", "PA", "City of Du Bois"], ["O'Fallon", "MO", "City of OFallon"],
      ["Coeur d'Alene", "ID", "City of Coeur dAlene"], ["Ann Arbor", "MI", "City of Ann Abor"]]) {
      const got = besideAllClear(cityOf(name, state), state, report("new-source", scope, "Burn ban", { status: "ban" }));
      expect([scope, got.status, got.reports[0].others.map((o) => o.kind)]).toEqual([scope, "unknown", ["might apply"]]);
    }
  });

  test("a rule for a known neighbor in the county stays off the page, however it is spelled", () => {
    const at = (scopeNote, fips) => reach({ state: "IA", scope: "part", scopeNote, sourceId: "x", fips }, cityOf("New London", "IA"));
    expect([at("City of Mt. Pleasant", "19087"), at("City of Mount Pleasant", "19087")]).toEqual(["elsewhere", "elsewhere"]);
    // Mount Pleasant isn't in this county, so the name proves nothing there.
    expect(at("City of Mount Pleasant", "19057")).toBe("unclear");
  });

  test("a local ban nobody can check any more keeps the city Unsure", () => {
    const old = { status: "ban", checked: iso(-4), validFrom: undefined, validUntil: undefined };
    const unlinked = besideAllClear(annArbor, "MI", report("mi-new-source", "City of Ann Arbor", "Burn ban in effect", old));
    expect(unlinked.status).toBe("unknown");
    expect(unlinked.reports[0].others.map((o) => [o.kind, o.status, o.sentence])).toEqual([["might apply", "unknown", "We can't confirm \"Burn ban in effect\" (City of Ann Arbor) right now"]]);
    const district = besideAllClear(cityOf("Fairbanks", "AK"), "AK", report("ak-dec-winter-open-burning", "Fairbanks and North Pole PM2.5 nonattainment area", "Winter prohibition", old));
    expect(district.status).toBe("unknown");
    // A ban that reached its own end date is over.
    expect(besideAllClear(annArbor, "MI", report("mi-new-source", "City of Ann Arbor", "Burn ban in effect", { ...old, validUntil: iso(-1) })).status).toBe("none");
  });

  test("a city's own ban nobody can check is mentioned beside the active rule", async () => {
    const own = report("mn-olmsted-rochester-local-rule", "City of Rochester", "Burn ban", { status: "ban", checked: iso(-4), validFrom: undefined, validUntil: undefined });
    const got = await ask("Rochester", "MN", [row("27109", [countyReport("mn", "restricted", "Burn permit required"), own])]);
    expect(got.word).toBe("Limited");
    expect(got.sentence).toContain("Burn permit required");
    for (const text of [got.text, got.html.replace(/&#39;/g, "'")]) expect(text).toContain("We can't confirm Rochester's own ban report right now");
  });

  test("a county that shares the city's name does not make an outside-the-city order the city's", () => {
    expect(reach({ state: "CO", scope: "county", scopeNote: "Unincorporated Kiowa County", sourceId: "x" }, cityOf("Kiowa", "CO"))).toBe("outside");
    expect(reach({ state: "CO", scope: "county", scopeNote: "Unincorporated Lake County and Leadville", sourceId: "x" }, cityOf("Leadville", "CO"))).toBe("unclear");
  });
});

/** Reviewed: municipal wording with no link, and why. City pages show these reports as "might apply". */
const NO_LINK_NEEDED = {
  "City of Roseburg": "publisher name, linked as Roseburg city limits",
  "City of Yachats": "publisher name, linked as Yachats city limits",
  // Built from a list, so each town has its own entry in order-places.json.
  "Town of ${name}": "Rhode Island towns, each linked by its full scope",
  "Town of ${TOWN_NAMES[town] ?? town}": "New York Fire Towns, each linked by its full scope",
  "Town of ${town.name}, permitted open burning": "Maine towns, each linked by its full scope",
  "Municipality of ${town}, ${county.name}": "Massachusetts municipalities, each linked by its full scope",
  // Page wording the parsers look for, not scopes.
  "City of Roanoke open-burning guidance changed": "error text",
  "City of New Prague Ordinance": "page wording",
  "Neighbors who live inside Battle Creek city limits": "page wording",
  "If you are located within Moscow city limits": "page wording",
  "City of Lincoln": "map layer name, linked as Cities of Roseville, Rocklin and Lincoln",
  "City of Rocklin": "map layer name, linked as Cities of Roseville, Rocklin and Lincoln",
  "City of Roseville": "map layer name, linked as Cities of Roseville, Rocklin and Lincoln",
  // Rules for land outside every city.
  "Residential yard-debris burning outside city and town limits": "outside city limits",
  "Red Lake County outside city limits": "outside city limits",
  "Burning covered by Idaho's fire-safety permit rule outside city limits": "outside city limits",
  // Borough agencies whose rule covers part of the borough.
  "ak-juneau-woodsmoke-alert": "covers the Mendenhall Valley, part of Juneau",
  "ak-haines-borough-nixle": "fire service areas in a borough with no city",
  "ak-haines-fire-service-permit": "fire service areas in a borough with no city",
  "ak-kodiak-road-burn-permit": "outside Kodiak city limits",
  // Listed in the registry but never fetched, so they emit no reports.
  "ne-mccook-fire-alerts": "not fetched",
  "ne-waverly-fire-orders": "not fetched",
  "or-hillsboro-open-burning": "not fetched",
};

describe("reviewed links from local reports to places", () => {
  const links = JSON.parse(readFileSync("src/data/order-places.json", "utf8"));
  const coverage = JSON.parse(readFileSync("src/data/order-coverage.json", "utf8"));
  const byId = new Map(shards.map((r) => [r[5], r]));
  const entries = Object.entries(links).flatMap(([source, scopes]) => Object.entries(scopes).map(([scope, link]) => ({ source, scope, ids: linked(link), limited: link.limited === true })));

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

  test("a ban on any linked city answers Yes, or Limited when the link says so, and new scope text never hides it", () => {
    const problems = entries.flatMap(({ source, scope, ids, limited }) => ids.flatMap((id) => {
      const [name, state, , counties] = byId.get(id);
      const city = { id, name, counties };
      const ban = (scopeNote) => besideAllClear(city, state, report(source, scopeNote, "Burn ban", { status: "ban" }));
      const changed = ban(`${scope} (2027 update)`);
      const hidden = state !== "TX" && !JSON.stringify(changed).includes("2027 update");
      return [...(ban(scope).status === (limited ? "restricted" : "ban") || (/ within /.test(scope) && ban(scope).status === "depends") ? [] : [`${source} "${scope}" answers ${ban(scope).status} for ${name}`]),
        ...(changed.status === "none" || hidden ? [`${source} "${scope}" disappears for ${name} when its scope text changes`] : [])];
    }));
    expect(problems).toEqual([]);
  });

  test("every municipal rule in the source registry is linked or left out on purpose", () => {
    const states = new Map(SOURCES.map((s) => [s.id, s.state]));
    const known = [links, coverage].flatMap((table) => Object.entries(table).flatMap(([id, scopes]) => Object.keys(scopes).map((scope) => [states.get(id), scope])));
    const municipal = /^(?:(?:Within (?:the )?)?(?:City|Cities|Towns?|Villages?|Borough|Townships?|Municipality) of [\p{Lu}$].*|\p{Lu}[\p{L}.'’ -]* (?:Borough|Township|townships|(?:city|town|village) limits))$/u;
    const found = new Map();
    for (const file of new Bun.Glob("src/worker/{sources,adapters}/**/*.{ts,json}").scanSync(".")) {
      if (/test|fixtures|\.d\.ts/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      const state = file.match(/\/sources\/([a-z]{2})\//)?.[1].toUpperCase();
      // Publisher names, labels and page wording aren't scopes.
      for (const [, key, , value] of text.matchAll(/(?:["']?(\w+)["']?\s*:\s*)?(["'`])((?:(?!\2)[^\n\\]){4,240})\2/g))
        if (municipal.test(value) && !/^(?:sourceName|publisher|stack|label|note|error|title|text|marker|heading)$/.test(key ?? "") && !known.some(([st, scope]) => (!state || st === state) && scope.includes(value)))
          found.set(value, file);
    }
    const missing = [
      ...[...found].filter(([scope]) => !NO_LINK_NEEDED[scope]).map(([scope, file]) => `${file}: "${scope}"`),
      ...SOURCES.filter((s) => s.scope === "part" && !links[s.id] && !coverage[s.id] && !NO_LINK_NEEDED[s.id] &&
        /\b(?:City|Town|Village|Borough|Township|Municipality)\b/.test(s.sourceName)).map((s) => `source ${s.id} (${s.sourceName})`)];
    if (missing.length) throw new Error(`No city link for:\n  ${missing.join("\n  ")}\nAdd the exact scopeNote to src/data/order-places.json with the city's Census place GEOID ` +
      "(the last value in its public/data/places row), or with [] when it is no city's own rule. Rules for several places go in src/data/order-coverage.json. " +
      "If it can't be linked, add it to NO_LINK_NEEDED in this test with the reason. See \"City pages\" in docs/fetchers.md.");
  });

  test("every place in a reviewed area is real, in that state, and listed once", () => {
    const sources = new Map(SOURCES.map((s) => [s.id, s]));
    const problems = Object.entries(coverage).flatMap(([source, scopes]) => Object.entries(scopes).flatMap(([scope, { covers = [], maybe = [] }]) => {
      const ids = [...covers, ...maybe];
      return [...(sources.has(source) ? [] : [`unknown source ${source}`]), ...(ids.length ? [] : [`${source} "${scope}" lists nothing`]),
        ...(new Set(ids).size === ids.length ? [] : [`${source} "${scope}" repeats a place`]),
        ...ids.filter((id) => byId.get(id)?.[1] !== sources.get(source)?.state).map((id) => `${source} "${scope}" -> ${id}`)];
    }));
    expect(problems).toEqual([]);
  });

  test("South Coast's rule leaves out Avalon, on an island more than 15 miles offshore", () => {
    const south = report("ca-south-coast-open-burning", "South Coast AQMD jurisdiction, outdoor residential waste burning", "Prohibited by Rule 444");
    expect(answerFor(cityOf("Avalon", "CA"), [row("06037", [south])]).status).toBe("unknown");
    expect(answerFor(cityOf("Long Beach", "CA"), [row("06037", [south])]).status).toBe("restricted");
  });

  test("the county place names match the lookup shards", () => {
    const byCounty = {};
    for (const [name, , , counties] of shards) for (const fips of counties) (byCounty[fips] ??= new Set()).add(name);
    expect(JSON.parse(readFileSync("src/data/county-places.json", "utf8"))).toEqual(
      Object.fromEntries(Object.entries(byCounty).map(([fips, names]) => [fips, [...names].sort().join("|")])));
  });

  test("townships never link to a city", () => {
    expect(entries.filter(({ scope, ids }) => ids.length && /township/i.test(scope) && !/\b(?:city|village|borough) of\b/i.test(scope)).map(({ scope }) => scope)).toEqual([]);
  });
});

describe("a Texas state rule supports a city's answer and never decides it", () => {
  const SENTENCE = "Texas prohibits burning household trash outdoors where trash pickup is available, and city rules can be stricter";
  const LINE = `<strong>State rule</strong> · ${SENTENCE}.`;
  const rule = (over = {}, at = iso(0)) => mergeSources(null, [{ source: txOutdoorBurning, checked: at, lastGood: at,
    rows: txHouseholdTrashRows().map((r) => ({ ...r, ...over })) }], new Date(at)).snapshot.cityRules;
  const orders = JSON.parse(readFileSync("src/data/order-places.json", "utf8"));

  test("a city with nothing held stays Unsure and shows the rule", async () => {
    const got = await ask("Mount Vernon", "TX", [], [], rule());
    expect([got.word, got.json.answer]).toEqual(["Unsure", "unknown"]);
    expect(got.sentence).toBe("We haven't confirmed Mount Vernon's own burning rule. Check with the local fire department.");
    expect(got.html).toContain(LINE);
    expect(got.html).toContain("https://www.tceq.texas.gov/");
    expect(got.text).toContain(`State rule: ${SENTENCE}.`);
    expect(got.json.results[0].status).toBe("unknown");
    expect(got.html + got.text).not.toMatch(/you (?:may|can) burn/i);
  });

  test("a county ban keeps its outside-the-city note and never turns into Yes or Nope", async () => {
    for (const status of ["ban", "none"]) {
      const [before, after] = [await ask("El Paso", "TX", [elPasoBan(status)]), await ask("El Paso", "TX", [elPasoBan(status)], [], rule())];
      expect([after.word, after.sentence]).toEqual(["Unsure", before.sentence]);
      expect(after.sentence).toContain("only outside city limits");
      expect(after.html).toContain(LINE);
      expect(after.json.results).toEqual(before.json.results);
    }
  });

  test("a city's own ban or rule still leads", () => {
    const city = places.find((p) => p.name === "Austin" && p.state === "TX");
    // Any linked scope name will do. src/worker/city-rules.test.ts covers the Texas cities that have reviewed rules.
    const [sourceId, scope] = Object.entries(orders).flatMap(([id, scopes]) => Object.entries(scopes).map(([s, link]) => [id, s, link]))
      .find(([, , link]) => Array.isArray(link) && link.length === 1);
    const linkedCity = { ...city, id: linked(orders[sourceId][scope])[0] };
    for (const [status, lead] of [["ban", "ban"], ["restricted", "restricted"]]) {
      const held = { ...row(city.counties[0], [report(sourceId, scope, "Austin burn order", { status })]), state: "TX" };
      const got = cityAnswer(linkedCity, () => ({ generated: iso(0), changed: {}, sources: [], counties: { [held.fips]: held }, cityRules: rule() }), now);
      expect([got.status, got.sentence]).toEqual([lead, "Austin burn order"]);
      expect(got.reports.at(-1).others.map(({ kind, sentence }) => [kind, sentence])).toEqual([["state rule", SENTENCE]]);
    }
  });

  test("a city in several counties shows the rule once, after every county", async () => {
    const dallas = placeOf("Dallas", "TX");
    expect(dallas.counties.length).toBeGreaterThan(1);
    const counties = dallas.counties.map((fips, i) => row(fips, [countyReport("tx", i ? "none" : "ban", i ? "No county burn ban reported" : "County burn ban")]));
    const [before, after] = [await ask("Dallas", "TX", counties), await ask("Dallas", "TX", counties, [], rule())];
    expect([after.word, after.sentence]).toEqual([before.word, before.sentence]);
    expect(after.html.split(LINE)).toHaveLength(2);
    expect(after.html.indexOf(LINE)).toBeGreaterThan(after.html.lastIndexOf("County details"));
    expect((await ask("Dallas", "TX", [], [], rule())).html.split(LINE)).toHaveLength(2);
  });

  test("a statewide ban still answers Yes", async () => {
    const got = await ask("El Paso", "TX", [row("48141", [countyReport("tx-governor", "ban", "Statewide burn ban", { scope: "state" })])], [], rule());
    expect(got.word).toBe("Yes");
    expect(got.html).toContain(LINE);
  });

  test("an unchecked, expired or changed rule leaves the page as it was", async () => {
    const before = await ask("El Paso", "TX", [elPasoBan()]);
    const none = await ask("Mount Vernon", "TX", []);
    expect(none.sentence).toBe("We haven't confirmed a burning rule for Mount Vernon. Check with the local fire department.");
    const review = { reviewedAt: iso(-181), reviewBy: iso(-1) };
    for (const stale of [rule({}, iso(-3)), rule().map((r) => ({ ...r, rule: { ...r.rule, ruleReview: review } }))]) {
      const got = await ask("El Paso", "TX", [elPasoBan()], [], stale);
      expect([got.word, got.sentence, got.html]).toEqual([before.word, before.sentence, before.html]);
      expect((await ask("Mount Vernon", "TX", [], [], stale)).sentence).toBe(none.sentence);
    }
  });

  test("a city in another state, and every county answer, ignores the rule", async () => {
    const counties = [row("29019", [countyReport("mo", "ban", "County burn ban")])];
    const [before, after] = [await ask("Ashland", "MO", counties), await ask("Ashland", "MO", counties, [], rule())];
    expect([after.html, after.text, after.json]).toEqual([before.html, before.text, before.json]);
    const snapshot = { generated: iso(0), changed: {}, sources: [], counties: { "48141": elPasoBan() } };
    for (const fips of ["48141", "48159"]) expect(statusFor({ ...snapshot, cityRules: rule() }, fips, now)).toEqual(statusFor(snapshot, fips, now));
  });

  test("every incorporated place we list in Texas is a city, town or village", () => {
    const texas = places.filter((p) => p.state === "TX");
    expect(new Set(texas.map(({ lsad }) => lsad))).toEqual(new Set(["city", "town", "village"]));
    const cityRules = rule();
    for (const place of texas) {
      const got = cityAnswer({ id: place.geoid, name: place.name, counties: place.counties }, () => ({ generated: iso(0), changed: {}, sources: [], counties: {}, cityRules }), now);
      expect([place.name, got.status, got.reports.at(-1).others.length]).toEqual([place.name, "unknown", 1]);
    }
  });
});

describe("a source the snapshot has never heard from", () => {
  const without = (city, id) => healthyFor(city).filter((source) => source.id !== id);
  const allClear = (city) => [row(city.counties[0], [countyReport("test-county", "none", "No county burn ban reported")])];

  test("leaves a linked city Unsure, and a healthy one alone", () => {
    for (const [name, state, id] of [["Nashville", "AR", "ar-nashville-burn-alerts"], ["Hesperia", "CA", "ca-san-bernardino-county-fire"]]) {
      const city = cityOf(name, state);
      const linked = [...linkedSources(city.id)];
      expect(linked.length).toBeGreaterThan(0);
      expect([name, answerFor(city, allClear(city)).status]).toEqual([name, "none"]);
      for (const source of linked) expect([source, answerFor(city, allClear(city), now, without(city, source)).status]).toEqual([source, "unknown"]);
    }
  });

  test("leaves a city inside a reviewed area Unsure", () => {
    const city = cityOf("Medford", "OR");
    const [area] = coveringSources(city.id);
    expect(answerFor(city, allClear(city)).status).toBe("none");
    expect(answerFor(city, allClear(city), now, without(city, area)).status).toBe("unknown");
  });

  test("a withheld notice for the city, or for an area around it, leaves it Unsure but never hides a ban", () => {
    const nashville = cityOf("Nashville", "AR");
    const notice = report("ar-nashville-burn-alerts", "City of Nashville", "Burning notice unconfirmed", { status: "unknown", withheld: true, validFrom: undefined, validUntil: undefined });
    const beside = (status) => answerFor(nashville, [row(nashville.counties[0], [countyReport("test-county", status, "County report"), notice])]).status;
    expect(beside("none")).toBe("unknown");
    expect(beside("ban")).toBe("ban");
  });
});
