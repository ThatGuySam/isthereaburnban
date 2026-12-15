import { countiesInState } from "../../counties";
import { CALENDAR_RULES, calendarStatusRows } from "../lib/calendar";
import { sha256 } from "../lib/hash";
import { blockAfterHeading, extractHtml, type HtmlParts } from "../lib/html";
import { fetchSource } from "../lib/http";
import { RuleChangedError, statutoryFailover } from "../statutory-fallback";
import type { ActiveSource } from "../types";

const RULE = CALENDAR_RULES.VT;
const COUNTIES = countiesInState(RULE.state);
const META = {
  id: "vt-open-burning-permits", state: RULE.state, scope: RULE.scope,
  stack: "Vermont Legislature / HTML and calendar", sourceName: "Vermont Legislature (10 V.S.A. § 2645)",
  sourceUrl: RULE.officialUrl, officialUrl: RULE.officialUrl,
};
// Act 162 amended the permit scope, exceptions and definitions effective July 1, 2026.
const REVIEWED_SECTION = "56b096f1ecbd8c940e87fa263469aabea157a505ae14c4f4cc60d3ef5fcbaec2";
// The statute text was read and pinned at this capture (fixtures/README.md). An unreachable
// Legislature site falls back to that review inside its window. A reachable page whose text
// differs, or an unexpected 304, still fails.
const RULE_REVIEWED = "2026-11-24T13:39:19.000Z";
const permitRows = (now: Date) => calendarStatusRows(RULE, COUNTIES, META, now, { includeTomorrow: true });

export async function parseVermontPermits(parts: HtmlParts, now: Date) {
  let section;
  try {
    section = blockAfterHeading(parts.blocks, /^Subchapter 004\s*:\s*Forest Fires and Fire Prevention$/, { requireUnique: true });
  } catch (cause) {
    throw new RuleChangedError("Vermont § 2645: statute heading changed or is missing", { cause });
  }
  const paragraphs = section.filter(({ tag }) => tag === "p").map(({ text }) => text);
  const start = paragraphs.indexOf("§ 2645. Open burning; permits");
  const end = paragraphs.findIndex((text) => text.startsWith("(e) Nothing in this section"));
  if (start < 0 || end <= start || await sha256(paragraphs.slice(start, end + 1).join("\n")) !== REVIEWED_SECTION) {
    throw new RuleChangedError("Vermont § 2645: reviewed open-burning statute changed or is missing");
  }
  return permitRows(now);
}

export const vtOpenBurningPermits: ActiveSource = {
  ...META, recurring: true, coverage: "restrictions", mode: "positive-only",
  cadence: { kind: "daily", zone: RULE.zone, hours: [0] },
  review: {
    reviewedAt: RULE_REVIEWED, file: "vt/permits.ts",
    pinned: `${RULE.label}: 10 V.S.A. § 2645 section SHA-256 ${REVIEWED_SECTION.slice(0, 16)}…`,
    urls: [META.sourceUrl, META.officialUrl],
    ...(RULE.seasons && { seasons: RULE.seasons, zone: RULE.zone }),
  },
  async fetch({ now, monitorRoutes }) {
    return statutoryFailover({
      now, monitorRoutes, reviewedAt: RULE_REVIEWED,
      primary: {
        id: "vt-legislature-html",
        async fetch() {
          const reply = await fetchSource(META.sourceUrl, {
            headers: { accept: "text/html" }, maxBytes: 128_000, maxResponseAgeMs: 24 * 3_600_000,
          });
          // A plain Error, so it is not unavailability and never fails over.
          if (reply.notModified) throw new Error("Unexpected Vermont statute 304");
          // fetchSource buffers only the first bytes. The statute sits about 40 KB into the page, so a
          // stalled body is still an unreachable page. A complete page whose text differs fails in parse.
          return reply.response.text();
        },
        parse: async (html) => parseVermontPermits(await extractHtml(html), now),
      },
      // Scoped: the pinned review covers only this § 2645 calendar, at the Legislature's URL.
      tertiary: { id: "vt-pinned-review", identity: META.officialUrl },
      reviewedRows: () => permitRows(now),
    });
  },
};
