// @ts-nocheck -- bun test types aren't installed.
import { expect, test } from "bun:test";
import { hays, parseHaysStatus } from "./hays";

const now = new Date("2026-12-14T01:57:00Z");
// Reduced from https://www.haysinformed.com/fire-marshal as served December 14, 2026 01:57 UTC (Wix markup, spans trimmed).
const page = (sentence: string, alt = "BURN BAN LIFTED_redesigned.png", heading = "Burn Ban Status") => `
<section id="comp-lqcqftfl" class="wixui-section"><h1><span>Hays County Fire Marshal</span></h1></section><section id="comp-lqcqftfm" class="wixui-section">
<div class="wixui-rich-text"><h2 class="font_3"><span><span style="font-weight:bold;">${heading}</span></span></h2></div>
<div class="wixui-image"><img src="https://static.wixstatic.com/media/x.png" alt="${alt}" width="108"/></div>
<div class="wixui-rich-text"><p class="font_8"><span><span style="font-weight:bold;">${sentence}</span></span></p></div>
</section><section id="comp-lqcqftfm1" class="wixui-section"><h2>Download Your Personal Wildfire Plan</h2><img alt="wildfire action plan cover.png">
<p>Controlled burning is allowed within the unincorporated areas of Hays County as long as the burn ban is not in effect.</p></section>`;

test("Hays's November 4 lift returns no rows", async () => {
  expect(await parseHaysStatus(page("The burn ban in Hays County was lifted on Nov. 4, 2026."), now)).toEqual([]);
});

test("Hays reports an affirmative ban for unincorporated areas", async () => {
  const [row, ...extra] = await parseHaysStatus(page("A burn ban is in effect for Hays County as of Dec. 1, 2026.", "BURN BAN IN EFFECT.png"), now);
  expect(extra).toEqual([]);
  expect(row).toMatchObject({ fips: "48209", status: "ban", scope: "part", scopeNote: "Unincorporated areas", since: "2026-12-01", sourceId: hays.id });
  expect((await parseHaysStatus(page("The burn ban is currently in effect in Hays County.", "Burn_Ban_Active.png"), now))[0])
    .toMatchObject({ status: "ban", since: null });
});

test("Hays fails closed on drift, conflicting signals and stale or future dates", async () => {
  const lifted = "The burn ban in Hays County was lifted on Nov. 4, 2026.";
  await expect(parseHaysStatus(page(lifted, "BURN BAN IN EFFECT.png"), now)).rejects.toThrow("status image");
  await expect(parseHaysStatus(page("The burn ban in Hays County was lifted on Dec. 20, 2026."), now)).rejects.toThrow("lift date");
  await expect(parseHaysStatus(page("A burn ban is in effect for Hays County."), now)).rejects.toThrow("unrecognized");
  await expect(parseHaysStatus(page("A burn ban is not in effect for Hays County.", "BURN BAN.png"), now)).rejects.toThrow("unrecognized");
  await expect(parseHaysStatus(page("There is no burn ban in Hays County.", "NO BURN BAN.png"), now)).rejects.toThrow("unrecognized");
  await expect(parseHaysStatus(page("A burn ban is in effect for Hays County as of Aug. 1, 2026.", "BURN BAN.png"), now)).rejects.toThrow("ban date");
  await expect(parseHaysStatus(page("A burn ban is in effect for Hays County until Jan. 5, 2027.", "BURN BAN.png"), now)).rejects.toThrow("ban date");
  expect((await parseHaysStatus(page("A burn ban was issued for Hays County on Dec. 8, 2026, until further notice.", "BURN BAN.png"), now))[0])
    .toMatchObject({ status: "ban", since: "2026-12-08" });
  await expect(parseHaysStatus(page(lifted, undefined, "Burn Ban Update"), now)).rejects.toThrow("one Burn Ban Status section");
  await expect(parseHaysStatus(page(lifted) + page(lifted), now)).rejects.toThrow("one Burn Ban Status section");
});
