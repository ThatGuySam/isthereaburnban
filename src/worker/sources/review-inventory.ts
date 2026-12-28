import { reviewExpiry } from "../../shared/evidence";
import { atLocalTime, shiftDay } from "./lib/dates";
import type { SourceHead } from "./state";
import { isActive, type ReviewDeclaration, type Source, type StandingReview } from "./types";

/**
 * Inventory of every dated human review behind a reviewed fallback, with reminders before it
 * expires. A review lets a source keep publishing its standing rule while the publisher is
 * unreachable, and silently stops covering it 180 days after `reviewedAt`. Renewal is always a
 * human decision: nothing here advances `reviewedAt`.
 */

const DAY_MS = 86_400_000;
/** Days before the due date at which the digest reminds, in the order they are crossed. */
export const REVIEW_REMINDER_DAYS = [60, 30, 14, 7] as const;
export type ReviewReminder = (typeof REVIEW_REMINDER_DAYS)[number] | "overdue";
const REPO = "https://github.com/ThatGuySam/isthereaburnban/blob/v2-cloudflare/src/worker/sources/";

export type ReviewEntry = {
  id: string;
  reviewedAt: string;
  /**
   * Instant the review stops covering the rule: 180 days while an independent copy verifies live,
   * 90 days when only the pinned review can serve (`shared/evidence.ts`).
   */
  reviewBy: string;
  /** A live copy verified on the last poll (or is required), so the longer cap applies. */
  verifiedCopy: boolean;
  /** The earlier of `reviewBy` and the start of the next season that opens before it and runs past it. */
  dueAt: string;
  /** Set when a season start moved `dueAt` ahead of `reviewBy`. */
  seasonStart?: string;
  /** Whole days until `dueAt`. Zero or less once it has passed. */
  daysLeft: number;
  /** The tightest reminder threshold crossed, or null while more than 60 days remain. */
  reminder: ReviewReminder | null;
  /** The last poll served the reviewed rule instead of the publisher. */
  serving: boolean;
  /** Latest primary error, when the source is failing. */
  primaryError: string | null;
  /** A failing or backup-served source loses coverage at expiry; a healthy one only loses its safety net. */
  atRisk: boolean;
  /** False when the review was only seen in a poll result, not declared on the source. */
  declared: boolean;
  review: ReviewDeclaration;
};

/**
 * Start of the next season that begins after `now` and before expiry and is still running at expiry,
 * so the rule is renewed before that season opens. A season already under way leaves the expiry as the due date.
 */
export function seasonStartBeforeExpiry(review: ReviewDeclaration, reviewBy: number, now: number): number | null {
  const { seasons, zone } = review;
  if (!seasons?.length || !zone) return null;
  const reviewed = Math.max(Date.parse(review.reviewedAt), now);
  let earliest = Infinity;
  for (let year = new Date(reviewed).getUTCFullYear(); year <= new Date(reviewBy).getUTCFullYear(); year++) {
    for (const [start, end] of seasons) {
      const begins = Date.parse(atLocalTime(`${year}-${start}`, 0, zone) ?? "");
      const endYear = year + Number(end < start);
      const after = end === "02-29" ? `${endYear}-03-01` : shiftDay(`${endYear}-${end}`, 1);
      const ends = Date.parse(atLocalTime(after, 0, zone) ?? "");
      if (begins > reviewed && begins < reviewBy && ends > reviewBy) earliest = Math.min(earliest, begins);
    }
  }
  return Number.isFinite(earliest) ? earliest : null;
}

export function reviewReminder(daysLeft: number): ReviewReminder | null {
  if (daysLeft <= 0) return "overdue";
  return [...REVIEW_REMINDER_DAYS].reverse().find((days) => daysLeft <= days) ?? null;
}

function entry(id: string, review: ReviewDeclaration, head: SourceHead | undefined, declared: boolean, now: number): ReviewEntry {
  const serving = !!head?.routes?.some(({ status }) => status === "reviewed");
  const { copy } = review;
  // An optional copy counts only once a poll has verified it; until then the pinned-review cap applies.
  const verifiedCopy = !!copy && (copy.required || !!head?.routes?.some(({ id, status }) => id === copy.id && (status === "ok" || status === "reviewed")));
  let expiry = Date.parse(reviewExpiry(review.reviewedAt, verifiedCopy));
  // The served fallback records the cap its path earned; never report a later expiry than that.
  if (serving && head?.ruleReview?.reviewedAt === review.reviewedAt) {
    expiry = declared ? Math.min(expiry, Date.parse(head.ruleReview.reviewBy)) : Date.parse(head.ruleReview.reviewBy);
  }
  const reviewBy = new Date(expiry).toISOString();
  const season = seasonStartBeforeExpiry(review, expiry, now);
  const due = season ?? expiry;
  const daysLeft = Math.ceil((due - now) / DAY_MS);
  const primaryError = head?.error ?? null;
  return {
    id, reviewedAt: review.reviewedAt, reviewBy, verifiedCopy, dueAt: new Date(due).toISOString(),
    ...(season !== null && { seasonStart: new Date(season).toISOString() }),
    daysLeft, reminder: reviewReminder(daysLeft), serving, primaryError, atRisk: serving || !!primaryError, declared, review,
  };
}

/**
 * Every reviewed-evidence deadline, whether or not the source is failing. Declared reviews come
 * from the sources; a review seen only in a poll result is listed too so none can expire unseen.
 */
export function reviewInventory(sources: readonly Source[], heads: Map<string, SourceHead>, now: number, standing: readonly StandingReview[] = []): ReviewEntry[] {
  // Nothing backs up a standing review, so the rule goes when it expires.
  const entries = standing.map(({ id, review }): ReviewEntry => ({ ...entry(id, review, undefined, true, now), serving: true, atRisk: true }));
  for (const source of sources) {
    if (!isActive(source)) continue;
    const head = heads.get(source.id);
    if (source.review) entries.push(entry(source.id, source.review, head, true, now));
    else if (head?.ruleReview && !head.ruleChanged) {
      entries.push(entry(source.id, {
        reviewedAt: head.ruleReview.reviewedAt, file: "",
        pinned: "Not declared on the source. Find the reviewedAt passed to statutoryFailover in its adapter.",
        urls: [...new Set([source.sourceUrl, source.officialUrl])],
      }, head, false, now));
    }
  }
  return entries.sort((a, b) => a.dueAt < b.dueAt ? -1 : a.dueAt > b.dueAt ? 1 : a.id < b.id ? -1 : 1);
}

/** Stable reminder keys for the digest repeat check: they change only when a threshold is crossed or a source becomes at risk. */
export const reminderKeys = (entries: readonly ReviewEntry[]) =>
  entries.filter(({ reminder }) => reminder !== null).map(({ id, reminder, atRisk }) => `${id}@${reminder}${atRisk ? "!" : ""}`);

const day = (iso: string) => iso.slice(0, 10);

/** Everything needed to re-review one source quickly. Plain text, one fact per line. */
export function reviewPacket(entry: ReviewEntry): string {
  const { id, review, reminder, daysLeft, seasonStart, reviewBy, dueAt, serving, primaryError, verifiedCopy } = entry;
  const when = reminder === "overdue" ? "overdue" : reminder === null ? `${daysLeft}d left` : `${reminder}-day reminder, ${daysLeft}d left`;
  const due = seasonStart
    ? `due ${day(dueAt)}, before its season starts (the review itself expires ${day(reviewBy)})`
    : `expires ${day(reviewBy)}`;
  const cap = verifiedCopy ? `180-day cap while ${review.copy!.id} verifies${review.copy!.required ? " (required on every poll)" : ""}`
    : review.copy ? `90-day cap until ${review.copy.id} verifies again` : "90-day cap: pinned review only, no live copy";
  const status = serving ? `Serving the reviewed backup now. Primary error: ${primaryError ?? "none recorded"}`
    : primaryError ? `Primary failing: ${primaryError}`
    : "Primary healthy; the reviewed backup is the safety net.";
  const record = review.file ? `${REPO}${review.file}` : "adapter not declared";
  return [
    `${id}: review ${due} (${when}; ${cap})`,
    status,
    `Pinned on ${day(review.reviewedAt)}: ${review.pinned}`,
    `Official: ${review.urls.join(" · ")}`,
    `Review record: ${record}${review.fixture ? ` · Fixture: ${REPO}${review.fixture}` : ""}`,
    `Renew by hand: re-read the official pages, confirm the rule still stands, then move reviewedAt${
      review.file === "lib/local-reviews.json" ? " (and the fingerprint if the rule or scope changed)" : ""}. Nothing renews automatically.`,
  ].join("\n");
}
