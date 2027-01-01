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
    // The city reaches into Lampasas County too. A city's own rule holds in each of its counties, so one county row is enough.
    id: "copperas-cove-open-burning", area: "Coryell", scopeNote: "City of Copperas Cove", stack: "CivicPlus / signed ordinance PDF",
    sourceName: "City of Copperas Cove",
    sourceUrl: "https://www.copperascovetx.gov/DocumentCenter/View/5277/2026-08-Amend-Chapter-4-Buildings-Construction-Related-Activites-Article-1-in-General-Section-4-1-Standard-Codes-PDF",
    review: { kind: "pdf", digest: "7415fa64867676c8b2c2a285811a1b4ab0c0f39236e6acfe3766d5c221abfdc9" },
    label: "Copperas Cove prohibits open burning unless the Fire Department approves it, at least 300 feet from any structure or property line",
    note: "No recreational fires during a county-wide burn ban or when the fire code official finds conditions objectionable or unsafe. Open-burning permits are for recognized forestry, range or wildlife management and for disease or pest control. Bonfires need the same permit. At one- and two-family homes, recreational fires need no permit only in approved, screened containers, at most 3 feet across and 2 feet high. Keep them 15 feet from structures and anything that can burn, never on porches, decks or balconies or under overhangs. Attend until out, with an extinguisher or water ready. Fire Department: 254-547-2514.",
  },
  {
    // The reviewed text includes the city's dated ban notice, so a new ban notice makes the page Unsure until someone reads it.
    // The page's end time reads "before sunrise", which is likely a typo. Don't publish it.
    id: "santa-fe-permit", area: "Galveston", scopeNote: "City of Santa Fe", stack: "CivicPlus / HTML",
    sourceName: "Santa Fe Fire Marshal", sourceUrl: "https://www.santafetx.gov/1312/Burn-Permits",
    review: { kind: "html", selector: "#divEditor6b645b5e-bbaf-4d1c-bd5d-2454661a2515 .fr-view", spaceBlocks: true, digest: "8284914f3e889b49701570eb19aac565a9766e2a0088bf62790a27361857fcca" },
    label: "Santa Fe requires the Fire Marshal's permit and a pile inspection before burning, and allows only brush and limbs",
    note: "Do not burn until the Fire Marshal confirms the hours and city ban status. Call 409-925-6412. The posted start and finish times conflict. Keep a hose and water ready, supervise continuously and stay at least 15 feet from structures and adjacent property lines. No trash or household garbage. County orders cover only unincorporated land.",
  },
];

export const txLocalRules = rules.map(({ id, area, stack, sourceName, sourceUrl, review, ...rule }) => {
  const county = countyByName("TX", area);
  if (!county) throw new Error(`Unknown Texas local-rule county: ${area}`);
  return reviewedLocalCalendar({
    publisher: { id: `tx-${id}`, state: "TX", scope: "part", stack, sourceName, sourceUrl, officialUrl: sourceUrl },
    counties: [{ fips: county.fips, name: county.name }],
    rule, review, zone: US_ZONES.Central, hour: 10,
  });
});
