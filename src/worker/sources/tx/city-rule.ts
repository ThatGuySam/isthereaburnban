import { reviewExpiry } from "../../../shared/evidence";
import type { CityReport } from "../../../shared/types";
import { reviewCovers } from "../statutory-fallback";
import type { StandingReview } from "../types";

const TAC = "https://texas-sos.appianportalsgov.com/rules-and-meetings?interface=VIEW_TAC_SUMMARY&recordId=";

/**
 * Texas's outdoor burning rule for household trash, shown on Texas city pages only.
 *
 * It is supporting information and never the answer. State law bars trash burning only where the local government
 * provides or authorizes pickup, and we haven't checked that for each city. It isn't a registered source, because a
 * source's rows would also reach county pages and the counties API.
 *
 * The rule's "outside the corporate limits" condition, §111.219(2), isn't used. For yard waste it applies only in
 * counties tied to a federal nonattainment area, §111.209(4)(A). Elsewhere §111.209(4)(B) leaves it to city ordinances.
 *
 * The official site builds its pages with scripts and refuses a plain request, so nothing rechecks the text between
 * reviews. The 90-day limit for a pinned review applies.
 */
export const TEXAS_TRASH_RULE = {
  sourceId: "tx-tceq-household-trash",
  sourceName: "Texas Commission on Environmental Quality, 30 TAC §111.209",
  officialUrl: "https://www.tceq.texas.gov/goto/rules/outdoor-burning",
  sourceUrl: `${TAC}201639`,
  reviewedAt: "2026-12-28T16:00:00.000Z",
  sentence: "Texas doesn't allow burning household trash where the city provides or authorizes home trash pickup",
  note: "Other fires have separate state rules, and a city can be stricter.",
  passages: [
    { section: "111.201", url: `${TAC}2863`,
      quote: "No person may cause, suffer, allow, or permit any outdoor burning within the State of Texas, except as provided by this subchapter or by orders or permits of the commission." },
    { section: "111.209", url: `${TAC}201639`,
      quote: "domestic waste burning at a property designed for and used exclusively as a private residence, housing not more than three families, when collection of domestic waste is not provided or authorized by the local governmental entity having jurisdiction, and when the waste is generated only from that property." },
  ],
  /** SHA-256 of the full text of the sections above in the fixture, joined by a line break. */
  fingerprint: "e08ae3f2b7ce357d3c2d9ea275c376584663567599f874dc5ada269060d60bbb",
  fixture: "tx/fixtures/tac-30-111-subchapter-b-2026-12-28.json",
};

/** The line for a Texas city, or nothing for other states and outside the review window. */
export function texasCityRule(state: string, now: number): CityReport["others"][number] | undefined {
  const { sourceId, sourceName, officialUrl, sourceUrl, reviewedAt, sentence, note } = TEXAS_TRASH_RULE;
  if (state !== "TX" || !reviewCovers({ reviewedAt, reviewBy: reviewExpiry(reviewedAt, false) }, now)) return undefined;
  return { kind: "state rule", status: "restricted", sentence, note, checked: reviewedAt, since: null, expires: null,
    sourceId, sourceName, sourceUrl, officialUrl };
}

/** Reviewed rules that no source polls. The monitor counts them down with the other reviews. */
export const STANDING_REVIEWS: readonly StandingReview[] = [{
  id: TEXAS_TRASH_RULE.sourceId,
  review: {
    reviewedAt: TEXAS_TRASH_RULE.reviewedAt,
    pinned: `30 TAC §§111.201 and 111.209, SHA-256 ${TEXAS_TRASH_RULE.fingerprint}`,
    urls: [TEXAS_TRASH_RULE.officialUrl, ...TEXAS_TRASH_RULE.passages.map(({ url }) => url),
      "https://www.tceq.texas.gov/downloads/publications/rg/outdoor-burning-in-texas-rg-49.pdf"],
    file: "tx/city-rule.ts",
    fixture: TEXAS_TRASH_RULE.fixture,
  },
}];
