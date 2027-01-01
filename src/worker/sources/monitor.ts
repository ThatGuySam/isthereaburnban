import { countiesInState } from "../counties";
import type { Env } from "../env";
import { pipelineNotice } from "../notification-message";
import { enqueueOpsNotice } from "../notification-outbox";
import { readPublication } from "../snapshot-store";
import { listservReviews } from "./ct/listserv";
import { classifyFailure } from "./failure";
import { blockedHost, isHeld } from "./lib/blocked-hosts";
import { sha256 } from "./lib/hash";
import { cachedLocalClock, HOUR_MS, isDue, pollingSlots } from "./schedule";
import { headDropDeadline, readHeads, type SourceHead } from "./state";
import { reminderKeys, reviewInventory, reviewPacket } from "./review-inventory";
import { reviewCovers } from "./statutory-fallback";
import { isActive, type Source } from "./types";

const expectedCount = (source: Source) => isActive(source)
  ? source.expectedFips?.length ?? (source.mode === "full" ? countiesInState(source.state).length : source.reportingFips?.length ?? null)
  : null;
const DAY_MS = 24 * HOUR_MS;
const LAST_NOTICE = "@monitor";

type Issue = { id: string; openedAt: number; detail: string };
type Receipt = { open: Issue[]; digest?: { day: number; hash: string } };

/** Countdown to the public reporting cutoff for a failing source (shared/evidence.ts). */
function publicReporting(source: Source, head: SourceHead | undefined, now: number) {
  const drops = head?.error ? headDropDeadline(source, head) : Infinity;
  if (drops === Infinity) return { dropsAt: null, dropped: false };
  return { dropsAt: Number.isFinite(drops) ? new Date(drops).toISOString() : null, dropped: now >= drops };
}

export async function pipelineStatus(env: Env, sources: readonly Source[], now = Date.now()) {
  const [heads, published, pending, dead, issues] = await Promise.all([
    readHeads(env.DB), readPublication(env.DB),
    env.DB.prepare(`SELECT min(slot) AS oldest FROM (SELECT slot FROM source_jobs UNION ALL SELECT slot FROM snapshot_run)`).first<number>("oldest"),
    env.DB.prepare(`SELECT message_id AS id, received_at AS receivedAt, body ->> 'kind' AS kind,
      body ->> 'slot' AS slot, body ->> 'id' AS subject FROM source_dead_letters
      WHERE replayed_at IS NULL ORDER BY received_at, message_id LIMIT 50`).all(),
    env.DB.prepare("SELECT id, opened_at AS openedAt, detail FROM source_issues WHERE id <> ? ORDER BY opened_at, id")
      .bind(LAST_NOTICE).all<Issue>(),
  ]);
  const roster = new Map(published?.catalog.sources.map((source) => [source.id, source.counties]));
  const clock = cachedLocalClock();
  return {
    reviews: reviewInventory(sources, heads, now).map(({ review, ...entry }) => ({ ...entry, ...review })),
    oldestPendingSlot: pending,
    deadLetters: dead.results,
    issues: issues.results,
    sources: sources.map((source) => {
      const head = heads.get(source.id);
      const { next: nextDue } = isActive(source) ? pollingSlots(source, now, clock) : { next: null };
      return {
        id: source.id, state: source.state, mode: source.mode, lastAttempt: head?.checked ?? null,
        lastSuccess: head?.lastGood ?? null, nextDue, consecutiveFailures: failures(head),
        routes: head?.routes, structureChangedAt: head?.structureChangedAt,
        mapped: head?.mappedCount ?? (head?.error ? null : roster.get(source.id) ?? null),
        expected: expectedCount(source), publishedMapped: roster.get(source.id) ?? null,
        error: head?.error ?? (!isActive(source) ? source.error : null),
        ...publicReporting(source, head, now),
        ...(heldSource(source, head) && head && { held: {
          ...blockedHost(source.sourceUrl)!, backupUntil: servingReviewedBackup(head, now) ? head.ruleReview!.reviewBy : null,
        } }),
      };
    }),
  };
}

/** The last poll served rows from a reviewed backup that is inside its review window and unchanged. */
export const servingReviewedBackup = (head: SourceHead, now: number) => !!head.ruleReview && !head.ruleChanged &&
  reviewCovers(head.ruleReview, now) && !!head.routes?.some(({ status }) => status === "reviewed");
/** Whole days left before a failing source leaves public reporting, for the digest and dashboard. */
export const dropCountdown = (drops: number, now: number) => `${Math.max(1, Math.ceil((drops - now) / DAY_MS))}d`;
/** At-risk reviews get a full packet; reviews whose primaries are healthy collapse into one line. */
function reviewDigest(due: ReturnType<typeof reviewInventory>) {
  const idle = due.filter(({ atRisk }) => !atRisk);
  const shown = idle.slice(0, 15).map(({ id, dueAt }) => `${id} (${dueAt.slice(0, 10)})`).join(", ");
  return {
    count: due.length, next: due[0]!.dueAt.slice(0, 10),
    packets: due.filter(({ atRisk }) => atRisk).map(reviewPacket),
    ...(idle.length && { idle: `${idle.length} reviewed backup${idle.length === 1 ? "" : "s"} with a healthy primary ${
      idle.length === 1 ? "is" : "are"} due for review: ${shown}${idle.length > 15 ? `, and ${idle.length - 15} more` : ""}. The dashboard lists each review packet.` }),
  };
}
const failures = (head: SourceHead | undefined) => head?.consecutiveFailures ?? (head?.error ? 1 : 0);
const failureClass = (source: Source, head?: SourceHead) =>
  head?.failure ?? (head?.ruleChanged ? "rule-changed" : classifyFailure(head?.error, source));

/** Its publisher refuses us and is on the blocked list, so no check is made until the line is removed. */
const heldSource = (source: Source, head?: SourceHead) => !!head?.error && isHeld(source.sourceUrl, failureClass(source, head));

export async function runSourceMonitor(env: Env, sources: readonly Source[], now: number, slot = Math.floor(now / HOUR_MS) * HOUR_MS) {
  const { DB: db } = env;
  const watched = sources.filter((source) => isActive(source) && source.mode === "full").map(({ id }) => id);
  // A source's grace period starts when the monitor first sees it, so a newly deployed source is not overdue before its first slots.
  await db.prepare(`INSERT OR IGNORE INTO source_first_seen (source_id, first_seen) SELECT value, ? FROM json_each(?)`)
    .bind(now, JSON.stringify(watched)).run();
  const [firstSeen, heads, published, previous] = await Promise.all([
    db.prepare("SELECT source_id AS id, first_seen AS at FROM source_first_seen WHERE source_id IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(watched)).all<{ id: string; at: number }>()
      .then(({ results }) => new Map(results.map(({ id, at }) => [id, at]))),
    readHeads(db),
    readPublication(db),
    db.prepare(`SELECT i.id, i.opened_at AS openedAt, i.detail, EXISTS (
      SELECT 1 FROM notification_runs r WHERE r.id = 'pipeline-' || i.id || '-' || i.opened_at
    ) AS legacy FROM source_issues i ORDER BY i.opened_at, i.id`).all<Issue & { legacy: number }>().then(({ results }) => results),
  ]);
  const previousById = new Map(previous.map((issue) => [issue.id, issue]));
  const saved = previousById.get(LAST_NOTICE);
  const receipt: Receipt = saved ? JSON.parse(saved.detail) : { open: previous.filter(({ legacy }) => legacy) };
  const issues = new Map<string, Issue>();
  const alertDetails = new Map<string, string>();
  const addIssue = (id: string, detail: string, alert?: string) => {
    const existing = issues.get(id);
    issues.set(id, { id, openedAt: previousById.get(id)?.openedAt ?? now, detail: existing ? `${existing.detail} ${detail}` : detail });
    if (alert) alertDetails.set(id, [alertDetails.get(id), alert].filter(Boolean).join(" "));
  };
  // Operator-only signals. A template change is not a failed source or a public alert.
  for (const source of sources) {
    if (!isActive(source)) continue;
    const head = heads.get(source.id);
    if (source.recoveryCheck && head) {
      if (head.pendingReview) {
        const { key, detail } = head.pendingReview;
        addIssue(`orders/${source.id}/${key}`, detail, detail);
      }
      const primary = head.routes?.[0];
      if (!head.error && primary?.status === "unavailable" && head.routes?.some(route => route.status === "ok")) {
        addIssue(`failover/${source.id}`, `${source.id} is using an alternate while ${primary.id} is unavailable.`);
      }
      if (head.error && (head.failure === "rule-changed" || failures(head) >= 2)) {
        addIssue(`review/${source.id}`, `${source.id} needs review: ${head.error}`);
      }
    }
    for (const route of head?.routes?.slice(1) ?? []) {
      if (route.status === "unavailable" || route.status === "changed") {
        addIssue(`backup/${source.id}/${route.id}`, `${source.id} backup ${route.id} is ${route.status}.`);
      }
    }
    const changed = head?.structureChangedAt;
    if (changed && now - Date.parse(changed) < 2 * DAY_MS) {
      addIssue(`structure/${source.id}`, `${source.id} parsed a different layout or field set at ${changed}. Compare the publisher and fixture.`);
    }
  }
  // Listserv mail the CT parser could not finish (sources/ct/listserv.ts) stays open until its review key expires.
  for (const { id, detail } of await listservReviews(env.KV).catch(() => [])) addIssue(id, detail, detail);
  for (const source of published?.catalog.sources ?? []) {
    for (const peer of source.conflictsWith ?? []) {
      if (source.id < peer) addIssue(`conflict/${source.id}/${peer}`, `${source.id} and ${peer} reported opposing county decisions. Verify issuer and effective dates.`);
    }
  }
  const stalled: number[] = [];
  const alertableStalls: number[] = [];
  const clock = cachedLocalClock();
  const roster = new Map(published?.catalog.sources.map((source) => [source.id, source.counties]));
  for (const source of sources) {
    if (!isActive(source) || source.mode !== "full") continue;
    const head = heads.get(source.id);
    const failure = failureClass(source, head);
    const muted = failure === "blocked" || failure === "rule-changed";
    const { overdue } = pollingSlots(source, now, clock);
    const pastDue = overdue[1] !== undefined && (
      head?.lastGood ? Date.parse(head.lastGood) < overdue[1]
        : failures(head) >= 2 || (firstSeen.get(source.id) ?? now) <= overdue[1]
    );
    if (pastDue) {
      const ran = (head?.slot ?? -1) >= overdue[1];
      if (!ran && isDue(source, overdue[1], head, clock)) {
        stalled.push(overdue[1]);
        if (!muted) alertableStalls.push(overdue[1]);
      } else if (ran || head?.error) {
        const detail = `${source.id} failed two scheduled checks: ${failure}: ${head?.error ?? "No successful check recorded"}`;
        addIssue(`overdue/${source.id}`, detail, muted ? undefined : detail);
      }
    }
    const expected = expectedCount(source) ?? 0;
    const mapped = Math.min(head?.mappedCount ?? Infinity, roster.get(source.id) ?? Infinity);
    if (head?.lastGood && mapped < expected) {
      const detail = `${source.state} roster coverage dropped. ${source.id} mapped ${mapped} of ${expected} expected counties.`;
      addIssue(`roster/${source.state}`, detail, muted ? undefined : detail);
    }
  }
  const stallDetail = (slots: number[]) => `Queue did not run ${slots.length} source jobs (oldest slot ${new Date(Math.min(...slots)).toISOString()}); check dead letters.`;
  if (stalled.length) addIssue("stalled", stallDetail(stalled), alertableStalls.length ? stallDetail(alertableStalls) : undefined);
  const update = db.prepare(`INSERT INTO source_issues (id, opened_at, detail) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET detail = excluded.detail WHERE source_issues.detail <> excluded.detail`);
  const writes = [
    db.prepare("DELETE FROM source_issues WHERE id <> ? AND id NOT IN (SELECT value FROM json_each(?))")
      .bind(LAST_NOTICE, JSON.stringify([...issues.keys()])),
    ...[...issues.values()].map(({ id, openedAt, detail }) => update.bind(id, openedAt, detail)),
  ];
  const known = new Map(receipt.open.map((issue) => [issue.id, issue]));
  const opened: string[] = [];
  const open: Issue[] = [];
  for (const issue of issues.values()) {
    const prior = known.get(issue.id);
    const detail = alertDetails.get(issue.id);
    if (detail) {
      if (prior?.openedAt !== issue.openedAt) opened.push(detail);
      open.push({ ...issue, detail });
    } else if (prior?.openedAt === issue.openedAt) open.push(prior);
  }
  const resolved = receipt.open.filter((issue) => issues.get(issue.id)?.openedAt !== issue.openedAt).map(({ detail }) => detail);
  const day = Math.floor(now / DAY_MS);
  let digest;
  let lastDigest = receipt.digest;
  if (!lastDigest || day > lastDigest.day) {
    const overdue: [entry: string, drops: number][] = [];
    // A failed primary whose reviewed backup served the last poll keeps its own line, not the failing list.
    const onBackup: string[] = [];
    // Sources past the public reporting cutoff collapse into one list instead of repeating as live problems.
    const dropped: string[] = [];
    // Sources we chose not to check appear only here. Dates, not countdowns, so the list repeats only when it changes.
    const blocked: string[] = [];
    for (const source of sources) {
      if (!isActive(source)) continue;
      const head = heads.get(source.id);
      if (!head?.error) continue;
      const drops = headDropDeadline(source, head);
      if (heldSource(source, head)) {
        blocked.push(`${source.id}: ${servingReviewedBackup(head, now) ? `reviewed backup until ${head.ruleReview!.reviewBy.slice(0, 10)}`
          : now >= drops ? "no backup, not shown publicly" : `no backup, leaves the site ${new Date(drops).toISOString().slice(0, 10)}`}`);
        continue;
      }
      if (now >= drops) {
        dropped.push(source.id);
        continue;
      }
      if (source.mode === "full" || now - Date.parse(head.failedSince ?? head.checked) <= 7 * DAY_MS) continue;
      const entry = `${source.id} (${failureClass(source, head)})`;
      if (servingReviewedBackup(head, now)) onBackup.push(`${entry}; review expires ${head.ruleReview!.reviewBy.slice(0, 10)}`);
      else overdue.push([entry, drops]);
    }
    overdue.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    onBackup.sort();
    dropped.sort();
    blocked.sort();
    // Every reviewed backup within 60 days of its due date, failing or not.
    const due = reviewInventory(sources, heads, now).filter(({ reminder }) => reminder !== null);
    const reviews = reminderKeys(due);
    if (overdue.length || onBackup.length || dropped.length || blocked.length || reviews.length || lastDigest) {
      // Hash the stable list, not the countdown, so an unchanged digest is not resent each day.
      // Review reminders hash their crossed threshold, so a new threshold sends and an unchanged one does not.
      const failing = overdue.map(([entry]) => entry);
      const hash = await sha256(JSON.stringify(onBackup.length || dropped.length || blocked.length || reviews.length
        ? { overdue: failing, ...(onBackup.length ? { onBackup } : {}), ...(dropped.length ? { dropped } : {}),
          ...(blocked.length ? { blocked } : {}), ...(reviews.length ? { reviews } : {}) } : failing));
      if (hash !== lastDigest?.hash) {
        digest = { count: overdue.length, sources: overdue.map(([entry, drops]) =>
          Number.isFinite(drops) ? `${entry} — drops in ${dropCountdown(drops, now)}` : entry),
          ...(onBackup.length ? { onBackup } : {}), ...(dropped.length ? { dropped } : {}),
          ...(blocked.length ? { blocked } : {}),
          ...(due.length ? { reviews: reviewDigest(due) } : {}) };
        lastDigest = { day, hash };
      }
    }
  }
  const runId = `pipeline-${slot}`;
  if ((!opened.length && !digest) ||
      (!env.OPS_ALERT_EMAIL && !await db.prepare("SELECT 1 FROM push_subscriptions WHERE is_canary = 1 LIMIT 1").first()) ||
      await db.prepare("SELECT 1 FROM notification_runs WHERE id = ?").bind(runId).first()) {
    await db.batch(writes);
    return false;
  }
  // Keep resolved issues available across quiet hours. Advance the receipt with the outbox claim.
  writes.push(db.prepare(`INSERT INTO source_issues (id, opened_at, detail)
    SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM notification_runs WHERE id = ?)
    ON CONFLICT(id) DO UPDATE SET opened_at = excluded.opened_at, detail = excluded.detail`)
    .bind(LAST_NOTICE, now, JSON.stringify({ open, digest: lastDigest } satisfies Receipt), runId));
  await enqueueOpsNotice(env, runId, pipelineNotice({ opened, resolved, digest }), now, writes);
  return true;
}
