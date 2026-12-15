// @ts-nocheck -- bun test types are not installed.
import { RuleChangedError } from "../statutory-fallback";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { extractHtml } from "../lib/html";
import { parseVermontPermits, vtOpenBurningPermits } from "./permits";

const statute = readFileSync(new URL("./fixtures/statute-2645-2026-11-24.html", import.meta.url), "utf8");
const now = new Date("2026-12-13T05:00:00Z");
const forbidden = () => new Response("Forbidden", { status: 403 });

async function withFetch(reply: () => Response, run: () => Promise<void>) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => reply();
  try { await run(); } finally { globalThis.fetch = original; }
}

test("Vermont's unreachable statute falls back to the pinned November 24 review and says so", async () => {
  const expected = await parseVermontPermits(await extractHtml(statute), now);
  await withFetch(forbidden, async () => {
    const result = await vtOpenBurningPermits.fetch({ now });
    expect(result.fallback).toMatchObject({
      reviewedAt: "2026-11-24T13:39:19.000Z", reviewBy: "2027-02-22T13:39:19.000Z", reason: expect.stringContaining("403"),
    });
    expect(result.rows.map(({ fips, status }) => [fips, status])).toEqual(expected.map(({ fips, status }) => [fips, status]));
    for (const row of result.rows) expect(row.note).toContain("Current guidance could not be verified");
  });
});

// On December 13 the poll failed with a bare timeout and no fallback. The statute starts past the
// 8 KB that fetchSource buffers, so the body can stall after the headers and first bytes arrive.
function stalledPage(next: (controller: ReadableStreamDefaultController<Uint8Array>) => void) {
  return () => {
    let sent = false;
    return new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) return next(controller);
        sent = true;
        controller.enqueue(new TextEncoder().encode(" ".repeat(9000) + statute.slice(0, 400)));
      },
    }), { headers: { "content-type": "text/html", date: new Date().toUTCString() } });
  };
}

test("Vermont's statute body timing out mid-stream uses the same marked fallback", async () => {
  const timeout = new DOMException("The operation was aborted due to timeout", "TimeoutError");
  await withFetch(stalledPage((controller) => controller.error(timeout)), async () => {
    const result = await vtOpenBurningPermits.fetch({ now });
    expect(result.fallback).toMatchObject({ reviewedAt: "2026-11-24T13:39:19.000Z", reason: expect.stringContaining("timeout") });
    expect(result.rows.length).toBeGreaterThan(0);
    for (const row of result.rows) expect(row.note).toContain("Current guidance could not be verified");
    await expect(vtOpenBurningPermits.fetch({ now: new Date("2027-02-22T13:39:19Z") })).rejects.toThrow("outside its review window");
  });
});

test("Vermont's body fallback does not cover oversized, truncated or changed pages", async () => {
  await withFetch(stalledPage((controller) => controller.enqueue(new Uint8Array(130_000))), async () => {
    await expect(vtOpenBurningPermits.fetch({ now })).rejects.toThrow("exceeded 128000 bytes");
  });
  await withFetch(stalledPage((controller) => controller.close()), async () => {
    await expect(vtOpenBurningPermits.fetch({ now })).rejects.toThrow("reviewed open-burning statute changed or is missing");
  });
});

test("Vermont's fallback ends with the review window and never covers a changed statute", async () => {
  await withFetch(forbidden, async () => {
    await expect(vtOpenBurningPermits.fetch({ now: new Date("2027-02-22T13:39:19Z") })).rejects.toThrow("outside its review window");
    await expect(vtOpenBurningPermits.fetch({ now: new Date("2026-11-24T13:39:18Z") })).rejects.toThrow("outside its review window");
  });
  const changed = statute.replace("(e) Nothing in this section", "(e) Nothing in this amended section");
  expect(changed).not.toBe(statute);
  await withFetch(() => new Response(changed, { headers: { "content-type": "text/html", date: new Date().toUTCString() } }), async () => {
    await expect(vtOpenBurningPermits.fetch({ now })).rejects.toThrow(RuleChangedError);
  });
});
