// @ts-nocheck -- Bun supplies the test module at runtime.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { featherRiverBurnDay } from "./district-html";

// The source gaps audit describes the escaped NO on December 13. Reproduce it
// in memory on the saved November 25 table. These edits are simulated.
const original = readFileSync(new URL("./fixtures/county/sierra-ag-2026-11-25.html", import.meta.url), "utf8");
const now = new Date("2026-11-25T20:30:00Z");
const parse = (html, at = now) => featherRiverBurnDay.parse(new Response(html), at);
const closed = "&lt;p&gt;NO&lt;/p&gt;";

test("Feather River reads only the escaped closure in the affected zone and activity", async () => {
  const one = original.replace(">YES<", `>${closed}<`) + "<p>Separate notice effective December 15.</p>";
  const rows = await parse(one);
  expect(rows).toHaveLength(22);
  expect(rows.filter(row => row.status === "ban")).toEqual([expect.objectContaining({
    fips: "06101", scope: "part", expires: "2026-11-25",
    scopeNote: "Feather River air district zone 1 in Sutter County, open burning under district permit",
  })]);
  expect(rows[1]).toMatchObject({ fips: "06101", status: "restricted",
    scopeNote: expect.stringContaining("residential"), note: expect.stringContaining("9:00AM to 4:00PM") });
  expect(rows.at(-1)).toMatchObject({ fips: "06115", status: "restricted",
    scopeNote: expect.stringContaining("4 - SRA"), note: expect.stringContaining("12:00AM Midnight") });
  const { snapshot } = mergeSources(null, [{ source: featherRiverBurnDay.source, rows, checked: now.toISOString() }], now);
  expect(statusFor(snapshot, "06101", +now)).toMatchObject({ status: "restricted", scopedBan: true });
  expect(statusFor(snapshot, "06101", Date.parse("2026-11-26T08:00:00Z")).status).toBe("unknown");
  const all = await parse(original.replaceAll(">YES<", `>${closed}<`));
  expect(all.filter(row => row.fips === "06101" && row.status === "ban")).toHaveLength(14);
  expect(all.filter(row => row.fips === "06115" && row.status === "ban")).toHaveLength(8);
});

test("Feather River requires both ends of each open window and accepts explicit midnight", async () => {
  const rows = await parse(original);
  expect(rows.filter(row => row.note.includes("12:00AM Midnight"))).toHaveLength(2);
  const window = "9:00AM to 4:00PM";
  for (const changed of ["9:00AM to", "9:00AM to 8:00AM", "9:00AM to 4:60PM", "9:00AM to 4:00PM CLOSED",
    "9:00AM to 4:00PM Midnight", "9:00AM to 12:00AM", "9:00AM to 13:00PM"]) {
    await expect(parse(original.replace(window, changed))).rejects.toThrow("burn hours");
  }
  const closed = await parse(original.replace(">YES<", ">NO<"));
  expect(closed[0].status).toBe("ban");
  expect(closed[0].openToday).toBeUndefined();
  await expect(parse(original, new Date("2026-11-26T08:00Z"))).rejects.toThrow("no current dated");
});

test("Feather River rejects unfamiliar markup, ambiguous hours, dates and duplicate tables", async () => {
  for (const code of ["&lt;p&gt;YES&lt;/p&gt;", "&lt;span&gt;NO&lt;/span&gt;", closed + " YES", ""]) {
    await expect(parse(original.replace(">YES<", `>${code}<`))).rejects.toThrow("unrecognized decision");
  }
  for (const hours of ["9:00AM to", "9:00AM to 7:00AM", "9:00AM to 4:99PM", "9:00AM to 4:00PM NO BURN"]) {
    await expect(parse(original.replace("9:00AM to 4:00PM", hours))).rejects.toThrow("burn hours");
  }
  await expect(parse(original + original)).rejects.toThrow("duplicate");
  await expect(parse(original.replace("4 - SRA", "5 - SRA"))).rejects.toThrow("changed burn zones");
  await expect(parse(original.replace("Wednesday", "Friday"))).rejects.toThrow("missing date");
  await expect(parse(original, new Date("2026-11-26T08:00:00Z"))).rejects.toThrow("no current");
  await expect(parse("<h1>Unavailable</h1>")).rejects.toThrow("missing");
});
