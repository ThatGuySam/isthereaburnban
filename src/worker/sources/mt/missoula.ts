import type { CountyStatus } from "../../../shared/types";
import { localClock, localDayWindow, parseUsDate, shiftDay, US_ZONES } from "../lib/dates";
import { extractHtml, extractHtmlGrid } from "../lib/html";
import { fetchSource } from "../lib/http";
import type { ActiveSource } from "../types";

const PAGE = "https://missoulapublichealth.org/environment/air/outdoor-burning/";
const META = {
  id: "mt-missoula-outdoor-burning-seasons", state: "MT", scope: "part", stack: "County HTML",
  sourceName: "Missoula Public Health", sourceUrl: PAGE, officialUrl: PAGE,
} as const;
const ZONE = US_ZONES.Mountain;
const CLOSED = /^The outdoor burning is closed and will reopen (March 1, \d{4})\.$/;
// The seasons and exceptions our note describes. If any of this wording changes, a person has to read the page again.
const SEASONS = [
  "General Outdoor - March 1 to Aug. 31", "Essential Agriculture - March 1 to Oct. 31",
  "Prescribed Wildland - March 1 to Nov. 30", "Essential Prescribed Wildland - Dec. 1 to Feb. 28",
  "Conditional Outdoor - March 1 to Oct. 31",
];
const EXCEPTIONS = [
  "Specific burn authorization from the department is required prior to burning.",
  "Recreational fires are allowed year-round without a permit, only if the property is outside of city limits.",
  "Firefighter training permit (year-round)", "Emergency permit (year-round)", "Excavation thawing permit (year-round)",
];

/** Read the dated closure banner. It holds from its own date until the reopening date it names, and never past it. */
export async function parseMissoulaClosure(body: string, now: Date): Promise<CountyStatus[]> {
  const banners = await extractHtmlGrid(body, { row: ".mid-page-banner", cell: ".mid-page-banner-title, .mid-page-banner-text p" });
  const [posted, notice, ...extra] = banners.length === 1 ? banners[0].map(({ text }) => text) : [];
  const since = parseUsDate(posted ?? "");
  const reopens = parseUsDate(CLOSED.exec(notice ?? "")?.[1] ?? "");
  if (!since || !reopens || extra.length) throw new Error("Missoula County: outdoor burning banner changed or is missing");
  const { blocks } = await extractHtml(body);
  const seasons = blocks.filter(({ tag, text }) => tag === "h2" && / - .+ to /.test(text)).map(({ text }) => text);
  if (seasons.join("|") !== SEASONS.join("|") || EXCEPTIONS.some((words) => !blocks.some(({ text }) => text.includes(words)))) {
    throw new Error("Missoula County: published burning seasons or exceptions changed");
  }

  const { date } = localClock(now, ZONE);
  const year = Number(since.slice(0, 4)) + (since.slice(5) < "03-01" ? 0 : 1);
  if (since > date || reopens !== `${year}-03-01`) throw new Error("Missoula County: closure dates do not fit together");
  if (date >= reopens) throw new Error("Expired publisher report: Missoula County: the posted reopening date has passed");
  return [{
    ...localDayWindow(date, ZONE), fips: "30063", county: "Missoula County", state: META.state, sourceId: META.id,
    status: "ban", scope: META.scope, scopeNote: "Missoula County, including the city of Missoula",
    label: "Outdoor burning closed for the season",
    note: `Missoula Public Health says outdoor burning is closed and will reopen ${CLOSED.exec(notice)![1]}. `
      + "Essential wildland burning in winter needs a special permit and specific approval before each burn. "
      + "Firefighter training, emergency and ground-thawing permits are handled separately. "
      + "Small recreational fires are allowed without a permit only outside Missoula city limits. "
      + "The Flathead Reservation has its own burning rules.",
    checked: now.toISOString(), sourceUpdated: null, since, expires: shiftDay(reopens, -1),
    sourceName: META.sourceName, sourceUrl: META.sourceUrl, officialUrl: META.officialUrl,
  }];
}

export const mtMissoulaSeasons: ActiveSource = {
  ...META, coverage: "restrictions", mode: "positive-only", recurring: true,
  cadence: { kind: "daily", zone: ZONE, hours: [0] },
  async fetch({ now }) {
    const reply = await fetchSource(META.sourceUrl, { headers: { accept: "text/html" }, maxBytes: 350_000 });
    if (reply.notModified) throw new Error("Unexpected Missoula burning page 304");
    return { rows: await parseMissoulaClosure(await reply.response.text(), now) };
  },
};
