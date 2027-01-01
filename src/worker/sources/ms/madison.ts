import { countyByName } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedLocalCalendar } from "../lib/local-calendar";

const { fips, name } = countyByName("MS", "Madison")!;

// The city sentence sits in rules for builders and contractors. No separate rule for homeowners was found, and the page says so.
export const msMadisonPermit = reviewedLocalCalendar({
  publisher: {
    id: "ms-madison-permit", state: "MS", scope: "part", stack: "City website / HTML", sourceName: "City of Madison",
    sourceUrl: "https://madisonthecity.com/departments/permits/obtaining-a-permit/", officialUrl: "https://madisonthecity.com/departments/permits/obtaining-a-permit/",
  },
  counties: [{ fips, name }],
  rule: {
    scopeNote: "City of Madison",
    label: "Madison's building permit page requires a fire department permit before burning natural debris. State rules bar burning leaves and yard waste at home without a state-approved local ordinance",
    note: "The city sentence is in its construction rules, which also say state law prohibits burning builder's debris. We found no separate rule for homeowners. Ask the fire department before any fire: 601-856-8894. The city's hauler takes bagged leaves and branches.",
  },
  review: { kind: "html", selector: "section.content .cell > ul > li", startsWith: "Builder/contractor is to provide", spaceBlocks: true, digest: "4f2cb9b963e2fe582a896e19f3456a1fc0ea9d7d834ddfb1b97138e9ca266800" },
  zone: US_ZONES.Central, hour: 10,
});
