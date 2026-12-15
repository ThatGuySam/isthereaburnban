import type { CountyStatus } from "../../../shared/types";
import { countiesInState } from "../../counties";
import { CALENDAR_RULES, calendarStatusRows } from "../lib/calendar";
import { sha256 } from "../lib/hash";
import { blockAfterHeading, extractHtml, type HtmlParts } from "../lib/html";
import { statuteHtml } from "../lib/statute-html";
import { RuleChangedError } from "../statutory-fallback";
import type { ActiveSource } from "../types";

const RULE = CALENDAR_RULES.VA;
const COUNTIES = countiesInState(RULE.state);
const META = {
  id: "va-4pm-burning-law", state: RULE.state, scope: RULE.scope, stack: "Virginia LIS HTML / statute and calendar",
  sourceName: "Virginia Department of Forestry (Code of Virginia § 10.1-1142)",
  sourceUrl: RULE.officialUrl, officialUrl: RULE.officialUrl,
} satisfies Pick<ActiveSource, "id" | "state" | "scope" | "stack" | "sourceName" | "sourceUrl" | "officialUrl">;

// Verify the reviewed seasonal scope, dates and exceptions on each poll.
const RULE_TEXT_HASH = "2784099267a211ccade8b2f17f141237cdaa8776dc6888895cfca9d22ded16de";
// Capture time of the reviewed statute in fixtures/README.md.
const RULE_REVIEWED = "2026-11-24T12:59:56.000Z";
const seasonRows = (now: Date) => calendarStatusRows(RULE, COUNTIES, META, now, { includeTomorrow: true });

export async function parseVirginiaSeasonal({ blocks }: HtmlParts, now: Date): Promise<CountyStatus[]> {
  const clauses = blockAfterHeading(blocks, /^§ 10\.1-1142\. Regulating the burning of woods, brush, etc\.; penalties\.$/)
    .filter(({ tag }) => tag === "p").map(({ text }) => text);
  const start = clauses.findIndex((text) => text.startsWith("B. "));
  const end = clauses.findIndex((text) => text.startsWith("D. "));
  if (start < 0 || end <= start || await sha256(clauses.slice(start, end).join("\n")) !== RULE_TEXT_HASH) {
    throw new RuleChangedError("Virginia Code § 10.1-1142: seasonal burning clauses changed or are missing");
  }
  return seasonRows(now);
}

export const vaSeasonal: ActiveSource = {
  ...META, keepRowLinks: true, recurring: true, mode: "positive-only", coverage: "restrictions",
  cadence: { kind: "daily", zone: RULE.zone, hours: [0] },
  review: {
    reviewedAt: RULE_REVIEWED, file: "va/seasonal.ts", copy: { id: "va-alternate-html", required: false },
    pinned: `${RULE.label}: Code of Virginia § 10.1-1142 clauses B–C SHA-256 ${RULE_TEXT_HASH.slice(0, 16)}…`,
    urls: [META.sourceUrl, "https://law.lis.virginia.gov/vacode/10.1-1142/"],
    ...(RULE.seasons && { seasons: RULE.seasons, zone: RULE.zone }),
  },
  async fetch({ now, monitorRoutes }) {
    return statuteHtml({
      now, monitorRoutes, reviewedAt: RULE_REVIEWED, maxBytes: 128_000,
      primary: { id: "va-lis-statute-html", url: META.sourceUrl },
      alternate: { id: "va-alternate-html", url: "https://law.lis.virginia.gov/vacode/10.1-1142/" },
      archive: "va-pinned-statute",
      parse: async html => parseVirginiaSeasonal(await extractHtml(html), now),
      rows: () => seasonRows(now),
    });
  },
};
