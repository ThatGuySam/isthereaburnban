// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parseHtml } from "../lib/html";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { parsePfirs, pfirs } from "./pfirs";

const fixture = readFileSync(new URL("./fixtures/pfirs.html", import.meta.url), "utf8");
const at = new Date("2026-11-24T16:07:00Z");
const snapshot = (rows, now = at) => mergeSources(null, [{
  source: pfirs, rows, checked: now.toISOString(),
}], now).snapshot;

test("real PFIRS table publishes usable scoped decisions without giving a countywide green light", () => {
  const rows = parsePfirs(parseHtml(fixture), at);
  expect(rows.every((row) => row.scope === "part" && row.sourceUpdated === null)).toBe(true);
  const result = snapshot(rows);
  const counties = result.counties;
  expect(result.sources[0].counties).toBe(Object.keys(counties).length);
  expect(result.sources[0].counties).toBeLessThan(rows.length);
  expect(Object.keys(counties).length).toBeGreaterThan(20);
  expect(counties["06033"]).toMatchObject({
    scope: "part", status: "unknown", label: "Countywide status unconfirmed",
    orders: [{ status: "none", label: expect.stringContaining("CARB burn day for 2026-11-24") }],
  });
  expect(counties["06033"].note).toContain("Contact the local air district or fire agency");
  expect(counties["06085"].orders).toHaveLength(2); // Bay Area South is split by elevation.
  expect(counties["06019"]).toBeUndefined(); // Fresno is referred to the San Joaquin Valley air district.
});

test("no-burn and marginal decisions impact only the mapped scope and only on the valid Pacific date", () => {
  const html = fixture
    .replace(/(<td>Lake County<\/td>\s*<td class=")burn(">)[^<]+/, '$1noburn$2No Burn')
    .replace(/(<td>Northeast Plateau<\/td>\s*<td class=")burn(">)[^<]+/, '$1marginal$2Marginal');
  const rows = parsePfirs(parseHtml(html), at);
  const lake = rows.find((row) => row.fips === "06033");
  expect(lake).toMatchObject({
    validFrom: "2026-11-24T08:00:00.000Z", validUntil: "2026-11-25T08:00:00.000Z", status: "ban", scope: "part",
  });
  const evening = new Date("2026-11-24T04:24Z");
  const ahead = snapshot(parsePfirs(parseHtml(html), evening), evening);
  expect(ahead.counties["06033"]).toMatchObject({ status: "unknown", note: expect.stringContaining("Upcoming CARB no-burn day") });
  expect(ahead.counties["06033"].orders[0]).toMatchObject({ validFrom: lake.validFrom, status: "ban" });
  expect(snapshot(rows).counties["06033"]).toMatchObject({ status: "restricted", label: expect.stringContaining("agricultural and prescribed") });
  expect(snapshot(rows).counties["06035"].orders.some((order) => order.status === "restricted")).toBe(true);
  expect(snapshot(rows, new Date(lake.validUntil)).counties["06033"]).toBeUndefined();
});

test("a failed check removes the earlier CARB burn day from the displayed orders", () => {
  const later = new Date("2026-11-24T17:07Z");
  const rows = parsePfirs(parseHtml(fixture), at);
  const failed = { source: pfirs, rows, checked: later.toISOString(), lastGood: at.toISOString(), failedSince: later.toISOString(), error: "unreadable" };
  const view = mergeSources(snapshot(rows), [failed], later).snapshot;
  const answer = statusFor(view, "06033", +later);
  expect(answer.status).toBe("unknown");
  expect(answer.orders ?? []).toHaveLength(0);
  expect(answer.note ?? "").not.toContain("CARB burn day");
});

test("PFIRS never interprets an unrecognized qualifier or a changed county list as an opening", () => {
  const parse = (html) => parsePfirs(parseHtml(html), at);
  const changed = fixture.replace("Burn<br />(Fair)", "Burn<br />(suspended until further notice)");
  expect(parse(changed).some((row) => row.fips === "06025")).toBe(true); // Unaffected Salton Sea.
  expect(parse(changed).some((row) => row.fips === "06035")).toBe(false);
  const reduced = fixture.replace("Plumas, Sierra, Nevada, Placer, El Dorado", "Plumas, Sierra");
  expect(parse(reduced).some((row) => row.fips === "06057")).toBe(false);
  const lake = fixture.replace("Lake County</td>", "Lake County except Lakeport</td>");
  expect(parse(lake).some((row) => row.fips === "06033")).toBe(false);
  const closed = fixture.replace("Burn<br />(Fair)", "No Burn<br />(poor dispersion)");
  expect(parse(closed).find((row) => row.fips === "06035")?.status).toBe("ban");
});

test("PFIRS rejects competing decisions and a dated table with no usable rows", () => {
  const heading = "<th>Basin</th><th>24-hr Decision Tue Nov 24</th>";
  const table = (head, body) => `<table><tr>${head}</tr>${body}</table>`;
  const row = "<tr><td>Lake County</td><td>Burn</td></tr>";
  const parse = (html) => parsePfirs(parseHtml(html), at);
  expect(() => parse(table(heading, row + row.replace("Burn", "No Burn")))).toThrow("duplicate");
  expect(() => parse(table(heading + "<th>24-hr Decision Tue Nov 24</th>",
    "<tr><td>Lake County</td><td>Burn</td><td>No Burn</td></tr>"))).toThrow("ambiguous");
  expect(() => parse(table(heading, row.replace("Burn", "")))).toThrow("no usable");
  expect(() => parse(table(heading, row.replace("</tr>", "<td>No Burn</td></tr>")))).toThrow("ambiguous");
});

test("PFIRS resolves a yearless date only on its matching Pacific day or the preceding day", () => {
  for (const [date, stamp] of [["2027-01-01", "Fri Jan 1"], ["2027-02-01", "Mon Feb 1"], ["2027-03-01", "Mon Mar 1"]]) {
    const parts = parseHtml(fixture.replaceAll("Tue Nov 24", stamp));
    const midnight = Date.parse(date + "T08:00:00Z");
    for (const time of [midnight - 1, midnight]) {
      const rows = parsePfirs(parts, new Date(time));
      expect(rows).toHaveLength(46);
      expect(rows.every((row) => row.validFrom === new Date(midnight).toISOString())).toBe(true);
    }
    expect(() => parsePfirs(parts, new Date(midnight + 86_400_000))).toThrow("no current");
  }
  const invalid = parseHtml(fixture.replaceAll("Tue Nov 24", "Tuex Nov 24"));
  expect(() => parsePfirs(invalid, at)).toThrow("no current");
});

test("PFIRS rejects dates outside its publication window and challenge-shaped HTML", () => {
  const parts = parseHtml(fixture);
  expect(() => parsePfirs(parts, new Date("2026-11-26T10:00Z"))).toThrow("no current 24-hour decision tables");
  expect(() => parsePfirs(parseHtml("<h1>Access Denied</h1>"), at)).toThrow("no current 24-hour decision tables");
});

test("PFIRS keeps a closure when CARB rewords a basin and withholds an opening there", () => {
  const parse = (html) => parsePfirs(parseHtml(html), at);
  const reworded = fixture.replaceAll("Mountain Counties South<br />(Amador, Calaveras, Tuolumne, Mariposa)", "Mountain Counties South");
  expect(reworded === fixture).toBe(false);
  const amador = (rows) => rows.filter((row) => row.fips === "06005");
  expect(amador(parse(reworded))).toEqual([]);
  const closed = reworded.replace(/(<td>Mountain Counties South<\/td>\s*<td class=")[a-z]+(">)(?:(?!<\/td>).)+/s, "$1noburn$2No Burn");
  expect(closed === reworded).toBe(false);
  expect(amador(parse(closed))).toMatchObject([{ status: "ban" }]);
});
