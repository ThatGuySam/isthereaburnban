import type { CountyStatus } from "../../../shared/types";
import { countiesInState, matchKey } from "../../counties";
import { CALENDAR_RULES, calendarStatusRows } from "../lib/calendar";
import { US_ZONES } from "../lib/dates";
import { extractHtml, type HtmlParts } from "../lib/html";
import { getText } from "../lib/http";
import { monitorPdf } from "../lib/pdf";
import { RuleChangedError, statutoryFailover } from "../statutory-fallback";
import type { ActiveSource } from "../types";
import { tennesseeZone } from "./zones";

const RULE = CALENDAR_RULES.TN;
const PINNED_RULE = "https://publications.tnsosfiles.com/rules/0080/0080-07/0080-07-05.20140729.pdf";
// UT's copy corroborates the statute, but cannot confirm a State Forester season change.
const STATUTE = "https://www.mtas.tennessee.edu/system/files/mrln/mknowledge/reference/TCA%2039%2014%20306%20Forestry%20Burn%20Permits.pdf";
const STATUTE_HASH = "157866afa12131c07c3e0f52a70116eee8083654bcda996971667bfba126c2a5";
const RULE_REVIEWED = "2026-11-24T12:28:47.000Z";
const META = {
  id: "tn-seasonal-burn-permits", state: RULE.state, scope: RULE.scope, stack: "Adobe AEM HTML / statute and calendar",
  sourceName: "Tennessee Division of Forestry (T.C.A. § 39-14-306)",
  sourceUrl: RULE.officialUrl, officialUrl: RULE.officialUrl,
};

// The state's local permit directory refers these counties to local authorities.
const LOCAL_PROGRAMS = new Set(["davidson", "knox", "shelby"]);
const COUNTIES = countiesInState(RULE.state).filter(({ name }) => !LOCAL_PROGRAMS.has(matchKey(name)));
const ZONES = [US_ZONES.Central, US_ZONES.Eastern].map((zone) => ({
  rule: { ...RULE, zone }, counties: COUNTIES.filter((county) => tennesseeZone(county) === zone),
}));

function seasonRows(now: Date, officialUrl = META.officialUrl) {
  return ZONES.flatMap(({ rule, counties }) => calendarStatusRows({ ...rule, officialUrl }, counties, {
    ...META, sourceUrl: officialUrl,
  }, now, { includeTomorrow: true }));
}

// TDF's own burn permit system. tn.gov refuses Cloudflare Worker egress (HTTP 403 or 525 since
// Nov 29), but this host answers. Its public app config marks permits voluntary from May 16
// through October 14, which is the statutory October 15 through May 15 season.
const PERMIT_SYSTEM = "https://tn.firesponse.com/burn-permit/public-restrictions/";
const PERMIT_CONFIG = /\bCONFIG:\{countyCode:"TN",name:"Tennessee Division of Forestry",[\s\S]{0,8000}?\bvoluntaryPeriod:\{start:\{month:(\d{1,2}),day:(\d{1,2})\},end:\{month:(\d{1,2}),day:(\d{1,2})\}\}/;
type VoluntaryPeriod = { start: [number, number]; end: [number, number] };
type SeasonEvidence = { kind: "guidance"; html: string } | { kind: "permit-system"; period: VoluntaryPeriod };

/** Read the voluntary (no permit) period from the permit app's bundled config. */
export function parsePermitSystemPeriod(script: string): VoluntaryPeriod | undefined {
  if (script.split("voluntaryPeriod:").length !== 2) return undefined;
  const match = PERMIT_CONFIG.exec(script);
  return match ? { start: [+match[1], +match[2]], end: [+match[3], +match[4]] } : undefined;
}

async function readPermitSystemPeriod(): Promise<VoluntaryPeriod> {
  const page = await getText(PERMIT_SYSTEM, { headers: { accept: "text/html" }, maxBytes: 64_000 });
  const scripts = [...page.matchAll(/<script\b[^>]*\bsrc="(\/burn-permit\/_nuxt\/[\w.-]+\.js)"/g)].map(([, path]) => path);
  // Nuxt lists the app chunk, which holds the config, after the runtime and vendor chunks.
  for (const path of scripts.reverse()) {
    let script: string;
    try {
      script = await getText(new URL(path, PERMIT_SYSTEM).href, { maxBytes: 1_500_000, attempts: 1 });
    } catch (error) {
      if (error instanceof Error && /exceeded \d+ bytes/.test(error.message)) continue;
      throw error;
    }
    const period = parsePermitSystemPeriod(script);
    if (period) return period;
  }
  throw new Error("Tennessee permit system: season config not found");
}

export function parseTennesseePermitSystemSeason({ start, end }: VoluntaryPeriod, now: Date): CountyStatus[] {
  if (start.join("/") !== "5/16" || end.join("/") !== "10/14") {
    throw new RuleChangedError("Tennessee permit system: the voluntary permit period changed");
  }
  return seasonRows(now);
}

export function parseTennesseePermitSeason({ blocks }: HtmlParts, now: Date): CountyStatus[] {
  const hasHeading = blocks.some(({ tag, text }) => tag === "h1" && /^Get a burn permit$/i.test(text));
  const hasRule = blocks.some(({ tag, text }) => tag === "p" &&
    /^From October 15 through May 15, a burn permit from the Tennessee Division of Forestry \(TDF\) is required for debris pile fires and prescribed fires\.$/i.test(text));
  if (!hasHeading || !hasRule) throw new RuleChangedError("Tennessee Forestry: the seasonal permit guidance changed or is missing");

  return seasonRows(now);
}

export const tnSeasonalBurnPermits: ActiveSource = {
  ...META, recurring: true, mode: "positive-only", coverage: "restrictions", keepRowLinks: true,
  cadence: { kind: "daily", zone: US_ZONES.Eastern, hours: [0] },
  review: {
    reviewedAt: RULE_REVIEWED, file: "tn/seasonal.ts", copy: { id: "tn-mtas-statute-pdf", required: false },
    pinned: `${RULE.label}: T.C.A. § 39-14-306 (UT MTAS copy SHA-256 ${STATUTE_HASH.slice(0, 16)}…) and the pinned TDF rule 0080-07-05`,
    urls: [META.sourceUrl, STATUTE, PINNED_RULE],
    ...(RULE.seasons && { seasons: RULE.seasons, zone: RULE.zone }),
  },
  async fetch({ now, monitorRoutes }) {
    return statutoryFailover({
      now, monitorRoutes, reviewedAt: RULE_REVIEWED,
      primary: {
        id: "tn-forestry-html",
        fetch: async (): Promise<SeasonEvidence> =>
          ({ kind: "guidance", html: await getText(META.sourceUrl, { headers: { accept: "text/html" }, maxBytes: 256_000 }) }),
        alternates: [{
          id: "tn-forestry-permit-system",
          fetch: async (): Promise<SeasonEvidence> => ({ kind: "permit-system", period: await readPermitSystemPeriod() }),
        }],
        parse: async (evidence) => evidence.kind === "guidance"
          ? parseTennesseePermitSeason(await extractHtml(evidence.html), now)
          : parseTennesseePermitSystemSeason(evidence.period, now),
      },
      // A matching UT copy is cited; a differing copy rejects; an unreachable copy falls to the pinned rule.
      secondary: {
        id: "tn-mtas-statute-pdf", identity: STATUTE,
        changedMessage: "Tennessee: reviewed statutory PDF changed",
        async verify(signal) {
          const copy = await monitorPdf(STATUTE, undefined, signal);
          if (copy.notModified) return "unverified";
          return copy.document.sha256 === STATUTE_HASH ? "match" : "differs";
        },
      },
      tertiary: { id: "tn-pinned-rule", identity: PINNED_RULE },
      reviewedRows: (reference) => seasonRows(now, reference),
    });
  },
};
