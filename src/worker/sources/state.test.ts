// @ts-nocheck -- bun test types are not installed.
import { expect, setSystemTime, test } from "bun:test";
import worker from "../index";
import { HttpError } from "./lib/http";
import { row, sandbox, source } from "./pipeline-test-fixtures";
import { consumeSourceMessage } from "./queue";
import { pollSource, readHeads } from "./state";

test("failure is stored, published, and cleared; only a class change republishes a continuing failure", async () => {
  const box = sandbox();
  let failure = new Error("Unexpected publisher format");
  const src = source("or", async ({ now }) => {
    if (failure) throw failure;
    return { rows: [row("ban", now.toISOString())] };
  });
  const hour = 3_600_000;
  const initial = Date.parse("2026-11-23T17:07Z");
  const coverage = async () => {
    // Keep the same KV data and use a cold read cache for each simulated hour.
    const env = { ...box.env, KV: { ...box.env.KV } };
    const response = await worker.fetch(new Request("https://example.com/api/v1/coverage"), env, {});
    expect(response.status).toBe(200);
    return (await response.json()).sources[0];
  };
  const run = async (offset) => {
    const slot = initial + offset * hour;
    // Public coverage applies the reporting cutoff against the clock.
    setSystemTime(new Date(slot + 120_000));
    await pollSource(box.env, src, slot, new Date(slot));
    const options = { sources: [src], now: new Date(slot + 120_000), sendNotices: box.sendNotices };
    await consumeSourceMessage(box.env, { kind: "merge", slot, due: [src.id] }, options);
    while (box.continuations.length) await consumeSourceMessage(box.env, box.continuations.shift(), options);
    return (await readHeads(box.env.DB)).get(src.id);
  };

  expect(await run(0)).toMatchObject({ failure: "parse" });
  expect(await coverage()).toMatchObject({ ok: false, failure: "parse" });
  box.puts.length = 0;
  await run(1);
  expect(box.puts).toEqual([]);

  failure = new HttpError(src.sourceUrl, 410);
  expect(await run(2)).toMatchObject({ failure: "gone" });
  expect(box.catalog().sources[0].failure).toBe("gone");
  expect(await coverage()).toMatchObject({ ok: false, failure: "gone" });
  expect(box.puts).toHaveLength(3);
  box.puts.length = 0;
  await run(3);
  expect(box.puts).toEqual([]);

  failure = undefined;
  expect(await run(4)).not.toHaveProperty("failure");
  const recovered = await coverage();
  expect(recovered.ok).toBe(true);
  expect(recovered).not.toHaveProperty("failure");
  setSystemTime();
});
