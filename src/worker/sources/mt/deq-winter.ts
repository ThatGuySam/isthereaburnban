import { countiesInState } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedLocalCalendar } from "../lib/local-calendar";

/**
 * Montana DEQ's winter open-burning program (ARM Title 17, chapter 8, subchapter 6). From
 * December 1 through February 28 DEQ requires a winter burn request and its approval before minor
 * open burning, on top of the local burn permit. This is an air-quality permit requirement, not a
 * fire ban. DEQ says Missoula, Cascade, Yellowstone and Flathead counties run their own winter
 * programs, so they are excluded. DEQ rules do not reach tribal lands.
 */
const PAGE = "https://deq.mt.gov/air/Programs/burning";
const OWN_PROGRAMS = new Set(["30063", "30013", "30111", "30029"]); // Missoula, Cascade, Yellowstone, Flathead

export const MT_DEQ_WINTER = {
  publisher: {
    id: "mt-deq-winter-open-burning", state: "MT", scope: "part", stack: "DEQ HTML / calendar",
    sourceName: "Montana Department of Environmental Quality", sourceUrl: PAGE, officialUrl: PAGE,
  },
  counties: countiesInState("MT").filter(({ fips }) => !OWN_PROGRAMS.has(fips)).map(({ fips, name }) => ({ fips, name })),
  rule: {
    label: "DEQ approval required for winter open burning",
    scopeNote: "Minor open burning under Montana DEQ's winter air-quality program, outside Missoula, Cascade, Yellowstone and Flathead counties and tribal lands",
    note: "December 1 through February 28, get a local burn permit and Montana DEQ approval before burning. For weekend burns, submit the request on Friday before 3 p.m. For other burns, submit by 4 p.m. the day before. This is an air-quality requirement, not a fire ban. Check local restrictions separately.",
    seasons: [["12-01", "02-28"]],
  },
  // The whole "Winter Open Burning" panel: dates, the four steps and the four-county exception.
  review: {
    kind: "html", selector: "#accordion2-panel4", startsWith: "Winter Open Burning December 1 - February 28", spaceBlocks: true,
    digest: "b38db42a12512c1bca04b1fc86e3a1b53b4a7e437d98947358bf575884ae0377",
  },
  zone: US_ZONES.Mountain,
} as const;

export const { source: mtDeqWinter, parse: parseDeqWinter } = reviewedLocalCalendar({ ...MT_DEQ_WINTER, hour: 0 });
