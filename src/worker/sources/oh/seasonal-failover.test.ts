// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { RuleChangedError } from "../statutory-fallback";
import { ohSeasonal } from "./seasonal";

const statute = readFileSync(new URL("./fixtures/section-1503.18-2026-11-24.html", import.meta.url), "utf8");
// Inside the 90-day cap of a pinned-only review (from November 24) and inside the fall season.
const inSeason = new Date("2026-11-25T15:00:00Z");

async function poll(reply, now = inSeason) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => reply();
  try { return await ohSeasonal.fetch({ now }); } finally { globalThis.fetch = original; }
}

test("an Ohio statute outage serves the reviewed rule, marked and dated from the fixture record", async () => {
  const live = await poll(() => new Response(statute));
  expect(live.rows).toHaveLength(88);
  expect(live.fallback).toBeUndefined();

  const held = await poll(() => new Response("Forbidden", { status: 403 }));
  expect(held.fallback).toMatchObject({ reviewedAt: "2026-11-24T05:45:33.000Z", reason: expect.stringContaining("403") });
  expect(held.routes).toEqual([{ id: "oh-revised-code-html", status: "unavailable" }, { id: "oh-pinned-statute", status: "reviewed" }]);
  expect(held.rows).toEqual(live.rows.map((row) => ({ ...row, note: expect.stringContaining("could not be verified") })));
  for (const row of held.rows) expect(row.status).toBe("restricted");
});

test("a changed or missing Ohio statute, or an expired review, never uses the reviewed rule", async () => {
  const changed = statute.replace("six a.m. and six p.m.", "dawn and dusk");
  expect(changed).not.toBe(statute);
  await expect(poll(() => new Response(changed))).rejects.toThrow(RuleChangedError);
  await expect(poll(() => new Response("Not found", { status: 404 }))).rejects.toThrow("404");
  await expect(poll(() => new Response("Forbidden", { status: 403 }), new Date("2027-06-01T00:00:00Z")))
    .rejects.toThrow("outside its review window");
});
