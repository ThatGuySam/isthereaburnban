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
    note: "Confirm the dates before burning. Permit hours are 9 a.m. to 6 p.m. Call 843-525-7055 for permits and 843-525-7032 each burn day to make sure burning is allowed. First-time permits require inspection. You must own the property or have the owner's notarized permission. Burn one pile at a time, at most 3 feet across and 2 feet high. Stay 50 feet from property lines. Keep 50 feet from structures and vegetation, or 15 feet in an approved container. Attend it constantly with water connected. No flammable liquids.",
  },
  review: { kind: "html", selector: "#divTabbedf07b6565-abc1-4d67-b317-8eee04825204 .cpTabPanels", spaceBlocks: true, skipScripts: true,
    digest: "296da6a85a446f2b08963739343b524252d365d9d2d459e5ea06da67a8509d39" },
  zone: US_ZONES.Eastern, hour: 10,
});
