// @ts-nocheck -- bun test types aren't installed.
// The reviewed city rules added December 27, 2026, from publisher capture to city answer.
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import coverage from "../data/order-coverage.json";
import links from "../data/order-places.json";
import { escapeHtml, renderCityHtml } from "../shared/render";
import { cityAnswer } from "./city-answer";
import { coveringSources, linkedSources } from "./city-reach";
import { COUNTY_BY_FIPS } from "./counties";
import { countyDecision } from "./county-decision";
import { statusFor } from "./lookup";
import { projectMapStatus } from "./map-status";
import { mergeSources } from "./sources/merge";
import { running } from "./sources/lib/running";
import { parseClintonNotices } from "./sources/ms/clinton";
import { orDeqCountyRules, parseDeqCountyRules } from "./sources/or/deq-county-rules";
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
/** Every other source with a reviewed link to the city, read on time and with nothing to report. */
const healthyFor = (city, at, except) => [...linkedSources(city.id), ...coveringSources(city.id)].filter((id) => id !== except)
  .map((id) => ({ source: SOURCES.find((source) => source.id === id), rows: [], checked: at.toISOString(), lastGood: at.toISOString() }));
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
    const at = new Date(Math.max(+now, Date.parse(source.review.reviewedAt) + HOUR));
    const held = await poll(source, at, blocked);
    expect(held.ruleReview.reviewedAt).toBe(source.review.reviewedAt);
    expect(answer(city, merged([held, county(city, "none", at)], at), at).sentence).toBe(EXPECTED[id]);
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

describe("the change check covers everything a rule rests on", () => {
  const sourceOf = (id) => cities.find((c) => c.id === id).source;
  /** Poll the capture with one edit that must exist in it. */
  const edited = (id, from, to) => {
    const source = sourceOf(id);
    const page = readFileSync(`src/worker/sources/${source.review.fixture}`, "utf8");
    expect(page).toContain(from);
    return poll(source, now, () => new Response(page.replace(from, () => to)));
  };

  test.each([
    ["Bella Vista's burn ban paragraph", "ar-bella-vista-permit", "Outdoor fires of any kind are prohibited during a burn ban", "Small fires are allowed during a burn ban"],
    ["Bella Vista's permission sentence", "ar-bella-vista-permit", "You are allowed to burn certain materials on your property", "You are not allowed to burn any materials on your property"],
    ["Bella Vista's OK TO BURN heading", "ar-bella-vista-permit", "<strong>OK TO BURN:</strong>", "<strong>NO LONGER OK TO BURN:</strong>"],
    ["Bella Vista's DO NOT BURN heading", "ar-bella-vista-permit", "<strong>DO NOT BURN:</strong>", "<strong>ASK BEFORE BURNING:</strong>"],
    ["Bella Vista's phone number in the paragraph", "ar-bella-vista-permit", 'read the rules then call <a href="tel:14798553771">479-855-3771</a>', 'read the rules then call <a href="tel:14798553771">479-855-0000</a>'],
    ["a notice added above Bella Vista's rules", "ar-bella-vista-permit", '<hr /><span class="subheader"', 'All burning is suspended.<hr /><span class="subheader"'],
    ["Little Rock text outside the burn permit section", "ar-little-rock-permit", '<h4 class="wp-block-heading">Burn Permits</h4>', '<p>Burning is suspended.</p><h4 class="wp-block-heading">Burn Permits</h4>'],
    ["Little Rock's phone number", "ar-little-rock-permit", "(501) 918-3700", "(501) 918-0000"],
    ["Ward's linked burn code file", "ar-ward-permission", "O-2020-11_Control_of_Open_Burning_-_Adopted.pdf", "O-2020-11_Control_of_Open_Burning_-_Amended.pdf"],
    ["another Ward ordinance", "ar-ward-permission", "Fireworks Ordinance (O-2019-11)", "Burn Code Amendment (O-2027-01)"],
    ["Bryant's linked ordinance", "ar-bryant-yard-waste", "open_burning_ord_2022-29.pdf", "open_burning_ord_2027-01.pdf"],
    ["Searcy's linked ordinance", "ar-searcy-open-burning", "650c5d1158b74f59a341aaed/1695309073608", "650c5d1158b74f59a341aaed/1795309073608"],
    ["the date on Idabel's notice", "ok-idabel-permit", "Thursday, April 2, 2020", "Monday, December 28, 2026"],
    ["Norman's weekday permit number", "ok-norman-open-burning", '<a href="tel:405-307-7200"><span><strong>405-307-7200', '<a href="tel:405-307-7200"><span><strong>405-307-0000'],
    ["Norman's opening paragraph", "ok-norman-open-burning", "permits burning of agricultural products", "no longer permits burning of agricultural products"],
    ["a new heading on Norman's page", "ok-norman-open-burning", "<h3><span>Burn Permits</span></h3>", "<h2>No permits are being issued</h2><h3><span>Burn Permits</span></h3>"],
    ["a Beaufort panel title", "sc-beaufort-permit", ">Outdoor Burning Procedures", ">Burning Suspended"],
  ])("%s", async (_, id, from, to) => {
    await expect(edited(id, from, to)).rejects.toThrow("reviewed local burning rule changed");
  });

  test("text that changes without changing the rule is left out", async () => {
    for (const [id, from, to] of [
      ["ar-bella-vista-permit", "RZ.set = 'pageid=links-75';", "RZ.set = 'pageid=links-76';"],
      ["ok-norman-open-burning", "Sunny, with a high near 54.", "Cloudy, with a high near 40."],
      ["ok-norman-open-burning", "December 27, 2026", "December 28, 2026"],
    ]) {
      const { rows, ruleReview } = await edited(id, from, to);
      expect([id, rows.length > 0, ruleReview]).toEqual([id, true, undefined]);
    }
  });
});

describe("a lost city rule beside a county report", () => {
  const LINE = (city) => `We can't confirm ${city.name}'s rule right now`;
  const linesOf = (got, city) => got.reports.flatMap((r) => r.others).filter(({ sentence }) => sentence === LINE(city));

  test.each(cities.filter((c) => c.city.state !== "TX").map((c) => [c.city.name, c]))("%s says so under a county limit or ban", async (_, { city, source }) => {
    for (const status of ["restricted", "ban"]) {
      const beside = county(city, status, now);
      const lost = answer(city, merged([beside], now), now);
      expect([lost.status, lost.reports.map(({ basis }) => basis)]).toEqual([status, ["county"]]);
      expect(lost.sentence).toContain(" County, ");
      expect(linesOf(lost, city)).toMatchObject([{ kind: "might apply", status: "unknown" }]);
      expect(renderCityHtml(lost, undefined, +now)).toContain(`${escapeHtml(LINE(city))}.`);
      expect(linesOf(answer(city, merged([await poll(source, now), beside], now), now), city)).toEqual([]);
    }
  });

  test("a city without a reviewed rule is unchanged", () => {
    const flagged = new Set(cities.map(({ city }) => city.id));
    for (const p of places.filter((p) => ["AR", "OK"].includes(p.state) && !flagged.has(p.geoid))) {
      const city = cityOf(p.geoid);
      const got = answer(city, merged([county(city, "restricted", now), ...healthyFor(city, now)], now), now);
      expect([p.name, linesOf(got, city)]).toEqual([p.name, []]);
    }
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
  test("Searcy states the whole fire pit exception and links to the ordinance it comes from", async () => {
    expect(await textOf("ar-searcy-open-burning")).toContain("The only exception without approval is a recreational fire pit or chimenea burning untreated wood, propane or natural gas, at least 10 feet from structures and anything that can burn.");
    expect(cities.find(({ id }) => id === "ar-searcy-open-burning").source.officialUrl).toContain("2023-30+Ordinance");
  });
  test("Bella Vista names the ordinance behind the sunset limit and the page's own wording", async () => {
    const text = await textOf("ar-bella-vista-permit");
    expect(text).toContain("The sunset limit comes from city Ordinance 2021-22.");
    expect(text).toContain("The city's page says fires must be out by dark.");
  });
  test("Monticello says permit holders must call before each burn", async () => {
    expect(await textOf("ar-monticello-permit")).toContain("requires permit holders to call the fire department before each burn: 870-367-5433.");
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

describe("Mississippi county orders stop at city limits", () => {
  const cities = places.filter(({ state }) => state === "MS").map(({ geoid }) => cityOf(geoid));
  const listed = (city, status) => merged([county(city, status, now)], now);

  test("a county all-clear leaves every city Unsure", () => {
    expect(cities.length).toBeGreaterThan(100);
    for (const city of cities) expect([city.name, answer(city, listed(city, "none"), now).status]).toEqual([city.name, "unknown"]);
    const hattiesburg = answer(cityOf("2831020"), listed(cityOf("2831020"), "none"), now);
    expect(hattiesburg.reports.map(({ basis }) => basis)).not.toContain("county");
    expect(JSON.stringify(hattiesburg)).toContain("burn ban is reported, but that only covers land outside city limits");
  });

  test("a county ban still shows as Yes", () => {
    for (const city of cities) expect([city.name, answer(city, listed(city, "ban"), now).status]).toEqual([city.name, "ban"]);
  });

  test("the county keeps its own answer, and so do cities in other states", () => {
    expect(statusFor(listed(cityOf("2836000"), "none"), "28049", +now).status).toBe("none");
    const tulsa = cityOf("4075000");
    expect(answer(tulsa, listed(tulsa, "none"), now).status).toBe("none");
  });
});

describe("an older city rule whose source fails", () => {
  const bluffs = cityOf("1916860");
  const source = SOURCES.find(({ id }) => id === "ia-rule-area-air-code");
  const lost = { source, rows: [], checked: now.toISOString(), lastGood: "2026-12-22T10:08:11.044Z", failedSince: "2026-12-23T10:07:56.874Z",
    error: "reviewed local burning rule changed", ruleChanged: true };
  const beside = (city, input) => answer(city, merged([input, county(city, "none", now)], now), now);

  test("leaves the city Unsure, never the county's all-clear", () => {
    expect(bluffs.name).toBe("Council Bluffs");
    expect(beside(bluffs, lost)).toMatchObject({ status: "unknown", sentence: "We can't confirm Council Bluffs's rule right now." });
    // Past the 14-day cutoff the source is no longer named, and the city is still Unsure.
    expect(beside(bluffs, { ...lost, lastGood: "2026-11-01T00:00:00Z" }).status).toBe("unknown");
    const reviewed = { ...lost, ruleChanged: undefined, ruleReview: { reviewedAt: "2026-09-01T00:00:00Z", reviewBy: "2026-11-30T00:00:00Z" } };
    expect(beside(bluffs, reviewed).status).toBe("unknown");
  });

  test("leaves the county Unsure too, and other towns in it with the county's answer", () => {
    const pottawattamie = (input) => statusFor(merged([input, county(bluffs, "none", now)], now), "19155", +now);
    expect(pottawattamie(lost)).toMatchObject({ status: "unknown", label: "Local burning rule unconfirmed",
      note: "County agency reports no burn ban, but we can't confirm a local burning rule in part of the county right now." });
    expect(pottawattamie({ ...lost, ruleChanged: undefined, error: "HTTP 503" }).status).toBe("unknown");
    expect(pottawattamie({ ...lost, lastGood: "2026-11-01T00:00:00Z" }).status).toBe("unknown");
    expect(projectMapStatus("r", [merged([lost, county(bluffs, "none", now)], now)], +now).counties).toEqual({});
    // A ban or limit still stands, and a healthy check or a dated review clears the doubt.
    expect(statusFor(merged([lost, county(bluffs, "ban", now)], now), "19155", +now).status).toBe("ban");
    expect(pottawattamie({ source, rows: [], checked: now.toISOString() }).status).toBe("none");
    const review = { reviewedAt: "2026-12-01T00:00:00Z", reviewBy: "2027-03-01T00:00:00Z" };
    expect(pottawattamie({ ...lost, ruleChanged: undefined, ruleReview: review }).status).toBe("none");
    // The next good check clears a stored mark.
    const before = merged([lost, county(bluffs, "none", now)], now);
    expect(statusFor(merged([{ source, rows: [], checked: now.toISOString() }, county(bluffs, "none", now)], now, before), "19155", +now).status).toBe("none");
    const treynor = { id: "1979050", name: "Treynor", counties: ["19155"], state: "IA" };
    expect(answer(treynor, merged([lost, county(treynor, "none", now)], now), now).status).toBe("none");
  });

  test("lets the county answer when the source is healthy, and never touches another city", () => {
    // A seasonal rule out of season has no row either, and nothing is wrong with it.
    expect(beside(bluffs, { source, rows: [], checked: now.toISOString() }).status).toBe("none");
    const reviewed = { ...lost, ruleChanged: undefined, ruleReview: { reviewedAt: "2026-12-01T00:00:00Z", reviewBy: "2027-03-01T00:00:00Z" } };
    // A review can't stand in for a year-round rule that has left no report.
    expect(beside(bluffs, reviewed).status).toBe("unknown");
    const other = cityOf(places.find(({ state, counties, geoid }) => state === "IA" && geoid !== bluffs.id && !counties.includes("19155") &&
      !JSON.stringify(links["ia-rule-area-air-code"]).includes(geoid)).geoid);
    expect(beside(other, lost).status).toBe("none");
  });
});

describe("an older city rule that ends with nobody reading the publisher again", () => {
  // Every link without "standing": one source, one scope, one city.
  const older = Object.entries(links).flatMap(([id, scopes]) => Object.entries(scopes)
    .flatMap(([scopeNote, link]) => link.standing ? [] : (Array.isArray(link) ? link : link.places)
      .map((geoid) => ({ source: SOURCES.find((s) => s.id === id), scopeNote, geoid }))));
  const DAY = 24 * HOUR;
  const at = (days) => new Date(+now + days * DAY);
  const areas = Object.entries(coverage).flatMap(([id, scopes]) => Object.entries(scopes)
    .flatMap(([scopeNote, { covers = [], maybe = [] }]) => [...covers, ...maybe].map((geoid) => ({ source: SOURCES.find((s) => s.id === id), scopeNote, geoid }))));
  const shards = new Map([..."abcdefghijklmnopqrstuvwxyz"].flatMap((letter) => JSON.parse(readFileSync(`public/data/places/${letter}.json`, "utf8")))
    .map(([name, state, , counties, , id]) => [id, { id, name, state, counties }]));
  /** The row a daily rule leaves behind: it covers the day it was read and the next one. */
  const rowFor = (source, scopeNote, city, read, status = "restricted") => city.counties.map((fips) => ({ fips, state: city.state,
    county: COUNTY_BY_FIPS.get(fips).name, status, label: "Local burning rule", scope: "part", scopeNote, since: null, expires: null, sourceUpdated: null,
    sourceName: source.sourceName, sourceUrl: source.sourceUrl, officialUrl: source.officialUrl,
    validFrom: new Date(+read - 12 * HOUR).toISOString(), validUntil: new Date(+read + 36 * HOUR).toISOString() }));
  const review = { reviewedAt: at(-60).toISOString(), reviewBy: at(30).toISOString() };
  const inputs = {
    "checks stopped after a good read": (source, rows) => ({ source, rows, checked: at(-2).toISOString(), lastGood: at(-2).toISOString() }),
    "checks stopped for a month": (source, rows) => ({ source, rows, checked: at(-30).toISOString(), lastGood: at(-30).toISOString() }),
    "the check fails while an old review is still on file": (source, rows) => ({ source, rows, checked: now.toISOString(),
      lastGood: at(-40).toISOString(), failedSince: at(-40).toISOString(), error: "HTTP 406", ruleReview: review }),
  };
  const wrong = (list, input) => list.filter(({ source, scopeNote, geoid }) => {
    const city = shards.get(geoid);
    // A season that is closed today, by a calendar that still holds, has no rule to lose.
    if (source.localRuleFips && !source.localRuleFips(now).some((fips) => city.counties.includes(fips))) return false;
    const snapshot = merged([input(source, rowFor(source, scopeNote, city, at(-2))), county(city, "none", now)], now);
    return answer(city, snapshot, now).status !== "unknown";
  }).map(({ source, geoid }) => `${source.id} ${shards.get(geoid).name}`);

  for (const [name, input] of Object.entries(inputs)) {
    test(`no linked city falls back to the county's all-clear: ${name}`, () => {
      expect(older.length).toBeGreaterThan(500);
      expect(wrong(older, input)).toEqual([]);
    });
    test(`no city in a reviewed area does either: ${name}`, () => {
      expect(areas.length).toBeGreaterThan(900);
      expect(wrong(areas, input)).toEqual([]);
    });
  }
  test("no city in a reviewed area falls back when the last check failed or the text changed", () => {
    for (const extra of [{}, { ruleChanged: true }]) {
      expect(wrong(areas, (source, rows) => ({ source, rows, checked: now.toISOString(), lastGood: at(-3).toISOString(),
        failedSince: at(-3).toISOString(), error: "HTTP 503", ...extra }))).toEqual([]);
    }
  });

  const bluffs = cityOf("1916860");
  const source = SOURCES.find(({ id }) => id === "ia-rule-area-air-code");
  const [scopeNote] = Object.entries(links[source.id]).find(([, link]) => link.includes(bluffs.id));
  const ended = (extra = {}, status = "restricted") => ({ source, rows: rowFor(source, scopeNote, bluffs, at(-2), status),
    checked: at(-2).toISOString(), lastGood: at(-2).toISOString(), ...extra });
  const beside = (input, status = "none") => answer(bluffs, merged([input, county(bluffs, status, now)], now), now);

  test("says so, and keeps a county ban or limit as the answer", () => {
    expect(beside(ended())).toMatchObject({ status: "unknown", sentence: "We can't confirm Council Bluffs's rule right now." });
    for (const status of ["ban", "restricted"]) {
      const shown = beside(ended(), status);
      expect(shown.status).toBe(status);
      expect(shown.reports[0].others.map(({ sentence }) => sentence)).toContain("We can't confirm Council Bluffs's rule right now");
    }
  });

  test("lets the county answer once the publisher is read again and the rule is over", () => {
    const today = { checked: now.toISOString(), lastGood: now.toISOString() };
    expect(beside(ended(today)).status).toBe("none");
    expect(beside({ source, rows: [], ...today }).status).toBe("none");
    // An all-clear that ran out is not a rule.
    const yesterday = at(-0.9).toISOString();
    const clear = ended({ checked: yesterday, lastGood: yesterday }, "none");
    clear.rows.forEach((row) => { row.validUntil = at(-0.5).toISOString(); });
    expect(beside(clear).status).toBe("none");
  });

  test("a season that opens while checks fail leaves the city Unsure, even with a review on file", () => {
    const anderson = [...shards.values()].find(({ name, state }) => name === "Anderson" && state === "AK");
    const brush = SOURCES.find(({ id }) => id === "ak-anderson-brush-season");
    const on = (date) => {
      const day = new Date(date);
      const failing = { source: brush, rows: [], checked: day.toISOString(), lastGood: "2026-12-01T00:00:00Z", failedSince: "2026-12-02T00:00:00Z",
        error: "HTTP 406", ruleReview: { reviewedAt: "2026-12-01T00:00:00Z", reviewBy: "2027-08-01T00:00:00Z" } };
      return answer(anderson, merged([failing, county(anderson, "none", day)], day), day).status;
    };
    expect(brush.localRuleFips(new Date("2027-01-10T18:00:00Z"))).toEqual([]);
    expect(on("2027-01-10T18:00:00Z")).toBe("none");
    expect(brush.localRuleFips(new Date("2027-06-20T18:00:00Z"))).not.toEqual([]);
    expect(on("2027-06-20T18:00:00Z")).toBe("unknown");
  });

  test("leaves the county's own answer and every neighbor alone", () => {
    const snapshot = merged([ended(), county(bluffs, "none", now)], now);
    expect(statusFor(snapshot, "19155", +now).status).toBe("none");
    expect(answer({ id: "1979050", name: "Treynor", counties: ["19155"], state: "IA" }, snapshot, now).status).toBe("none");
  });

  test("an ended area rule raises no doubt in another county", () => {
    for (const { source: area, scopeNote: scope, geoid } of areas) {
      const inside = shards.get(geoid);
      const far = [...shards.values()].find(({ id, state, counties }) => state === inside.state && !counties.some((fips) => inside.counties.includes(fips)) &&
        !areas.some((a) => a.source === area && a.geoid === id));
      if (!far) continue;
      const input = { source: area, rows: rowFor(area, scope, inside, at(-2)), checked: now.toISOString(), lastGood: at(-3).toISOString(),
        failedSince: at(-3).toISOString(), error: "HTTP 503" };
      const clear = county({ ...far, counties: [...new Set([...far.counties, ...inside.counties])] }, "none", now);
      const shown = answer(far, merged([input, clear, ...healthyFor(far, now, area.id)], now), now);
      expect([area.id, far.name, shown.status, shown.reports[0].others.length]).toEqual([area.id, far.name, "none", 0]);
    }
  });

  test("a report for later doesn't hide one that ended unread", () => {
    const { source: area, scopeNote: scope, geoid } = areas.find(({ source: s }) => s.id === "wa-puget-urban-yard-waste");
    const city = shards.get(geoid);
    const later = rowFor(area, scope, city, at(3));
    const input = { source: area, rows: [...rowFor(area, scope, city, at(-1.6)), ...later], checked: at(-1.6).toISOString(), lastGood: at(-1.6).toISOString() };
    expect(answer(city, merged([input, county(city, "none", now)], now), now).status).toBe("unknown");
  });

  test("a season's own calendar settles whether its rule is over", () => {
    const anderson = [...shards.values()].find(({ name, state }) => name === "Anderson" && state === "AK");
    const brush = SOURCES.find(({ id }) => id === "ak-anderson-brush-season");
    const on = (day, read, rows = []) => answer(anderson, merged([{ source: brush, rows, checked: read.toISOString(), lastGood: read.toISOString() },
      county(anderson, "none", day)], day), day).status;
    // Closed an hour ago, and read on time before that.
    const closed = new Date("2027-09-16T09:00:00Z");
    const [last] = rowFor(brush, "City of Anderson", anderson, closed);
    expect(on(closed, new Date("2027-09-15T15:00:00Z"), [{ ...last, validUntil: "2027-09-16T08:00:00Z" }])).toBe("none");
    // Opened after the checks stopped, inside the two days a good check counts for.
    expect(on(new Date("2027-06-15T12:00:00Z"), new Date("2027-06-13T19:00:00Z"))).toBe("unknown");
  });

  test("sends no alert and moves no change date when a rule turns Unsure", () => {
    const live = { source, rows: rowFor(source, scopeNote, bluffs, now), checked: now.toISOString(), lastGood: now.toISOString() };
    const before = mergeSources(null, [live, county(bluffs, "none", now)], now).snapshot;
    const later = at(2);
    for (const extra of [{}, { error: "HTTP 503", failedSince: at(1).toISOString() }, { error: "rule changed", ruleChanged: true, failedSince: at(1).toISOString() }]) {
      const { snapshot, transitions } = mergeSources(before, [{ ...live, ...extra }, county(bluffs, "none", later)], later);
      expect(answer(bluffs, snapshot, later).status).toBe("unknown");
      expect(answer(bluffs, snapshot, later).reports[0].statusChangedAt).toBeUndefined();
      expect(transitions).toEqual([]);
      expect(snapshot.changed).toEqual(before.changed);
    }
  });
});

describe("a season that opens after the last good check", () => {
  const DAY = 24 * HOUR;
  const at = (hours, from) => new Date(from.getTime() + hours * HOUR);
  const placesOf = (id) => [...Object.values(links[id] ?? {}).flatMap((link) => Array.isArray(link) ? link : link.places),
    ...Object.values(coverage[id] ?? {}).flatMap(({ covers = [] }) => covers)];
  /** Every reviewed rule, a city's own or an area's, that is off one day and on the next, with the first such day after the capture. */
  const openings = [...new Set([...Object.keys(links), ...Object.keys(coverage)])].flatMap((id) => {
    const source = SOURCES.find((s) => s.id === id);
    if (!source?.localRuleFips || !source.review?.fixture) return [];
    for (let day = 0; day < 365; day++) {
      const before = new Date(now.getTime() + day * DAY);
      if (source.localRuleFips(before).length || !source.localRuleFips(new Date(before.getTime() + DAY)).length) continue;
      const geoid = placesOf(id).find((place) => places.some((p) => p.geoid === place));
      return geoid ? [{ source, before, city: cityOf(geoid) }] : [];
    }
    return [];
  });

  test("never reads as no ban, hour by hour, whether the checks stop or the page is gone", async () => {
    let opened = 0;
    for (const { source, before, city } of openings) {
      // The last good checks fall in the two days before the opening.
      for (const early of [0, 20, 40]) {
        const last = at(-early, before);
        const input = await poll(source, last).catch(() => null);
        if (!input) continue;
        const others = (time) => [county(city, "none", time), ...healthyFor(city, time, source.id)];
        const first = merged([{ ...input, lastGood: input.checked }, ...others(last)], last);
        for (let hours = early; hours < early + 96; hours += 3) {
          const time = at(hours, last);
          if (!running((await poll(source, time)).rows, time).length) continue;
          opened++;
          const failing = { ...input, checked: time.toISOString(), lastGood: input.checked, failedSince: at(1, last).toISOString(), error: "HTTP 503" };
          for (const snapshot of [merged([{ ...input, lastGood: input.checked }, ...others(time)], time, first), merged([failing, ...others(time)], time, first)]) {
            const shown = answer(city, snapshot, time);
            expect([source.id, early, hours, shown.status === "none"]).toEqual([source.id, early, hours, false]);
          }
        }
      }
    }
    expect(openings.length).toBeGreaterThan(1);
    expect(opened).toBeGreaterThan(100);
  }, 30_000);

  // DEQ's Willamette Valley season opens December 16. A statewide source doesn't say which cities it should be reporting.
  test("never reads as no ban in an area whose statewide source went quiet just before opening day", () => {
    const source = orDeqCountyRules;
    const layer = JSON.parse(readFileSync("src/worker/sources/or/fixtures/county/deq-domestic-2026-11-26.json", "utf8"));
    const city = cityOf(places.find((p) => p.name === "Corvallis" && p.state === "OR").geoid);
    const scope = "DEQ-mapped areas with Willamette Valley backyard burning seasons";
    expect(coverage[source.id][scope].covers).toContain(city.id);
    const opening = Date.parse("2026-12-16T08:00:00Z");
    for (const early of [1, 20, 47]) {
      const last = new Date(opening - early * HOUR);
      const input = { source, rows: parseDeqCountyRules(layer, last), checked: last.toISOString(), lastGood: last.toISOString() };
      const others = (time) => [county(city, "none", time), ...healthyFor(city, time, source.id)];
      const first = merged([input, ...others(last)], last);
      for (let hours = early; hours < early + 96; hours++) {
        const time = at(hours, last);
        const failing = { ...input, checked: time.toISOString(), failedSince: at(1, last).toISOString(), error: "HTTP 503" };
        for (const next of [input, failing]) {
          const shown = answer(city, merged([next, ...others(time)], time, first), time);
          expect([early, hours, shown.status === "none"]).toEqual([early, hours, false]);
        }
      }
    }
  });
});
