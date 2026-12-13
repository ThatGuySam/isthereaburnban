import { evidenceInEffect } from "../../shared/evidence";
import type { CountyStatus } from "../../shared/types";

type Explicit = CountyStatus & { sourceId: string; status: "ban" | "none" };

/**
 * A report can be compared only when it is a fresh, explicit, general answer for a whole jurisdiction.
 * Unknowns, restrictions and advisories, activity-specific standing rules, partial-county orders,
 * statutory fallbacks, failed checks and evidence outside its validity window make no comparable claim.
 */
function comparable(row: CountyStatus, now: number): row is Explicit {
  return Boolean(row.sourceId) && (row.status === "ban" || row.status === "none") &&
    row.scope !== "part" && !row.standing && !row.scopedBan &&
    !row.sourceCheckFailed && !row.ruleReview && evidenceInEffect(row, now);
}

/** A dated rescission answers the order it names. A ban dated after it is a newer order, not a contradiction. */
function supersedes(ban: Explicit, clear: Explicit): boolean {
  if (!clear.documentId || !clear.validFrom || !ban.since) return false;
  return Date.parse(ban.since) > Date.parse(clear.validFrom);
}

/**
 * Source ID -> peer source IDs that currently give the opposite explicit answer (ban against none)
 * for the same county at the same jurisdiction scope. Read-only: the published status is decided elsewhere.
 */
export function discrepancies(rows: CountyStatus[], now: Date): Map<string, string[]> {
  const clock = now.getTime();
  const groups = new Map<string, { ban: Explicit[]; none: Explicit[] }>();
  for (const row of rows) {
    if (!comparable(row, clock)) continue;
    const key = `${row.fips}|${row.scope ?? "county"}`;
    let group = groups.get(key);
    if (!group) groups.set(key, group = { ban: [], none: [] });
    group[row.status].push(row);
  }
  const peers = new Map<string, Set<string>>();
  const link = (from: string, to: string) => {
    const set = peers.get(from);
    if (set) set.add(to);
    else peers.set(from, new Set([to]));
  };
  for (const { ban, none } of groups.values()) {
    for (const order of ban) {
      for (const clear of none) {
        if (order.sourceId === clear.sourceId || supersedes(order, clear)) continue;
        link(order.sourceId, clear.sourceId);
        link(clear.sourceId, order.sourceId);
      }
    }
  }
  return new Map([...peers].sort(([a], [b]) => a < b ? -1 : 1).map(([id, set]) => [id, [...set].sort()]));
}
