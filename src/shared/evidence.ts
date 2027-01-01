import type { EvidenceTiming, FireWeatherAlert, RuleReview, SourceHealth } from "./types";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export const DEFAULT_STALE_MS = 48 * HOUR_MS;

/**
 * Hard cutoff for public reporting. A source's countdown starts at its last
 * successful check. Inside its freshness window (`staleMs`) its reports are
 * current. After that they show as unconfirmed. Once the cutoff passes without
 * a successful check, the source is dropped: none of its reports, last known
 * status or health appears on any public surface, and it counts toward no
 * totals. A reviewed statutory fallback keeps serving until its own review
 * deadline. The next successful check restores the source.
 */
export const DEFAULT_DROP_MS = 14 * DAY_MS;
/**
 * How long a dated human review of a standing rule stays valid while an independent copy is
 * verified live on each poll. `statutory-fallback.ts` serves a reviewed rule for this long and
 * `review-inventory.ts` counts its reminders down to the same instant.
 */
export const REVIEW_INTERVAL_MS = 180 * DAY_MS;
/**
 * Shorter cap when the rule is served from the pinned review alone, with no live-verified copy
 * (for example a blocked publisher and no unblocked mirror). Nothing confirms the rule between reviews.
 */
export const PINNED_REVIEW_INTERVAL_MS = 90 * DAY_MS;
/** Same limit as a reviewed statutory fallback. No cutoff may run longer. */
export const MAX_DROP_MS = REVIEW_INTERVAL_MS;

/** Instant a review made at `reviewedAt` stops covering its rule: 180 days with a live-verified copy, 90 days from the pinned review alone. */
export const reviewExpiry = (reviewedAt: string, verifiedCopy: boolean) =>
  new Date(Date.parse(reviewedAt) + (verifiedCopy ? REVIEW_INTERVAL_MS : PINNED_REVIEW_INTERVAL_MS)).toISOString();

export type DropPolicy = { staleMs?: number; dropAfterMs?: number; ruleReview?: RuleReview };

/** Time allowed after the last successful check. Never shorter than the freshness window or longer than the review limit. */
export function dropWindow({ staleMs, dropAfterMs }: Pick<DropPolicy, "staleMs" | "dropAfterMs">): number {
  return Math.min(MAX_DROP_MS, Math.max(dropAfterMs ?? DEFAULT_DROP_MS, staleMs ?? DEFAULT_STALE_MS));
}

/** Instant a source (or one of its reports) leaves public reporting. -Infinity when it never succeeded. */
export function dropDeadline(checked: string | null | undefined, policy: DropPolicy): number {
  const live = checkDeadline(checked, dropWindow(policy));
  const review = policy.ruleReview ? Date.parse(policy.ruleReview.reviewBy) : NaN;
  return Number.isFinite(review) ? Math.max(live, review) : live;
}

/** A report whose source has gone too long without a successful check. */
export function reportDropped(report: Pick<EvidenceTiming, "checked" | "staleMs" | "dropAfterMs" | "ruleReview">, now: number): boolean {
  return now >= dropDeadline(report.checked, report);
}

type HealthTiming = Pick<SourceHealth, "ok" | "mode" | "lastSuccessfulAt" | "failedSince" | "staleMs" | "dropAfterMs" | "ruleReview">;

/**
 * Instant a failing source leaves public reporting, or Infinity while it is healthy, a manual
 * reference or still awaiting its first check. A source that never succeeded counts from its first failure.
 */
export function sourceDropDeadline(source: HealthTiming): number {
  if (source.ok || source.mode === "manual") return Infinity;
  const anchor = source.lastSuccessfulAt ?? source.failedSince;
  return anchor || source.ruleReview ? dropDeadline(anchor, source) : Infinity;
}

export function sourceDropped(source: HealthTiming, now: number): boolean {
  return now >= sourceDropDeadline(source);
}

/** Source health that may appear publicly: dropped sources are omitted from lists, counts and outage notes. */
export function reportingSources<T extends HealthTiming>(sources: readonly T[], now: number): T[] {
  return sources.filter((source) => !sourceDropped(source, now));
}

/** Source health for county, state and national reports. City-only rules have no part in those. */
export function countySources<T extends Pick<SourceHealth, "product">>(sources: readonly T[]): T[] {
  return sources.filter((source) => source.product !== "city-rule");
}

export function checkDeadline(checked: string | null | undefined, staleMs = DEFAULT_STALE_MS): number {
  const time = checked ? Date.parse(checked) : NaN;
  return Number.isFinite(time) ? time + staleMs : -Infinity;
}

export function evidenceDeadline({ checked, staleMs, validUntil, ruleReview, openToday, sourceCheckFailed }: EvidenceTiming): number {
  // "Open today" lasts only while the latest check succeeds: the publisher may have closed since. A closure keeps its own dates.
  if (openToday && sourceCheckFailed) return -Infinity;
  const freshness = ruleReview ? Date.parse(ruleReview.reviewBy) : checkDeadline(checked, staleMs);
  return Math.min(freshness, validUntil ? Date.parse(validUntil) : Infinity);
}

export function evidenceInEffect(report: EvidenceTiming, now: number): boolean {
  return (!report.validFrom || Date.parse(report.validFrom) <= now) && now < evidenceDeadline(report);
}

/** A report that reached its own end before its publisher was read again. Nobody knows yet whether the rule goes on. */
export function endedUnread({ validUntil }: Pick<EvidenceTiming, "validUntil">, lastRead: string | null | undefined, now: number): boolean {
  const end = Date.parse(validUntil ?? "");
  return end <= now && !(Date.parse(lastRead ?? "") >= end);
}

export function nextEvidenceBoundary(report: EvidenceTiming, now: number): number {
  const end = evidenceDeadline(report);
  const start = report.validFrom ? Date.parse(report.validFrom) : -Infinity;
  if (!(end > now) || start >= end) return Infinity;
  return start > now ? start : end;
}

export function fireWeatherDeadline({ ends, expires }: Pick<FireWeatherAlert, "ends" | "expires">): number {
  if (!ends && !expires) return -Infinity;
  return Math.min(ends ? Date.parse(ends) : Infinity, expires ? Date.parse(expires) : Infinity);
}
