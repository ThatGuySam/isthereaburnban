// @ts-nocheck -- bun test types are not installed.
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { SOURCES } from "../registry";
import { RuleChangedError } from "../statutory-fallback";
import reviews from "./local-reviews.json";
import { liftBlocks } from "./lift-blocks";

// Replays captures from publishers on the blocked list.
let restoreBlocks;
beforeAll(() => { restoreBlocks = liftBlocks(); });
afterAll(() => restoreBlocks());

const sources = new Map(SOURCES.map(source => [source.id, source]));
/** The day after a rule's review, so renewals need no edit here. */
const dayAfter = (reviewedAt) => new Date(Date.parse(reviewedAt) + 86_400_000);
const blocked = async () => new Response("Forbidden", { status: 403 });
const backups = {
  "wi-racine-city-burning-rule": "racine-fire-faq",
  "mi-midland-debris-burning": "mi-r-336-1310",
  "va-james-city-local-rule": "jcc-code-9-3",
  "va-roanoke-city-local-rule": "roanoke-parks-burning-guide",
};

test("every local backup reproduces its publisher capture with restricted rows and a bounded warning", async () => {
  const fetch = spyOn(globalThis, "fetch");
  try {
    for (const [id, [reviewedAt, , path]] of Object.entries(reviews)) {
      const source = sources.get(id);
      const now = dayAfter(reviewedAt);
      expect(source, id).toMatchObject({ mode: "positive-only", coverage: "restrictions" });
      const bytes = readFileSync(new URL("../" + path, import.meta.url));
      const body = path.endsWith(".gz") ? gunzipSync(bytes) : bytes;
      fetch.mockImplementation(async () => new Response(body));
      const live = await source.fetch({ now });
      expect(live.routes, id).toEqual([{ id: "publisher", status: "ok" }]);
      fetch.mockImplementation(blocked);
      const held = await source.fetch({ now });
      expect(held.fallback, id).toMatchObject({ reviewedAt, reason: expect.stringContaining("403") });
      expect(held.routes, id).toEqual([{ id: "publisher", status: "unavailable" },
        ...(backups[id] ? [{ id: backups[id], status: "unavailable" }] : []),
        { id: "reviewed-local-rule", status: "reviewed" }]);
      expect(held.rows, id).toEqual(live.rows.map(row => ({
        ...row, status: "restricted", note: expect.stringContaining(row.note + " Current guidance could not be verified."),
      })));
    }
  } finally { fetch.mockRestore(); }
}, 30000);

test("a missing document, changed content or expired local review cannot supply a backup", async () => {
  const source = sources.get("tn-madison-rule");
  const now = dayAfter(reviews["tn-madison-rule"][0]);
  const fetch = spyOn(globalThis, "fetch").mockImplementation(blocked);
  try {
    const held = await source.fetch({ now });
    await expect(source.fetch({ now: new Date(held.fallback.reviewBy) })).rejects.toThrow("outside its review window");
    fetch.mockImplementation(async () => new Response("gone", { status: 404 }));
    await expect(source.fetch({ now })).rejects.toThrow("404");
    fetch.mockImplementation(async () => new Response("<h1>Unrelated page</h1>"));
    await expect(source.fetch({ now })).rejects.toBeInstanceOf(RuleChangedError);
  } finally { fetch.mockRestore(); }
});
