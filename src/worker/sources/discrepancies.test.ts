// @ts-nocheck -- bun test types are not installed; this file runs under `bun test`, not the Worker build.
import { describe, expect, test } from "bun:test";
import type { CountyStatus } from "../../shared/types";
import { discrepancies } from "./discrepancies";

const now = new Date("2026-11-23T16:00:00Z");
const checked = "2026-11-23T15:00:00.000Z";
const row = (sourceId: string, fips: string, status: CountyStatus["status"], extra: Partial<CountyStatus> = {}): CountyStatus => ({
  fips, state: "TX", county: `C${fips}`, status, label: status, since: null, expires: null, sourceUpdated: null, checked,
  sourceName: sourceId, sourceUrl: "x", officialUrl: "y", scope: "county", sourceId, ...extra,
});
const entries = (rows: CountyStatus[], at = now) => Object.fromEntries(discrepancies(rows, at));

// Shapes of the two issuer checks in tx/county-issuers.ts against the statewide county feed ("tx").
const archerLift = row("tx-archer-county-issuer", "48009", "none", {
  issuerFor: "tx", documentId: "20261006_BURN_BAN_LIFTED.pdf", since: "2026-10-06",
  validFrom: "2026-10-06T05:00:00.000Z", scopeNote: "Unincorporated areas",
});
const bexarLift = row("tx-bexar-county-issuer", "48029", "none", {
  issuerFor: "tx", documentId: "523172242", since: "2026-11-03",
  validFrom: "2026-11-03T18:00:00.000Z", scopeNote: "Unincorporated areas",
});

describe("discrepancies", () => {
  test("links a state feed's ban to county issuers that lifted the same order", () => {
    expect(entries([
      row("tx", "48009", "ban", { since: "2026-08-11" }),
      row("tx", "48029", "ban", { since: "2026-09-15" }),
      row("tx", "48001", "ban"),
      archerLift, bexarLift,
    ])).toEqual({
      tx: ["tx-archer-county-issuer", "tx-bexar-county-issuer"],
      "tx-archer-county-issuer": ["tx"],
      "tx-bexar-county-issuer": ["tx"],
    });
  });

  test("links two undated county reports with opposite answers", () => {
    expect(entries([row("ia", "19001", "none"), row("ia-adair", "19001", "ban")]))
      .toEqual({ ia: ["ia-adair"], "ia-adair": ["ia"] });
  });

  test("agreeing reports and different counties are not discrepancies", () => {
    expect(entries([
      row("tx", "48009", "none"), archerLift,
      row("tx", "48029", "ban"), row("other", "48029", "ban"),
      row("tx", "48001", "ban"), row("other", "48003", "none"),
    ])).toEqual({});
  });

  test("a ban issued after a dated rescission is a newer order", () => {
    expect(entries([row("tx", "48009", "ban", { since: "2026-11-20" }), archerLift])).toEqual({});
    expect(entries([row("tx", "48009", "ban", { since: "2026-10-06" }), archerLift])).toHaveProperty("tx");
  });

  test("ignores unknowns, restrictions and advisories", () => {
    for (const status of ["unknown", "restricted"] as const) {
      expect(entries([row("a", "48009", status), row("b", "48009", "ban"), row("c", "48009", status)])).toEqual({});
      expect(entries([row("a", "48009", status), row("b", "48009", "none")])).toEqual({});
    }
  });

  test("ignores unrelated scopes and activity-specific rules", () => {
    const clear = row("tx", "48009", "none");
    expect(entries([clear, row("city", "48009", "ban", { scope: "part", scopeNote: "within Archer City" })])).toEqual({});
    expect(entries([clear, row("state", "48009", "ban", { scope: "state" })])).toEqual({});
    expect(entries([clear, row("hours", "48009", "ban", { standing: true })])).toEqual({});
    expect(entries([clear, row("local", "48009", "ban", { scopedBan: true })])).toEqual({});
    expect(entries([row("s1", "48009", "ban", { scope: "state" }), row("s2", "48009", "none", { scope: "state" })]))
      .toEqual({ s1: ["s2"], s2: ["s1"] });
  });

  test("a missing scope is compared as countywide", () => {
    expect(entries([row("a", "48009", "ban", { scope: undefined }), row("b", "48009", "none")])).toEqual({ a: ["b"], b: ["a"] });
  });

  test("ignores stale, failed, fallback and out-of-window evidence", () => {
    const ban = row("tx", "48009", "ban");
    expect(entries([ban, row("b", "48009", "none", { checked: "2026-11-20T00:00:00.000Z" })])).toEqual({});
    expect(entries([ban, row("b", "48009", "none", { checked: null })])).toEqual({});
    expect(entries([ban, row("b", "48009", "none", { staleMs: 30 * 60_000 })])).toEqual({});
    expect(entries([ban, row("b", "48009", "none", { sourceCheckFailed: true })])).toEqual({});
    expect(entries([row("tx", "48009", "ban", { sourceCheckFailed: true }), row("b", "48009", "none")])).toEqual({});
    expect(entries([ban, row("b", "48009", "none", { validFrom: "2026-11-24T00:00:00.000Z" })])).toEqual({});
    expect(entries([ban, row("b", "48009", "none", { validUntil: "2026-11-23T12:00:00.000Z" })])).toEqual({});
    expect(entries([row("rule", "48009", "ban", { ruleReview: { reviewedAt: "2026-11-01", reviewBy: "2026-12-31" } }),
      row("b", "48009", "none")])).toEqual({});
    expect(entries([ban, archerLift], new Date("2026-11-26T16:00:00Z"))).toEqual({});
  });

  test("ignores rows without a source ID and never pairs a source with itself", () => {
    expect(entries([row("tx", "48009", "ban"), row("tx", "48009", "none")])).toEqual({});
    expect(entries([row("tx", "48009", "ban"), row("b", "48009", "none", { sourceId: undefined })])).toEqual({});
  });

  test("returns sorted, de-duplicated peers and leaves the rows untouched", () => {
    const rows = [row("z", "48009", "none"), row("a", "48009", "ban"), row("m", "48009", "none"),
      row("a", "48029", "ban"), row("z", "48029", "none")];
    const before = JSON.stringify(rows);
    const result = discrepancies(rows, now);
    expect([...result.keys()]).toEqual(["a", "m", "z"]);
    expect(result.get("a")).toEqual(["m", "z"]);
    expect(result.get("z")).toEqual(["a"]);
    expect(JSON.stringify(rows)).toBe(before);
  });
});
