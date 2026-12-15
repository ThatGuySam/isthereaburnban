// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { RuleChangedError } from "../statutory-fallback";
import { paStateForestSpring } from "./seasonal";

const rule = readFileSync(new URL("./fixtures/state-forest-fires-2026-11-24.html", import.meta.url), "utf8");
const inSeason = new Date("2027-03-01T15:00:00Z");

async function poll(reply, now = inSeason) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => reply(String(url));
  try { return await paStateForestSpring.fetch({ now }); } finally { globalThis.fetch = original; }
}

test("a Pennsylvania Code outage serves the reviewed rule, marked and dated from the fixture record", async () => {
  const live = await poll(() => new Response(rule));
  expect(live.rows.length).toBeGreaterThan(0);
  expect(live.fallback).toBeUndefined();

  // The primary is blocked but the publisher's alternate copy verifies: 180 days from the review.
  const held = await poll((url) => url.startsWith("https://pacodeandbulletin.gov/") ? new Response(rule) : new Response("Forbidden", { status: 403 }));
  expect(held.fallback).toMatchObject({ reviewedAt: "2026-11-24T08:10Z", reviewBy: "2027-05-23T08:10:00.000Z", reason: expect.stringContaining("403") });
  expect(held.routes).toEqual([{ id: "pa-code-html", status: "unavailable" }, { id: "pa-alternate-html", status: "reviewed" }]);
  expect(held.rows).toEqual(live.rows.map((row) => ({ ...row, officialUrl: expect.any(String), sourceUrl: expect.any(String),
    note: expect.stringContaining("could not be verified") })));
  for (const row of held.rows) expect(row.status).toBe("restricted");

  // With no verified copy the pinned review alone lasts 90 days, which ends before the March 1 season.
  const blocked = () => new Response("Forbidden", { status: 403 });
  await expect(poll(blocked)).rejects.toThrow("outside its review window");
  const pinned = await poll(blocked, new Date("2027-02-20T15:00:00Z"));
  expect(pinned.fallback).toMatchObject({ reviewBy: "2027-02-22T08:10:00.000Z" });
  expect(pinned.routes).toEqual([{ id: "pa-code-html", status: "unavailable" }, { id: "pa-alternate-html", status: "unavailable" }, { id: "pa-pinned-rule", status: "reviewed" }]);
});

test("a changed or missing Pennsylvania rule, or an expired review, never uses the reviewed rule", async () => {
  const changed = rule.replace("March 1 through May 25", "March 1 through June 25");
  expect(changed).not.toBe(rule);
  await expect(poll(() => new Response(changed))).rejects.toThrow(RuleChangedError);
  await expect(poll(() => new Response("Not found", { status: 404 }))).rejects.toThrow("404");
  await expect(poll(() => new Response("Forbidden", { status: 403 }), new Date("2027-06-01T00:00:00Z")))
    .rejects.toThrow("outside its review window");
});
