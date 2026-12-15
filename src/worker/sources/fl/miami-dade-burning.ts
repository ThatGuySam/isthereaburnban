import { US_ZONES } from "../lib/dates";
import { extractHtml } from "../lib/html";
import { statutoryFailover } from "../statutory-fallback";
import { getText } from "../lib/http";
import type { ActiveSource, ReviewDeclaration } from "../types";

const URL = "https://www.miamidade.gov/global/permit.page?Mduid_permit=per1518193325458214";
const META = {
  id: "fl-miami-dade-residential-burning", state: "FL", scope: "county", stack: "Miami-Dade permits / HTML",
  sourceName: "Miami-Dade County Fire Rescue", sourceUrl: URL, officialUrl: URL,
} as const;

export async function parseMiamiDadeResidentialBurning(input: Response | string, now: Date) {
  const { blocks } = await extractHtml(input);
  const rule = blocks.filter(({ text }) => text ===
    "Residential property owners are prohibited from burning residential trash, garbage, construction debris, leaves, cuttings, yard trimmings, tree stumps, plastic, and pallets.");
  if (rule.length !== 1) throw new Error("Miami-Dade residential burning guidance changed");

  return residentialRestriction(now);
}

function residentialRestriction(now: Date) {
  return [{
    ...META, fips: "12086", county: "Miami-Dade County", standing: true as const, status: "restricted" as const,
    scopeNote: "Residential yard debris burning", label: "Residential yard debris burning prohibited",
    note: "The county prohibits residential burning of leaves, tree cuttings and yard trimmings. Check Fire Rescue's separate requirements for bonfires.",
    checked: now.toISOString(), since: null, expires: null, sourceUpdated: null,
  }];
}

// County permit guidance captured in docs/research/coverage/sources.json, reviewed Nov 24.
const REVIEW: ReviewDeclaration = {
  reviewedAt: "2026-11-24T00:00:00.000Z",
  pinned: "Residential yard debris burning prohibited: the exact sentence \"Residential property owners are prohibited from burning residential trash, …\" on the county permit page",
  urls: [URL], file: "fl/miami-dade-burning.ts",
};

export const flMiamiDadeResidentialBurning: ActiveSource = {
  ...META, mode: "positive-only", coverage: "restrictions", recurring: true, review: REVIEW,
  cadence: { kind: "daily", zone: US_ZONES.Eastern, hours: [9] },
  async fetch({ now, monitorRoutes }) {
    return statutoryFailover({
      now, monitorRoutes, reviewedAt: REVIEW.reviewedAt,
      primary: {
        id: "miami-dade-permit",
        fetch: () => getText(URL, { headers: { accept: "text/html" }, maxBytes: 250_000 }),
        parse: (html) => parseMiamiDadeResidentialBurning(html, now),
      },
      tertiary: { id: "reviewed-residential-prohibition", identity: URL },
      reviewedRows: () => residentialRestriction(now),
    });
  },
};
