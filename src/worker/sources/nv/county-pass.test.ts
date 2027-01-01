// @ts-nocheck -- bun test types are not installed.
import { expect, spyOn, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { countiesInState } from "../../counties";
import { statusFor } from "../../lookup";
import { extractHtml } from "../lib/html";
import { mergeSources } from "../merge";
import reviews from "../lib/local-reviews.json";
import { sourceInputs } from "../state";
import { SOURCES } from "../registry";
import { nvCentralLyonBurnStatus } from "./central-lyon";
import { nvLocalBurningRules } from "./local-rules";
import { nvTmfpdPileBurning, parseTmfpdPileBurning } from "./tmfpd";
import { nvUsfsSpringMountains, parseSpringMountainsOrder } from "./usfs";

const asOf = new Date("2026-11-24T17:00:00Z");
const captured = new Date("2026-11-26T12:03:58Z");
const read = (path) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url));
const fixture = (filename) => read(`county-pass/${filename}`);
const centralLyon = fixture("central-lyon-zone.html").toString();
const stand = nvLocalBurningRules.map(({ source, parse, fixture: filename }) => {
  const body = fixture(filename);
  const contentType = filename.endsWith(".pdf") ? "application/pdf" : "text/html";
  return { source, parse: (now = asOf) => parse(new Response(body, { headers: { "content-type": contentType } }), now) };
});

test("Central Lyon maps the current local decision into one scoped district row", async () => {
  const parse = (html) => nvCentralLyonBurnStatus.parse(new Response(html), captured);
  expect(SOURCES).toContain(nvCentralLyonBurnStatus.source);
  expect(nvCentralLyonBurnStatus.source).toMatchObject({ mode: "positive-only", reportingFips: ["32019"] });
  expect(await parse(centralLyon)).toEqual([expect.objectContaining({
    fips: "32019", status: "restricted", scope: "part",
    officialUrl: "https://beforeyouburn.com/a/central-lyon-fire/areas",
    note: expect.stringContaining("Mark Twain (Lyon County)"),
    validFrom: "2026-11-26T08:00:00.000Z", validUntil: "2026-11-27T08:00:00.000Z",
  })]);
  const replaceStatus = (badge, statement) => centralLyon
    .replace(">Open</span>", `>${badge}</span>`)
    .replace("Open. Burn season through May 25", statement);
  expect(await parse(replaceStatus("Closed", "Closed. Burn season opens Oct 31")))
    .toEqual([expect.objectContaining({ status: "ban", scope: "part", fips: "32019" })]);
  expect(await parse(replaceStatus("Call Local Agency", "Call Local Agency."))).toMatchObject([{ status: "unknown", withheld: true, scope: "part" }]);
  await expect(parse(replaceStatus("Open", "Closed"))).rejects.toThrow("contradictory");
  await expect(parse(centralLyon.replace("Mark Twain (Lyon County)", "Mark Twain (Storey County)")))
    .rejects.toThrow("changed Before You Burn area");
});

test("Central Lyon never carries an opening beyond the district's confirmed season", async () => {
  const parse = (input, at = captured) => nvCentralLyonBurnStatus.parse(new Response(input), at);
  for (const day of ["2027-01-01", "2027-02-01", "2027-03-01", "2027-05-25"]) {
    expect(await parse(centralLyon, new Date(day + "T17:00Z"))).toMatchObject([{ status: "restricted", validFrom: expect.stringContaining(day) }]);
  }
  for (const at of ["2026-10-31T08:00Z", "2027-05-26T07:00Z", "2027-12-01T18:00Z"]) {
    await expect(parse(centralLyon, new Date(at))).rejects.toThrow("season");
  }
  for (const page of ["", centralLyon.replace("through May 25", "through Dec 31"),
    centralLyon.replace("Oct 31 – May 25", "Dec 1 – May 25"), centralLyon.replace("Open. Burn season", "Open. Closed today. Burn season")]) {
    await expect(parse(page)).rejects.toThrow();
  }
});

test("Central Lyon withdraws an unconfirmed opening and retains a same-day closure", async () => {
  const later = new Date(+captured + 3_600_000);
  const { source, parse } = nvCentralLyonBurnStatus;
  for (const closed of [false, true]) {
    const page = closed ? centralLyon.replace(">Open</span>", ">Closed</span>").replace("Open. Burn season through May 25", "Closed") : centralLyon;
    const first = { source, rows: await parse(new Response(page), captured), checked: captured.toISOString() };
    const { snapshot } = mergeSources(null, [first], captured);
    const failed = { ...first, checked: later.toISOString(), lastGood: first.checked, failedSince: later.toISOString(), error: "unreadable" };
    const answer = statusFor(mergeSources(snapshot, [failed], later).snapshot, "32019", +later);
    expect([answer.status, answer.orders?.length ?? 0]).toEqual(closed ? ["restricted", 1] : ["unknown", 0]);
  }
});

test("North Lake Tahoe's permit rule names every fire the district added", async () => {
  const { parse } = stand.find(({ source }) => source.id === "nv-north-lake-tahoe-burning-permits");
  const [row] = await parse();
  expect(row.label).toBe("North Lake Tahoe Fire District requires an operational permit");
  expect(row.note).toContain("recreational fires, gas fire pits, outdoor wood stoves, open pile burning and commercial outdoor cooking");
});

test("White Pine’s unsigned proposal cannot publish a burn season or survive as a backup", async () => {
  const id = "nv-white-pine-burning-permits";
  const district = SOURCES.find(source => source.id === id);
  const ely = stand.find(({ source }) => source.id === "nv-ely-open-burning");
  const checked = asOf.toISOString();
  const city = { source: ely.source, rows: await ely.parse(), checked };
  // Seed the old county claim, still within its validity window.
  const old = { ...city.rows[0], sourceId: id, sourceName: district.sourceName,
    officialUrl: district.officialUrl, sourceUrl: district.sourceUrl, scopeNote: "White Pine fire district",
    label: "White Pine County limits open burning to its permit season", note: "November 1–April 30" };
  const prev = mergeSources(null, [{ source: { ...district, mode: "positive-only" }, rows: [old], checked }], asOf).snapshot;
  expect(statusFor(prev, "32033", +asOf).sourceId).toBe(id);
  const now = new Date(+asOf + 60_000);
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async () =>
    new Response(fixture("white-pine-ordinance-531.pdf"), { headers: { "content-type": "application/pdf" } }));
  try {
    const inputs = await sourceInputs([district], prev, now);
    expect(statusFor(mergeSources(prev, inputs, now).snapshot, "32033", +now).status).toBe("unknown");
    expect(fetch).not.toHaveBeenCalled();
    expect(district).toMatchObject({ mode: "manual", cadence: null, error: expect.stringContaining("proposal") });
    expect(reviews[id]).toBeUndefined();
    const together = mergeSources(prev, [...inputs, city], now).snapshot;
    const result = statusFor(together, "32033", +now);
    expect(result).toMatchObject({ status: "restricted", scope: "part", sourceId: ely.source.id });
    expect(result.orders.map(order => order.sourceId)).toEqual([ely.source.id]);
  } finally {
    fetch.mockRestore();
  }
});

test("Nevada standing restrictions stay scoped and require matching publisher evidence", async () => {
  for (const { source, parse } of stand) {
    expect(SOURCES).toContain(source);
    expect(source).toMatchObject({ mode: "positive-only", recurring: true, coverage: "restrictions", scope: "part" });
    const rows = await parse();
    expect(rows.map(({ fips }) => fips)).toEqual(source.reportingFips);
    for (const row of rows) {
      expect(row).toMatchObject({
        scope: "part", standing: true, status: "restricted", officialUrl: source.officialUrl,
        validFrom: "2026-11-24T08:00:00.000Z", validUntil: "2026-11-26T08:00:00.000Z",
      });
      expect(row.scopeNote).toBeTruthy();
    }
  }

  const pahrump = nvLocalBurningRules.find(({ source }) => source.id === "nv-pahrump-residential-burning");
  const changed = fixture(pahrump.fixture).toString().replace("May 15th", "April 15th");
  await expect(pahrump.parse(new Response(changed), asOf)).rejects.toThrow("rule changed");

  const northLyon = stand.find(({ source }) => source.id === "nv-north-lyon-permit-season");
  expect(await northLyon.parse(new Date("2027-06-01T08:00:00Z"))).toEqual([]);

  const residential = nvLocalBurningRules.find(({ source }) => source.id === "nv-named-residential-burning-areas");
  const moved = fixture(residential.fixture).toString("latin1").replace("Battle Mountain", "Round Mountain");
  await expect(residential.parse(new Response(Buffer.from(moved, "latin1")), asOf)).rejects.toThrow("rule changed");
});

test("Nevada county replay adds 13 scoped restrictions to the existing Clark and Washoe results", async () => {
  const checked = asOf.toISOString();
  const before = [
    { source: nvTmfpdPileBurning, checked,
      rows: await parseTmfpdPileBurning(read("tmfpd-pile-burning-2026-11-24.html").toString(), asOf) },
    { source: nvUsfsSpringMountains, checked,
      rows: parseSpringMountainsOrder(await extractHtml(read("usfs-current-fire-restrictions-2026-11-24.html").toString(), { links: true }), asOf) },
  ];
  const added = await Promise.all(stand.map(async ({ source, parse }) => ({ source, checked, rows: await parse() })));
  const baseline = mergeSources(null, before, asOf).snapshot;
  const next = mergeSources(null, [...before, ...added], asOf).snapshot;
  const mapped = (snapshot, fips) => statusFor(snapshot, fips, asOf.getTime());
  const counties = countiesInState("NV");
  expect(counties.filter(({ fips }) => mapped(baseline, fips).status === "restricted").map(({ name }) => name))
    .toEqual(["Clark County", "Washoe County"]);
  const changed = counties.filter(({ fips }) => mapped(baseline, fips).status !== mapped(next, fips).status);
  expect(changed.map(({ name }) => name).sort()).toEqual([
    "Carson City", "Churchill County", "Douglas County", "Elko County", "Humboldt County", "Lander County",
    "Lincoln County", "Lyon County", "Mineral County", "Nye County", "Pershing County", "Storey County", "White Pine County",
  ]);
  for (const { fips } of changed) {
    expect(mapped(baseline, fips).status).toBe("unknown");
    expect(mapped(next, fips)).toMatchObject({ status: "restricted", scope: "part" });
  }
  expect(counties.filter(({ fips }) => mapped(next, fips).status === "unknown").map(({ name }) => name))
    .toEqual(["Esmeralda County", "Eureka County"]);
});

test("Nevada county fixture parsing stays below SPEED_LIMIT_MS p95 thread CPU", async () => {
  let slowest = { id: "", ms: 0 };
  const daily = { source: nvCentralLyonBurnStatus.source,
    parse: () => nvCentralLyonBurnStatus.parse(new Response(centralLyon), captured) };
  for (const { source, parse } of [daily, ...stand]) {
    for (let sample = 0; sample < 10; sample++) await parse();
    const timings = [];
    for (let sample = 0; sample < 40; sample++) {
      const start = process.threadCpuUsage();
      await parse();
      const { user, system } = process.threadCpuUsage(start);
      timings.push((user + system) / 1_000);
    }
    const p95 = timings.sort((a, b) => a - b)[37];
    if (p95 > slowest.ms) slowest = { id: source.id, ms: p95 };
  }
  console.log(`NV county fixture parse p95 max ${slowest.ms.toFixed(3)} ms thread CPU (${slowest.id})`);
  expect(slowest.ms).toBeLessThan(SPEED_LIMIT_MS);
});
