// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { HttpError } from "./lib/http";
import { RuleChangedError, statutoryFailover } from "./statutory-fallback";

const reviewedAt = "2026-11-24T12:00:00.000Z";
const now = new Date("2026-12-13T12:00:00Z");
const expired = new Date("2027-05-23T12:00:00Z");
const down = () => { throw new HttpError("https://primary.test/", 503); };
const missing = () => { throw new HttpError("https://primary.test/", 404); };
const rows = (officialUrl) => [{ fips: "00001", status: "restricted", officialUrl, note: "Base." }];

function plan(overrides = {}) {
  const calls = [];
  return {
    calls,
    plan: {
      now, reviewedAt,
      primary: { id: "live", fetch: async () => { calls.push("live"); return "page"; }, parse: (page) => rows(`live:${page}`) },
      secondary: {
        id: "copy", identity: "copy-ref", changedMessage: "copy changed",
        verify: async () => { calls.push("copy"); return "match"; },
      },
      tertiary: { id: "pinned", identity: "pinned-ref" },
      reviewedRows: (identity) => rows(identity),
      ...overrides,
    },
  };
}

test("a healthy primary is used alone and reports ok", async () => {
  const { plan: p, calls } = plan();
  const result = await statutoryFailover(p);
  expect(result.rows[0].officialUrl).toBe("live:page");
  expect(result.fallback).toBeUndefined();
  expect(result.routes).toEqual([{ id: "live", status: "ok" }]);
  expect(calls).toEqual(["live"]);
});

test("an unavailable primary uses a matching secondary and cites its identity", async () => {
  const { plan: p } = plan({ primary: { id: "live", fetch: down, parse: () => [] } });
  const result = await statutoryFailover(p);
  expect(result.rows[0]).toMatchObject({ officialUrl: "copy-ref", note: expect.stringContaining("could not be verified") });
  expect(result.fallback).toMatchObject({ reviewedAt, reviewBy: "2027-05-23T12:00:00.000Z", reason: expect.stringContaining("503") });
  expect(result.routes).toEqual([{ id: "live", status: "unavailable" }, { id: "copy", status: "reviewed" }]);
});

test("an unavailable or unverified secondary falls to the tertiary", async () => {
  for (const verify of [async () => down(), async () => "unverified"]) {
    const { plan: p } = plan({ primary: { id: "live", fetch: down, parse: () => [] } });
    p.secondary = { ...p.secondary, verify };
    const result = await statutoryFailover(p);
    expect(result.rows[0].officialUrl).toBe("pinned-ref");
    expect(result.routes).toEqual([
      { id: "live", status: "unavailable" }, { id: "copy", status: "unavailable" }, { id: "pinned", status: "reviewed" },
    ]);
  }
});

test("a differing secondary rejects even when a tertiary exists", async () => {
  const { plan: p } = plan({ primary: { id: "live", fetch: down, parse: () => [] } });
  p.secondary = { ...p.secondary, verify: async () => "differs" };
  await expect(statutoryFailover(p)).rejects.toThrow(RuleChangedError);
  await expect(statutoryFailover(p)).rejects.toThrow("copy changed");
});

test("a required secondary with no tertiary never falls further", async () => {
  const base = { primary: { id: "live", fetch: down, parse: () => [] }, tertiary: undefined };
  const unreachable = plan(base).plan;
  unreachable.secondary = { ...unreachable.secondary, verify: async () => down() };
  await expect(statutoryFailover(unreachable)).rejects.toThrow("503");
  const unverified = plan(base).plan;
  unverified.secondary = { ...unverified.secondary, verify: async () => "unverified" };
  await expect(statutoryFailover(unverified)).rejects.toThrow("required copy could not be verified");
  await expect(statutoryFailover(unverified)).rejects.not.toThrow(RuleChangedError);
});

test("only unavailability fails over", async () => {
  const { plan: notFound, calls } = plan({ primary: { id: "live", fetch: missing, parse: () => [] } });
  await expect(statutoryFailover(notFound)).rejects.toThrow("404");
  expect(calls).toEqual([]);

  const { plan: badCopy } = plan({ primary: { id: "live", fetch: down, parse: () => [] } });
  badCopy.secondary = { ...badCopy.secondary, verify: async () => missing() };
  await expect(statutoryFailover(badCopy)).rejects.toThrow("404");

  // A TypeError while parsing is a bug, not a network failure, so it must not reach the fallback.
  const { plan: brokenParse } = plan({
    primary: { id: "live", fetch: async () => "page", parse: () => { throw new TypeError("bug"); } },
  });
  await expect(statutoryFailover(brokenParse)).rejects.toThrow("bug");
});

test("a changed live rule rejects without trying other paths", async () => {
  const { plan: p, calls } = plan({
    primary: { id: "live", fetch: async () => "page", parse: () => { throw new RuleChangedError("rule changed"); } },
  });
  await expect(statutoryFailover(p)).rejects.toThrow(RuleChangedError);
  expect(calls).toEqual([]);
});

test("reviewed results expire with the review window", async () => {
  for (const at of [expired, new Date("2026-11-24T11:59:59Z")]) {
    const { plan: p } = plan({ now: at, primary: { id: "live", fetch: down, parse: () => [] } });
    await expect(statutoryFailover(p)).rejects.toThrow("outside its review window");
    p.secondary = undefined;
    await expect(statutoryFailover(p)).rejects.toThrow("outside its review window");
  }
});

test("a verified copy keeps the review for 180 days; the pinned review alone lasts 90", async () => {
  const at = new Date("2027-03-01T12:00:00Z");
  const { plan: verified } = plan({ now: at, primary: { id: "live", fetch: down, parse: () => [] } });
  expect((await statutoryFailover(verified)).fallback).toMatchObject({ reviewedAt, reviewBy: "2027-05-23T12:00:00.000Z" });
  const { plan: pinned } = plan({ primary: { id: "live", fetch: down, parse: () => [] }, secondary: undefined });
  expect((await statutoryFailover(pinned)).fallback).toMatchObject({ reviewedAt, reviewBy: "2027-02-22T12:00:00.000Z" });
  // An unverifiable copy falls to the pinned review, which carries the shorter cap.
  const { plan: unverified } = plan({ primary: { id: "live", fetch: down, parse: () => [] },
    secondary: { id: "copy", identity: "copy-ref", changedMessage: "copy changed", verify: async () => "unverified" } });
  expect((await statutoryFailover(unverified)).fallback.reviewBy).toBe("2027-02-22T12:00:00.000Z");
  await expect(statutoryFailover({ ...unverified, now: at })).rejects.toThrow("outside its review window");
  await expect(statutoryFailover({ ...pinned, now: new Date("2027-02-22T12:00:00Z") })).rejects.toThrow("outside its review window");
});

test("a plan with no fallback path is refused", async () => {
  const { plan: p } = plan({ secondary: undefined, tertiary: undefined });
  await expect(statutoryFailover(p)).rejects.toThrow("needs a secondary or tertiary path");
});

test("scheduled backup checks do not overwrite the verified primary", async () => {
  for (const [verify,status] of [[async () => "match","ok"], [async () => "differs","changed"], [async () => down(),"unavailable"]]) {
    let health;
    const {plan:p} = plan({ monitorRoutes: routes => { health = routes; } });
    p.secondary.verify = verify;
    const result = await statutoryFailover(p);
    expect(result.rows[0].officialUrl).toBe("live:page");
    expect(result.fallback).toBeUndefined();
    expect(health).toEqual([{ id: "live", status: "ok" }, { id: "copy", status }]);
  }
});
