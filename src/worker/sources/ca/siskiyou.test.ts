// @ts-nocheck -- Bun supplies the test module at runtime.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { cityAnswer } from "../../city-answer";
import { mergeSources } from "../merge";
import { caLocalBurningRules } from "./local-rules";

const { source, parse, fixture } = caLocalBurningRules.find(({ source }) => source.id === "ca-siskiyou-local-permits");
const page = readFileSync(new URL(`./fixtures/county/${fixture}`, import.meta.url), "utf8");
const now = new Date("2026-12-15T17:00:00Z");
const place = JSON.parse(readFileSync("src/data/places.json", "utf8")).find(p => p.name === "Yreka" && p.state === "CA");
const city = { id: place.geoid, name: place.name, counties: place.counties };

test("Yreka sees its residential permit requirement even when the seasonal notice changes", async () => {
  for (const html of [page, page.replaceAll("November 1", "November 3")]) {
    const rows = await parse(new Response(html), now);
    const { snapshot } = mergeSources(null, [{ source, rows, checked: now.toISOString() }], now);
    const answer = cityAnswer(city, () => snapshot, +now);
    expect(answer.status).toBe("restricted");
    expect(answer.reports[0].sourceId).toBe(source.id);
    expect(answer.reports[0].note).toMatch(/year-round permits in .*Yreka/);
    expect(answer.reports[0].note).toContain("prohibited in Lake Shastina and Tulelake");
    // A city outside the list cannot inherit the district's local requirement.
    expect(cityAnswer({ ...city, id: "0600000", name: "Unlisted" }, () => snapshot, +now).status).toBe("unknown");
  }
});

test("Siskiyou checks both city lists and rejects unreadable or ambiguous rules", async () => {
  for (const html of [
    page.replace("Lake Shastina and Tulelake", "Tulelake"),
    page.replace(", Yreka", ""),
    page.replace("is prohibited", "requires a permit"),
    page.replace("</div>", "<h2>City Residential Burning Information</h2><p>Revised.</p></div>"),
    "<p>Checking your browser</p>", "",
  ]) await expect(parse(new Response(html), now)).rejects.toThrow();
});

test("Siskiyou reads the rule beside the site's pop-up box", async () => {
  // The live page has a second .fr-view in its pop-up, which a bare selector also matched.
  expect(page.match(/class="[^"]*\bfr-view\b/g)).toHaveLength(2);
  expect(await parse(new Response(page), now)).not.toHaveLength(0);
});
