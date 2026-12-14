// @ts-nocheck -- bun test types are not installed.
import { afterEach, expect, test } from "bun:test";
import { pipelineStatus, runSourceMonitor } from "../monitor";
import { row, sandbox, source } from "../pipeline-test-fixtures";
import { isDue, HOUR_MS } from "../schedule";
import { pollSource, readHeads } from "../state";
import { readAgency } from "./agency";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const start = Date.parse("2026-12-13T01:00Z");
const at = hour => start + hour * HOUR_MS;
const options = { mode: "positive-only", recoveryCheck: true, cadence: { kind: "daily", zone: "UTC", hours: [0] } };

test("outage switches to verified evidence, primary returns, drift holds the revision and recovers", async () => {
  const {env} = sandbox();
  let status = 503, body = "restricted", alternate = "restricted";
  const calls = [];
  globalThis.fetch = async url => {
    const primary = String(url).endsWith("primary");
    calls.push(primary);
    return new Response(primary ? body : alternate, {
      status: primary ? status : 200, headers: {date: new Date().toUTCString()},
    });
  };
  const src = source("agency", ({now, monitorRoutes}) => readAgency(now, monitorRoutes,
    ["primary", "copy"].map(id => ({ id, url: "https://www.example.gov/" + id,
      parse: async text => text === "empty" ? [] : [row(text, now.toISOString())] }))), options);
  const poll = async hour => {
    await pollSource(env, src, at(hour), new Date(at(hour)));
    await runSourceMonitor(env, [src], at(hour));
    const issues = (await pipelineStatus(env, [src], at(hour))).issues.map(i => i.id);
    return {head: (await readHeads(env.DB)).get(src.id), issues};
  };
  const first = await poll(0);
  expect(first.issues).toContain("failover/agency");
  expect(first.head.hash).toBeTruthy();
  status = 200;
  expect((await poll(1)).issues).not.toContain("failover/agency");
  body = "none";
  const failed = await poll(2);
  expect(calls).toEqual([true, false, true, true]);
  expect(failed.head.hash).toBe(first.head.hash);
  expect(isDue(src, at(3), failed.head)).toBe(false);
  expect(isDue(src, at(4), failed.head)).toBe(true);
  status = 503;
  alternate = "empty";
  const repeat = await poll(4);
  expect(repeat.issues).toContain("review/agency");
  expect(repeat.head.hash).toBe(first.head.hash);
  expect(isDue(src, at(6), repeat.head)).toBe(false);
  status = 200;
  body = "restricted";
  expect((await poll(23)).issues).not.toContain("review/agency");
});

test("recovery respects blocks, rate limits, and order changes", () => {
  for (const extra of [{blocked:true}, {error:"publisher -> HTTP 429"}, {failure:"rule-changed"}]) {
    const head = {slot:start, consecutiveFailures:1, failure:"transport", ...extra};
    expect(isDue(options, at(2), head)).toBe(false);
    expect(isDue(options, at(23), head)).toBe(true);
  }
});

test("unmapped orders open one issue, survive outages, and resolve on a verified baseline", async () => {
  const {env} = sandbox();
  let key = "a";
  const src = source("orders", async () => {
    if (key === "offline") throw new Error("offline");
    return { rows: [], pendingReview: key ? {key, detail: "Review order " + key} : undefined };
  }, options);
  const poll = async hour => {
    await pollSource(env, src, at(hour), new Date(at(hour)));
    await runSourceMonitor(env, [src], at(hour));
    return (await pipelineStatus(env, [src], at(hour))).issues.map(i => i.id);
  };
  expect(await poll(0)).toEqual(["orders/orders/a"]);
  expect((await readHeads(env.DB)).get(src.id).error).toBeUndefined();
  key = "offline";
  expect(await poll(1)).toContain("orders/orders/a");
  key = "b";
  expect(await poll(2)).toEqual(["orders/orders/b"]);
  key = "";
  expect(await poll(3)).toEqual([]);
});
