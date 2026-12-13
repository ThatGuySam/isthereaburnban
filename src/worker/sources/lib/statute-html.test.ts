// @ts-nocheck -- bun test types are not installed.
import { test, expect, spyOn } from "bun:test";
import { readFileSync } from "node:fs";
import { vaSeasonal } from "../va/seasonal";
import { paStateForestSpring } from "../pa/seasonal";
import { meOpenBurningPermits } from "../me/open-burning";
import { neOpenBurningLaw } from "../ne/open-burning";
import { RuleChangedError } from "../statutory-fallback";

for (const [source, path, alternate] of [
  [vaSeasonal, "va/fixtures/section-10.1-1142-2026-11-24.html", "https://law.lis.virginia.gov/vacode/10.1-1142/"],
  [paStateForestSpring, "pa/fixtures/state-forest-fires-2026-11-24.html", "https://pacodeandbulletin.gov/secure/pacode/data/017/chapter21/s21.118.html"],
  [meOpenBurningPermits, "me/fixtures/open-burning-2026-11-24.html", "https://www.legislature.maine.gov/statutes/12/title12sec9325.html"],
  [neOpenBurningLaw, "ne/fixtures/statute-81-520-01-2026-11-24.html", "https://www.nebraskalegislature.gov/laws/statutes.php?statute=81-520.01"],
]) {
  test(source.id + " cites a matching alternate and rejects an altered one", async () => {
    const now = new Date("2027-03-02T13:00Z");
    const html = readFileSync(new URL("../" + path, import.meta.url), "utf8");
    let copy = html, down = true;
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async url => {
      if (url === alternate) return new Response(copy);
      expect(url).toBe(source.sourceUrl);
      return down ? new Response("Forbidden", { status: 403 }) : new Response(html);
    });
    try {
      const result = await source.fetch({ now });
      expect(result.routes.map(r => r.status)).toEqual(["unavailable", "reviewed"]);
      expect(result.rows.length).toBeGreaterThan(0);
      expect(result.rows.every(r => r.officialUrl === alternate && r.status === "restricted")).toBe(true);
      copy = "<h1>Replaced</h1>";
      await expect(source.fetch({ now })).rejects.toBeInstanceOf(RuleChangedError);
      down = false;
      const primary = await source.fetch({ now, monitorRoutes() {} });
      expect(primary.routes.map(r => r.status)).toEqual(["ok", "changed"]);
      expect(primary.fallback).toBeUndefined();
    } finally { fetch.mockRestore(); }
  });
}
