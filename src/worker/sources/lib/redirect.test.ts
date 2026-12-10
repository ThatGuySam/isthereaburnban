// @ts-nocheck -- bun test types are not installed.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { akNixleNotices } from "../ak/nixle-notices";
import { nhMunicipalStatus } from "../nh/municipal-status";
import { postBack } from "./aspnet";

const initialFetch = globalThis.fetch;
let modes: string[];

// Bun accepts redirect: "error" but Workers throws, so stand in for the Workers behavior.
beforeEach(() => {
  modes = [];
  globalThis.fetch = async (_url, init) => {
    if (init.redirect === "error") throw new TypeError("Invalid redirect value");
    modes.push(init.redirect);
    return new Response(null, { status: 302, headers: { location: "https://elsewhere.example/" } });
  };
});
afterEach(() => {
  globalThis.fetch = initialFetch;
});

test("sources that refuse redirects use a Workers-supported mode and fail on a 3xx", async () => {
  const reads = [
    ...[...akNixleNotices, ...nhMunicipalStatus.map(({ source }) => source)]
      .map((source) => () => source.fetch({ now: new Date() })),
    () => postBack('<form action="/page"><input type="hidden" name="__VIEWSTATE" value="x"></form>',
      "https://example.gov/page", "target"),
  ];
  for (const read of reads) await expect(read()).rejects.toThrow("HTTP 302");
  expect(modes).toEqual(reads.map(() => "manual"));
});
