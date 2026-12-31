// @ts-nocheck -- bun test types are not installed.
import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SOURCES } from "../src/worker/sources/registry";
import reviews from "../src/worker/sources/lib/local-reviews.json";
import { formatReviews, recheck, renew } from "./renew-reviews";

const id = "tn-madison-rule";
const source = SOURCES.find((entry) => entry.id === id);
const read = (path) => readFileSync(new URL("../src/worker/sources/" + path, import.meta.url));

test("only a live document that still matches counts as a match", async () => {
  const now = new Date(Date.parse(reviews[id][0]) + 86_400_000);
  const fetch = spyOn(globalThis, "fetch");
  const reply = (body, status = 200) => fetch.mockImplementation(async () => new Response(body, { status }));
  try {
    reply(read(reviews[id][2]));
    expect(await recheck(source, now)).toEqual({ outcome: "match", checkedAt: now.toISOString() });
    // The dated backup serves this rule while the site refuses us. That is no recheck.
    reply("Forbidden", 403);
    expect(await recheck(source, now)).toMatchObject({ outcome: "unread", detail: expect.stringContaining("403") });
    reply("<h1>Unrelated page</h1>");
    expect((await recheck(source, now)).outcome).toBe("changed");
    reply("gone", 404);
    expect((await recheck(source, now)).outcome).toBe("changed");
  } finally { fetch.mockRestore(); }
});

test("a source that never read its publisher is unread", async () => {
  expect((await recheck({ fetch: async () => ({ rows: [] }) })).outcome).toBe("unread");
});

test("renewal moves the date of matches only and never backwards", () => {
  const before = { a: ["2026-11-24T00:00:00.000Z", "f1", "a.html"], b: ["2026-11-24T00:00:00.000Z", "f2", "b.html"],
    c: ["2026-11-24T00:00:00.000Z", "f3", "c.html"], d: ["2027-01-02T00:00:00.000Z", "f4", "d.html"], e: ["2026-11-24T00:00:00.000Z", "f5", "e.html"] };
  const at = (outcome) => ({ outcome, checkedAt: "2026-12-31T17:20:00.000Z" });
  expect(renew(before, { a: at("match"), b: at("changed"), c: at("unread"), d: at("match") })).toEqual({
    ...before, a: ["2026-12-31T00:00:00.000Z", "f1", "a.html"],
  });
});

test("the review file keeps its format", () => {
  expect(formatReviews(reviews)).toBe(read("lib/local-reviews.json").toString());
});
