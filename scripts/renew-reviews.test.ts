// @ts-nocheck -- bun test types are not installed.
import { expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SOURCES } from "../src/worker/sources/registry";
import reviews from "../src/worker/sources/lib/local-reviews.json";
import { formatReviews, linksDocument, recheck, renew } from "./renew-reviews";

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
    fetch.mockImplementation(async () => new Response(new ReadableStream({
      pull: (controller) => controller.error(Object.assign(new Error("The socket connection was closed"), { code: "ECONNRESET" })),
    })));
    expect((await recheck(source, now)).outcome).toBe("unread");
    reply("<h1>Unrelated page</h1>");
    expect((await recheck(source, now)).outcome).toBe("changed");
    reply("gone", 404);
    expect((await recheck(source, now)).outcome).toBe("changed");
  } finally { fetch.mockRestore(); }
});

test("an unchanged PDF counts only while its official page still links to it", async () => {
  const pdf = { sourceUrl: "https://files.example.gov/media/2019/Air%20Rules_2019.pdf", officialUrl: "https://example.gov/rules#air",
    review: { pinned: "Air rules: pdf SHA-256 0123" }, fetch: async () => ({ rows: [], routes: [{ id: "publisher", status: "ok" }] }) };
  const fetch = spyOn(globalThis, "fetch");
  const outcome = async (body, status = 200) => {
    fetch.mockImplementation(async () => new Response(body, { status }));
    return (await recheck(pdf)).outcome;
  };
  try {
    expect(await outcome('<a href="//files.example.gov/media/2019/Air Rules_2019.pdf?v=2">Rules</a>')).toBe("match");
    expect(await outcome('<a href="/media/2022/Air-Rules_2022.pdf">Rules</a> Air Rules_2019.pdf was replaced')).toBe("unlinked");
    expect(await outcome("Forbidden", 403)).toBe("unread");
  } finally { fetch.mockRestore(); }
  const page = (href) => new Response(`<a href="${href}">Form</a>`);
  const city = "https://example.gov/DocumentCenter/View/8069/Burn-Permit?bidId=";
  expect(await linksDocument(page("/DocumentCenter/View/8069"), "https://example.gov/permits", city)).toBe(true);
  expect(await linksDocument(page("/DocumentCenter/View/80"), "https://example.gov/permits", city)).toBe(false);
  // A document named only by its query, and the same file name posted in a newer folder.
  const query = "https://example.gov/?dl=419";
  expect(await linksDocument(page("/?dl=419"), "https://example.gov/permits", query)).toBe(true);
  for (const href of ["/", "/?dl=900", "/permits"]) expect(await linksDocument(page(href), "https://example.gov/permits", query)).toBe(false);
  const upload = "https://example.gov/uploads/2025/04/Burn-Permit.pdf";
  expect(await linksDocument(page("/uploads/2027/01/Burn-Permit.pdf"), "https://example.gov/permits", upload)).toBe(false);
});

test("a source that never read its publisher is unread", async () => {
  expect((await recheck({ fetch: async () => ({ rows: [] }) })).outcome).toBe("unread");
});

test("renewal moves the date of matches only and never backwards", () => {
  const before = { a: ["2026-11-24T00:00:00.000Z", "f1", "a.html"], b: ["2026-11-24T00:00:00.000Z", "f2", "b.html"],
    c: ["2026-11-24T00:00:00.000Z", "f3", "c.html"], d: ["2027-01-02T00:00:00.000Z", "f4", "d.html"], e: ["2026-11-24T00:00:00.000Z", "f5", "e.html"] };
  const at = (outcome, fingerprint) => ({ outcome, fingerprint, checkedAt: "2026-12-31T17:20:00.000Z" });
  expect(renew(before, { a: at("match", "f1"), b: at("unlinked", "f2"), c: at("unread", "f3"), d: at("match", "f4"),
    e: at("match", "edited since") })).toEqual({
    ...before, a: ["2026-12-31T00:00:00.000Z", "f1", "a.html"],
  });
});

test("the review file keeps its format", () => {
  expect(formatReviews(reviews)).toBe(read("lib/local-reviews.json").toString());
});
