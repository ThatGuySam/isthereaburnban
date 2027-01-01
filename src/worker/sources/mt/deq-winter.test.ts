// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import reviews from "../lib/local-reviews.json";
import { SOURCES } from "../registry";
import { mtDeqWinter, parseDeqWinter } from "./deq-winter";

const page = readFileSync(new URL("./fixtures/deq-burning-2026-12-15.html", import.meta.url), "utf8");
const parse = (html, now) => parseDeqWinter(new Response(html), new Date(now));

test("DEQ's winter program requires approval in every county it covers, as an air-quality requirement", async () => {
  expect(SOURCES.find(({ id }) => id === mtDeqWinter.id)).toBe(mtDeqWinter);
  expect(mtDeqWinter).toMatchObject({ mode: "positive-only", coverage: "restrictions", recurring: true, scope: "part" });
  const rows = await parse(page, "2026-12-15T20:00:00Z");
  const counties = new Set(rows.map(({ fips }) => fips));
  expect(counties.size).toBe(52);
  // DEQ says these four counties run their own winter programs.
  for (const fips of ["30063", "30013", "30111", "30029"]) expect(counties.has(fips)).toBe(false);
  for (const row of rows) {
    expect(row).toMatchObject({ status: "restricted", label: "DEQ approval required for winter open burning",
      since: "2026-12-01", expires: "2027-02-28", sourceUrl: "https://deq.mt.gov/air/Programs/burning" });
    expect(row.note).toContain("not a fire ban");
    expect(row.scopeNote).toContain("tribal lands");
  }
});

test("winter weekend requests close before 3 p.m. Friday through the last Sunday of February", async () => {
  for (const date of ["2027-01-01", "2027-02-01", "2027-02-28"]) {
    const rows = await parse(page, date + "T20:00:00Z");
    expect(rows).toHaveLength(52);
    for (const row of rows) {
      expect(row.status).toBe("restricted");
      expect(row.note).toContain("on Friday before 3 p.m.");
      expect(row.note).toContain("by 4 p.m. the day before");
    }
  }
  expect(await parse(page, "2027-03-01T07:00:00Z")).toEqual([]);
  const changed = page.replaceAll("prior to 3 p.m", "prior to noon");
  expect(changed).not.toBe(page);
  await expect(parse(changed, "2027-01-01T20:00:00Z")).rejects.toThrow(/rule changed/);
});

test("outside December 1 through February 28 DEQ's winter rule reports nothing", async () => {
  expect(await parse(page, "2027-03-02T12:00:00Z")).toEqual([]);
  expect(await parse(page, "2026-11-20T12:00:00Z")).toEqual([]);
});

test("a changed winter panel stops the rule instead of reusing it", async () => {
  for (const changed of [
    page.replaceAll("Winter Open Burning December 1 - February 28", "Winter Open Burning December 1 - March 15"),
    page.replace("Missoula, Cascade, Yellowstone, or Flathead Counties", "Missoula or Cascade Counties"),
    page.replace("Receive&#160;approval from DEQ before you conduct your burn.", "Burn when conditions allow."),
  ]) {
    expect(changed).not.toBe(page);
    // A changed heading leaves no region to read; other edits change the digest. Both fail closed.
    await expect(parse(changed, "2026-12-15T20:00:00Z")).rejects.toThrow();
  }
});

test("the DEQ winter rule's review is inventoried with a pinned-only 90-day cap", () => {
  expect(mtDeqWinter.review).toMatchObject({ reviewedAt: reviews["mt-deq-winter-open-burning"][0], fixture: "mt/fixtures/deq-burning-2026-12-15.html",
    seasons: [["12-01", "02-28"]] });
});
