// The burn ban counts and county list on a state page, from the same decisions as /api/v1/bans?state=.
import { sourceDropDeadline } from "../shared/evidence";
import { escapeHtml, stateTimeZone } from "../shared/render";
import type { CountyStatus, SourceHealth } from "../shared/types";
import { countiesInState, countyPath } from "./counties";

export type StateBans = { counties: CountyStatus[]; sources: SourceHealth[]; unknownCount?: number };

// A short list is worth showing outright. A long one stays one tap away, and every row is also tagged below.
const OPEN_LIMIT = 8;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Dec 26, 2026, 10:07 AM CST" on the state's main clock. */
function checkTime(time: number, state: string): string {
  const text = new Date(time).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", timeZone: stateTimeZone(state), timeZoneName: "short" }).replace(/\s/g, " ");
  return `<time datetime="${new Date(time).toISOString()}">${escapeHtml(text)}</time>`;
}

const times = (dates: (string | null | undefined)[]) => dates.map((date) => Date.parse(date ?? "")).filter(Number.isFinite);

/** Last check of each source's published reports, by source ID. A newer poll that isn't published yet doesn't count. */
export type SourceChecks = Record<string, string>;

/**
 * Sources are checked at different times, so this names the oldest check rather than the newest.
 * Failed sources get their own line: their reports can still count until they go stale.
 */
function checkedHtml(state: string, bans: StateBans, failed: SourceHealth[], checks: SourceChecks): string {
  const failedIds = new Set(failed.map(({ id }) => id));
  const ok = bans.sources.filter((source) => source.mode !== "manual" && source.ok);
  const working = times([
    ...ok.map(({ id }) => checks[id]),
    // Covers a listed report whose source is outside the state's own list, such as a national feed.
    ...bans.counties.filter((row) => !failedIds.has(row.sourceId ?? "")).map((row) => row.checked),
  ]);
  const lines: string[] = [];
  if (working.length) {
    const oldest = Math.min(...working);
    const together = Math.max(...working) - oldest < 60_000;
    const label = failed.length
      ? together ? "Working sources last checked" : "Oldest check among working sources"
      : together ? "Last checked" : "Oldest source check";
    lines.push(`${label}: ${checkTime(oldest, state)}.`);
  }
  const lastGood = times(failed.map(({ id }) => checks[id]));
  if (lastGood.length) {
    lines.push(`${failed.length === 1 ? "Reports from the failed source were last checked" : "Oldest check of reports from failed sources"}: ${checkTime(Math.min(...lastGood), state)}.`);
  }
  const never = failed.filter((source) => !source.lastSuccessfulAt && !checks[source.id]).length;
  if (never) lines.push(`${plural(never, "failed source has", "failed sources have")} no successful check on record.`);
  // Without this, an "oldest" time would seem to cover a source it leaves out.
  const untimed = [...ok, ...failed].filter((source) => source.lastSuccessfulAt && !checks[source.id]).length;
  if (untimed) lines.push(`${plural(untimed, "source has", "sources have")} no confirmed check time.`);
  return lines.join(" ");
}

export function banTag(row: CountyStatus): string {
  const text = row.status === "ban" ? "Burn ban" : row.scopedBan ? "Local burn ban" : "Restricted";
  return `<span class="tag tag--${row.status === "ban" ? "ban" : "restricted"}" title="${escapeHtml(row.label)}">${text}</span>`;
}

/** Null when nothing published has ever been read, which says nothing about whether there are bans. */
export function renderStateBans(state: string, bans: StateBans, checks: SourceChecks): string | null {
  const { counties, sources, unknownCount } = bans;
  const known = countiesInState(state).length - (unknownCount ?? 0);
  if (!counties.length && !known && !sources.some((source) => source.mode !== "manual" && checks[source.id])) return null;
  const banned = counties.filter((row) => row.status === "ban");
  const restricted = counties.filter((row) => row.status === "restricted");
  const failed = sources.filter((source) => source.mode !== "manual" && source.lastAttemptedAt && !source.ok);
  const totals = [
    banned.length && `${plural(banned.length, "county", "counties")} with a reported ban`,
    restricted.length && `${plural(restricted.length, "county", "counties")} with reported restrictions`,
  ].filter(Boolean);
  const sentence = [
    totals.length ? `${totals.join(" · ")}.` : "No active reports in our sources.",
    unknownCount && `${plural(unknownCount, "county", "counties")} unconfirmed.`,
    failed.length && `${plural(failed.length, "source check", "source checks")} failed.`,
  ].filter(Boolean).join(" ");
  const checked = checkedHtml(state, bans, failed, checks);
  const note = checked && `<p class="muted">${checked}</p>`;
  const rows = [...banned, ...restricted];
  if (!rows.length) return `<p><strong>${sentence}</strong></p>${note}`;
  const items = rows.map((row) =>
    `<li><a class="row" href="${escapeHtml(countyPath(row.fips))}"><span class="row-name">${escapeHtml(row.county)}</span>${banTag(row)}</a></li>`);
  return `<details class="banned"${rows.length <= OPEN_LIMIT ? " open" : ""}><summary><strong>${sentence}</strong><span class="banned-hint">Show them</span></summary><ul class="rows rows--places rows--cols" role="list">${items.join("")}</ul></details>${note}`;
}

/** The counts also change when a failing source leaves public reporting. */
export function stateBansBoundary(bans: StateBans, boundary: number, now: number): number {
  return bans.sources.map(sourceDropDeadline).filter((deadline) => deadline > now)
    .reduce((next, deadline) => Math.min(next, deadline), boundary);
}
