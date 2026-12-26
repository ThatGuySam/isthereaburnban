// @ts-nocheck -- bun test types aren't installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import worker from "./index";
import { SNAPSHOT_KEY } from "./env";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const HEAD = `<title>Tulsa, OK burn ban status</title>
  <meta name="description" content="Look up reports.">
  <meta property="og:title" content="Tulsa, OK burn ban status">
  <meta property="og:description" content="Look up reports.">
  <script type="application/ld+json" data-ld="WebPage">{"@type":"WebPage","name":"Tulsa, OK burn ban status"}</script>`;
const headText = (html) => html.slice(html.indexOf("<head>"), html.indexOf("</head>")).replace(/\s*<meta name="theme-color"[^>]*>/, "");

async function pageFor(path, city, status, dates = {}) {
  const generated = new Date().toISOString();
  const row = { fips: "40143", state: "OK", county: "Tulsa County", status, label: "Report", since: null, expires: null,
    sourceUpdated: null, checked: generated, sourceId: "ok", sourceName: "Oklahoma Forestry Services",
    sourceUrl: "https://example.gov/feed", officialUrl: "https://example.gov/", ...dates };
  const page = `<html data-answer-fips="40143"${city ? ` data-city="${city}"` : ""}><head>${HEAD}
    <meta name="theme-color" content="#000"></head>
    <body><main data-hero><div data-status-slot data-fips="40143"></div></main></body></html>`;
  const env = {
    KV: { get: async (key) => key === SNAPSHOT_KEY ? { version: 1, generated, changed: {}, sources: [], counties: { "40143": row } } : null },
    DB: { prepare: () => ({ first: async () => null }) },
    ASSETS: { fetch: async () => new Response(page, { headers: { "content-type": "text/html" } }) },
  };
  return (await worker.fetch(new Request(`https://burn.example${path}`), env, {})).text();
}

for (const [path, city] of [["/us/ok/tulsa-county/", null], ["/us/ok/city/tulsa/", "Tulsa, OK"]]) {
  test(`${path} sends the same title, description and structured data for every status`, async () => {
    const pages = {};
    for (const status of ["ban", "none", "restricted", "unknown"]) pages[status] = await pageFor(path, city, status);
    // The visible answer still follows the status.
    expect(pages.ban).toContain(">Yes</p>");
    expect(pages.none).toContain(">Nope</p>");
    expect(pages.unknown).toContain(">Unsure</p>");
    for (const html of Object.values(pages)) expect(headText(html)).toBe(headText(pages.ban));
    expect(headText(pages.ban)).toContain(HEAD.split("\n")[0]);
  });
}

test("structured data carries the date our answer last changed, and nothing when that is unknown", async () => {
  const webPage = (html) => JSON.parse(html.match(/data-ld="WebPage">([^<]*)</)[1]);
  const changed = "2026-12-20T18:07:00.000Z";
  const dated = webPage(await pageFor("/us/ok/tulsa-county/", null, "ban", { firstSeenAt: "2026-12-01T18:07:00.000Z", statusChangedAt: changed }));
  expect(dated).toEqual({ "@type": "WebPage", name: "Tulsa, OK burn ban status", dateModified: changed });
  expect(webPage(await pageFor("/us/ok/tulsa-county/", null, "ban"))).not.toHaveProperty("dateModified");
});

test("county and city templates build neutral titles and descriptions", () => {
  const county = read("pages/us/[st]/[county]/index.astro");
  const city = read("pages/us/[st]/city/[city]/index.astro");
  expect(county).toContain("const title = `${place} burn ban status`;");
  expect(city).toContain("const title = `${where} burn ban status`;");
  for (const source of [county, city]) {
    const description = source.match(/const description = `([^`]*)`/)[1];
    expect(description).toStartWith("Look up ");
    expect(description).not.toMatch(/\b(no|current|currently|active|today|yes)\b/i);
  }
});
