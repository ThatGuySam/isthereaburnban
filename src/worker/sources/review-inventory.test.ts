// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { pipelineNotice } from "../notification-message";
import reviews from "./lib/local-reviews.json";
import { pipelineStatus, runSourceMonitor } from "./monitor";
import { row, sandbox, source } from "./pipeline-test-fixtures";
import { SOURCES } from "./registry";
import { reminderKeys, reviewInventory, reviewPacket, reviewReminder, seasonStartBeforeExpiry } from "./review-inventory";
import { HOUR_MS } from "./schedule";
import { pollSource } from "./state";
import { isActive } from "./types";


test("reminders cross at 60, 30, 14 and 7 days and turn overdue at the due date", () => {
  expect([90, 61, 60, 31, 30, 15, 14, 8, 7, 1, 0, -3].map(reviewReminder))
    .toEqual([null, null, 60, 60, 30, 30, 14, 14, 7, 7, "overdue", "overdue"]);
});

test("a season that starts before expiry moves the due date to its start", () => {
  const live = SOURCES.find(({ id }) => id === "ut-fayette-residential-burning-season");
  // A fixed date keeps the arithmetic below the same after each renewal.
  const fayette = { ...live, review: { ...live.review, reviewedAt: "2026-12-14T00:00:00.000Z" } };
  expect(fayette.review).toMatchObject({ file: "lib/local-reviews.json",
    fixture: "ut/fixtures/county/fayette.pdf", seasons: [["06-01", "10-31"]] });
  // Fayette serves from its pinned review alone, so the 90-day cap ends before its June 1 season.
  const [pinned] = reviewInventory([fayette], new Map(), Date.parse("2026-12-15T00:00Z"));
  expect(pinned).toMatchObject({ reviewBy: "2027-03-14T00:00:00.000Z", dueAt: "2027-03-14T00:00:00.000Z",
    verifiedCopy: false, reminder: null, declared: true, daysLeft: 89 });
  expect(pinned.seasonStart).toBeUndefined();
  // With a verified copy the review runs to June 12, and the June 1 season start comes first.
  const verified = { ...fayette, review: { ...fayette.review, copy: { id: "copy", required: true } } };
  const [entry] = reviewInventory([verified], new Map(), Date.parse("2026-12-15T00:00Z"));
  expect(entry).toMatchObject({ reviewBy: "2027-06-12T00:00:00.000Z", dueAt: "2027-06-01T06:00:00.000Z",
    seasonStart: "2027-06-01T06:00:00.000Z", reminder: null, verifiedCopy: true });
  expect(reviewPacket(entry)).toContain("review due 2027-06-01, before its season starts (the review itself expires 2027-06-12)");
  const reviewBy = Date.parse("2027-06-12T00:00Z");
  const now = Date.parse("2026-12-15T00:00Z");
  // A season wholly inside the window, already running, or with no seasons, leaves the expiry alone.
  expect(seasonStartBeforeExpiry({ ...fayette.review, seasons: [["02-01", "04-30"]] }, reviewBy, now)).toBeNull();
  expect(seasonStartBeforeExpiry({ ...fayette.review, seasons: [["11-01", "08-31"]] }, reviewBy, now)).toBeNull();
  expect(seasonStartBeforeExpiry({ ...fayette.review, seasons: [["12-01", "08-31"]] }, reviewBy, now)).toBeNull();
  expect(seasonStartBeforeExpiry({ ...fayette.review, seasons: undefined }, reviewBy, now)).toBeNull();
  const late = reviewInventory([verified], new Map(), Date.parse("2027-04-05T00:00Z"))[0];
  expect([late.daysLeft, late.reminder]).toEqual([58, 60]);
  // Once the season has opened unrenewed, the reminder counts down to the review's own expiry, then turns overdue.
  expect(reviewInventory([verified], new Map(), Date.parse("2027-06-02T00:00Z"))[0]).toMatchObject({ dueAt: "2027-06-12T00:00:00.000Z", reminder: 14 });
  expect(reviewInventory([verified], new Map(), Date.parse("2027-06-12T00:00Z"))[0].reminder).toBe("overdue");
});

test("reminders use the effective cap: 90 days from a pinned review, 180 once an independent copy verifies", () => {
  const review = { reviewedAt: "2026-11-24T00:00:00.000Z", pinned: "rule text pinned", urls: ["https://www.example.gov/rule"], file: "x.ts" };
  const plain = source("plain", async () => ({ rows: [] }), { mode: "positive-only", review });
  const optional = source("optional", async () => ({ rows: [] }), { mode: "positive-only", review: { ...review, copy: { id: "copy", required: false } } });
  const required = source("required", async () => ({ rows: [] }), { mode: "positive-only", review: { ...review, copy: { id: "copy", required: true } } });
  const now = Date.parse("2026-12-15T00:00Z");
  const by = (heads) => Object.fromEntries(reviewInventory([plain, optional, required], heads, now).map(({ id, reviewBy }) => [id, reviewBy.slice(0, 10)]));
  expect(by(new Map())).toEqual({ plain: "2027-02-22", optional: "2027-02-22", required: "2027-05-23" });
  const verifiedHead = { id: "optional", routes: [{ id: "publisher", status: "ok" }, { id: "copy", status: "ok" }] };
  expect(by(new Map([["optional", verifiedHead]]))).toMatchObject({ optional: "2027-05-23" });
  // A fallback served from the pinned review records its shorter cap; the inventory never reports a later one.
  const pinnedHead = { id: "optional", error: "blocked", routes: [{ id: "publisher", status: "unavailable" }, { id: "copy", status: "unavailable" },
    { id: "reviewed-local-rule", status: "reviewed" }], ruleReview: { reviewedAt: review.reviewedAt, reviewBy: "2027-02-22T00:00:00.000Z" } };
  expect(by(new Map([["optional", pinnedHead]]))).toMatchObject({ optional: "2027-02-22" });
  expect(reviewPacket(reviewInventory([plain], new Map(), now)[0])).toContain("90-day cap: pinned review only, no live copy");
});

test("the inventory covers every registered reviewed fallback, failing or not", () => {
  const now = Date.parse("2026-12-15T00:00Z");
  const inventory = reviewInventory(SOURCES, new Map(), now);
  const declared = new Map(inventory.map((entry) => [entry.id, entry]));
  // Every adapter that can serve a reviewed fallback declares its review. A local calendar only does when it is pinned.
  for (const src of SOURCES.filter(isActive)) {
    const body = src.fetch.toString();
    if (/statutoryFailover|statuteHtml/.test(body) && !body.includes("!pin")) expect([src.id, !!src.review]).toEqual([src.id, true]);
  }
  for (const id of ["fl-miami-dade-residential-burning", "nm-nmed-open-burning", "nm-bernalillo-open-burning", "ky-seasonal-burning",
    "tn-seasonal-burn-permits", "nh-open-burning-permits", "ak-haines-fire-service-permit", "va-hampton-local-rule",
    "va-waynesboro-local-rule", "wi-racine-city-burning-rule"].filter((id) => SOURCES.some((src) => src.id === id))) {
    expect(declared.has(id)).toBe(true);
  }
  // Pinned local reviews match their dated record.
  for (const [id, [reviewedAt]] of Object.entries(reviews)) {
    const entry = declared.get(id);
    if (entry) expect([id, entry.reviewedAt]).toEqual([id, reviewedAt]);
  }
  expect(inventory.length).toBeGreaterThan(500);
  expect(inventory.map(({ dueAt }) => dueAt)).toEqual(inventory.map(({ dueAt }) => dueAt).sort());
  for (const entry of inventory) {
    expect(entry.review.urls.length).toBeGreaterThan(0);
    expect(entry.review.pinned.length).toBeGreaterThan(10);
    expect(Date.parse(entry.dueAt)).toBeLessThanOrEqual(Date.parse(entry.reviewBy));
  }
});

test("a review seen only in a poll result is still inventoried", () => {
  const plain = source("plain", async () => ({ rows: [] }), { mode: "positive-only" });
  const heads = new Map([["plain", { id: "plain", error: "blocked", routes: [{ id: "live", status: "unavailable" }, { id: "pin", status: "reviewed" }],
    ruleReview: { reviewedAt: "2026-11-24T00:00:00.000Z", reviewBy: "2027-05-23T00:00:00.000Z" } }]]);
  const [entry] = reviewInventory([plain], heads, Date.parse("2027-04-20T00:00Z"));
  expect(entry).toMatchObject({ id: "plain", declared: false, serving: true, atRisk: true, reminder: 60, daysLeft: 33 });
  expect(reviewPacket(entry)).toContain("Not declared on the source");
});

const at = (iso) => Date.parse(iso);
const check = (box, sources, iso) => runSourceMonitor(box.env, sources, at(iso) + 16 * 60_000, Math.floor(at(iso) / HOUR_MS) * HOUR_MS);
const notices = (box) => box.sqlite.query("SELECT notices FROM notification_outbox WHERE channel = 'email' ORDER BY id")
  .all().map(({ notices }) => JSON.parse(notices)[0]);

test("the digest reminds at each threshold once, with a review packet for at-risk sources", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const review = (id) => ({
    reviewedAt: "2026-11-24T00:00:00.000Z", pinned: `${id} rule: html SHA-256 0123456789abcdef…`,
    urls: [`https://www.example.gov/${id}`], file: "lib/local-reviews.json", fixture: `xx/fixtures/${id}.html`,
    copy: { id: "copy", required: true },
  });
  let blocked = true;
  // Failing for one day only: the reminder must not wait for the 7-day failure filter.
  const failing = source("failing", async () => { if (blocked) throw new Error("Changed markup"); return { rows: [] }; },
    { mode: "positive-only", review: review("failing") });
  const healthy = source("healthy", async ({ now }) => ({ rows: [row("restricted", now.toISOString())] }),
    { mode: "positive-only", review: review("healthy") });
  const sources = [failing, healthy];
  // Review expires 2027-05-23; 60 days before is 2027-03-24.
  await pollSource(box.env, failing, at("2027-03-23T00:00Z"), new Date("2027-03-23T00:00Z"));
  await pollSource(box.env, healthy, at("2027-03-23T00:00Z"), new Date("2027-03-23T00:00Z"));
  expect(await check(box, sources, "2027-03-23T01:00Z")).toBe(false);

  expect(await check(box, sources, "2027-03-24T01:00Z")).toBe(true);
  const { digest } = notices(box).at(-1).pipeline;
  expect(digest.reviews).toMatchObject({ count: 2, next: "2027-05-23" });
  expect(digest.reviews.packets).toHaveLength(1);
  const [packet] = digest.reviews.packets;
  expect(packet).toContain("failing: review expires 2027-05-23 (60-day reminder, 60d left; 180-day cap while copy verifies (required on every poll))");
  expect(packet).toContain("Primary failing: Changed markup");
  expect(packet).toContain("Official: https://www.example.gov/failing");
  expect(packet).toContain("src/worker/sources/xx/fixtures/failing.html");
  expect(packet).toContain("Nothing renews automatically");
  expect(digest.reviews.idle).toContain("1 reviewed backup with a healthy primary is due for review: healthy (2027-05-23)");
  expect(pipelineNotice(notices(box).at(-1).pipeline).body).toContain("2 reviewed backups due for review (next 2027-05-23).");

  // The same thresholds are not resent the next day.
  const sent = notices(box).length;
  expect(await check(box, sources, "2027-03-25T01:00Z")).toBe(false);
  // A source that recovers changes its key once.
  blocked = false;
  await pollSource(box.env, failing, at("2027-03-26T00:00Z"), new Date("2027-03-26T00:00Z"));
  expect(await check(box, sources, "2027-03-26T01:00Z")).toBe(true);
  expect(notices(box).at(-1).pipeline.digest.reviews.packets).toEqual([]);
  for (const day of ["2027-03-27", "2027-04-10", "2027-04-22"]) expect(await check(box, sources, `${day}T01:00Z`)).toBe(false);
  // Crossing 30 days sends again.
  expect(await check(box, sources, "2027-04-23T01:00Z")).toBe(true);
  expect(notices(box).length).toBe(sent + 2);
  expect(notices(box).at(-1).pipeline.digest.reviews.idle).toContain("2 reviewed backups with a healthy primary are due");
  expect(reminderKeys(reviewInventory(sources, new Map(), at("2027-04-23T01:00Z")))).toEqual(["failing@30", "healthy@30"]);

  const status = await pipelineStatus(box.env, sources, at("2027-04-23T01:00Z"));
  expect(status.reviews.map(({ id, reminder, daysLeft, fixture }) => [id, reminder, daysLeft, fixture])).toEqual([
    ["failing", 30, 30, "xx/fixtures/failing.html"], ["healthy", 30, 30, "xx/fixtures/healthy.html"],
  ]);
});

test("no reminders leave the digest hash unchanged", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const far = source("far", async () => { throw new Error("Changed markup"); }, { mode: "positive-only",
    review: { reviewedAt: "2026-12-14T00:00:00.000Z", pinned: "far rule pinned text", urls: ["https://www.example.gov/far"], file: "x.ts" } });
  await pollSource(box.env, far, at("2026-12-01T00:00Z"), new Date("2026-12-01T00:00Z"));
  expect(await check(box, [far], "2026-12-09T01:00Z")).toBe(true);
  expect(notices(box).at(-1).pipeline.digest).toEqual({ count: 1, sources: ["far (parse) — drops in 6d"] });
});
