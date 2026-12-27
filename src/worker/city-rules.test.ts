// @ts-nocheck -- bun test types aren't installed.
// The reviewed city rules added December 27, 2026, from publisher capture to city answer.
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import links from "../data/order-places.json";
import { cityAnswer } from "./city-answer";
import { COUNTY_BY_FIPS } from "./counties";
import { countyDecision } from "./county-decision";
import { mergeSources } from "./sources/merge";
import { parseClintonNotices } from "./sources/ms/clinton";
import { SOURCES } from "./sources/registry";
import { txHouseholdTrashRows } from "./sources/tx/outdoor-burning";

const HOUR = 3_600_000;
const places = JSON.parse(readFileSync("src/data/places.json", "utf8"));
const now = new Date("2026-12-28T18:00:00Z");

/** What each page says on December 28, a day with no season closure or listed holiday. */
const EXPECTED = {
  "ar-beebe-open-burning": "Beebe discourages burning yard waste and brush, and bans burning trash. Check for a burn ban first",
  "ar-bella-vista-permit": "Bella Vista requires a controlled burn permit before burning leaves, limbs or brush, and allows no open burning after sunset",
  "ar-bryant-yard-waste": "Bryant limits yard waste burning to November 1 through March 31, except on parcels of 2 acres or more",
  "ar-jacksonville-open-burning": "Jacksonville does not authorize burning leaves, trash or other debris, under an undated fire chief's order the city still posts",
  "ar-little-rock-permit": "Little Rock has a burn permit system, but we haven't confirmed the full rule. Ask the fire department before any fire: 501-918-3700",
  "ar-monticello-permit": "Monticello requires a free fire department permit before burning yard waste",
  "ar-searcy-open-burning": "Searcy prohibits burning trash, leaves, limbs and brush, with few exceptions",
  "ar-texarkana-permit": "Texarkana, Arkansas lists an open burning permit in a 2022 fee schedule, but we haven't confirmed whether the city allows any home burning. Don't burn before checking with the fire department: 870-779-4956",
  "ar-ward-permission": "Ward requires fire department permission before burning yard waste. Call first: 501-286-6106",
  "ms-madison-permit": "Madison's building permit page requires a fire department permit before burning natural debris. State rules bar burning leaves and yard waste at home without a state-approved local ordinance",
  "nj-hudson-west-new-york-burning": "West New York prohibits open burning everywhere in town, all year",
  "ok-idabel-permit": "A 2020 city notice requires an Idabel fire department permit number before burning. Confirm by phone: 580-286-3704",
  "ok-norman-open-burning": "Norman prohibits burning brush in town and burning trash",
  "ok-tahlequah-permit": "Tahlequah requires a city permit for open burning, and we haven't confirmed that permits are being issued. Call City Hall: 918-456-0651",
  "sc-beaufort-permit": "Beaufort prohibits yard debris burning without a Fire Department permit. Permits cover only the first full week of March, April, November and December",
  "tx-copperas-cove-open-burning": "Copperas Cove prohibits open burning unless the Fire Department approves it, at least 300 feet from any structure or property line",
  "tx-santa-fe-permit": "Santa Fe requires the Fire Marshal's permit and a pile inspection before burning, and allows only brush and limbs",
};

const cityOf = (geoid) => {
  const { name, counties, state } = places.find((p) => p.geoid === geoid);
  return { id: geoid, name, counties, state };
};
const cities = Object.entries(links).flatMap(([id, scopes]) => Object.values(scopes)
  .flatMap((link) => link.standing ? link.places.map((geoid) => ({ id, city: cityOf(geoid), source: SOURCES.find((s) => s.id === id) })) : []));

let fetching;
afterEach(() => fetching?.mockRestore());
const publisher = (reply) => {
  fetching?.mockRestore();
  fetching = spyOn(globalThis, "fetch").mockImplementation(async () => reply());
};
const captured = (source) => () => new Response(readFileSync(`src/worker/sources/${source.review.fixture}`));

async function poll(source, at, reply = captured(source)) {
  publisher(reply);
  const { rows, fallback } = await source.fetch({ now: at });
  return { source, rows, checked: at.toISOString(), ruleReview: fallback };
}
/** A county agency's report for every county the city is in. */
const county = (city, status, at, label = { ban: "County burn ban", restricted: "Burn permit required", none: "No county burn ban reported" }[status]) => ({
  source: { id: "test-county", state: city.state, scope: "county", mode: "full", coverage: "statewide", sourceName: "County agency",
    sourceUrl: "https://example.gov/", officialUrl: "https://example.gov/" },
  checked: at.toISOString(),
  rows: city.counties.map((fips) => ({ fips, state: city.state, county: COUNTY_BY_FIPS.get(fips).name, status, label, scope: "county",
    since: null, expires: null, sourceUpdated: null, checked: at.toISOString(), sourceName: "County agency",
    sourceUrl: "https://example.gov/", officialUrl: "https://example.gov/" })),
});
const merged = (inputs, at, prev = null) => mergeSources(prev, inputs, at).snapshot;
const answer = (city, snapshot, at) => cityAnswer(city, () => snapshot, at.getTime());

test("the reviewed cities are the ones listed here", () => {
  expect(cities.map(({ id }) => id).sort()).toEqual(Object.keys(EXPECTED));
});

describe.each(cities.map((c) => [c.id, c]))("%s", (id, { city, source }) => {
  test("shows the city's rule with its official source beside a county all-clear", async () => {
    const got = answer(city, merged([await poll(source, now), county(city, "none", now)], now), now);
    expect([got.status, got.sentence]).toEqual(["restricted", EXPECTED[id]]);
    expect(got.reports).toHaveLength(1);
    expect(got.reports[0]).toMatchObject({ basis: "city", sourceId: id, sourceUrl: source.sourceUrl, officialUrl: source.officialUrl });
    expect(got.reports[0].officialUrl).toStartWith("https://");
    expect(got.reports[0].note).not.toMatch(/you (?:may|can) burn/i);
  });

  test("a county or state ban still leads", async () => {
    const own = await poll(source, now);
    for (const scope of ["county", "state"]) {
      const ban = county(city, "ban", now, "Burn ban");
      ban.source.scope = scope;
      ban.rows.forEach((row) => { row.scope = scope; });
      const got = answer(city, merged([own, ban], now), now);
      // A Texas county order normally stops at city limits, so it is shown beside the city's rule.
      if (city.state === "TX" && scope === "county") {
        expect([got.status, got.sentence]).toEqual(["restricted", EXPECTED[id]]);
        expect(got.reports.flatMap((r) => r.others).map((o) => [o.kind, o.status])).toContainEqual(["outside the city", "ban"]);
      } else {
        expect(got.status).toBe("ban");
        expect(JSON.stringify(got.reports.flatMap((r) => r.others))).toContain(JSON.stringify(EXPECTED[id]).slice(1, -1));
      }
    }
  });

  test("never changes another city in the same county", async () => {
    const own = await poll(source, now);
    const neighbors = places.filter((p) => p.geoid !== city.id && p.counties.some((fips) => city.counties.includes(fips)));
    for (const status of ["none", "restricted", "ban"]) {
      const beside = county(city, status, now);
      const [before, after] = [merged([beside], now), merged([own, beside], now)];
      for (const p of neighbors) {
        const other = { ...cityOf(p.geoid) };
        const [was, is] = [answer(other, before, now), answer(other, after, now)];
        expect([p.name, is.status, is.sentence]).toEqual([p.name, was.status, was.sentence]);
        expect(JSON.stringify(is)).not.toContain(id);
      }
    }
  });

  test("a changed, missing or expired source never turns into an all-clear", async () => {
    const fresh = await poll(source, now);
    const failures = {
      changed: () => new Response(source.sourceUrl.includes(".pdf") || source.sourceUrl.includes("DocumentCenter") ? "%PDF-1.7 replaced" : "<html><body>New page</body></html>"),
      gone: () => new Response("gone", { status: 404 }),
    };
    for (const [name, reply] of Object.entries(failures)) {
      await expect(poll(source, now, reply)).rejects.toThrow();
      for (const days of [0, 1, 2, 3, 13, 14, 15, 120]) {
        const at = new Date(+now + days * 24 * HOUR);
        const held = { ...fresh, lastGood: now.toISOString(), checked: at.toISOString(), failedSince: now.toISOString(), error: name, ruleChanged: name === "changed" || undefined };
        const got = answer(city, merged([held, county(city, "none", at)], at), at);
        expect([name, days, ["restricted", "unknown"].includes(got.status)]).toEqual([name, days, true]);
        if (days >= 3) expect(got.sentence).toBe(`We can't confirm ${city.name}'s rule right now.`);
      }
    }
    // Before the first poll nothing is stored for the city.
    const first = answer(city, merged([county(city, "none", now)], now), now);
    expect([first.status, first.sentence]).toEqual(["unknown", `We can't confirm ${city.name}'s rule right now.`]);
    expect(first.reports[0].officialUrl).toBe("");
    // A ban or a county limit still shows without the city's rule.
    expect(answer(city, merged([county(city, "restricted", now)], now), now).status).toBe(city.state === "TX" ? "unknown" : "restricted");
    expect(answer(city, merged([county(city, "ban", now)], now), now).status).toBe(city.state === "TX" ? "unknown" : "ban");
  });

  test("a blocked publisher serves the dated review until it expires", async () => {
    const blocked = () => new Response("Forbidden", { status: 403 });
    const held = await poll(source, now, blocked);
    expect(held.ruleReview.reviewedAt).toBe(source.review.reviewedAt);
    expect(answer(city, merged([held, county(city, "none", now)], now), now).sentence).toBe(EXPECTED[id]);
    const reviewBy = Date.parse(held.ruleReview.reviewBy);
    expect((reviewBy - Date.parse(source.review.reviewedAt)) / (24 * HOUR)).toBe(90);
    await expect(poll(source, new Date(reviewBy), blocked)).rejects.toThrow("outside its review window");
  });

  test("the county page reports a local rule and never a countywide ban", async () => {
    const [{ fips }] = (await poll(source, now)).rows;
    const { counties } = merged([await poll(source, now), county(city, "none", now)], now);
    expect(countyDecision(counties[fips], +now)).toMatchObject({ status: "restricted", scope: "part" });
  });
});

describe("Bryant's season", () => {
  const { city, source } = cities.find(({ id }) => id === "ar-bryant-yard-waste");
  const OPEN = EXPECTED["ar-bryant-yard-waste"];
  const CLOSED = "Bryant prohibits yard waste burning from April 1 through October 31, except on parcels of 2 acres or more";
  const HOLIDAYS = "No burning in Bryant on Easter, Thanksgiving or the day after, Christmas Eve, Christmas Day, New Year's Eve or New Year's Day";

  test.each([
    ["the last minute of March 31, daylight time", "2027-04-01T04:59:00Z", OPEN],
    ["the first minute of April 1, daylight time", "2027-04-01T05:00:00Z", CLOSED],
    ["midsummer", "2027-07-04T17:00:00Z", CLOSED],
    ["the last minute of October 31, daylight time", "2027-11-01T04:59:00Z", CLOSED],
    ["the first minute of November 1, daylight time", "2027-11-01T05:00:00Z", OPEN],
    ["the day clocks change", "2027-11-07T18:00:00Z", OPEN],
    ["Christmas", "2027-12-25T18:00:00Z", OPEN],
  ])("%s", async (_, time, lead) => {
    const at = new Date(time);
    // The switch has to happen on the last poll before midnight too, not only on a fresh one.
    for (const polled of [at, new Date(+at - 10 * HOUR)]) {
      const got = answer(city, merged([await poll(source, polled), county(city, "none", at)], at), at);
      expect([got.status, got.sentence]).toEqual(["restricted", lead]);
      const others = got.reports[0].others.filter((o) => o.kind === "also applies").map((o) => o.sentence);
      expect(others).toContain(HOLIDAYS);
      expect(others.includes(CLOSED)).toBe(false);
    }
  });

  test("names every holiday, and the 2-acre exemption covers only the season", async () => {
    const { rows } = await poll(source, now);
    const text = rows.map((row) => `${row.label} ${row.note}`).join(" ");
    for (const day of ["Easter", "Thanksgiving or the day after", "Christmas Eve", "Christmas Day", "New Year's Eve", "New Year's Day"]) expect(text).toContain(day);
    expect(text).toContain("exempt from the season but not from the other rules");
  });
});

describe("wording limits from the review", () => {
  const textOf = async (id) => {
    const { source } = cities.find((c) => c.id === id);
    return (await poll(source, now)).rows.map((row) => `${row.label} ${row.note}`).join(" ");
  };
  test("Tahlequah gives no way to apply, no fee and not the unlisted number", async () => {
    expect(await textOf("ok-tahlequah-permit")).not.toMatch(/apply|\$|918-456-0561/i);
  });
  test("Santa Fe repeats neither the dated ban notice nor the page's end time", async () => {
    expect(await textOf("tx-santa-fe-permit")).not.toMatch(/no burn ban|september|sunrise|sunset/i);
  });
  test("Beebe's February ban is described as past", async () => {
    expect(await textOf("ar-beebe-open-burning")).toContain("In February 2026 a burn ban for Beebe and all of White County stopped all outdoor burning.");
  });
});

test("Copperas Cove's rule holds in both of its counties", async () => {
  const { city, source } = cities.find(({ id }) => id === "tx-copperas-cove-open-burning");
  expect(city.counties).toEqual(["48099", "48281"]);
  const got = answer(city, merged([await poll(source, now), county(city, "none", now)], now), now);
  expect(got.reports.map((r) => [r.basis, r.status])).toEqual([["city", "restricted"]]);
});

test("the Texas cities show their own rule first and the state trash line last, once", async () => {
  const stateRule = { source: SOURCES.find(({ id }) => id === "tx-tceq-outdoor-burning"), rows: txHouseholdTrashRows(), checked: now.toISOString() };
  const LINE = stateRule.rows[0].label;
  for (const { id, city, source } of cities.filter((c) => c.city.state === "TX")) {
    for (const status of ["none", "ban"]) {
      const got = answer(city, merged([stateRule, await poll(source, now), county(city, status, now)], now), now);
      expect([got.status, got.sentence]).toEqual(["restricted", EXPECTED[id]]);
      const others = got.reports.flatMap((r) => r.others);
      expect(others.at(-1)).toMatchObject({ kind: "state rule", sentence: LINE });
      expect(others.filter(({ sentence }) => sentence === LINE)).toHaveLength(1);
    }
    // Without the city's own report the state line still can't answer.
    const lost = answer(city, merged([stateRule, county(city, "none", now)], now), now);
    expect([lost.status, lost.sentence]).toEqual(["unknown", `We can't confirm ${city.name}'s rule right now.`]);
    expect(lost.reports.at(-1).others.filter(({ kind }) => kind === "state rule")).toHaveLength(1);
  }
});

test("Madison's rule and Clinton's ban never affect each other", async () => {
  const { city: madison, source } = cities.find(({ id }) => id === "ms-madison-permit");
  const clinton = cityOf("2814420");
  const at = new Date("2026-12-27T20:00:00Z");
  const posts = JSON.parse(readFileSync("src/worker/sources/ms/fixtures/clinton-posts-2026-12-27.json", "utf8"));
  const ban = { source: SOURCES.find(({ id }) => id === "ms-clinton-burn-notices"), rows: parseClintonNotices(posts, at).rows, checked: at.toISOString() };
  const own = await poll(source, at);
  const clear = [county(madison, "none", at), county(clinton, "none", at)];
  const statewide = { ...clear[0], rows: clear.flatMap(({ rows }) => rows) };
  const [both, onlyMadison, onlyClinton] = [[own, ban], [own], [ban]].map((inputs) => merged([...inputs, statewide], at));
  expect(answer(madison, both, at)).toEqual(answer(madison, onlyMadison, at));
  expect(answer(clinton, both, at)).toEqual(answer(clinton, onlyClinton, at));
  expect([answer(madison, both, at).status, answer(madison, both, at).sentence]).toEqual(["restricted", EXPECTED["ms-madison-permit"]]);
  expect(answer(clinton, both, at)).toMatchObject({ status: "ban", reports: [{ sourceId: "ms-clinton-burn-notices" }] });
  // Losing one city's report leaves the other alone.
  expect(answer(madison, onlyClinton, at).status).toBe("unknown");
});
