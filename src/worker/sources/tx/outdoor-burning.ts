import type { CountyStatus } from "../../../shared/types";
import { countiesInState } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedHtmlDigest } from "../lib/html";
import { getText } from "../lib/http";
import { monitorPdf } from "../lib/pdf";
import { RuleChangedError, statutoryFailover } from "../statutory-fallback";
import type { ActiveSource } from "../types";

// TCEQ's Outdoor Burning Rule, 30 TAC chapter 111, subchapter B. Read by city answers only (`product: "city-rule"`).
//
// Why this is supporting information and never the answer: the rule does not bar all home burning inside every city.
// - 111.201 bans outdoor burning statewide unless an exception applies.
// - 111.209(1) excepts household waste, including grass, leaves and branch trimmings, only at private homes of up to
//   three families where the local government neither provides nor authorizes pickup.
// - 111.209(4)(B) excepts brush and leaves in most counties, "subject to local ordinances that prohibit burning
//   inside the corporate limits of a city or town". 111.209(4)(A) covers only right-of-way,
//   land clearing and canal work in nonattainment counties and counties sharing a city with one.
// - 111.219(2), the "outside the corporate limits of a city or town" test, applies only "when specified" by an
//   exception. 111.207 (recreation, ceremony, cooking, warmth) and 111.209(1) and (4)(B) don't specify it.

/** TCEQ's guide RG-049 (Rev. 10/25). Its appendix A reprints the rule. */
export const TX_BURN_GUIDE = "https://www.tceq.texas.gov/downloads/publications/rg/outdoor-burning-in-texas-rg-49.pdf";
export const TX_BURN_GUIDE_DIGEST = "8c282280f0a11189b0d5e8298bcc2d5604240cdc9559009c4cc14c8aad4a9780";
const GUIDE_MAX_BYTES = 8_000_000;

/**
 * Cornell LII's copy of the codified sections, compared with RG-049 appendix A on the review date. The one difference
 * is in 111.209(5), designated burn sites outside cities, where the guide leaves out the 2020 volunteer firefighter change.
 */
const CODE_COPY = "https://www.law.cornell.edu/regulations/texas/30-Tex-Admin-Code-SS-";
const CODE_DIGESTS: Record<string, string> = {
  "111-201": "6726720593eff20a11e86b84d620b07d7cb53c36a59b539624fff29710918ce0",
  "111-207": "7063105e5daf61a6c8a34a668bdaa8aeb24c9ef8767187e8cdcfaf49ed8e3a0e",
  "111-209": "b8e54cb6c1bcc029bc3ad22d1edbfd39f7cadfccdd32abbe65117ecc3accb1eb",
  "111-219": "70d62a50ffe6e8dd72fe275c24fe85217c91637f9d4ff39f64eb6d955d95dafa",
};

const REVIEWED = "2026-12-27T08:30:00.000Z";

/** The exact words the rule sentence rests on, by section. */
export const TX_RULE_EVIDENCE: Record<string, string> = {
  "111-201": "No person may cause, suffer, allow, or permit any outdoor burning within the State of Texas, except as provided by this subchapter or by orders or permits of the commission.",
  "111-209": "domestic waste burning at a property designed for and used exclusively as a private residence, housing not more than three families, when collection of domestic waste is not provided or authorized by the local governmental entity having jurisdiction, and when the waste is generated only from that property.",
};

const ID = "tx-tceq-outdoor-burning";
const NAME = "Texas Commission on Environmental Quality (30 TAC chapter 111)";

export function txHouseholdTrashRows(sourceUrl = TX_BURN_GUIDE): CountyStatus[] {
  return countiesInState("TX").map(({ fips, name }) => ({
    fips, state: "TX", county: name, status: "restricted", scope: "part",
    scopeNote: "Outdoor burning of household trash where trash pickup is available",
    label: "Texas prohibits burning household trash outdoors where trash pickup is available, and city rules can be stricter",
    // 111.209(1) counts "grass, leaves, and branch trimmings" as domestic waste. Only (4)(B), in some counties, treats them
    // separately, so never tell readers that yard waste sits outside the trash rule.
    note: "This applies where the city collects household trash at the home or authorizes a service that does. Where neither happens, the rule's trash exception covers only waste from that property at private homes of up to three families. Leaves, grass and branch trimmings from a home count as household waste too. In many counties a separate part of the rule covers yard waste, but not in and around areas that miss federal air standards. City ordinances also apply. Campfires and cooking fires fall under another part. The state can approve exceptions in writing. Check with the city fire department.",
    since: null, expires: null, sourceUpdated: null, checked: null, standing: true,
    sourceId: ID, sourceName: NAME, sourceUrl, officialUrl: TX_BURN_GUIDE,
  }));
}

/** Rows only for the exact guide edition a person has read. */
export function parseTxBurnGuide(sha256: string): CountyStatus[] {
  if (sha256 !== TX_BURN_GUIDE_DIGEST) throw new RuleChangedError("TCEQ: reviewed outdoor burning guide changed");
  return txHouseholdTrashRows();
}

export async function verifyTxCode(signal = AbortSignal.timeout(8000)) {
  const results = await Promise.allSettled(Object.entries(CODE_DIGESTS).map(async ([section, digest]) => {
    const page = await getText(CODE_COPY + section, { headers: { accept: "text/html" }, signal, attempts: 1, maxBytes: 200_000 });
    return await reviewedHtmlDigest(page, ".statereg-text") === digest;
  }));
  // An outage on one page must not hide a known change on another.
  if (results.some((result) => result.status === "fulfilled" && !result.value)) return "differs" as const;
  for (const result of results) if (result.status === "rejected") throw result.reason;
  return "match" as const;
}

export const txOutdoorBurning: ActiveSource = {
  id: ID, state: "TX", product: "city-rule", scope: "part", mode: "positive-only", coverage: "restrictions", recurring: true,
  stack: "State rule / PDF guide and code text", sourceName: NAME, sourceUrl: TX_BURN_GUIDE, officialUrl: TX_BURN_GUIDE,
  cadence: { kind: "daily", zone: US_ZONES.Central, hours: [3] },
  review: {
    reviewedAt: REVIEWED, file: "tx/outdoor-burning.ts", fixture: "tx/fixtures/outdoor-burning-code-2026-12-27.json",
    copy: { id: "tx-tac-lii", required: true },
    pinned: `30 TAC 111.201, 111.207, 111.209 and 111.219: RG-049 PDF SHA-256 ${TX_BURN_GUIDE_DIGEST.slice(0, 16)}…; backup LII code text`,
    urls: [TX_BURN_GUIDE, ...Object.keys(CODE_DIGESTS).map((section) => CODE_COPY + section)],
  },
  fetch: ({ now, monitorRoutes }) => statutoryFailover({
    now, monitorRoutes, reviewedAt: REVIEWED,
    primary: {
      id: "tx-tceq-rg-049",
      async fetch() {
        const guide = await monitorPdf(TX_BURN_GUIDE, undefined, undefined, GUIDE_MAX_BYTES);
        if (guide.notModified) throw new Error("TCEQ: unexpected 304");
        return guide.document.sha256;
      },
      parse: parseTxBurnGuide,
    },
    // Required live copy: with no tertiary, the rule stops when neither text can be read.
    secondary: {
      id: "tx-tac-lii", identity: CODE_COPY + "111-209",
      changedMessage: "30 TAC chapter 111 outdoor burning text changed", verify: verifyTxCode,
    },
    reviewedRows: txHouseholdTrashRows,
  }),
};
