// @ts-nocheck -- bun test types are not installed; this file runs under Bun.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { renderStatusHtml } from "../../../shared/render";
import { resultSentence, statusFor } from "../../lookup";
import { classifyFailure } from "../failure";
import { BlockedError } from "../lib/http";
import { mergeSources } from "../merge";
import { SOURCES } from "../registry";
import { ctDeepFireDanger, parseCtFireDanger } from "./fire-danger";
import { liftBlocks } from "../lib/lift-blocks";

// Replays captures from publishers on the blocked list.
let restoreBlocks;
beforeAll(() => { restoreBlocks = liftBlocks(); });
afterAll(() => restoreBlocks());

const fixture = readFileSync(new URL("./fixtures/fire-danger-2026-11-24.html", import.meta.url), "utf8");
const captured = new Date("2026-11-24T15:15:32Z");
const midnightEastern = new Date("2026-11-25T05:00:00Z");

test("Connecticut maps DEEP's High report to scoped restrictions across the eight counties", async () => {
  expect(SOURCES).toContain(ctDeepFireDanger);
  expect(ctDeepFireDanger).toMatchObject({ mode: "positive-only", coverage: "restrictions", scope: "part" });
  const rows = await parseCtFireDanger(fixture, captured);
  expect(rows.map(({ fips }) => fips).sort()).toEqual([
    "09001", "09003", "09005", "09007", "09009", "09011", "09013", "09015",
  ]);
  for (const row of rows) {
    expect(row).toMatchObject({
      status: "restricted", scope: "part", checked: captured.toISOString(),
      label: "Brush burning restricted by high fire danger",
      scopeNote: "Brush burning within 100 feet of woodland or grassland",
      sourceUpdated: "2026-11-24", validFrom: "2026-11-24T05:00:00.000Z", validUntil: midnightEastern.toISOString(),
    });
  }
  const input = { source: ctDeepFireDanger, rows, checked: captured.toISOString() };
  const { snapshot } = mergeSources(null, [input], captured);
  expect(snapshot.counties["09001"].orders).toHaveLength(1);
  expect(snapshot.counties["09001"].status).toBe("restricted");
  expect(snapshot.sources[0]).toMatchObject({ counties: 8, bans: 0 });
  expect(mergeSources(snapshot, [input], midnightEastern).snapshot.counties).toEqual({});
});

test("Connecticut accepts supported ratings and never issues an all-clear", async () => {
  for (const rating of ["VERY HIGH", "EXTREME"]) {
    const rows = await parseCtFireDanger(fixture.replaceAll("HIGH", rating), captured);
    expect(rows).toHaveLength(8);
    expect(rows[0].label).toBe(`Brush burning restricted by ${rating.toLowerCase()} fire danger`);
  }
  for (const rating of ["LOW", "MODERATE"]) {
    expect(await parseCtFireDanger(fixture.replaceAll("HIGH", rating), captured)).toEqual([]);
  }
});

test("Connecticut rejects stale and future reports, changed layout and uncertain geography", async () => {
  await expect(parseCtFireDanger(fixture, midnightEastern)).rejects.toThrow("today's Eastern report");
  await expect(parseCtFireDanger(fixture, new Date("2026-11-24T04:59:00Z"))).rejects.toThrow("today's Eastern report");
  await expect(parseCtFireDanger(fixture.replace("Tuesday,", "Monday,"), captured)).rejects.toThrow("today's Eastern report");
  await expect(parseCtFireDanger(fixture.replace("Daily Forest Fire Danger Report", "Maintenance"), captured)).rejects.toThrow("report cell");
  await expect(parseCtFireDanger(fixture.replaceAll("HIGH", "SEVERE"), captured)).rejects.toThrow("unrecognized fire danger rating");
  for (const geography of ["", "All counties MODERATE", "All counties HIGH except Litchfield County west of Route 8"]) {
    await expect(parseCtFireDanger(fixture.replace("All counties HIGH", geography), captured)).rejects.toThrow("all-counties rating");
  }
});

test("Connecticut makes one plain request and takes a refusal as the answer", async () => {
  const requests = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, { headers }) => {
    requests.push({ url, referer: headers.get("referer"), cache: headers.get("cache-control") });
    return new Response(requests.length === 1 ? "<h1>The requested URL was rejected</h1>" : fixture);
  };
  try {
    await expect(ctDeepFireDanger.fetch({ now: captured })).rejects.toBeInstanceOf(BlockedError);
    expect(requests).toEqual([{ url: ctDeepFireDanger.sourceUrl, referer: null, cache: null }]);
    const { rows } = await ctDeepFireDanger.fetch({ now: captured });
    expect(rows).toHaveLength(8);
    expect(rows[0].officialUrl).toBe(ctDeepFireDanger.sourceUrl);
  } finally {
    globalThis.fetch = original;
  }
});

test("Connecticut reads the December 13 report behind the gateway's injected scripts without an all-clear", async () => {
  const page = readFileSync(new URL("./fixtures/fire-danger-2026-12-13.html", import.meta.url), "utf8");
  const polled = new Date("2026-12-13T13:05:00Z");
  expect(page).toContain("/TSPD/");
  expect(await parseCtFireDanger(page, polled)).toEqual([]);
  const high = await parseCtFireDanger(page.replaceAll("MODERATE", "HIGH"), polled);
  expect(high).toHaveLength(8);
  expect(high[0]).toMatchObject({ status: "restricted", sourceUpdated: "2026-12-13", validUntil: "2026-12-14T05:00:00.000Z" });
  await expect(parseCtFireDanger(page, new Date("2026-12-14T05:00:00Z"))).rejects.toThrow("today's Eastern report");
  await expect(parseCtFireDanger(page.replace("All counties MODERATE", "All counties HIGH"), polled)).rejects.toThrow("all-counties rating");
});

test("Connecticut reads the December 14 report with an 'until it rains' outlook and keeps geography strict", async () => {
  const page = readFileSync(new URL("./fixtures/fire-danger-2026-12-14.html", import.meta.url), "utf8");
  const polled = new Date("2026-12-15T04:57:36Z");
  expect(await parseCtFireDanger(page, polled)).toEqual([]);
  const high = await parseCtFireDanger(page.replaceAll("MODERATE", "HIGH"), polled);
  expect(high).toHaveLength(8);
  expect(high[0]).toMatchObject({ sourceUpdated: "2026-12-14", validUntil: "2026-12-15T05:00:00.000Z" });
  await expect(parseCtFireDanger(page.replace("until it rains", "until it rains in Litchfield"), polled)).rejects.toThrow("all-counties rating");
  await expect(parseCtFireDanger(page.replace("until it rains", "except Hartford"), polled)).rejects.toThrow("all-counties rating");
});

test("the gateway's Page Not Found reply to Worker egress fails as blocked, not as a parse error", async () => {
  // Head of the HTTP 200 body a Cloudflare Worker received on 2026-12-15 at 05:00 UTC.
  const decoy = '<!doctype html>\r\n<html lang="en">\r\n<head>\r\n    <meta charset="utf-8">\r\n    <title>Page Not Found</title>\r\n</head><body><h1>Page Not Found</h1></body></html>';
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => (requests++, new Response(decoy));
  try {
    const failure = await ctDeepFireDanger.fetch({ now: captured }).catch((error) => error);
    expect(failure).toBeInstanceOf(BlockedError);
    expect(failure.message).toContain("Page Not Found page instead of the report");
    expect(classifyFailure(failure, ctDeepFireDanger)).toBe("blocked");
    expect(requests).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});

test("a Connecticut gateway challenge without the report fails as a challenge", async () => {
  const challenge = '<html><head><script type="text/javascript" src="/TSPD/REDACTED?type=9"></script>' +
    "<noscript>Please enable JavaScript to view the page content.</noscript></head><body></body></html>";
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => (requests++, new Response(challenge));
  try {
    await expect(ctDeepFireDanger.fetch({ now: captured })).rejects.toThrow("script challenge without the report");
    expect(requests).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});

test("an unavailable Connecticut report shows check failure even on the first poll", () => {
  const { snapshot } = mergeSources(null, [{
    source: ctDeepFireDanger, rows: [], checked: captured.toISOString(), error: "Origin rejected the request",
  }], captured);
  const answer = statusFor(snapshot, "09003", captured.getTime());
  expect(answer).toMatchObject({ status: "unknown", checked: null, sourceId: ctDeepFireDanger.id,
    sourceFailedSince: captured.toISOString(), officialUrl: ctDeepFireDanger.officialUrl });
  expect(renderStatusHtml(answer)).toContain("couldn&#39;t check since");
  expect(resultSentence(answer)).toContain("Couldn't check since");
});

test("Connecticut's dated HTML parser stays below SPEED_LIMIT_MS p95 thread CPU", async () => {
  for (let i = 0; i < 10; i++) await parseCtFireDanger(fixture, captured);
  const samples = [];
  for (let i = 0; i < 60; i++) {
    const start = process.threadCpuUsage();
    await parseCtFireDanger(fixture, captured);
    const { user, system } = process.threadCpuUsage(start);
    samples.push((user + system) / 1000);
  }
  samples.sort((a, b) => a - b);
  expect(samples[Math.ceil(samples.length * 0.95) - 1]).toBeLessThan(SPEED_LIMIT_MS);
});

test("Connecticut splits named counties from an explicit remainder without filling gaps", async () => {
  const page = fixture.replaceAll("HIGH", "MODERATE").replace("All counties MODERATE",
    "Litchfield, Hartford, Tolland counties LOW, all other counties MODERATE");
  expect(await parseCtFireDanger(page, captured)).toEqual([]);
  const high = page.replace("counties LOW", "counties HIGH");
  const rows = await parseCtFireDanger(high, captured);
  expect(rows.map((row) => row.fips).sort()).toEqual(["09003", "09005", "09013"]);
  for (const bad of [high.replace("Hartford", "Hartford town"), high.replace("Hartford", "Tolland"),
    high.replace("all other counties MODERATE", "all other counties HIGH")]) {
    await expect(parseCtFireDanger(bad, captured)).rejects.toThrow("county split");
  }
});

const quiet = readFileSync(new URL("./fixtures/fire-danger-2026-12-23.html", import.meta.url), "utf8");

test("Connecticut holds a quiet-week report until the next update it names, and never past 8 days", async () => {
  const captured = new Date("2026-12-29T01:25:19Z");
  expect(await parseCtFireDanger(quiet, captured)).toEqual([]);
  const high = quiet.replaceAll("LOW", "HIGH");
  for (const [at, from, until] of [
    ["2026-12-23T13:05:00Z", "2026-12-23T05:00:00.000Z", "2026-12-24T05:00:00.000Z"],
    ["2026-12-30T04:59:00Z", "2026-12-29T05:00:00.000Z", "2026-12-30T05:00:00.000Z"],
  ]) {
    const rows = await parseCtFireDanger(high, new Date(at));
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({ sourceUpdated: "2026-12-23", validFrom: from, validUntil: until });
  }
  const late = "today's Eastern report";
  await expect(parseCtFireDanger(quiet, new Date("2026-12-23T04:59:00Z"))).rejects.toThrow(late);
  await expect(parseCtFireDanger(quiet, new Date("2026-12-30T05:00:00Z"))).rejects.toThrow(late);
  expect(await parseCtFireDanger(quiet.replace("12-30-26", "12-31-26"), new Date("2026-12-31T04:59:00Z"))).toEqual([]);
  // Nine days ahead, on or before its own date, or not a date: the report is not used at all.
  for (const next of ["01-01-27", "12-23-26", "12-30-25", "13-30-26"]) {
    await expect(parseCtFireDanger(quiet.replace("12-30-26", next), new Date("2026-12-23T13:05:00Z"))).rejects.toThrow(late);
  }
  for (const wording of ["Next update may be 12-30-26 unless conditions change", "Next update will be 12-30-26 except in Litchfield"]) {
    await expect(parseCtFireDanger(quiet.replace("Next update will be 12-30-26 unless conditions change", wording), new Date("2026-12-23T13:05:00Z")))
      .rejects.toThrow("all-counties rating");
  }
});
