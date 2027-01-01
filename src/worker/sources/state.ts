import { observePoll } from "./structure";
import type { RouteHealth } from "../../shared/types";
import { withReportDates } from "../report-dates";
import { evidenceDeadline, sourceDropDeadline } from "../../shared/evidence";
import type { CountyStatus, EvidenceTiming, FireWeatherReport, RuleReview, SnapshotData, SourceFailure, StoredCountyStatus } from "../../shared/types";
import { COUNTY_BY_FIPS, countiesInState } from "../counties";
import type { Env } from "../env";
import { classifyFailure } from "./failure";
import { sha256 } from "./lib/hash";
import { BlockedError, HttpError, type Validators } from "./lib/http";
import { lostRuleCounties, type SourceInput } from "./merge";
import { SOURCES } from "./registry";
import { reviewCovers, RuleChangedError } from "./statutory-fallback";
import { isActive, type ActiveSource, type Source, type SourceResult } from "./types";

type Health = {
  pendingReview?: { key: string; detail: string };
  routes?: RouteHealth[];
  structure?: string;
  structureChangedAt?: string;
  checked: string;
  lastGood?: string;
  error?: string;
  failure?: SourceFailure;
  failedSince?: string;
  ruleReview?: RuleReview;
  ruleChanged?: true;
  /** Latest check that saw the change. Only a review made after it can serve again. */
  ruleChangedAt?: string;
  blocked?: boolean;
  validators?: Validators;
  boundaries?: string[];
  consecutiveFailures?: number;
  mappedCount?: number;
};

export type SourceHead = Health & { id: string; slot: number; hash: string | null; stored: number };
type StoredHead = Pick<SourceHead, "id" | "slot" | "hash" | "stored"> & { health: string };

const loadHead = ({ health, ...row }: StoredHead): SourceHead => ({ ...row, ...JSON.parse(health) as Health });
const sourceKey = (id: string) => `source:${id}`;
type SourcePayload = { rows: Omit<CountyStatus, "checked">[] } | { fireWeather: FireWeatherReport[] };
type SourceData = { hash: string } & SourcePayload;
const errorText = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason)).slice(0, 300);
const RULE_CHANGED = "Publisher rule changed and needs review";
const BY_VALIDITY = new Set(["ban", "restricted", "none", "unknown"]);

const headColumns = "id, slot, hash, health, stored";

export async function readHeads(db: D1Database, ids?: string[]): Promise<Map<string, SourceHead>> {
  if (ids?.length === 0) return new Map();
  const query = db.prepare(`SELECT ${headColumns} FROM source_refresh${ids ? " WHERE id IN (SELECT value FROM json_each(?))" : ""}`);
  const { results } = await (ids ? query.bind(JSON.stringify(ids)) : query).all<StoredHead>();
  return new Map(results.map((row) => [row.id, loadHead(row)]));
}

type NormalizedSource = { serialized: string; boundaries: string[] } &
  ({ field: "fireWeather"; weather: FireWeatherReport[] } | { field: "rows" });

function normalize(source: ActiveSource, result: Exclude<SourceResult, { notModified: true }>, now: Date): NormalizedSource {
  if ("fireWeather" in result) {
    if (source.product !== "fire-weather" || result.fireWeather.some(({ fips, alerts }) =>
      !COUNTY_BY_FIPS.has(fips) || !alerts.length)) throw new Error(`${source.id}: invalid fire-weather report`);
    return { field: "fireWeather", serialized: serialize(result.fireWeather), boundaries: [], weather: result.fireWeather };
  }
  if (source.product === "fire-weather") throw new Error(`${source.id}: expected fire-weather reports`);
  const { rows } = result;
  if (result.fallback && (!source.recurring || !result.fallback.reason || !reviewCovers(result.fallback, now.getTime()) ||
      rows.some(({ status }) => status !== "ban" && status !== "restricted"))) {
    throw new Error(`${source.id}: invalid statutory fallback`);
  }
  if (source.mode === "full") {
    const expected = new Set(source.expectedFips ?? countiesInState(source.state).map(({ fips }) => fips));
    if (!expected.size || !rows.length) throw new Error(`${source.id}: full source returned no county roster`);
    for (const { fips, county } of rows) {
      if (!expected.delete(fips) || COUNTY_BY_FIPS.get(fips)?.name !== county) {
        throw new Error(`${source.id}: unexpected or duplicate county ${county} (${fips})`);
      }
    }
    if (expected.size) throw new Error(`${source.id}: full source missing ${expected.size} counties`);
  }
  const ordered = rows.map((row) => {
    const { fips, state, county, label, since, expires, sourceUpdated, sourceName, sourceUrl, officialUrl, note,
      scopeNote, validFrom, validUntil, openToday, standing, scopedBan, countyProhibited, withheld, issuerFor, documentId } = row;
    const scope = source.scope === "part" ? source.scope : row.scope ?? source.scope;
    if (state !== source.state || COUNTY_BY_FIPS.get(fips)?.state !== source.state || !BY_VALIDITY.has(row.status) ||
      (validFrom && !Number.isFinite(Date.parse(validFrom))) || (validUntil && !Number.isFinite(Date.parse(validUntil))) ||
      (row.withheld && row.status !== "unknown") ||
      (issuerFor && (issuerFor === source.id || scope !== "county" || !documentId || !validFrom ||
        (row.status !== "ban" && row.status !== "none"))) ||
      (validFrom && validUntil && Date.parse(validUntil) <= Date.parse(validFrom)) || (scope === "part" && (typeof scopeNote !== "string" || !scopeNote.trim()))) {
      throw new Error(`${source.id}: invalid status row for ${fips}`);
    }
    const status = row.status === "none" && source.mode === "positive-only" && scope !== "part" && !issuerFor ? "unknown" : row.status;
    return { fips, state, county, status, label: status === row.status ? label : "Countywide status unconfirmed",
      since, expires, sourceUpdated, sourceName, sourceUrl, officialUrl, note,
      scope, scopeNote, sourceId: source.id, validFrom, validUntil, openToday, standing, scopedBan, countyProhibited, withheld, issuerFor, documentId };
  });
  const boundaries = [...new Set(ordered.flatMap(({ validFrom, validUntil }) =>
    [validFrom, validUntil].filter((value): value is string => Boolean(value))))].sort();
  return { field: "rows", serialized: serialize(ordered), boundaries };
}

// Sort complete normalized rows so publisher ordering alone does not cause a write.
function serialize(rows: unknown[]) {
  return [...new Set(rows.map((row) => JSON.stringify(row)))].sort().join(",");
}

async function legacyPayload(env: Env, id: string, hash: string) {
  const data = await env.KV.get<SourceData>(sourceKey(id), "json");
  if (data?.hash !== hash) throw new Error(`KV source revision is not visible yet: ${id}`);
  return data;
}

async function weatherWrites(db: D1Database, id: string, weather: FireWeatherReport[], expected: number) {
  const groups = new Map<string, FireWeatherReport[]>();
  for (const report of weather) {
    const state = COUNTY_BY_FIPS.get(report.fips)?.state;
    if (!state) continue;
    const group = groups.get(state);
    if (group) group.push(report);
    else groups.set(state, [report]);
  }
  const { results } = await db.prepare("SELECT state, hash FROM source_payload WHERE id = ?").bind(id)
    .all<{ state: string; hash: string }>();
  const previous = new Map(results.map(({ state, hash }) => [state, hash]));
  const remove = db.prepare(`DELETE FROM source_payload WHERE id = ? AND state = ? AND ${SLOT_MATCHES}`);
  const writes = results.filter(({ state }) => !groups.has(state)).map(({ state }) => remove.bind(id, state, id, expected));
  for (const [state, group] of groups) {
    const serialized = serialize(group);
    const hash = await sha256(serialized);
    if (previous.get(state) !== hash) writes.push(payloadWrite(db, id, state, hash, `{"fireWeather":[${serialized}]}`, expected));
  }
  return writes;
}

const SLOT_MATCHES = "COALESCE((SELECT slot FROM source_refresh WHERE id = ?), -1) = ?";

function payloadWrite(db: D1Database, id: string, state: string, hash: string, payload: string, expected: number) {
  return db.prepare(`INSERT INTO source_payload (id, state, hash, payload) SELECT ?, ?, ?, ? WHERE ${SLOT_MATCHES}
    ON CONFLICT(id, state) DO UPDATE SET hash = excluded.hash, payload = excluded.payload`)
    .bind(id, state, hash, payload, id, expected);
}

/** Finish importing a national legacy head before any state uses its partitioned reports. */
export async function importLegacyWeather(env: Env, head: SourceHead) {
  if (head.stored || !head.hash) return;
  const data = await legacyPayload(env, head.id, head.hash);
  if (!("fireWeather" in data)) throw new Error(`Expected fire-weather revision: ${head.id}`);
  const writes = await weatherWrites(env.DB, head.id, data.fireWeather, head.slot);
  await env.DB.batch([...writes, env.DB.prepare("UPDATE source_refresh SET stored = 1 WHERE id = ? AND slot = ?").bind(head.id, head.slot)]);
}

export async function pollSource(env: Env, source: ActiveSource, slot: number, now: Date, { deferTransient = false } = {}) {
  const current = await env.DB.prepare(`SELECT ${headColumns} FROM source_refresh WHERE id = ?`)
    .bind(source.id).first<StoredHead>();
  if (current && current.slot >= slot) return;
  const previous = current ? loadHead(current) : undefined;
  const expected = previous?.slot ?? -1;
  const checked = now.toISOString();
  let hash = previous?.hash ?? null;
  let health: Health = { checked, pendingReview: previous?.pendingReview, structure: previous?.structure, structureChangedAt: previous?.structureChangedAt,
    lastGood: previous?.lastGood, validators: previous?.validators,
    boundaries: previous?.boundaries, ruleReview: previous?.ruleReview,
    ruleChanged: previous?.ruleChanged, ruleChangedAt: previous?.ruleChangedAt };
  let incoming: ReturnType<typeof normalize> | undefined;
  let mappedCount: number | undefined;
  const failedSince = previous?.error ? previous.failedSince ?? previous.checked : checked;

  try {
    const { result, signature } = await observePoll(() =>
      source.fetch({ now, kv: env.KV, monitorRoutes: routes => { health.routes = routes; },
        validators: hash ? health.validators : undefined, lastSuccessfulAt: previous?.lastGood }));
    if ("notModified" in result) {
      if (!hash || previous?.ruleReview || previous?.ruleChanged) throw new Error("Source returned 304 without a verified current revision");
    } else {
      if ("rows" in result && source.mode === "full") {
        const expected = new Set(source.expectedFips ?? countiesInState(source.state).map(({ fips }) => fips));
        const mapped = new Set(result.rows.filter(({ fips, county }) => expected.has(fips) && COUNTY_BY_FIPS.get(fips)?.name === county)
          .map(({ fips }) => fips));
        mappedCount = mapped.size;
      }
      if ("fallback" in result && result.fallback && previous?.ruleChanged) {
        // Heads stored before `ruleChangedAt` only know when the failure began.
        const changedAt = previous.ruleChangedAt ?? previous.failedSince ?? previous.checked;
        if (!(Date.parse(result.fallback.reviewedAt) > Date.parse(changedAt))) throw new Error(RULE_CHANGED);
        health.ruleChanged = health.ruleChangedAt = undefined;
      }
      incoming = normalize(source, result, now);
    }
    if ("rows" in result) {
      health.routes = result.routes;
      health.pendingReview = result.pendingReview;
    }
    if ("notModified" in result) health.routes = previous?.routes;
    mappedCount ??= "notModified" in result ? previous?.mappedCount :
      new Set(("rows" in result ? result.rows : result.fireWeather).map(({ fips }) => fips)).size;
    if ("fallback" in result && result.fallback) {
      const { reviewedAt, reviewBy, reason } = result.fallback;
      health = { ...health, error: errorText(reason), failure: classifyFailure(reason, source),
        failedSince, ruleReview: { reviewedAt, reviewBy }, validators: undefined };
    } else {
      if (signature && !("notModified" in result)) {
        if (previous?.structure && signature !== previous.structure) health.structureChangedAt = checked;
        health.structure = signature;
      }
      health = { ...health, lastGood: checked, validators: result.validators, ruleReview: undefined, ruleChanged: undefined, ruleChangedAt: undefined };
      // A mismatched backup does not invalidate the live primary, but disables
      // pinned guidance until the copy can be verified again.
      const backup = health.routes?.[1];
      if (backup?.status === "changed" || (backup?.status === "unavailable" && previous?.ruleChanged)) {
        health.ruleChanged = true;
        health.ruleChangedAt = backup.status === "changed" ? checked : previous?.ruleChangedAt ?? previous?.checked;
      }
    }
  } catch (reason) {
    health.failure = classifyFailure(reason, source);
    const rateLimited = reason instanceof HttpError ? reason.status === 429
      : typeof reason === "string" && reason.endsWith(" -> HTTP 429");
    if (deferTransient && health.failure === "transport" && !rateLimited) return "deferred";
    health.error = errorText(reason);
    // State adapters may reject a partial roster before returning normalized rows.
    const missing = source.mode === "full" && /full edition missing (\d+) counties/.exec(health.error);
    if (missing) mappedCount = Math.max(0, (source.expectedFips?.length ?? countiesInState(source.state).length) - Number(missing[1]));
    health.failedSince = failedSince;
    health.blocked = reason instanceof BlockedError;
    if (reason instanceof RuleChangedError) {
      health.ruleChanged = true;
      health.ruleChangedAt = checked;
      health.validators = undefined;
      if (health.ruleReview) health.ruleReview = { ...health.ruleReview, reviewBy: checked };
    }
    console.warn(`source ${source.id} failed: ${health.error}`);
  }

  health.mappedCount = mappedCount;
  health.consecutiveFailures = health.error ? (previous?.consecutiveFailures ?? (previous?.error ? 1 : 0)) + 1 : 0;

  const writes: D1PreparedStatement[] = [];
  const id = source.id;
  if (incoming) {
    const next = await sha256(incoming.serialized);
    if (next !== hash || !previous?.stored) {
      if (incoming.field === "fireWeather") writes.push(...await weatherWrites(env.DB, id, incoming.weather, expected));
      else writes.push(payloadWrite(env.DB, id, source.state, next, `{"rows":[${incoming.serialized}]}`, expected));
    }
    hash = next;
    health.boundaries = incoming.boundaries;
  } else if (hash && !previous?.stored) {
    const data = await legacyPayload(env, id, hash);
    if ("fireWeather" in data) writes.push(...await weatherWrites(env.DB, id, data.fireWeather, expected));
    else writes.push(payloadWrite(env.DB, id, source.state, hash, JSON.stringify({ rows: data.rows }), expected));
  }
  const update = env.DB.prepare(`INSERT INTO source_refresh (id, slot, hash, health, stored)
    SELECT ?, ?, ?, ?, 1 WHERE ${SLOT_MATCHES}
    ON CONFLICT(id) DO UPDATE SET slot = excluded.slot, hash = excluded.hash, health = excluded.health, stored = 1`)
    .bind(id, slot, hash, JSON.stringify(health), id, expected);
  const result = writes.length ? (await env.DB.batch([...writes, update])).at(-1) : await update.run();
  if (!result?.meta.changes) {
    const winner = await env.DB.prepare("SELECT slot FROM source_refresh WHERE id = ?").bind(id).first<number>("slot");
    // A newer attempt can finish first. If an intermediate slot won, redo the fetch using its validators.
    if (winner === null || winner < slot) throw new Error(`Source head changed during poll: ${id}`);
  }

}

/** Public reporting cutoff of a polled source (shared/evidence.ts), from its stored head. */
export function headDropDeadline(source: Source, head: SourceHead | undefined): number {
  if (!head || !isActive(source)) return Infinity;
  return sourceDropDeadline({ ok: !head.error, mode: source.mode, lastSuccessfulAt: head.lastGood ?? null,
    failedSince: head.failedSince ?? head.checked, staleMs: source.staleMs, dropAfterMs: source.dropAfterMs, ruleReview: head.ruleReview });
}

export function materialRevisions(sources: readonly Source[], heads: Map<string, SourceHead>, now: Date, weatherHashes?: Map<string, string>) {
  const time = now.getTime();
  return sources.map((source) => {
    const identity = [source.id, source.scope, source.mode, source.officialUrl, source.sourceUrl, source.sourceName, source.keepRowLinks, source.recurring,
      isActive(source) ? source.staleMs : null];
    const head = heads.get(source.id);
    if (!isActive(source)) return [...identity, source.error];
    if (source.product === "fire-weather" && weatherHashes && !weatherHashes.has(source.id)) return identity;
    if (!head) return [...identity, "pending"];
    const stale = (head.lastGood || head.ruleReview)
      ? time >= evidenceDeadline({ checked: head.lastGood ?? null, staleMs: source.staleMs, ruleReview: head.ruleReview })
      : false;
    const reached = head.boundaries?.filter((boundary) => Date.parse(boundary) <= time).length ?? 0;
    // Re-merge once when a failing source passes its public reporting cutoff, so its stored reports are pruned.
    const dropped = time >= headDropDeadline(source, head);
    return [...identity, weatherHashes?.get(source.id) ?? head.hash, head.ruleReview?.reviewBy, head.ruleChanged,
      head.error ? head.blocked ? "blocked" : "failed" : "ok", stale, reached, ...(head.failure ? [head.failure] : []),
      ...(dropped ? ["dropped"] : []), ...(lostRuleCounties(source, head, now).length ? ["rule lost"] : [])];
  });
}

function fallback(source: Source, prev: SnapshotData | null): CountyStatus[] {
  if (source.product === "fire-weather") return [];
  const rows: CountyStatus[] = [];
  for (const county of Object.values(prev?.counties ?? {})) {
    if (county.state !== source.state) continue;
    if (county.candidates) {
      const { candidates, orders, ...base } = county;
      for (const report of [...candidates, ...(orders ?? [])]) {
        if (report.sourceId === source.id) rows.push({ ...base, ...report, sourceUrl: report.sourceUrl ?? source.sourceUrl });
      }
      continue;
    }
    const ownOrders = county.orders?.filter((order) => order.sourceId === source.id) ?? [];
    const selected = county.sourceId ? county.sourceId === source.id : source.id === source.state.toLowerCase();
    if (selected && ((county.scope !== "part" && !county.standing) || !ownOrders.length)) {
      rows.push({ ...withReportDates(county), orders: undefined });
    }
    for (const order of ownOrders) {
      rows.push({ ...county, ...order, sourceUrl: source.sourceUrl, orders: undefined });
    }
  }
  return rows;
}

export async function readSourceInputs(
  env: Env, state: string, sources: readonly Source[], heads: Map<string, SourceHead>, prev: SnapshotData | null, now: Date,
): Promise<SourceInput[]> {
  const inputs: SourceInput[] = [];
  const checked = now.toISOString();
  const ids = sources.filter((source) => heads.get(source.id)?.stored).map(({ id }) => id);
  const { results } = await env.DB.prepare(`SELECT id, hash, payload FROM source_payload
    WHERE state = ? AND id IN (SELECT value FROM json_each(?))`).bind(state, JSON.stringify(ids))
    .all<{ id: string; hash: string; payload: string }>();
  const revisions = new Map(results.map((row) => [row.id, row]));
  for (const source of sources) {
    if (!isActive(source)) {
      inputs.push({ source, rows: [], checked, error: source.error });
      continue;
    }
    const head = heads.get(source.id);
    if (!head?.hash) {
      inputs.push({ source, rows: fallback(source, prev), checked: head?.checked ?? checked, staleMs: source.staleMs,
        error: head?.error ?? "Awaiting first source refresh", failedSince: head?.failedSince });
      continue;
    }
    const stored = revisions.get(source.id);
    const data: SourcePayload = head.stored
      ? stored ? JSON.parse(stored.payload) : { fireWeather: [] }
      : await legacyPayload(env, source.id, head.hash);
    if (head.stored && source.product !== "fire-weather" && stored?.hash !== head.hash) {
      throw new Error(`D1 source revision missing: ${source.id}`);
    }
    const lastGood = head.lastGood ?? (head.ruleReview ? undefined : head.checked);
    inputs.push({ source, version: head.hash, checked: head.checked, lastGood, error: head.error, failedSince: head.failedSince,
      ruleReview: head.ruleReview, ruleChanged: head.ruleChanged,
      staleMs: source.staleMs, ...("fireWeather" in data ? { rows: [], fireWeather: data.fireWeather } : { rows: data.rows }) });
  }
  return inputs;
}

export async function sourceInputs(sources: readonly Source[], prev: SnapshotData | null, now: Date): Promise<SourceInput[]> {
  const inputs: SourceInput[] = [];
  for (const source of sources) {
    const checked = now.toISOString();
    if (!isActive(source)) {
      inputs.push({ source, rows: [], checked, error: source.error });
      continue;
    }
    const last = prev?.sources.find(({ id }) => id === source.id);
    try {
      const result = await source.fetch({ now, lastSuccessfulAt: last?.lastSuccessfulAt ?? undefined });
      if ("notModified" in result) throw new Error("Unexpected 304 without stored validators");
      const fallback = "fallback" in result ? result.fallback : undefined;
      if (fallback && last?.ruleChanged) throw new Error(RULE_CHANGED);
      const { field, serialized } = normalize(source, result, now);
      const data = JSON.parse(`{"${field}":[${serialized}]}`) as SourcePayload;
      const review = fallback && { reviewedAt: fallback.reviewedAt, reviewBy: fallback.reviewBy };
      inputs.push({ source, checked, lastGood: fallback ? last?.lastSuccessfulAt ?? undefined : checked, staleMs: source.staleMs,
        ruleReview: review, error: fallback?.reason,
        failedSince: fallback && last && !last.ok ? last.failedSince ?? last.lastAttemptedAt ?? undefined : undefined,
        ...("fireWeather" in data ? { rows: [], fireWeather: data.fireWeather } : { rows: data.rows }) });
    } catch (reason) {
      const ruleReview = last?.ruleReview;
      inputs.push({ source, rows: fallback(source, prev), checked, error: errorText(reason), staleMs: source.staleMs,
        ruleReview: ruleReview && reason instanceof RuleChangedError ? { ...ruleReview, reviewBy: checked } : ruleReview,
        ruleChanged: reason instanceof RuleChangedError ? true : last?.ruleChanged,
        lastGood: last?.lastSuccessfulAt ?? undefined,
        failedSince: last && !last.ok ? last.failedSince ?? last.lastAttemptedAt ?? undefined : undefined });
    }
  }
  return inputs;
}

export function applySourceChecks(sources: SnapshotData["sources"], heads: Map<string, SourceHead>) {
  for (const source of sources) {
    const head = heads.get(source.id);
    if (!head) continue;
    source.checked = source.lastAttemptedAt = head.checked;
    source.lastSuccessfulAt = head.lastGood ?? null;
    source.ok = !head.error;
    source.error = head.error;
    source.failure = head.error ? head.failure : undefined;
    source.failedSince = head.error ? head.failedSince ?? head.checked : undefined;
    source.ruleReview = head.ruleReview;
    source.ruleChanged = head.ruleChanged;
    source.routes = head.routes;
    source.structureChangedAt = head.structureChangedAt;
  }
}

const STALE_BY_SOURCE = new Map(SOURCES.filter(isActive).map(({ id, staleMs }) => [id, staleMs]));
const DROP_BY_SOURCE = new Map(SOURCES.filter(isActive).map(({ id, dropAfterMs }) => [id, dropAfterMs]));

export function reportChecks(snapshot: Pick<SnapshotData, "sources" | "sourceVersions">, heads: Map<string, SourceHead>,
  published: Record<string, string> = {}) {
  const health = new Map(snapshot.sources.map((source) => [source.id, source]));
  const policies = new Map<string, Partial<EvidenceTiming>>();
  return (id: string | undefined) => {
    if (!id) return;
    const cached = policies.get(id);
    if (cached) return cached;
    const head = heads.get(id);
    const source = health.get(id);
    const latest = head?.hash && !head.ruleReview && head.hash === snapshot.sourceVersions?.[id] ? head.lastGood : undefined;
    const failedAt = head
      ? head.error ? head.failedSince ?? head.checked : undefined
      : source && !source.ok ? source.failedSince ?? source.lastAttemptedAt ?? undefined : undefined;
    const policy: Partial<EvidenceTiming> = { staleMs: source?.staleMs ?? STALE_BY_SOURCE.get(id) };
    const dropAfterMs = source?.dropAfterMs ?? DROP_BY_SOURCE.get(id);
    if (dropAfterMs !== undefined) policy.dropAfterMs = dropAfterMs;
    if (head?.ruleChanged && head.ruleReview && head.hash === snapshot.sourceVersions?.[id]) policy.ruleReview = head.ruleReview;
    const checked = latest ?? published[id];
    if (checked) policy.checked = checked;
    if (failedAt) {
      policy.sourceCheckFailed = true;
      policy.sourceFailedSince = failedAt;
      policy.lastAttemptedAt = head?.checked ?? source?.lastAttemptedAt ?? failedAt;
    } else if (latest) {
      policy.sourceCheckFailed = undefined;
      policy.sourceFailedSince = undefined;
      policy.lastAttemptedAt = undefined;
    }
    policies.set(id, policy);
    return policy;
  };
}

export function applyCountyEvidence(row: StoredCountyStatus, policy: ReturnType<typeof reportChecks>) {
  const timing = policy(row.sourceId ?? row.state.toLowerCase());
  if (timing) Object.assign(row, { ...timing, staleMs: timing.staleMs ?? row.staleMs });
  if (row.candidates) row.candidates = row.candidates.map((report) => {
    const timing = policy(report.sourceId);
    return timing ? { ...report, ...timing, staleMs: timing.staleMs ?? report.staleMs } : report;
  });
  if (row.orders) row.orders = row.orders.map((report) => {
    const timing = policy(report.sourceId);
    return timing ? { ...report, ...timing, checked: timing.checked ?? report.checked, staleMs: timing.staleMs ?? report.staleMs } : report;
  });
}

export function applyChecks(snapshot: SnapshotData, heads: Map<string, SourceHead>, _now: Date, published?: Record<string, string>) {
  const policy = reportChecks(snapshot, heads, published);
  for (const row of Object.values(snapshot.counties)) applyCountyEvidence(row, policy);
  if (snapshot.cityRules) snapshot.cityRules = snapshot.cityRules.filter(({ rule }) => !heads.get(rule.sourceId ?? "")?.ruleChanged)
    .map(({ counties, rule }) => {
      const timing = policy(rule.sourceId);
      return { counties, rule: { ...rule, ...timing, staleMs: timing?.staleMs ?? rule.staleMs } };
    });
  // The publisher was read again and still says the same, so a rule that had ended is over.
  if (snapshot.endedRules) snapshot.endedRules = snapshot.endedRules.filter(({ sourceId, until }) => {
    const head = heads.get(sourceId);
    return !(head?.hash && head.hash === snapshot.sourceVersions?.[sourceId] && Date.parse(head.lastGood ?? "") >= Date.parse(until));
  });
  applySourceChecks(snapshot.sources, heads);
}
