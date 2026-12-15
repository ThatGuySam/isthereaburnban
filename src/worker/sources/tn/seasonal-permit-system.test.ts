// @ts-nocheck -- bun test types are not installed; this file runs under Bun.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { RuleChangedError } from "../statutory-fallback";
import { parsePermitSystemPeriod, tnSeasonalBurnPermits } from "./seasonal";

const fixture = (path) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8");
const page = fixture("permit-system-page-2026-12-14.html");
const config = fixture("permit-system-config-2026-12-14.js.txt");
const polled = new Date("2026-12-15T05:01:00Z");

function serve({ guidance = () => new Response("<html><head><title>403 Forbidden</title></head></html>", { status: 403 }), script = config } = {}) {
  const requests = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    requests.push(href);
    if (href.startsWith("https://www.tn.gov/")) return guidance();
    if (href === "https://tn.firesponse.com/burn-permit/public-restrictions/") return new Response(page);
    if (href.endsWith("/0f9f6f1.js")) return new Response(script);
    if (href.includes("/burn-permit/_nuxt/")) return new Response("/* other chunk */");
    if (href.includes("mtas.tennessee.edu")) return new Response("unavailable", { status: 503 });
    throw new Error(`unexpected ${href}`);
  };
  return { requests, restore: () => { globalThis.fetch = original; } };
}

test("the TDF permit system's bundled config gives the voluntary period", () => {
  expect(parsePermitSystemPeriod(config)).toEqual({ start: [5, 16], end: [10, 14] });
  expect(parsePermitSystemPeriod(config.replace('countyCode:"TN"', 'countyCode:"NC"'))).toBeUndefined();
  expect(parsePermitSystemPeriod(config + config)).toBeUndefined();
  expect(parsePermitSystemPeriod("/* vendor */")).toBeUndefined();
});

test("a tn.gov block of Worker egress is served live by TDF's permit system and stays visible in route health", async () => {
  const { requests, restore } = serve();
  try {
    const routes = [];
    const result = await tnSeasonalBurnPermits.fetch({ now: polled, monitorRoutes: (live) => routes.push(live) });
    expect(result.fallback).toBeUndefined();
    expect(result.rows).toHaveLength(92);
    expect(result.rows[0]).toMatchObject({ status: "restricted", sourceId: "tn-seasonal-burn-permits" });
    expect(result.rows[0].note).not.toContain("could not be verified");
    expect(result.routes.slice(0, 2)).toEqual([
      { id: "tn-forestry-html", status: "unavailable" }, { id: "tn-forestry-permit-system", status: "ok" },
    ]);
    // The app chunk is listed last, so the large vendor chunk is not read.
    expect(requests.some((url) => url.endsWith("/c2a82c3.js"))).toBe(false);
  } finally {
    restore();
  }
});

test("a changed TDF permit period is a rule change, never a reviewed fallback", async () => {
  const { restore } = serve({ script: config.replace("month:5,day:16", "month:6,day:1") });
  try {
    await expect(tnSeasonalBurnPermits.fetch({ now: polled })).rejects.toBeInstanceOf(RuleChangedError);
  } finally {
    restore();
  }
});

test("an unreadable permit-system bundle falls back to the reviewed rule instead of failing the rule", async () => {
  const { restore } = serve({ script: "/* rebuilt without config */" });
  try {
    const result = await tnSeasonalBurnPermits.fetch({ now: polled });
    expect(result.fallback?.reason).toContain("403");
    expect(result.routes.find(({ id }) => id === "tn-forestry-permit-system")).toEqual({ id: "tn-forestry-permit-system", status: "invalid" });
    expect(result.rows[0].note).toContain("could not be verified");
  } finally {
    restore();
  }
});
