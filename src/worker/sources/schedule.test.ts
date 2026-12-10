// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { BlockedError } from "./lib/http";
import { row, sandbox, source } from "./pipeline-test-fixtures";
import { HOUR_MS, isDue } from "./schedule";
import { pollSource, readHeads } from "./state";

test("blocked backoff starts after 72 hours and three failures and ends on the first success", async () => {
  const box = sandbox();
  const start = Date.parse("2026-11-23T17:07Z");
  const at = (hours) => start + hours * HOUR_MS;
  let blocked = true;
  const src = source("or", async ({ now }) => {
    if (blocked) throw new BlockedError("https://www.example.gov/feed", 403, "Forbidden");
    return { rows: [row("ban", now.toISOString())] };
  });
  const poll = (hours, delay = 0) => pollSource(box.env, src, at(hours), new Date(at(hours) + delay));
  const head = async () => (await readHeads(box.env.DB)).get(src.id);
  await poll(0);
  await poll(70);
  expect(isDue(src, at(72), await head())).toBe(true);
  await poll(71, 60_000);
  const last = await head();
  expect(isDue(src, at(72) - 1, last)).toBe(true);
  expect(isDue(src, at(72), last)).toBe(false);
  expect(isDue(src, at(95) - 1, last)).toBe(false);
  expect(isDue(src, at(95), last)).toBe(true);
  blocked = false;
  await poll(96);
  expect(isDue(src, at(97), await head())).toBe(true);
});

test("a blocked once-daily source keeps its scheduled hour after backoff", async () => {
  const box = sandbox();
  const start = Date.parse("2026-11-23T17:07Z");
  const at = (hours) => start + hours * HOUR_MS;
  const src = source("or", async () => {
    throw new BlockedError("https://www.example.gov/feed", 403, "Forbidden");
  }, { cadence: { kind: "daily", zone: "UTC", hours: [17] } });
  for (const hour of [0, 24, 48, 72, 96, 120]) {
    const head = (await readHeads(box.env.DB)).get(src.id);
    expect(isDue(src, at(hour), head)).toBe(true);
    await pollSource(box.env, src, at(hour), new Date(at(hour) + 60_000));
  }
});
