import { countiesInState } from "../../counties";
import { CALENDAR_RULES, calendarStatusRows } from "../lib/calendar";
import { sha256 } from "../lib/hash";
import { extractHtmlGrid } from "../lib/html";
import { statuteHtml } from "../lib/statute-html";
import { RuleChangedError } from "../statutory-fallback";
import type { ActiveSource } from "../types";

const RULE = CALENDAR_RULES.ME;
const COUNTIES = countiesInState(RULE.state);
const META = {
  id: "me-open-burning-permits", state: RULE.state, scope: RULE.scope,
  stack: "Maine Legislature / HTML and calendar", sourceName: "Maine Legislature (12 M.R.S. §9325)",
  sourceUrl: RULE.officialUrl, officialUrl: RULE.officialUrl,
};
const REVIEWED_SECTION = "0b474b040eb0d13822a270ba2e0b25784e7a533cfcaad264e5b96114ad79ff0d";
// Capture time of the reviewed section in fixtures/README.md.
const STATUTE_REVIEWED = "2026-11-24T15:02:16.000Z";

export async function parseMaineOpenBurning(input: Response | string, now: Date) {
  const rows = await extractHtmlGrid(input, { row: ".MRSSection .MRSSubSection", cell: ".MRSSubSection .mrs-text" });
  const subsections = rows.map((row) => row.map(({ text }) => text));
  if (await sha256(JSON.stringify(subsections)) !== REVIEWED_SECTION) {
    throw new RuleChangedError("Maine §9325: reviewed open-burning statute changed or is missing");
  }
  return calendarStatusRows(RULE, COUNTIES, META, now, { includeTomorrow: true });
}

export const meOpenBurningPermits: ActiveSource = {
  ...META, keepRowLinks: true, mode: "positive-only", coverage: "restrictions", recurring: true,
  cadence: { kind: "daily", zone: RULE.zone, hours: [0] },
  review: {
    reviewedAt: STATUTE_REVIEWED, file: "me/open-burning.ts", copy: { id: "me-alternate-html", required: false },
    pinned: `${RULE.label}: 12 M.R.S. §9325 subsections SHA-256 ${REVIEWED_SECTION.slice(0, 16)}…`,
    urls: [META.sourceUrl, "https://www.legislature.maine.gov/statutes/12/title12sec9325.html"],
    ...(RULE.seasons && { seasons: RULE.seasons, zone: RULE.zone }),
  },
  async fetch({ now, monitorRoutes }) {
    return statuteHtml({
      now, monitorRoutes, reviewedAt: STATUTE_REVIEWED, maxBytes: 64_000,
      primary: { id: "me-legislature-html", url: META.sourceUrl },
      alternate: { id: "me-alternate-html", url: "https://www.legislature.maine.gov/statutes/12/title12sec9325.html" },
      archive: "me-pinned-statute",
      parse: async html => parseMaineOpenBurning(html, now),
      rows: () => calendarStatusRows(RULE, COUNTIES, META, now, { includeTomorrow: true }),
    });
  },
};
