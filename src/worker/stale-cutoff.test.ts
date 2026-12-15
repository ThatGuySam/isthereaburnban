// @ts-nocheck -- bun test types aren't installed.
import { expect, test } from "bun:test";
import { DEFAULT_DROP_MS, dropDeadline, dropWindow, MAX_DROP_MS, reportingSources, sourceDropDeadline } from "../shared/evidence";
import { renderStatusHtml } from "../shared/render";
import { activeBans, coverage } from "./api";
import { formatNationalBans } from "./active-bans";
import { countyDecision, NO_CURRENT_REPORT } from "./county-decision";
import { resultSentence, statusFor } from "./lookup";
import { projectMapStatus } from "./map-status";
import { decodeActive, encodeActive, encodeState } from "./snapshot-v2";
import { mergeSources } from "./sources/merge";
import { applyChecks } from "./sources/state";

const DAY = 86_400_000;
const started = "2026-11-24T18:00:00.000Z";
const at = (days: number) => new Date(Date.parse(started) + days * DAY);
const fips = "48009";
const row = (status, checked = started) => ({ fips, state: "TX", county: "Archer County", status, label: status, checked,
  sourceName: "Texas feed", sourceUrl: "https://dead.example.gov/feed", officialUrl: "https://dead.example.gov/", since: "2026-11-20",
  expires: null, sourceUpdated: null });
const input = (id, status, checked = started, extra = {}) => ({
  source: { id, state: "TX", mode: "full", scope: "county" }, checked, version: checked,
  rows: [{ ...row(status, checked), sourceName: id }], ...extra,
});
/** The "tx" source last succeeded at `started` and has failed since day 1. */
const failing = (time) => new Map([["tx", { checked: time.toISOString(), failedSince: at(1).toISOString(), lastGood: started,
  hash: started, error: "HTTP 403", failure: "blocked" }]]);
const national = (snapshot, time, heads) => {
  const index = { ...snapshot, version: 2, revision: "fixture", states: {}, orderChecks: {} };
  const encoded = encodeState({ ...index, state: "TX" }, "fixture");
  return formatNationalBans(decodeActive(encodeActive(index.revision, [encoded])), index, heads, time).data;
};
const view = (time, inputs = [input("tx", "ban")]) => {
  const { snapshot } = mergeSources(null, inputs, at(0));
  applyChecks(snapshot, failing(time), time);
  return snapshot;
};

test("the cutoff defaults to 14 days, never undercuts freshness and never exceeds the review limit", () => {
  expect(DEFAULT_DROP_MS).toBe(14 * DAY);
  expect(dropWindow({})).toBe(14 * DAY);
  expect(dropWindow({ dropAfterMs: 3 * DAY })).toBe(3 * DAY);
  expect(dropWindow({ dropAfterMs: DAY, staleMs: 4 * DAY })).toBe(4 * DAY);
  expect(dropWindow({ dropAfterMs: 400 * DAY })).toBe(MAX_DROP_MS);
  expect(dropDeadline(started, {})).toBe(at(14).getTime());
  expect(dropDeadline(null, {})).toBe(-Infinity);
  // A reviewed statutory fallback keeps serving through its own review deadline.
  const ruleReview = { reviewedAt: started, reviewBy: at(180).toISOString() };
  expect(dropDeadline(started, { ruleReview })).toBe(at(180).getTime());
});

test("source health counts down from the last success, or the first failure when it never succeeded", () => {
  const health = { id: "tx", state: "TX", mode: "full", ok: false, checked: started, counties: 0, bans: 0 };
  expect(sourceDropDeadline({ ...health, ok: true })).toBe(Infinity);
  expect(sourceDropDeadline({ ...health, mode: "manual" })).toBe(Infinity);
  expect(sourceDropDeadline({ ...health, lastSuccessfulAt: started, failedSince: at(5).toISOString() })).toBe(at(14).getTime());
  expect(sourceDropDeadline({ ...health, lastSuccessfulAt: null, failedSince: at(2).toISOString() })).toBe(at(16).getTime());
  expect(sourceDropDeadline({ ...health, lastSuccessfulAt: null })).toBe(Infinity);
  expect(reportingSources([{ ...health, lastSuccessfulAt: started }], at(14).getTime() - 1)).toHaveLength(1);
  expect(reportingSources([{ ...health, lastSuccessfulAt: started }], at(14).getTime())).toHaveLength(0);
});

test("a stale report stays attributed until the cutoff, then nothing of it reaches any public surface", () => {
  const before = new Date(at(14).getTime() - 1);
  const stale = statusFor(view(before), fips, before.getTime());
  expect(stale).toMatchObject({ status: "unknown", label: "Last successful source check is too old", sourceName: "tx" });

  const now = at(14);
  const snapshot = view(now);
  const answer = statusFor(snapshot, fips, now.getTime());
  expect(answer).toMatchObject({ status: "unknown", label: "No confirmed county report", checked: null, since: null });
  expect(answer.sourceId).toBeUndefined();
  expect(answer.sourceOutages).toBeUndefined();
  const text = `${resultSentence(answer)}\n${renderStatusHtml(answer, { relativeTimeBase: now.getTime() })}`;
  for (const leak of ["dead.example.gov", "Couldn't check", "couldn&#39;t check", "too old", started]) expect(text).not.toContain(leak);

  const bans = activeBans(snapshot, "TX", now.getTime());
  expect(bans.counties).toEqual([]);
  expect(bans.sources.map(({ id }) => id)).not.toContain("tx");
  expect(bans.unknownCount).toBeGreaterThan(0);
  expect(coverage(snapshot, now.getTime()).sources.map(({ id }) => id)).not.toContain("tx");
  expect(projectMapStatus("rev", [snapshot], now.getTime()).counties[fips]).toBeUndefined();
  const list = national(snapshot, now, failing(now));
  expect(list.counties).toEqual([]);
  expect(list.sources.map(({ id }) => id)).not.toContain("tx");
});

test("a dropped negative never becomes an all-clear, and other fresh sources still answer", () => {
  const now = at(15);
  const alone = view(now, [input("tx", "none")]);
  expect(countyDecision(alone.counties[fips], now.getTime())).toMatchObject({ status: "unknown", label: NO_CURRENT_REPORT, sourceName: "" });
  expect(statusFor(alone, fips, now.getTime()).status).toBe("unknown");

  const local = input("tx-local", "restricted", now.toISOString());
  Object.assign(local.rows[0], { sourceUrl: "https://live.example.gov/feed", officialUrl: "https://live.example.gov/" });
  const { snapshot } = mergeSources(null, [input("tx", "ban"), local], at(0));
  applyChecks(snapshot, failing(now), now);
  const answer = statusFor(snapshot, fips, now.getTime());
  expect(answer).toMatchObject({ status: "restricted", sourceId: "tx-local" });
  expect(JSON.stringify(answer)).not.toContain("dead.example.gov");
});

test("the merge stops carrying a dropped source's reports, and its next success restores them", () => {
  const { snapshot: first } = mergeSources(null, [input("tx", "ban")], at(0));
  const carried = { ...input("tx", "ban"), checked: at(15).toISOString(), lastGood: started, error: "HTTP 403",
    failedSince: at(1).toISOString() };
  const { snapshot: dropped } = mergeSources(first, [carried], at(15));
  expect(dropped.counties[fips]).toBeUndefined();
  expect(dropped.changed[fips]).toBe(at(15).toISOString());
  expect(dropped.sources).toMatchObject([{ id: "tx", counties: 0, bans: 0 }]);
  expect(coverage(dropped, at(15).getTime()).sources).toEqual([]);

  const back = at(16).toISOString();
  const { snapshot: restored } = mergeSources(dropped, [input("tx", "ban", back)], at(16));
  expect(statusFor(restored, fips, at(16).getTime())).toMatchObject({ status: "ban", sourceName: "tx", checked: back });
  expect(coverage(restored, at(16).getTime()).sources.map(({ id }) => id)).toEqual(["tx"]);
});

test("a per-source cutoff travels with the reports", () => {
  const short = input("tx", "ban");
  short.source.dropAfterMs = 3 * DAY;
  const { snapshot } = mergeSources(null, [short], at(0));
  expect(countyDecision(snapshot.counties[fips], at(3).getTime() - 1).label).toBe("Last successful source check is too old");
  expect(countyDecision(snapshot.counties[fips], at(3).getTime()).label).toBe(NO_CURRENT_REPORT);
});
