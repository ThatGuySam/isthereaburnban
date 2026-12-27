import { countyByName } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedLocalCalendar } from "../lib/local-calendar";

const { fips, name } = countyByName("SC", "Beaufort")!;

// The city posts exact burn dates each year. None were posted for 2027 at review, so the rule names the months and no dates.
export const scBeaufortPermit = reviewedLocalCalendar({
  publisher: {
    id: "sc-beaufort-permit", state: "SC", scope: "part", stack: "CivicPlus / HTML", sourceName: "City of Beaufort Fire Department",
    sourceUrl: "https://www.cityofbeaufort.org/413/Yard-Debris-Burning-Procedures", officialUrl: "https://www.cityofbeaufort.org/413/Yard-Debris-Burning-Procedures",
  },
  counties: [{ fips, name }],
  rule: {
    scopeNote: "City of Beaufort",
    label: "Beaufort prohibits yard debris burning without a Fire Department permit. Permits cover only the first full week of March, April, November and December",
    note: "Permitted burning is limited to 9 a.m. to 6 p.m. Permits: 843-525-7055. Permit holders must also call 843-525-7032 each burn day. The city hauler collects yard waste: 843-757-2722.",
  },
  review: { kind: "html-blocks", section: "#divTabbedf07b6565-abc1-4d67-b317-8eee04825204 .cpTabPanels", blocks: "#divTabbedf07b6565-abc1-4d67-b317-8eee04825204 .fr-view",
    digest: "2dbc15e12c8bf7c3426176f489b970ae81fea1d0f9961c87983213ad4c3c809f" },
  zone: US_ZONES.Eastern, hour: 10,
});
