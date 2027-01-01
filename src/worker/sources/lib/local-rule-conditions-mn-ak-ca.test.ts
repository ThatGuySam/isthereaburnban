// @ts-nocheck -- Bun supplies the test module at runtime.
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { SOURCES } from "../registry";
import { liftBlocks } from "./lift-blocks";
import reviews from "./local-reviews.json";

let restoreBlocks;
beforeAll(() => { restoreBlocks = liftBlocks(); });
afterAll(() => restoreBlocks());

/** December 29, 2026, or an hour after the rule's review once that is renewed past it. */
const nowFor = (id) => new Date(Math.max(Date.parse("2026-12-29T21:00:00Z"), Date.parse(reviews[id][0]) + 3_600_000));
const saved = (id) => {
  const path = reviews[id][2];
  const bytes = readFileSync(new URL("../" + path, import.meta.url));
  return path.endsWith(".gz") ? gunzipSync(bytes) : bytes;
};

// The content hash cannot catch an omission in the text the reader sees.
// Check the conditions in the publisher and reviewed paths at the same time.
const conditions = {
  "ak-chitina-campfire-rings": ["Ahtna or Chitina lands", "not allowed", "Department of Natural Resources"],
  "ak-homer-burn-permit": ["year-round", "3 feet across", "soil, sand or gravel", "10 feet", "water"],
  "ak-juneau-burn-permit": ["anywhere in the City and Borough", "prohibited unless every permit condition is met", "winter ban"],
  "ak-juneau-residential-winter": ["prohibits all open burning", "October 1 through April 30"],
  "ak-sitka-burn-permit": ["before open burning", "Department of Environmental Conservation", "attended", "907-747-3233"],
  "ak-skagway-burn-permit": ["before open burning", "Ask Skagway Fire whether", "Red Flag Warning"],
  "ak-utqiagvik-bonfires": ["No open burning without the city’s approval", "at least 3 days", "18 or older", "that day, before lighting", "residential areas", "50 feet of any structure", "wind blows toward residential areas"],
  "ca-el-dorado-pile-permits": ["dry vegetation from the same property", "illegal to burn lumber or garbage", "4 by 4 feet"],
  "ca-glenn-agricultural-permits": ["no-burn day", "restricted or quota days", "8:30 a.m.–5 p.m.", "10 a.m.–5 p.m.", "fire agency", "no tires, rubbish", "harvested before September 10 need written district authority", "ignite tree and vine prunings only"],
  "ca-great-basin-burn-permits": ["permissive burn days", "does not mean", "before you burn"],
  "ca-lake-south-district-permits": ["at least 1 acre", "one- or two-family", "proof of payment"],
  "ca-northern-sierra-open-burning": ["any non-residential burn"],
  "ca-placer-city-open-burning": ["prohibited within the city limits of Roseville, Rocklin and Lincoln"],
  "ca-san-diego-city-recreational-fires": ["3 feet across", "2 feet high", "25 feet from a structure", "15 feet"],
  "ca-shasta-vegetation-permits": ["Most open burning", "CAL FIRE burn permit", "State Responsibility Area"],
  "ca-south-coast-open-burning": ["Do not burn residential waste", "written permit", "Burn Authorization Number for each day", "4 p.m. the day before", "Field crops may be lit only 10 a.m.–5 p.m.", "no lighting or added fuel in the last two hours before sunset", "Beach fires"],
  "mn-faribault-local-rule": ["507-526-5148", "each day", "1 year", "township and section"],
  "mn-goodhue-red-wing-local-rule": ["prohibited when restrictions or bans are in place", "at least three days", "six weeks"],
  "mn-hennepin-minneapolis-local-rule": ["under 3 feet wide", "under 2 feet high", "25 feet", "18 or older", "below 10 mph", "air quality alert"],
  "mn-jackson-local-rule": ["507-847-4420", "air quality alert", "completely out", "smolder", "treated", "no paper or cardboard except where state law allows", "chip or compost"],
  "mn-nicollet-local-rule": ["507-934-7100", "each day", "garbage or painted lumber", "For that inspection, contact the Minnesota DNR"],
  "mn-otter-tail-fergus-falls-local-rule": ["special permission from the Fire Chief", "Only firewood", "3 feet", "before any burning"],
  "mn-rice-northfield-local-rule": ["under 3 feet high and under 3 feet across", "DNR", "activate the permit online or by calling the number on it"],
  "mn-scott-spring-lake-local-rule": ["952-445-1412", "air quality alert", "leaves", "furniture, construction material", "DNR variance", "smolder", "until the fire is completely out", "landowner’s permission", "no paper or cardboard except where state law allows", "chip or compost"],
  "mn-st-cloud-local-rule": ["zoned agricultural", "owner’s permission", "revoke"],
  "mn-waseca-local-rule": ["507-835-0500", "air quality alert or burning restrictions", "smolder", "until the fire is completely out", "occupied buildings", "Cities may"],
  "mn-winona-city-local-rule": ["3 feet across", "2 feet high", "noncombustible fire ring", "100 feet from all structures", "150 feet", "at least 20 feet from an occupied", "10 feet from an unoccupied", "leaves"],
  // Found by comparing the December corrections with each whole saved document.
  "ak-anchorage-clean-air": ["prohibits open burning except", "can suspend or prohibit open burning at any time", "commercial air curtain system"],
  "ak-petersburg-burn-permit": ["any open burning on your property", "907-772-3355"],
  "ca-san-luis-obispo-backyard-permits": ["All backyard burning needs", "whether your address is eligible", "Before lighting, ask the district"],
  "mn-olmsted-rochester-local-rule": ["not allowed in Rochester without a permit", "507-328-2056"],
  "ak-denali-park-winter-fires": ["only April 15 through September 30", "State and local burn bans also apply", "never garbage or flammable liquids"],
  "ak-dillingham-open-burning": ["before any open outdoor fire", "Never leave it unattended", "30 feet from property lines", "fire chief can stop", "may also need a state permit"],
  "ak-houston-open-burning": ["June 1–July 30", "over 10 mph", "25 feet of a structure or forested land", "one pile at a time", "5 feet", "extinguishing equipment", "Class A permit", "charged water line", "Never burn within 25 feet", "notify Houston Fire when you start"],
  "ak-unalaska-burn-permit": ["or any other material is prohibited without a valid city burn permit", "Police Department"],
  "ak-valdez-open-fires": ["No fire if the wind is blowing 10 mph or more", "each time"],
  "ak-whittier-open-burning": ["any combustible material", "approved burn barrels", "suspend permits and prohibit campfires"],
  "ca-lassen-residential-burning": ["530-257-2876", "permissive burn day", "Never burn household garbage or plastic", "Burn barrels and backyard incinerators are not allowed"],
  "ca-mariposa-hazard-reduction-permits": ["209-966-1200", "both CAL FIRE and air district permits", "within 100 feet", "never in a burn barrel", "10 feet of bare ground"],
  "ca-north-coast-burn-permits": ["before any open outdoor burning", "campfires need no district permit"],
  "ca-sacramento-rural-yard-burning": ["illegal in most of Sacramento County, including all cities", "279-972-2876", "Burn only dry, natural vegetation"],
  "ca-santa-barbara-pile-burning": ["burn piles only, not standing vegetation", "Low Fire Season Preparedness Level"],
  "mn-lyon-minneota-local-rule": ["before any open burning", "Never burn leaves, grass clippings or garbage", "25 feet", "No open or recreational fires during a city or DNR burning ban or MPCA air quality alert", "noncombustible ring (not a burn barrel)", "One adult-tended"],
  "mn-pipestone-city-local-rule": ["prohibits burning grass, weeds, leaves, rubbish", "special permit", "50 feet", "winds below 10 mph", "completely out"],
};

for (const [id, phrases] of Object.entries(conditions)) {
  test(`${id} states the saved rule's limits on both paths`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const [reviewedAt] = reviews[id];
    const body = saved(id);
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(body));
    try {
      const original = await source.fetch({ now: nowFor(id) });
      expect(original.fallback).toBeUndefined();
      fetch.mockImplementation(async () => new Response("Forbidden", { status: 403 }));
      const held = await source.fetch({ now: nowFor(id) });
      expect(held.fallback.reviewedAt).toBe(reviewedAt);
      for (const { rows } of [original, held]) {
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
          expect(row.status).toBe("restricted");
          for (const phrase of phrases) expect(row.note).toContain(phrase);
        }
      }
      await expect(source.fetch({ now: new Date(held.fallback.reviewBy) })).rejects.toThrow();
      fetch.mockImplementation(async () => new Response("<p>Permit requirements replaced</p>"));
      await expect(source.fetch({ now: nowFor(id) })).rejects.toThrow();
    } finally {
      fetch.mockRestore();
    }
  });
}

// The page check must notice an edit to rule text these notes depend on.
const editedTerms = {
  "ca-glenn-agricultural-permits": ["shall be free of extraneous", "may contain extraneous"],
  "mn-winona-city-local-rule": ["must be contained in an outdoor", "may be contained in an outdoor"],
  "mn-nicollet-local-rule": ["garbage or painted lumber", "garbage"],
  "mn-otter-tail-fergus-falls-local-rule": ["no larger than three feet around", "no larger than six feet around"],
  "mn-rice-northfield-local-rule": ["for any possible burning restrictions", "for weather"],
};
for (const [id, [before, after]] of Object.entries(editedTerms)) {
  test(`${id} rejects an edit to a stated condition`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const html = saved(id).toString();
    expect(html.split(before)).toHaveLength(2);
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(html.replace(before, after)));
    try {
      await expect(source.fetch({ now: nowFor(id) })).rejects.toThrow(/rule changed/);
    } finally {
      fetch.mockRestore();
    }
  });
}
