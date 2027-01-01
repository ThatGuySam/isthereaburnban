import type { RouteHealth, CountyStatus, Coverage, FireWeatherReport, RuleReview, SourceHealth } from "../../shared/types";
import type { Validators } from "./lib/http";

export type Cadence =
  | { kind: "hourly" }
  | { kind: "daily"; zone: string; hours: readonly [number, ...number[]] };

type Metadata = {
  id: string;
  state: string;
  scope: NonNullable<CountyStatus["scope"]>;
  stack: string;
  officialUrl: string;
  sourceUrl: string;
  sourceName: string;
  keepRowLinks?: boolean;
  product?: SourceHealth["product"];
  /** Recurring statutory/calendar rule (e.g. daily burning hours). Its scheduled on/off flips never alert and never count as a status change. */
  recurring?: boolean;
};

export type SourceResult =
  | { rows: CountyStatus[]; pendingReview?: { key: string; detail: string }; routes?: RouteHealth[]; validators?: Validators; fallback?: RuleReview & { reason: string } }
  | { fireWeather: FireWeatherReport[]; validators?: Validators }
  | { notModified: true; validators: Validators };

export type ActiveSource = Metadata & {
  mode: Exclude<SourceHealth["mode"], "manual">;
  coverage: Exclude<Coverage, "directory">;
  cadence: Cadence;
  /** Co-schedule small publishers with the same cadence in one queue message. */
  pollGroup?: string;
  /** One early recovery check after a transient failure on a daily feed. */
  recoveryCheck?: true;
  /** Full sources cover the state roster unless the publisher defines a smaller one. */
  expectedFips?: readonly string[];
  /** County footprints of a positive-only check, even when no restrictions were published. */
  reportingFips?: readonly string[];
  /** Default 48 hours. Use a shorter window and row validity for daily permit decisions. */
  staleMs?: number;
  /** Public reporting cutoff after the last successful check. Default 14 days, capped at the 180-day review limit. */
  dropAfterMs?: number;
  /** Counties a reviewed local rule covers around `now`. While nobody can vouch for the rule, these counties can't read "no burn ban". */
  localRuleFips?(now: Date): readonly string[];
  /** Dated human review behind this source's reviewed fallback, inventoried for expiry reminders (`review-inventory.ts`). */
  review?: ReviewDeclaration;
  fetch(context: { now: Date; /** Worker KV, for a source's mailed second route. */ kv?: KVNamespace; monitorRoutes?: (routes: RouteHealth[]) => void; validators?: Validators; lastSuccessfulAt?: string }): Promise<SourceResult>;
};

/**
 * A dated review that lets a reviewed fallback serve while the publisher is unreachable. It expires
 * 180 days after `reviewedAt` through a live-verified copy, or 90 from the pinned review alone
 * (`shared/evidence.ts`). `scripts/renew-reviews.ts` renews local rules whose document
 * still matches. Otherwise a person re-reads the official pages, then moves `reviewedAt`.
 */
export type ReviewDeclaration = {
  /** Must equal the `reviewedAt` the source passes to `statutoryFailover`. */
  reviewedAt: string;
  /** What the review pinned: the rule and the digest, section or document it was checked against. */
  pinned: string;
  /** Official pages to re-read when renewing. */
  urls: readonly string[];
  /**
   * Route id of an independent copy verified live against its digest. A matching copy keeps the
   * review valid for 180 days; the pinned review alone gets 90 (`shared/evidence.ts`). `required`
   * when there is no pinned tertiary, so the source fails instead of serving an unverified review.
   */
  copy?: { id: string; required: boolean };
  /** Repository file (under src/worker/sources) that holds `reviewedAt`, and the captured fixture if one exists. */
  file: string;
  fixture?: string;
  /** Local MM-DD seasons the rule restricts. A season that begins before expiry moves the reminder to its start. */
  seasons?: readonly (readonly [start: string, end: string])[];
  zone?: string;
};

export type ManualSource = Metadata & {
  mode: "manual";
  cadence: null;
  error: string;
};

export type Source = ActiveSource | ManualSource;
export const isActive = (source: Source): source is ActiveSource => source.mode !== "manual";
