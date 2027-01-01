// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { isLimited, reach } from "../../city-reach";
import { mtDeqFall, parseDeqFall } from "./deq-fall";
import { parseDnrcRestrictions } from "./dnrc";
import { parseGallatin } from "./gallatin";
import { mtMissoulaSeasons, parseMissoulaClosure } from "./missoula";

const read = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const deq = read("deq-fall-2026-11-24.json");
const dnrcLayer = read("dnrc-layer-2026-11-24.json");
const dnrcOrders = read("dnrc-orders-2026-11-24.json");
const gallatin = read("gallatin-2026-11-24.html");
const missoula = read("missoula-2026-12-29.html");
const now = new Date("2026-11-24T09:25:38Z");
const missoulaDay = new Date("2026-12-29T01:17:19Z");
const gallatinDay = new Date("2026-11-20T19:00:00Z");

test("Montana DEQ maps the real Tuesday decisions to 16 counties with local-day bounds", () => {
  const rows = parseDeqFall(JSON.parse(deq), now);
  expect(rows.map((row) => row.fips).sort()).toEqual([
    "30001", "30007", "30023", "30031", "30039", "30043", "30047", "30049",
    "30053", "30057", "30061", "30067", "30077", "30081", "30089", "30093",
  ]);
  expect(rows.every((row) => row.status === "restricted" && row.scope === "part")).toBe(true);
  expect(rows.find((row) => row.fips === "30067")).toMatchObject({
    label: "Open burning restricted below 6,000 feet",
    scopeNote: "DEQ-regulated fall open burning south of I-90 in Park County",
    expires: "2026-11-24", since: null,
    validFrom: "2026-11-24T07:00:00.000Z", validUntil: "2026-11-25T07:00:00.000Z",
  });
  expect(rows.find((row) => row.fips === "30053").scopeNote).toContain("outside the Libby Impact Zone");
  expect(rows.find((row) => row.fips === "30049").label).toContain("4,500 feet");
  expect(() => parseDeqFall(JSON.parse(deq), new Date("2026-11-25T07:00:00Z"))).toThrow("no dated");
  expect(() => parseDeqFall(JSON.parse(deq), new Date("2026-11-24T06:59:59Z"))).toThrow("no dated");
  expect(parseDeqFall(JSON.parse(deq), new Date("2026-12-01T07:00:00Z"))).toEqual([]);
});

test("Montana DEQ ignores older weekdays, unmapped areas and uncertain codes without turning them into an all-clear", () => {
  const data = JSON.parse(deq);
  const county = (name) => data.features.find(({ attributes }) => attributes.area_name === name).attributes;
  county("Gallatin").restrictions = 0;
  county("Powell").restrictions = 100;
  county("Park").restrictions = 42;
  county("Lake").last_edited_date -= 7 * 86_400_000;
  county("Madison").last_edited_date = now.getTime() + 1;
  county("Jefferson").area_name = "Unmapped Area";
  const rows = parseDeqFall(data, now);
  // An unmapped code is a decision we can't read, so those counties are withheld.
  expect(rows.filter(({ withheld }) => withheld).map(({ county }) => county).sort()).toEqual(["Park County", "Powell County"]);
  expect(rows.filter(({ status }) => status === "restricted")).toHaveLength(10);
  expect(() => parseDeqFall({ ...data, exceededTransferLimit: true }, now)).toThrow("Incomplete");
  delete data.features[0].attributes.area_name;
  expect(() => parseDeqFall(data, now)).toThrow("area_name");
});

test("Montana DNRC's real active-only response is empty and an old register fails", () => {
  const metadata = JSON.parse(dnrcLayer);
  const data = JSON.parse(dnrcOrders);
  expect(parseDnrcRestrictions(metadata, data, now)).toEqual([]);
  expect(() => parseDnrcRestrictions(metadata, { ...data, exceededTransferLimit: true }, now)).toThrow("Incomplete");
  expect(() => parseDnrcRestrictions(metadata, data, new Date("2027-06-01T00:00Z"))).toThrow("stale");
});

test("Montana DNRC retains the exact land-manager scope and omits unsupported or stale stages", () => {
  const attrs = {
    OBJECTID: 1, NAME_1: "LEWIS & CLARK", AreaSubUnit: "Lewis & Clark Cty BLM - Butte Field Office",
    JurisdictionalUnitAgency: "BLM", JurisdictionalUnitName: "Butte Field Office", LandownerCategory: "BLM",
    RestrictionType: "Stage 1", Restriction_Document: "https://www.blm.gov/programs/fire/regional-info/montana/fire-restrictions",
    EditDate: Date.parse("2026-11-23T22:00Z"),
  };
  const features = [attrs,
    { ...attrs, OBJECTID: 2, RestrictionType: "No Restrictions and Closures" },
    { ...attrs, OBJECTID: 3, RestrictionType: "Unknown stage" },
    { ...attrs, OBJECTID: 4, NAME_1: "Water" },
    { ...attrs, OBJECTID: 5, EditDate: Date.parse("2025-11-23T22:00Z") },
    { ...attrs, OBJECTID: 6, AreaSubUnit: null },
  ].map((attributes) => ({ attributes }));
  const rows = parseDnrcRestrictions(JSON.parse(dnrcLayer), { features }, now);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    fips: "30049", status: "restricted", scope: "part", scopeNote: attrs.AreaSubUnit,
    label: "Stage 1 fire restriction", officialUrl: attrs.Restriction_Document,
    since: null, expires: null, sourceUpdated: "2026-11-23T22:00:00.000Z",
  });
});

test("Gallatin's real district table yields closures only within its freshness window", async () => {
  const rows = await parseGallatin(gallatin, gallatinDay);
  expect(rows.map((row) => row.scopeNote)).toEqual([
    "Clarkston Fire Service Area within Gallatin County, county open-burning permits",
    "Gallatin River Ranch Fire District within Gallatin County, county open-burning permits",
    "Sedan Fire District within Gallatin County, county open-burning permits",
  ]);
  expect(rows.every((row) => row.fips === "30031" && row.scope === "part" && row.status === "restricted")).toBe(true);
  await expect(parseGallatin(gallatin, now)).rejects.toThrow("stale");
  await expect(parseGallatin(gallatin.replace("Open Burning Status</strong>", "Unknown</strong>"), gallatinDay))
    .rejects.toThrow("expected one dated district status table");
});

test("Gallatin maps Big Sky across the county line and withholds unknown district statuses", async () => {
  const input = gallatin.replace(/(Big Sky Fire Department[^<]*<\/td><td><mark[^>]*>)Open/, "$1Closed")
    .replace(/(Clarkston Fire Service Area[^<]*<\/td><td><mark[^>]*>)Closed/, "$1Conditional")
    .replace("Sedan Fire District", "Unmapped District");
  const rows = await parseGallatin(input, gallatinDay);
  const bigSky = rows.filter((row) => row.scopeNote.startsWith("Big Sky Fire Department"));
  expect(bigSky.map((row) => row.fips)).toEqual(["30031", "30057"]);
  expect(rows.filter(({ withheld }) => !withheld)).toHaveLength(3);
  expect(rows.filter(({ withheld }) => withheld)).toMatchObject([{ fips: "30031", scopeNote: expect.stringContaining("Clarkston") }]);
});

test("Missoula's dated closure holds only between the two dates on the page", async () => {
  expect(mtMissoulaSeasons.recurring).toBe(true);
  expect(mtMissoulaSeasons.officialUrl).toBe("https://missoulapublichealth.org/environment/air/outdoor-burning/");
  const [row, ...extra] = await parseMissoulaClosure(missoula, missoulaDay);
  expect(extra).toEqual([]);
  expect(row).toMatchObject({
    fips: "30063", status: "ban", scope: "part", label: "Outdoor burning closed for the season",
    since: "2026-12-01", expires: "2027-02-28", validFrom: "2026-12-28T07:00:00.000Z", validUntil: "2026-12-29T07:00:00.000Z",
  });
  expect(row.note).toContain("will reopen March 1, 2027.");
  expect(await parseMissoulaClosure(missoula, new Date("2026-12-01T07:00:00Z"))).toHaveLength(1);
  await expect(parseMissoulaClosure(missoula, new Date("2026-12-01T06:59:59Z"))).rejects.toThrow("do not fit together");
  expect((await parseMissoulaClosure(missoula, new Date("2027-03-01T06:59:59Z")))[0].validUntil).toBe("2027-03-01T07:00:00.000Z");
  // The county says the date depends on weather, so its arrival proves nothing about reopening.
  const past = await parseMissoulaClosure(missoula, new Date("2027-03-01T07:00:00Z")).catch((error) => error);
  expect(past.message).toBe("Expired publisher report: Missoula County: the posted reopening date has passed");
});

test("Missoula stops at any wording it has not read before", async () => {
  const swap = (from, to) => {
    const html = missoula.replace(from, to);
    expect(html).not.toBe(missoula);
    return parseMissoulaClosure(html, missoulaDay);
  };
  const banner = "banner changed or is missing";
  await expect(swap("The outdoor burning is closed and will reopen March 1, 2027.", "Outdoor burning is open.")).rejects.toThrow(banner);
  await expect(swap("March 1, 2027.", "March 1, 2027. Valley burning has reopened.")).rejects.toThrow(banner);
  await expect(swap("Dec. 1, 2026", "")).rejects.toThrow(banner);
  await expect(swap('class="mid-page-banner container-fluid"', 'class="banner"')).rejects.toThrow(banner);
  await expect(swap("March 1, 2027", "March 1, 2026")).rejects.toThrow("do not fit together");
  await expect(swap("March 1, 2027", "March 1, 2028")).rejects.toThrow("do not fit together");
  const rules = "seasons or exceptions changed";
  await expect(swap("Dec. 1 to Feb. 28", "Dec. 1 to Jan. 31")).rejects.toThrow(rules);
  await expect(swap("only if the property is outside of city limits", "in every part of the county")).rejects.toThrow(rules);
  await expect(parseMissoulaClosure("<main></main>", missoulaDay)).rejects.toThrow(banner);
});

test("Missoula's closure leads the county page and reaches the city", async () => {
  const at = missoulaDay.getTime();
  const rows = await parseMissoulaClosure(missoula, missoulaDay);
  const { snapshot } = mergeSources(null, [{ source: mtMissoulaSeasons, checked: missoulaDay.toISOString(), rows }], missoulaDay);
  expect(statusFor(snapshot, "30063", at)).toMatchObject({ status: "restricted", scopedBan: true, label: "Burn ban in Missoula County, including the city of Missoula" });
  expect(statusFor(snapshot, "30063", Date.parse(rows[0].validUntil)).status).toBe("unknown");
  const city = { id: "3050200", name: "Missoula" };
  expect(reach(rows[0], city)).toBe("covers");
  expect(isLimited(rows[0])).toBe(false);
});

test("Montana summaries retain scoped orders and leave other counties without a status", async () => {
  const { snapshot } = mergeSources(null, [
    { source: mtDeqFall, checked: now.toISOString(), rows: parseDeqFall(JSON.parse(deq), now) },
  ], now);
  expect(Object.values(snapshot.counties)).toHaveLength(16);
  expect(Object.values(snapshot.counties).every((row) => row.status === "restricted")).toBe(true);
  expect(snapshot.counties["30111"]).toBeUndefined();
});

for (const [name, run] of [
  ["DEQ ArcGIS", () => parseDeqFall(JSON.parse(deq), now)],
  ["DNRC ArcGIS", () => parseDnrcRestrictions(JSON.parse(dnrcLayer), JSON.parse(dnrcOrders), now)],
  ["Gallatin WordPress", () => parseGallatin(gallatin, gallatinDay)],
  ["Missoula HTML", () => parseMissoulaClosure(missoula, missoulaDay)],
]) {
  test(`Montana ${name} parses its real fixtures within the Worker CPU budget`, async () => {
    for (let i = 0; i < 10; i++) await run();
    const timings = [];
    for (let i = 0; i < 60; i++) {
      const start = performance.now();
      await run();
      timings.push(performance.now() - start);
    }
    timings.sort((a, b) => a - b);
    expect(timings[Math.ceil(timings.length * 0.95) - 1]).toBeLessThan(SPEED_LIMIT_MS);
  });
}
