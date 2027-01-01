import { discrepancies } from "./discrepancies";
import type { CityRule, CountyReport, CountyStatus, EndedRule, EvidenceTiming, FireWeatherReport, RuleReview, Snapshot, SnapshotData, SourceHealth, StoredCountyStatus } from "../../shared/types";
import { activeStatus, countyDecision, inDoubt, isScopedBan, storeCountyReports, withoutLostRule } from "../county-decision";
import { checkDeadline, endedUnread, evidenceInEffect, reportDropped } from "../../shared/evidence";
import { isReviewed } from "../city-reach";
export { STALE_MS } from "../county-decision";
import { orderTracker } from "./alert-orders";
import type { Transition } from "../notification-message";
import type { ActiveSource, Source } from "./types";

export type SourceInput = {
  source: Pick<Source, "id" | "state" | "mode" | "product"> & Partial<Pick<ActiveSource, "scope" | "officialUrl" | "recurring" | "staleMs" | "dropAfterMs" | "localRuleFips">>;
  rows: (Omit<CountyStatus, "checked"> & Partial<Pick<CountyStatus, "checked">>)[];
  fireWeather?: FireWeatherReport[];
  lastGood?: string;
  checked: string;
  staleMs?: number;
  error?: string;
  failedSince?: string;
  ruleReview?: RuleReview;
  ruleChanged?: true;
  version?: string;
};

/** Counties whose reviewed local rule nobody can vouch for: its last check failed and no dated review covers it. */
export function lostRuleCounties(source: SourceInput["source"], { error, ruleReview, ruleChanged }: Pick<SourceInput, "error" | "ruleReview" | "ruleChanged">,
  now: Date): readonly string[] {
  if (!error || (ruleReview && !ruleChanged && now.getTime() < Date.parse(ruleReview.reviewBy))) return [];
  return source.localRuleFips?.(now) ?? [];
}

/** Merge independently scoped reports before comparing any county status with its previous value. */
export function mergeSources(prev: SnapshotData | null, inputs: SourceInput[], now: Date) {
  const at = now.toISOString();
  const clock = now.getTime();
  const counties: SnapshotData["counties"] = {};
  const changed = { ...prev?.changed };
  const previousTime = Date.parse(prev?.generated ?? "");
  const previousClock = Number.isFinite(previousTime) ? previousTime : clock;
  const sources: SourceHealth[] = [];
  const sourceVersions: Record<string, string> = {};
  const groups = new Map<string, CountyStatus | CountyStatus[]>();
  const ended = new Set<string>();
  const endedRules: EndedRule[] = [];
  const lost = new Set<string>();
  const fireWeather: NonNullable<Snapshot["fireWeather"]> = {};
  const cityRules = new Map<string, CityRule>();
  let weatherChecked: string | undefined;
  const transitions: Transition[] = [];
  const recurring = new Set(inputs.filter((i) => i.source.recurring).map((i) => i.source.id));

  const full = new Set(inputs.filter((i) => i.source.mode === "full").map((i) => i.source.id));
  const tracker = orderTracker(prev, recurring, full, now);

  for (const { source, rows, fireWeather: reports, checked, lastGood, staleMs = source.staleMs, error,
    failedSince, ruleReview, ruleChanged, version } of inputs) {
    if (version) sourceVersions[source.id] = version;
    const mapped = new Set<string>();
    const bans = new Set<string>();
    const successful = lastGood ?? (error ? null : checked);
    const attempted = source.mode !== "manual" && error !== "Awaiting first source refresh";
    const outage = error && attempted ? failedSince ?? checked : undefined;
    if (outage) for (const fips of lostRuleCounties(source, { error, ruleReview, ruleChanged }, now)) lost.add(fips);
    const { dropAfterMs } = source;
    const health = { checked, lastAttemptedAt: attempted ? checked : null,
      lastSuccessfulAt: successful, ok: !error, error, failedSince: outage, staleMs, ruleReview, ruleChanged,
      ...(dropAfterMs !== undefined ? { dropAfterMs } : {}) };
    const timing: Partial<Pick<EvidenceTiming, "staleMs" | "dropAfterMs" | "ruleReview" | "sourceCheckFailed" | "sourceFailedSince" | "lastAttemptedAt">> = {};
    if (staleMs !== undefined) timing.staleMs = staleMs;
    if (dropAfterMs !== undefined) timing.dropAfterMs = dropAfterMs;
    if (ruleReview) timing.ruleReview = ruleReview;
    if (outage) Object.assign(timing, { sourceCheckFailed: true, sourceFailedSince: outage, lastAttemptedAt: checked });
    const overrideTiming = staleMs !== undefined || dropAfterMs !== undefined || ruleReview || outage;
    if (source.product === "fire-weather") {
      weatherChecked = successful ?? undefined;
      for (const { fips, alerts, orders } of reports ?? []) {
        if (!successful || clock >= checkDeadline(successful, staleMs) || !alerts?.length) continue;
        fireWeather[fips] = { alerts, orders: orders?.map((entry) => ({ ...entry, checked: successful, ...timing })) };
        mapped.add(fips);
      }
      sources.push({ id: source.id, state: source.state, mode: source.mode, product: source.product,
        officialUrl: source.officialUrl, ...health, counties: mapped.size, bans: 0 });
      continue;
    }
    if (source.product === "city-rule") {
      // Kept apart from the county groups, so no county, state or national figure can see it.
      // A rule whose text changed on either route is withheld until a person reads it again.
      for (const { fips, state: _state, county: _county, firstSeenAt: _first, statusChangedAt: _change, ...value } of ruleChanged ? [] : rows) {
        const rule: CountyReport = { ...value, checked: ruleReview ? successful : lastGood ?? checked, sourceId: source.id, ...timing };
        if (reportDropped(rule, clock)) continue;
        const key = JSON.stringify(rule);
        const entry = cityRules.get(key);
        if (entry) entry.counties.push(fips);
        else cityRules.set(key, { counties: [fips], rule });
        mapped.add(fips);
      }
      sources.push({ id: source.id, state: source.state, mode: source.mode, product: source.product, scope: source.scope,
        officialUrl: source.officialUrl, ...health, counties: mapped.size, bans: 0 });
      continue;
    }
    /** Reviewed reports that ended before the publisher was read again. A season's own calendar can say the rule is over. */
    const overdue = new Map<string, EndedRule>();
    for (const value of rows) {
      if (value.validUntil && Date.parse(value.validUntil) <= clock) {
        ended.add(value.fips);
        const scope = value.scopeNote ?? "";
        if (activeStatus(value.status) && isReviewed(source.id, scope) && endedUnread(value, successful, clock) &&
          (!source.localRuleFips || source.localRuleFips(now).includes(value.fips))) {
          const key = `${value.fips}|${scope}`;
          const until = overdue.get(key)?.until;
          if (!until || Date.parse(until) < Date.parse(value.validUntil)) overdue.set(key, { sourceId: source.id, fips: value.fips, scopeNote: scope, until: value.validUntil });
        }
        continue;
      }
      const row: CountyStatus = { ...value,
        checked: ruleReview ? successful : lastGood ?? value.checked ?? successful,
        scope: value.scope ?? source.scope, sourceId: source.id };
      if (overrideTiming) Object.assign(row, timing);
      // Past the public reporting cutoff: stop carrying the report (shared/evidence.ts).
      if (reportDropped(row, clock)) {
        ended.add(value.fips);
        continue;
      }
      mapped.add(row.fips);
      if (row.status === "ban" && row.scope !== "part" && evidenceInEffect(row, clock)) bans.add(row.fips);
      const group = groups.get(row.fips);
      if (Array.isArray(group)) group.push(row);
      else groups.set(row.fips, group ? [group, row] : row);
    }
    for (const rule of overdue.values()) {
      const replaced = rows.some((row) => row.fips === rule.fips && (row.scopeNote ?? "") === rule.scopeNote &&
        !(row.validFrom && Date.parse(row.validFrom) > clock) && !(row.validUntil && Date.parse(row.validUntil) <= clock));
      if (!replaced) endedRules.push(rule);
    }
    sources.push({ id: source.id, state: source.state, mode: source.mode, scope: source.scope,
      officialUrl: source.officialUrl, ...health, counties: mapped.size, bans: bans.size });
  }

  // Compare before county precedence collapses reports. This never changes an answer.
  const peers = discrepancies([...groups.values()].flat(), now);
  for (const health of sources) {
    const conflicts = peers.get(health.id);
    if (conflicts) health.conflictsWith = conflicts;
  }

  // A verified standing rule can run until local midnight after a warning ends.
  // An earlier disappearance (such as cancellation) drops the derived order.
  if (sources.some((source) => source.product === "fire-weather" && source.ok)) {
    for (const [fips, report] of Object.entries(prev?.fireWeather ?? {})) {
      for (const prior of report.orders ?? []) {
        if (!prior.retainAfter || prior.retainAfter > at || !prior.validUntil || prior.validUntil <= at) continue;
        const weather = fireWeather[fips] ??= { alerts: [] };
        const orders = weather.orders ??= [];
        if (!orders.some((entry) => entry.sourceId === prior.sourceId && entry.validFrom === prior.validFrom &&
          entry.validUntil === prior.validUntil)) orders.push({ ...prior, carried: true });
      }
    }
  }

  for (const [fips, group] of groups) {
    const { row, answer }: { row: StoredCountyStatus; answer: CountyStatus } = storeCountyReports(group, clock);
    if (lost.has(fips)) row.localRuleLost = true;
    else delete row.localRuleLost;
    const decision = withoutLostRule(answer, inDoubt(row, clock));
    const previous = prev?.counties[fips];
    row.firstSeenAt = previous?.firstSeenAt ?? at;
    row.statusChangedAt = previous?.statusChangedAt ?? null;
    const before = previous && countyDecision(previous, previousClock);
    const isRecurring = recurring.has(decision.sourceId ?? "");
    const newScopedBan = before && before.status !== "ban" && isScopedBan(decision) &&
      (!isScopedBan(before) || before.sourceId !== decision.sourceId || before.scopeNote !== decision.scopeNote ||
        before.officialUrl !== decision.officialUrl || before.since !== decision.since);
    const newBan = (decision.status === "ban" || newScopedBan) && !isRecurring;
    const statusChanged = before && before.status !== decision.status;
    if (statusChanged) row.statusChangedAt = at;
    if (!before) {
      changed[fips] = at;
    } else if ((statusChanged || newScopedBan) && !newBan && (isRecurring || recurring.has(before.sourceId ?? ""))) {
      // A scheduled calendar window opened or closed: not news, no alert, no lastmod churn.
    } else if (statusChanged || newScopedBan) {
      changed[fips] = at;
    }
    const events = tracker.observe(group, decision, before);
    if (events.length) {
      transitions.push(...events);
      changed[fips] = at;
    }
    counties[fips] = row;
  }
  tracker.markAbsent(inputs);
  for (const fips of ended) if (!counties[fips] && prev?.counties[fips]) changed[fips] = at;

  const snapshot: Snapshot = { version: 1, generated: at, counties, sources, changed, sourceVersions, verifiedOrders: tracker.ledger,
    ...(cityRules.size ? { cityRules: [...cityRules.values()] } : {}),
    ...(endedRules.length ? { endedRules } : {}),
    ...(Object.keys(fireWeather).length ? { fireWeather, weatherChecked } : {}) };
  return { snapshot, transitions };
}
