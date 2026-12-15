import { reviewExpiry } from "../../shared/evidence";
import { shortDate } from "../../shared/render";
import type { RouteHealth, CountyStatus, RuleReview } from "../../shared/types";
import { HttpError, isSourceUnavailable } from "./lib/http";

export class RuleChangedError extends Error {}

export function reviewCovers({ reviewedAt, reviewBy }: RuleReview, now: number) {
  return Date.parse(reviewedAt) <= now && now < Date.parse(reviewBy);
}

/** `verifiedCopy`: an independent copy matched its reviewed digest on this poll (180 days); otherwise the pinned review alone (90 days). */
export function reviewedRuleFallback(rows: CountyStatus[], reviewedAt: string, now: Date, reason: unknown, verifiedCopy: boolean) {
  const reviewBy = reviewExpiry(reviewedAt, verifiedCopy);
  if (!reviewCovers({ reviewedAt, reviewBy }, now.getTime())) {
    throw new Error("Pinned statutory rule is outside its review window", { cause: reason });
  }
  const note = `Current guidance could not be verified. The statutory rule was last reviewed on ${shortDate(reviewedAt)}.`;
  return {
    rows: rows.map((row) => ({ ...row, note: [row.note, note].filter(Boolean).join(" ") })),
    fallback: { reviewedAt, reviewBy, reason: reason instanceof Error ? reason.message : String(reason) },
  };
}

/** The live official source. Only `fetch` failures that are source unavailability fail over. */
export type LivePath<T> = {
  id: string;
  fetch: () => Promise<T>;
  /** Runs outside the failover boundary: a parse error or changed rule never fails over. */
  parse: (data: T) => Promise<CountyStatus[]> | CountyStatus[];
  /**
   * Other live pages from the same publisher, tried in order only when `fetch` is unavailable
   * (for example an agency site that refuses Cloudflare Worker egress). Their data goes through
   * the same `parse`, so a changed rule on an alternate still throws. An alternate that cannot be
   * read just moves on, and the primary's failure stays visible in route health.
   */
  alternates?: { id: string; fetch: () => Promise<T> }[];
};

/** Result of checking an independent copy against its reviewed digest. */
export type CopyVerdict = "match" | "differs" | "unverified";

/**
 * A reviewed copy fetched live and compared to its pinned digest. `match` serves the reviewed rule
 * with `identity` as the reference, `differs` rejects, and `unverified` (or unavailability) moves to
 * the tertiary path. With no tertiary, an unavailable copy rethrows its error.
 */
export type VerifiedCopyPath = {
  id: string;
  identity: string;
  verify: (signal?: AbortSignal) => Promise<CopyVerdict>;
  changedMessage: string;
};

/** The pinned review with no live check. Valid only inside its review window. */
export type PinnedReviewPath = { id: string; identity: string };

export type StatutoryFailover<T> = {
  now: Date;
  /** Scheduled polls also check backup availability when the primary succeeds. */
  monitorRoutes?: (routes: RouteHealth[]) => void;
  /** When the pinned rule was last read. Expiry is 180 days later through a verified copy, 90 days from the pinned review alone. */
  reviewedAt: string;
  primary: LivePath<T>;
  secondary?: VerifiedCopyPath;
  tertiary?: PinnedReviewPath;
  /** Rows for the reviewed rule, citing the identity of the path that served them. */
  reviewedRows: (identity: string) => CountyStatus[] | Promise<CountyStatus[]>;
};

export type FailoverResult = ReturnType<typeof reviewedRuleFallback> | { rows: CountyStatus[]; fallback?: undefined };

/**
 * Tries the primary, then the secondary, then the tertiary path, in order. Only source
 * unavailability moves to the next path. A changed rule or changed copy always throws, and every
 * reviewed result must fall inside the review window.
 */
export async function statutoryFailover<T>(plan: StatutoryFailover<T>): Promise<FailoverResult & { routes: RouteHealth[] }> {
  const { now, reviewedAt, primary, secondary, tertiary, reviewedRows } = plan;
  if (!secondary && !tertiary) throw new Error(`${primary.id}: statutory failover needs a secondary or tertiary path`);
  const routes: RouteHealth[] = [];

  plan.monitorRoutes?.(routes);
  let live: { kind: "fetched"; data: T } | { kind: "unavailable"; reason: unknown };
  try {
    live = { kind: "fetched", data: await primary.fetch() };
  } catch (error) {
    if (!isSourceUnavailable(error)) {
      if (error instanceof HttpError && (error.status === 404 || error.status === 410)) {
        routes.push({ id: primary.id, status: "invalid" });
        throw new RuleChangedError(error.message, { cause: error });
      }
      routes.push({ id: primary.id, status: error instanceof RuleChangedError ? "changed" : "unavailable" });
      throw error;
    }
    live = { kind: "unavailable", reason: error };
  }
  let served = primary.id;
  if (live.kind === "unavailable" && primary.alternates?.length) {
    routes.push({ id: primary.id, status: "unavailable" });
    for (const alternate of primary.alternates) {
      try {
        live = { kind: "fetched", data: await alternate.fetch() };
        served = alternate.id;
        break;
      } catch (error) {
        routes.push({ id: alternate.id, status: isSourceUnavailable(error) ? "unavailable" : "invalid" });
      }
    }
  }
  if (live.kind === "fetched") {
    try {
      const rows = await primary.parse(live.data);
      routes.push({ id: served, status: "ok" });
      if (plan.monitorRoutes && secondary) {
        // A failed probe must never discard a verified primary result.
        let verdict: CopyVerdict;
        try { verdict = await secondary.verify(AbortSignal.timeout(4000)); }
        catch (error) { verdict = error instanceof RuleChangedError ? "differs" : "unverified"; }
        routes.push({ id: secondary.id, status: verdict === "match" ? "ok" : verdict === "differs" ? "changed" : "unavailable" });
      }
      return { rows, routes };
    } catch (error) {
      routes.push({ id: served, status: error instanceof RuleChangedError ? "changed" : "invalid" });
      // A later outage must not reinstate a rule after an unreadable live edition.
      if (error instanceof RuleChangedError) throw error;
      throw new RuleChangedError(error instanceof Error ? error.message : String(error), { cause: error });
    }
  }
  if (!primary.alternates?.length) routes.push({ id: primary.id, status: "unavailable" });
  const { reason } = live;

  if (secondary) {
    let verdict: CopyVerdict;
    try {
      verdict = await secondary.verify();
    } catch (error) {
      if (!isSourceUnavailable(error) || !tertiary) {
        routes.push({ id: secondary.id, status: error instanceof RuleChangedError ? "changed" : "unavailable" });
        throw error;
      }
      verdict = "unverified";
    }
    if (verdict === "differs") {
      routes.push({ id: secondary.id, status: "changed" });
      throw new RuleChangedError(secondary.changedMessage);
    }
    if (verdict === "match") {
      const result = reviewedRuleFallback(await reviewedRows(secondary.identity), reviewedAt, now, reason, true);
      routes.push({ id: secondary.id, status: "reviewed" });
      return { ...result, routes };
    }
    routes.push({ id: secondary.id, status: "unavailable" });
    if (!tertiary) throw new Error(secondary.id + ": required copy could not be verified", { cause: reason });
  }

  if (!tertiary) throw new Error(`${primary.id}: no path left after an unavailable primary`, { cause: reason });
  const result = reviewedRuleFallback(await reviewedRows(tertiary.identity), reviewedAt, now, reason, false);
  routes.push({ id: tertiary.id, status: "reviewed" });
  return { ...result, routes };
}
