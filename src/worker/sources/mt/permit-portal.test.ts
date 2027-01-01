// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { countyDecision } from "../../county-decision";
import { statusFor } from "../../lookup";
import { classifyFailure } from "../failure";
import { mergeSources } from "../merge";
import { mtPermitPortals } from "./permit-portal";

const now = new Date("2026-11-26T07:40:00Z");
const fixture = (name) => readFileSync(new URL(`./fixtures/permit-${name}-2026-11-26.html`, import.meta.url), "utf8");
const entry = (name) => mtPermitPortals.find(({ source }) => source.id === `mt-permit-${name}`);
const winter = new Date("2026-12-12T01:10:00Z");

// Relevant markup from the county-selected menus captured December 11 Mountain time.
const winterMenu = (county, notice) => `
  <div class="county-identity"><span class="county-identity-name">${county} County</span></div>
  <main><div class="card-body">
    <h2 class="page-title">Main Menu</h2>
    <div class="alert alert-warning" role="status"><p class="mb-0">${notice}</p></div>
    <form><label for="option-county"><span class="option-choice-title">Select a different county</span></label></form>
  </div></main>`;
const silverBowWinter = winterMenu("Butte-Silver Bow", "The burning season is now closed.");
const ravalliWinter = winterMenu("Ravalli",
  'The current burn season has ended. Burning is currently prohibited within the county. The new burn season will begin on March 1st at 8am. You may purchase your new burn permit starting January 1st. For Winter Open Burning Season, December 1 - February 28/29, burners must submit a burn request through the <a href="https://deq.mt.gov/air/Programs/burning">DEQ website</a>.');

test("the county closure, fire zone and fire district remain scoped to county permit burning", async () => {
  const examples = [
    ["flathead", "30029", "County open-burning permit activation prohibited", "County-regulated open burning in Flathead County"],
    ["missoula", "30063", "Permit burning restricted below 3,500 feet", "Impact Zone M"],
    ["hill", "30041", "Open-burning permit activation prohibited", "HAVRE FD CITY"],
  ];
  for (const [id, fips, label, area] of examples) {
    const { parse, source } = entry(id);
    const rows = await parse(new Response(fixture(id)), now);
    expect(rows).toEqual([expect.objectContaining({
      fips, label, status: "restricted", scope: "part", scopeNote: expect.stringContaining(area),
      officialUrl: source.officialUrl, since: null, expires: null, sourceUpdated: null,
      validUntil: "2026-11-27T07:00:00.000Z",
    })]);
    const input = { source, rows, checked: now.toISOString() };
    const { snapshot } = mergeSources(null, [input], now);
    expect(statusFor(snapshot, fips, now.getTime())).toMatchObject({ status: "restricted" });
    expect(statusFor(snapshot, fips, Date.parse(rows[0].validUntil)).status).toBe("unknown");
  }
});

test("explicit open and recognized off-season portal notices give no countywide all-clear", async () => {
  for (const id of ["yellowstone", "sanders", "lincoln"]) {
    const { parse, source } = entry(id);
    expect(source.mode).toBe("positive-only");
    expect(source.reportingFips).toHaveLength(1);
    expect(await parse(fixture(id), now)).toEqual([]);
  }
});

test("verified winter menus close only the seasonal county permit program", async () => {
  for (const [id, html] of [["silver-bow", silverBowWinter], ["ravalli", ravalliWinter]]) {
    const { parse, source } = entry(id);
    const rows = await parse(html, winter);
    expect(rows).toMatchObject([{ status: "restricted", scope: "part", label: "County burn permit season closed" }]);
    const { snapshot } = mergeSources(null, [{ source, rows, checked: winter.toISOString() }], winter);
    expect(statusFor(snapshot, source.reportingFips[0], winter.getTime()).status).toBe("restricted");
    expect(statusFor(snapshot, source.reportingFips[0], Date.parse(rows[0].validUntil)).status).toBe("unknown");
  }
});

test("the winter fallback rejects changes, other permit choices and menus outside local winter", async () => {
  const { parse } = entry("silver-bow");
  await expect(parse(silverBowWinter.replace("closed.", "closed. A new emergency order applies."), winter))
    .rejects.toThrow("missing current status");
  await expect(parse(silverBowWinter.replace("<form>", '<form><span class="option-choice-title">Activate a permit</span>'), winter))
    .rejects.toThrow("missing current status");
  await expect(parse(silverBowWinter.replace("</main>", '<section class="burn-status"></section></main>'), winter))
    .rejects.toThrow("missing current status");
  await expect(parse(silverBowWinter, new Date("2026-12-01T06:59:00Z"))).rejects.toThrow("missing current status");
  await expect(parse(silverBowWinter, new Date("2027-03-01T07:00:00Z"))).rejects.toThrow("missing current status");
  await expect(parse(ravalliWinter, winter)).rejects.toThrow("invalid county");
  await expect(parse('<div class="county-identity"></div><main><h2>Select County</h2></main>', winter))
    .rejects.toThrow("invalid county");
});

const live = (id) => readFileSync(new URL(`./fixtures/permit-${id}-2026-12-14.html`, import.meta.url), "utf8");
const december14 = new Date("2026-12-14T17:00:00Z");

test("blank and past-season winter notices stay unknown as expired publisher reports", async () => {
  // Captured December 14: Mineral's notice is blank; the others name seasons that already began or ended.
  const expected = {
    mineral: "blank season notice",
    madison: "(ended 2025, begins 2026, begins 2026, permit sales 2026, permit sales 2026)",
    missoula: "(begins 2026, begins 2026, permit sales 2026, permit sales 2026)",
  };
  for (const [id, detail] of Object.entries(expected)) {
    const { parse, source } = entry(id);
    const error = await parse(live(id), december14).catch((reason) => reason);
    expect(error.message).toStartWith("Expired publisher report: Montana permit service: ");
    expect(error.message).toContain(detail);
    expect(classifyFailure(error, source)).toBe("stale-report");
  }
});

test("a winter notice whose years match the local season closes seasonal permits", async () => {
  const rows = await entry("ravalli").parse(live("ravalli"), december14);
  expect(rows).toMatchObject([{ label: "County burn permit season closed", scopeNote: "Seasonal burn permits in Ravalli County" }]);
  // The same Missoula template, once the publisher rolls its years forward.
  const corrected = live("missoula").replace("The 2026 burn season will begin on March 1, 2026. You may purchase your 2026 burn permit starting January 1, 2026.",
    "The 2027 burn season will begin on March 1, 2027. You may purchase your 2027 burn permit starting January 1, 2027.");
  expect(await entry("missoula").parse(corrected, december14)).toMatchObject([{ status: "restricted", label: "County burn permit season closed" }]);
  expect(await entry("missoula").parse(corrected, new Date("2027-01-10T17:00:00Z"))).toHaveLength(1);
  // Unrecognized sentences, missing start dates and permit choices still need review.
  for (const html of [
    corrected.replace("January 1, 2027.", "January 1, 2027. A new emergency order applies."),
    corrected.replace(" The 2027 burn season will begin on March 1, 2027.", ""),
    corrected.replace("Select a different county", "Activate a permit"),
  ]) await expect(entry("missoula").parse(html, december14)).rejects.toThrow("missing current status");
});

test("Deer Lodge's current prohibition counts even though its reopening dates name the wrong year", async () => {
  // Captured December 14, and byte for byte the same on December 29 at 00:27 UTC.
  const { parse, source } = entry("deer-lodge");
  const html = live("deer-lodge");
  const [row, ...extra] = await parse(html, new Date("2026-12-29T00:27:36Z"));
  expect(extra).toEqual([]);
  expect(row).toMatchObject({
    fips: "30023", status: "restricted", scope: "part", label: "County open-burning permit activation prohibited",
    scopeNote: "County-regulated open burning in Anaconda-Deer Lodge County", since: null, expires: null, validUntil: "2026-12-29T07:00:00.000Z",
    countyProhibited: true,
  });
  expect(row.note).toStartWith("The 2026 burn season has ended. Burning is currently prohibited within the county.");
  expect(row.note).not.toContain("March 1");
  expect(await parse(html, new Date("2027-02-28T17:00:00Z"))).toHaveLength(1);

  // Without that exact sentence, or once the ended season is not the latest one, the notice proves nothing.
  const prohibited = " Burning is currently prohibited within the county.";
  for (const [changed, day] of [
    [html.replace(prohibited, ""), "2026-12-29"],
    [html.replace("The 2026 burn season has ended.", "The 2025 burn season has ended."), "2026-12-29"],
    [html.replace("The 2026 burn season has ended.", "The current burn season has ended."), "2026-12-29"],
    [html, "2027-12-05"],
  ]) {
    const error = await parse(changed, new Date(`${day}T17:00:00Z`)).catch((reason) => reason);
    expect(error.message).toStartWith("Expired publisher report: ");
    expect(classifyFailure(error, source)).toBe("stale-report");
  }
  for (const words of [" Burning was prohibited within the county.", prohibited + " Some burning is allowed."]) {
    await expect(parse(html.replace(prohibited, words), december14)).rejects.toThrow("missing current status");
  }
  await expect(parse(html, new Date("2027-03-01T17:00:00Z"))).rejects.toThrow("missing current status");
});

test("a menu that sells next season's permits closes the season until its first day", async () => {
  const page = (id) => readFileSync(new URL(`./fixtures/permit-${id}-2027-01-01.html`, import.meta.url), "utf8");
  const january = new Date("2027-01-01T16:24:00Z");
  const ravalli = page("ravalli");
  const [row, ...extra] = await entry("ravalli").parse(ravalli, january);
  expect(extra).toEqual([]);
  expect(row).toMatchObject({
    fips: "30081", status: "restricted", scope: "part", label: "County burn permit season closed",
    scopeNote: "Seasonal burn permits in Ravalli County", countyProhibited: true,
  });
  expect(row.note).toContain("The 2027 burn season will begin on March 1, 2027 at 8am.");
  // Lincoln's permits cover only the Libby area, so its closed season says nothing about the rest of the county.
  const [lincoln] = await entry("lincoln").parse(page("lincoln"), january);
  expect(lincoln).toMatchObject({ fips: "30053", label: "County burn permit season closed" });
  expect(lincoln.countyProhibited).toBeUndefined();

  // From the first day on, or once permits can be activated, the notice closes nothing.
  await expect(entry("ravalli").parse(ravalli, new Date("2027-02-28T16:00:00Z"))).resolves.toHaveLength(1);
  await expect(entry("ravalli").parse(ravalli, new Date("2027-03-01T16:00:00Z"))).rejects.toThrow("missing current status");
  for (const html of [
    ravalli.replace("Available once the season begins.", "Log your burn activity before lighting."),
    ravalli.replace("The 2027 burn season will begin", "The 2026 burn season will begin"),
    ravalli.replace("2027 at 8am.", "2027 at 8am. Burning is open until then."),
  ]) {
    expect(html).not.toBe(ravalli);
    await expect(entry("ravalli").parse(html, january)).rejects.toThrow("missing current status");
  }
});

test("the portal parser rejects mixed statuses, missing sections, county mix-ups and new restriction shapes", async () => {
  const flathead = fixture("flathead");
  const { parse } = entry("flathead");
  await expect(parse(fixture("yellowstone"), now)).rejects.toThrow("invalid county");
  await expect(parse(flathead.split("<main")[0], now)).rejects.toThrow("missing current status");
  await expect(parse(flathead.replace("</strong>", "</strong></p><p>Burning is currently open across the entire county."), now))
    .rejects.toThrow("unrecognized status");
  await expect(entry("missoula").parse(fixture("missoula").replace("Prohibit Below", "Unknown limit"), now))
    .rejects.toThrow("unrecognized permit zone restriction");
});

test("each real permit portal template parses within SPEED_LIMIT_MS p95 thread CPU", async () => {
  for (const id of ["flathead", "hill", "missoula", "yellowstone", "sanders", "lincoln"]) {
    const html = fixture(id);
    const { parse } = entry(id);
    for (let i = 0; i < 8; i++) await parse(html, now);
    const samples = [];
    for (let i = 0; i < 40; i++) {
      const start = process.threadCpuUsage();
      await parse(html, now);
      const { user, system } = process.threadCpuUsage(start);
      samples.push((user + system) / 1000);
    }
    samples.sort((a, b) => a - b);
    expect(samples[37]).toBeLessThan(SPEED_LIMIT_MS);
  }
});

test("a county-wide prohibition leads the state's winter approval rule, in either order, and one district's does not", async () => {
  const now = new Date("2026-12-29T17:00:00Z");
  const { parse, source } = entry("deer-lodge");
  const [county] = await parse(live("deer-lodge"), now);
  const state = { ...county, countyProhibited: undefined, sourceId: "mt-deq-winter-open-burning", label: "DEQ approval required for winter open burning", scopeNote: "Minor open burning" };
  const district = { ...county, countyProhibited: undefined, label: "Open-burning permit activation prohibited", scopeNote: "County permit burning in One District within Deer Lodge County" };
  const headline = (...rows) => {
    const inputs = rows.map((row) => ({ source: { ...source, id: row.sourceId }, rows: [row], checked: now.toISOString() }));
    return countyDecision(mergeSources(null, inputs, now).snapshot.counties["30023"], now.getTime());
  };
  for (const rows of [[state, county], [county, state]]) {
    expect(headline(...rows)).toMatchObject({ status: "restricted", sourceId: "mt-permit-deer-lodge" });
  }
  expect(headline(state, district)).toMatchObject({ status: "restricted", sourceId: "mt-deq-winter-open-burning" });
});
