import { countyByName } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedLocalCalendar, type LocalCalendarEvidence, type LocalCalendarRule } from "../lib/local-calendar";

type Rule = LocalCalendarRule & {
  id: string;
  area: string;
  stack: string;
  sourceName: string;
  sourceUrl: string;
  review: LocalCalendarEvidence;
};

const rules: readonly Rule[] = [
  {
    // The city's only posted notice is from April 2020, so the page says how old it is.
    id: "idabel-permit", area: "McCurtain", scopeNote: "City of Idabel", stack: "DNN / EasyDNNnews HTML",
    sourceName: "City of Idabel", sourceUrl: "https://www.idabel-ok.gov/city-of-idabel-burn-permits",
    review: { kind: "html", selector: ".article.details", spaceBlocks: true, skipScripts: true, digest: "9a2126ec72f145365a7a72471bc5449831bb2403f4bfebca653f11e7b6949ea4" },
    label: "A 2020 city notice requires an Idabel fire department permit number before burning. Confirm by phone: 580-286-3704",
    note: "The city issues no permits during a state, county or city burn ban. The city picks up brush on Wednesdays. Schedule at 580-286-3438.",
  },
  {
    // The page opens with centered lines that change every day: date, Burn Day, weather. This review covers everything below them.
    id: "norman-open-burning", area: "Cleveland", scopeNote: "City of Norman", stack: "Drupal / HTML",
    sourceName: "Norman Fire Department", sourceUrl: "https://www.normanok.gov/public-safety/fire-department/burning-information",
    review: { kind: "html-blocks", section: ".body.clearfix",
      blocks: ".body.clearfix > :not(.text-align-center)", digest: "c724edd128331665e2fe969f0d5848497b27af3da5a0414b42f28e8d57d9ad83" },
    label: "Norman prohibits burning brush in town and burning trash",
    note: "Brush burning in agricultural zones requires a same-day fire permit, issued only on declared Burn Days: 405-307-7200 on weekdays. Bonfires need their own permit: 405-292-9780. Recreational fires have size and distance rules, and State and Cleveland County bans override them. Residents can take leaves and small limbs to the city compost facility.",
  },
  {
    // Press reported in August 2026 that the city stopped issuing permits, and no official notice was found. Don't add how to apply.
    id: "tahlequah-permit", area: "Cherokee", scopeNote: "City of Tahlequah", stack: "CivicPlus / HTML",
    sourceName: "City of Tahlequah", sourceUrl: "https://www.cityoftahlequah.com/609/Burn-Permit",
    review: { kind: "html", selector: "#divEditor68a01200-ea3f-4368-8bc2-5336a2eca268 .fr-view", spaceBlocks: true, digest: "d64d788ef53184ca40ece39166050b866a8401c0a2bbd5f39f2929aa101499e4" },
    label: "Tahlequah requires a city permit for open burning, and we haven't confirmed that permits are being issued. Call City Hall: 918-456-0651",
    note: "Don't burn without a permit. Ask City Hall separately about fire pits. The city picks up brush: 918-456-4661.",
  },
];

export const okLocalRules = rules.map(({ id, area, stack, sourceName, sourceUrl, review, ...rule }) => {
  const county = countyByName("OK", area);
  if (!county) throw new Error(`Unknown Oklahoma local-rule county: ${area}`);
  return reviewedLocalCalendar({
    publisher: { id: `ok-${id}`, state: "OK", scope: "part", stack, sourceName, sourceUrl, officialUrl: sourceUrl },
    counties: [{ fips: county.fips, name: county.name }],
    rule, review, zone: US_ZONES.Central, hour: 10,
  });
});
