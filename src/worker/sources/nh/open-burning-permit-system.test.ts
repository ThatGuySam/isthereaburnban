// @ts-nocheck -- bun test types are not installed; this file runs under Bun.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { RuleChangedError } from "../statutory-fallback";
import { nhOpenBurningPermits, parseNhPermitSystem } from "./open-burning";

const faq = readFileSync(new URL("./fixtures/dfl-permit-system-2026-12-14.html", import.meta.url), "utf8");
const polled = new Date("2026-12-15T05:10:00Z");

function serve(permitSystem = () => new Response(faq)) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => String(url).startsWith("https://gc.nh.gov/")
    ? new Response("error code: 520", { status: 520 })
    : permitSystem();
  return () => { globalThis.fetch = original; };
}

test("the DFL permit system FAQ confirms the reviewed permit rule and snow exception", async () => {
  const rows = await parseNhPermitSystem(faq, polled);
  expect(rows).toHaveLength(10);
  expect(rows[0]).toMatchObject({ status: "restricted", officialUrl: "https://nh.burnsafeamerica.com/", sourceUrl: "https://nh.burnsafeamerica.com/" });
  await expect(parseNhPermitSystem(faq.replace("covered with snow,", "covered with ice,"), polled)).rejects.toBeInstanceOf(RuleChangedError);
  await expect(parseNhPermitSystem(faq.replace("100 foot radius", "50 foot radius"), polled)).rejects.toThrow("permit FAQ changed");
  await expect(parseNhPermitSystem("<html><body>Maintenance</body></html>", polled)).rejects.toThrow("permit FAQ changed");
});

test("a General Court reset of Worker egress is served live by the DFL permit system with the failure in route health", async () => {
  const restore = serve();
  try {
    const result = await nhOpenBurningPermits.fetch({ now: polled });
    expect(result.fallback).toBeUndefined();
    expect(result.rows).toHaveLength(10);
    expect(result.routes).toEqual([{ id: "nh-rsa-html", status: "unavailable" }, { id: "nh-dfl-permit-system", status: "ok" }]);
  } finally {
    restore();
  }
});

test("a changed DFL FAQ stops the reviewed fallback, and an unreachable one keeps it", async () => {
  let restore = serve(() => new Response(faq.replace("SHALL", "MAY")));
  try {
    await expect(nhOpenBurningPermits.fetch({ now: polled })).rejects.toBeInstanceOf(RuleChangedError);
  } finally {
    restore();
  }
  restore = serve(() => new Response("Access Denied", { status: 403 }));
  try {
    const result = await nhOpenBurningPermits.fetch({ now: polled });
    expect(result.fallback.reason).toContain("520");
    expect(result.routes.map(({ id, status }) => `${id}:${status}`)).toEqual([
      "nh-rsa-html:unavailable", "nh-dfl-permit-system:unavailable", "nh-pinned-rule:reviewed",
    ]);
  } finally {
    restore();
  }
});
