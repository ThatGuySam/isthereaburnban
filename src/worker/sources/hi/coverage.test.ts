// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { extractHtml, parseHtml } from "../lib/html";
import { mergeSources } from "../merge";
import { hiCabNoBurnPeriods, parseHiNoBurnPeriods } from "./no-burn-periods";
import { hiCabOpenBurning, parseHiOpenBurning } from "./open-burning";

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}-2026-11-24.html`, import.meta.url), "utf8");
const bulletin = fixture("cab-no-burn");
const guidance = fixture("cab-open-burning");
const now = new Date("2026-11-24T17:14:33Z");
const parseNotices = async () => parseHiNoBurnPeriods(await extractHtml(bulletin), now);
const parseRules = () => parseHiOpenBurning(guidance, now);

test("Hawaiʻi bulletin covers three districts and keeps the published HST expiration", async () => {
  const rows = await parseNotices();
  expect(parseHiNoBurnPeriods(parseHtml(bulletin), now)).toEqual(rows);
  expect(rows.map(({ fips, status, scope, scopeNote, expires, validUntil, sourceUpdated }) =>
    [fips, status, scope, scopeNote.split(",")[0], expires, validUntil, sourceUpdated])).toEqual([
    ["15001", "ban", "part", "North Kona District", "2026-11-30", "2026-11-30T22:00:00.000Z", null],
    ["15001", "ban", "part", "South Kona District", "2026-11-30", "2026-11-30T22:00:00.000Z", null],
    ["15001", "ban", "part", "Kaʻū District", null, undefined, null],
  ]);
  const atNoon = parseHiNoBurnPeriods(parseHtml(bulletin), new Date("2026-11-30T22:00:00Z"));
  expect(atNoon).toEqual([{ ...rows[2], checked: "2026-11-30T22:00:00.000Z" }]);
});

test("Hawaiʻi bulletin rejects changed terms, unknown districts and invalid deadlines", () => {
  const parse = (html) => parseHiNoBurnPeriods(parseHtml(html), now);
  for (const [old, replacement, error] of [
    ["a waiver is provided", "a permit is present", "HTML panel markers"],
    ["is issuing a mandatory", "may issue a mandatory", "invalid no-burn panel"],
    ["Kau District", "New District", "unmapped district"],
    ["HAWAII ISLAND", "MAUI ISLAND", "unrecognized notice area"],
    ["12 noon", "sometime", "unrecognized notice deadline"],
    ["Monday, November 30", "Tuesday, November 30", "unrecognized notice deadline"],
    ["Kau District", "North Kona District", "duplicate notice"],
  ]) {
    expect(() => parse(bulletin.replace(old, replacement))).toThrow(error);
  }
  expect(parse(bulletin.replace(/<table\b[\s\S]*?<\/table>/, ""))).toEqual([]);
  expect(() => parse("<h1>Access Denied</h1>")).toThrow("homepage changed or is missing");
});

test("Hawaiʻi bulletin keeps each area's own period, with a start time and a grouped area", () => {
  const december = readFileSync(new URL("./fixtures/cab-no-burn-2026-12-28.html", import.meta.url), "utf8");
  const at = (time, html = december) => parseHiNoBurnPeriods(parseHtml(html), new Date(time));
  const north = { since: "2026-12-27", expires: "2026-12-28", validFrom: "2026-12-27T19:00:00.000Z", validUntil: "2026-12-28T22:00:00.000Z" };
  const during = at("2026-12-28T21:59:00Z");
  expect(during.map(({ scopeNote, since, expires, validFrom, validUntil }) => [scopeNote.split(" District,")[0], { since, expires, validFrom, validUntil }])).toEqual([
    ...["North Hilo", "South Hilo", "North Kohala", "South Kohala", "Hāmākua"].map((name) => [name, north]),
    ...["North Kona", "South Kona"].map((name) => [name, { since: null, expires: "2027-01-04", validFrom: undefined, validUntil: "2027-01-04T22:00:00.000Z" }]),
    ["Kaʻū", { since: null, expires: null, validFrom: undefined, validUntil: undefined }],
  ]);
  expect(during.every(({ status, scope, fips }) => status === "ban" && scope === "part" && fips === "15001")).toBe(true);
  // The page still listed the ended period when it was captured.
  expect(at("2026-12-29T00:27:31Z").map(({ scopeNote }) => scopeNote.split(" District,")[0])).toEqual(["North Kona", "South Kona", "Kaʻū"]);
  for (const [old, replacement, error] of [
    ["from 9:00 a.m.", "from morning", "unrecognized notice deadline"],
    ["Sunday, December, 27", "Monday, December, 27", "unrecognized notice deadline"],
    ["Sunday, December, 27, 2026", "Tuesday, December 29, 2026", "unrecognized notice deadline"],
    ["until 12 noon, Monday, December 28, 2026", "", "unrecognized notice deadline"],
    ["Hilo, Kohala, and Hamakua", "Hilo, Kohala, and Waimea", "unmapped district"],
  ]) {
    expect(december).toContain(old);
    expect(() => at("2026-12-29T00:27:31Z", december.replace(old, replacement))).toThrow(error);
  }
});

test("standing rules mark all five counties restricted and preserve local no-burn orders", async () => {
  const checked = now.toISOString();
  const rows = await parseRules();
  expect(hiCabOpenBurning.recurring).toBe(true);
  expect(hiCabNoBurnPeriods.recurring).toBeUndefined();
  expect(rows.map(({ fips }) => fips)).toEqual(["15001", "15003", "15005", "15007", "15009"]);
  expect(rows.every(({ status, scope }) => status === "restricted" && scope === "state")).toBe(true);
  expect(rows[0]).toMatchObject({
    validFrom: "2026-11-24T10:00:00.000Z", validUntil: "2026-11-26T10:00:00.000Z",
  });

  const notices = { source: hiCabNoBurnPeriods, rows: await parseNotices(), checked };
  const { snapshot } = mergeSources(null, [{ source: hiCabOpenBurning, rows, checked }, notices], now);
  expect(Object.values(snapshot.counties).map(({ status }) => status)).toEqual(Array(5).fill("restricted"));
  expect(snapshot.counties["15001"].orders.map(({ status }) => status)).toEqual(["ban", "ban", "ban"]);
  expect(snapshot.counties["15005"].orders).toBeUndefined();
  const expired = mergeSources(null, [{ ...notices, staleMs: hiCabNoBurnPeriods.staleMs }],
    new Date(now.getTime() + hiCabNoBurnPeriods.staleMs + 1));
  expect(expired.snapshot.counties["15001"].status).toBe("unknown");
  expect(expired.snapshot.counties["15009"]).toBeUndefined();

  await expect(parseHiOpenBurning(guidance.replace("must obtain an AGP", "may obtain an AGP"), now))
    .rejects.toThrow("reviewed open-burning guidance changed");
});

test("Hawaiʻi fixtures stay below SPEED_LIMIT_MS p95 thread CPU", async () => {
  for (const parse of [parseNotices, parseRules]) {
    for (let i = 0; i < 10; i++) await parse();
    const samples = [];
    for (let i = 0; i < 60; i++) {
      const start = process.threadCpuUsage();
      await parse();
      const { user, system } = process.threadCpuUsage(start);
      samples.push((user + system) / 1000);
    }
    samples.sort((a, b) => a - b);
    expect(samples[Math.ceil(samples.length * 0.95) - 1]).toBeLessThan(SPEED_LIMIT_MS);
  }
});
