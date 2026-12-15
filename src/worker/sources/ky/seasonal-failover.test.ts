// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { RuleChangedError } from "../statutory-fallback";
import { kySeasonal } from "./seasonal";

const statute = readFileSync(new URL("./fixtures/krs-149.400-2026-11-24.pdf", import.meta.url));
// Inside the 90-day cap of a pinned-only review (from November 24) and inside the spring season.
const inSeason = new Date("2027-02-16T15:00:00Z");

async function poll(reply, now = inSeason) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => reply();
  try { return await kySeasonal.fetch({ now }); } finally { globalThis.fetch = original; }
}

test("a Kentucky statute outage serves the reviewed rule, marked and dated from the fixture record", async () => {
  const live = await poll(() => new Response(statute));
  expect(live.rows).toHaveLength(120);
  expect(live.fallback).toBeUndefined();

  const held = await poll(() => new Response("Forbidden", { status: 403 }));
  expect(held.fallback).toMatchObject({ reviewedAt: "2026-11-24T07:30:08.000Z", reason: expect.stringContaining("403") });
  expect(held.routes).toEqual([{ id: "ky-legislature-statute-pdf", status: "unavailable" }, { id: "ky-pinned-statute", status: "reviewed" }]);
  expect(held.rows).toEqual(live.rows.map((row) => ({ ...row, note: expect.stringContaining("could not be verified") })));
  for (const row of held.rows) expect(row.status).toBe("restricted");
});

test("a changed or missing Kentucky statute, or an expired review, never uses the reviewed rule", async () => {
  await expect(poll(() => new Response("%PDF-replaced"))).rejects.toThrow(RuleChangedError);
  await expect(poll(() => new Response("Not found", { status: 404 }))).rejects.toThrow("404");
  await expect(poll(() => new Response("Forbidden", { status: 403 }), new Date("2027-06-01T00:00:00Z")))
    .rejects.toThrow("outside its review window");
});
