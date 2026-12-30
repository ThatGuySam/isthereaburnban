// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { nvTmfpdPileBurning, parseTmfpdPileBurning } from "./tmfpd";

const fixture = await Bun.file(new URL("./fixtures/tmfpd-pile-burning-2026-11-24.html", import.meta.url)).text();
const captured = new Date("2026-11-24T10:16:08Z");

test("the district's OPEN banner means permitted pile burning in part of Washoe County", async () => {
  const rows = await parseTmfpdPileBurning(fixture, captured);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    fips: "32031", county: "Washoe County", state: "NV", status: "restricted", scope: "part",
    scopeNote: "Truckee Meadows Fire Protection District, pile burning only",
    since: "2026-11-24", sourceUpdated: null,
    validFrom: "2026-11-24T08:00:00.000Z", validUntil: "2026-11-25T08:00:00.000Z",
  });
  expect(rows[0].note).toContain("approved permit");
});

test("a CLOSED daily banner is a pile-burning prohibition within the district", async () => {
  const rows = await parseTmfpdPileBurning(fixture.replace(">OPEN</span>", ">CLOSED</span>"), captured);
  const { snapshot } = mergeSources(null, [
    { source: nvTmfpdPileBurning, rows, checked: captured.toISOString() },
  ], captured);
  expect(Object.keys(snapshot.counties)).toEqual(["32031"]);
  expect(snapshot.counties["32031"]).toMatchObject({ status: "restricted", orders: [{ status: "ban", scope: "part" }] });
  expect(statusFor(snapshot, "32031", captured.getTime())).toMatchObject({
    status: "restricted", scope: "part", scopedBan: true,
    label: "Burn ban in Truckee Meadows Fire Protection District, pile burning only",
    note: expect.stringContaining("closes pile burning in its service area"),
  });
});

test("the effective date must match today in Pacific time", async () => {
  const old = fixture.replace("November 24, 2026", "November 23, 2026");
  const future = fixture.replace("November 24, 2026", "November 25, 2026");
  await expect(parseTmfpdPileBurning(old, captured)).rejects.toThrow("effective date");
  await expect(parseTmfpdPileBurning(future, captured)).rejects.toThrow("effective date");
  await expect(parseTmfpdPileBurning(fixture, new Date("2026-11-25T07:59:59Z"))).resolves.toHaveLength(1);
  await expect(parseTmfpdPileBurning(fixture, new Date("2026-11-25T08:00:00Z"))).rejects.toThrow("effective date");
});

test("unknown status, duplicate banners and changed permit terms never yield a report", async () => {
  await expect(parseTmfpdPileBurning(fixture.replace(">OPEN</span>", ">STANDBY</span>"), captured)).rejects.toThrow("status");
  await expect(parseTmfpdPileBurning(fixture + fixture, captured)).rejects.toThrow("banner");
  await expect(parseTmfpdPileBurning(fixture.replace("with an approved permit", "without a permit"), captured)).rejects.toThrow("permit");
  await expect(parseTmfpdPileBurning(fixture.replace("11/1/26", "11/25/26"), captured)).rejects.toThrow("permit");
});

test("the December 13 rebuilt headline (new id, PILE BURN CODE prefix) still needs a known status, today's date and one banner", async () => {
  const rebuilt = await Bun.file(new URL("./fixtures/tmfpd-pile-burning-2026-12-13.html", import.meta.url)).text();
  const at = new Date("2026-12-13T17:07:00Z");
  const rows = await parseTmfpdPileBurning(rebuilt, at);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    fips: "32031", status: "restricted", scope: "part", since: "2026-12-13",
    validFrom: "2026-12-13T08:00:00.000Z", validUntil: "2026-12-14T08:00:00.000Z",
  });
  const closed = await parseTmfpdPileBurning(rebuilt.replace(">OPEN</span>", ">CLOSED</span>"), at);
  expect(closed[0]).toMatchObject({ status: "ban", scope: "part" });
  await expect(parseTmfpdPileBurning(rebuilt.replace(">OPEN</span>", ">STANDBY</span>"), at)).rejects.toThrow("status");
  await expect(parseTmfpdPileBurning(rebuilt.replace("PILE BURN CODE /", "RED FLAG /"), at)).rejects.toThrow("status");
  await expect(parseTmfpdPileBurning(rebuilt.replace("<h4 ", '<h4 class="ct-headline">Notice</h4><h4 '), at)).rejects.toThrow();
  await expect(parseTmfpdPileBurning(rebuilt, new Date("2026-12-14T08:00:00Z"))).rejects.toThrow("effective date");
  await expect(parseTmfpdPileBurning(rebuilt.replace("4/30/27", "12/1/26"), at)).rejects.toThrow("permit");
  await expect(parseTmfpdPileBurning(rebuilt + rebuilt, at)).rejects.toThrow("banner");
});

test("the December 28 banner closes pile burning with the word PROHIBITED", async () => {
  const banner = await Bun.file(new URL("./fixtures/tmfpd-pile-burning-2026-12-28.html", import.meta.url)).text();
  const at = new Date("2026-12-29T00:27:00Z");
  const rows = await parseTmfpdPileBurning(banner, at);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ fips: "32031", status: "ban", scope: "part", since: "2026-12-28", label: "District pile burning closed",
    validFrom: "2026-12-28T08:00:00.000Z", validUntil: "2026-12-29T08:00:00.000Z" });
  await expect(parseTmfpdPileBurning(banner, new Date("2026-12-29T08:00:00Z"))).rejects.toThrow("effective date");
  // An open day still needs the permit terms, which this banner replaces with a fire restriction notice.
  await expect(parseTmfpdPileBurning(banner.replace(">PROHIBITED<", ">OPEN<"), at)).rejects.toThrow("permit");
  await expect(parseTmfpdPileBurning(banner.replace(">PROHIBITED<", ">LIMITED<"), at)).rejects.toThrow("status");
  await expect(parseTmfpdPileBurning(banner + fixture, at)).rejects.toThrow("banner");
});

test("a last good report cannot extend into the next local date", async () => {
  const rows = await parseTmfpdPileBurning(fixture, captured);
  const { snapshot } = mergeSources(null, [
    { source: nvTmfpdPileBurning, rows, checked: captured.toISOString(), error: "District fetch failed" },
  ], new Date("2026-11-25T08:00:00Z"));
  expect(snapshot.counties["32031"]).toBeUndefined();
});

test("Truckee Meadows HTML parsing stays under SPEED_LIMIT_MS p95 on the captured banner", async () => {
  const run = () => parseTmfpdPileBurning(fixture, captured);
  for (let i = 0; i < 10; i++) await run();
  const timings: number[] = [];
  for (let i = 0; i < 60; i++) {
    const start = performance.now();
    await run();
    timings.push(performance.now() - start);
  }
  timings.sort((a, b) => a - b);
  expect(timings[Math.ceil(timings.length * 0.95) - 1]).toBeLessThan(SPEED_LIMIT_MS);
});
