import { countiesInState } from "../../counties";
import { calendarStatusRows, type CalendarRule } from "../lib/calendar";
import { US_ZONES } from "../lib/dates";
import { decodeFeed } from "../lib/feeds";
import { sha256 } from "../lib/hash";
import { extractHtml, numberedRuleSection } from "../lib/html";
import { fetchSource } from "../lib/http";
import { monitorPdf } from "../lib/pdf";
import { RuleChangedError, statutoryFailover } from "../statutory-fallback";
import type { ActiveSource } from "../types";

const STATE_COPY = "https://www.env.nm.gov/air-quality/wp-content/uploads/sites/2/2019/10/20_2_60nmac_123103.pdf";
const STATE_DIGEST = "3a241b02c7c6f3d7b71819602550e7bddcb0513ecc39556ebbf0506a12b2ca04";
const STATE_REVIEWED = "2026-11-24T13:56:17.000Z";
const COUNTIES = countiesInState("NM");
const BASE_RULE = {
  state: "NM", zone: US_ZONES.Mountain, status: "restricted", scope: "part",
} as const;

const STATE_RULE = {
  ...BASE_RULE,
  officialUrl: "https://www.env.nm.gov/air-quality/burn-smoke-summaries/",
  scopeNote: "Vegetation burning under state air-quality rules outside Bernalillo County and tribal lands",
  label: "State limits on burning vegetation",
  note: "Notify the local fire authority before burning vegetation. State limits cover burn size, setbacks, daylight hours and attendance. Larger burns and some exceptions fall under the smoke management rule. Household trash burning is prohibited. Check local and land-manager fire orders separately.",
} satisfies CalendarRule;

const BERNALILLO_RULE = {
  ...BASE_RULE,
  officialUrl: "https://www.cabq.gov/airquality/air-quality-permits/open-burn-program",
  scopeNote: "Open burning within Albuquerque–Bernalillo County Air Quality Control Board jurisdiction",
  label: "Albuquerque–Bernalillo open-burning limits",
  note: "Open burning requires authorization or a listed exception. Conditional activities have their own limits and may still need fire department approval. Check the daily air-quality update and applicable fire restrictions. Tribal lands outside the local board’s jurisdiction have separate rules.",
} satisfies CalendarRule;

const RULES = {
  state: {
    id: "nm-nmed-open-burning",
    sourceUrl: "https://www.srca.nm.gov/parts/title20/20.002.0060.html",
    sourceName: "New Mexico Environment Department (20.2.60 NMAC)",
    sections: ["20.2.60.2", "20.2.60.109", "20.2.60.110", "20.2.60.111"],
    reviewed: "4f75edec5fdfde92749ca7e612a16e6a67509486b0293bad01862deb8c6e2d2d",
    rule: STATE_RULE,
    counties: COUNTIES.filter(({ fips }) => fips !== "35001"),
    hour: 0,
  },
  bernalillo: {
    id: "nm-bernalillo-open-burning",
    sourceUrl: "https://www.srca.nm.gov/parts/title20/20.011.0021.html",
    sourceName: "Albuquerque–Bernalillo County Air Quality Control Board (20.11.21 NMAC)",
    sections: ["20.11.21.2", "20.11.21.12", "20.11.21.13", "20.11.21.14"],
    reviewed: "af728e939065404115d814520ce06eadeebaf5d1f8c36431ba2c9e4e97ca4d3c",
    rule: BERNALILLO_RULE,
    counties: COUNTIES.filter(({ fips }) => fips === "35001"),
    hour: 1,
  },
};

export async function parseNmOpenBurning(bytes: ArrayBuffer, jurisdiction: keyof typeof RULES, now: Date) {
  const publisher = RULES[jurisdiction];
  const parts = await extractHtml(decodeFeed(bytes, "windows-1252"));
  const sections = publisher.sections.map((section) => numberedRuleSection(parts, section));
  if (sections.some((section) => !section.length) || await sha256(sections.flat().join("\n")) !== publisher.reviewed) {
    throw new RuleChangedError(`${publisher.sourceName}: reviewed open-burning rule changed or is missing`);
  }
  return calendarStatusRows(publisher.rule, publisher.counties, publisher, now, { includeTomorrow: true });
}

function ruleSource(jurisdiction: keyof typeof RULES): ActiveSource {
  const { id, rule, hour, sourceUrl, sourceName } = RULES[jurisdiction];
  return {
    id, sourceUrl, sourceName, state: rule.state, scope: rule.scope, officialUrl: rule.officialUrl,
    stack: "Administrative code / legacy HTML and calendar", mode: "positive-only", coverage: "restrictions",
    recurring: true,
    cadence: { kind: "daily", zone: rule.zone, hours: [hour] },
    async fetch({ now, monitorRoutes }) {
      const fetchCode = async () => {
        const reply = await fetchSource(sourceUrl, {
          headers: { accept: "text/html" }, maxBytes: 200_000, maxResponseAgeMs: 48 * 3_600_000,
        });
        if (reply.notModified) throw new Error(`${sourceName}: unexpected 304`);
        return reply.response.arrayBuffer();
      };
      // The state PDF has no authority over Bernalillo's separate code, so Bernalillo has no failover.
      if (jurisdiction !== "state") return { rows: await parseNmOpenBurning(await fetchCode(), jurisdiction, now) };
      const state = RULES.state;
      return statutoryFailover({
        now, monitorRoutes, reviewedAt: STATE_REVIEWED,
        primary: { id: "nm-srca-html", fetch: fetchCode, parse: (bytes) => parseNmOpenBurning(bytes, "state", now) },
        // Required live copy: no tertiary, so an unavailable or unmatched PDF ends the poll.
        secondary: {
          id: "nm-nmed-pdf", identity: state.rule.officialUrl,
          changedMessage: "NMED: reviewed open-burning PDF changed",
          async verify(signal) {
            const copy = await monitorPdf(STATE_COPY, undefined, signal);
            if (copy.notModified) return "unverified";
            return copy.document.sha256 === STATE_DIGEST ? "match" : "differs";
          },
        },
        reviewedRows: () => calendarStatusRows(state.rule, state.counties, state, now, { includeTomorrow: true }),
      });
    },
  };
}

export const nmOpenBurning = ruleSource("state");
export const nmBernalilloOpenBurning = ruleSource("bernalillo");
