import type { CountyStatus, MapStatus, Snapshot, SnapshotData } from "../shared/types";
import type { Adapter } from "./adapters";
import { formatNationalBans, projectWeather } from "./active-bans";
import { bansPage, type BansPage, pageFields, pageStart } from "./bans-page";
import { countyDecision } from "./county-decision";
import { activeBans } from "./api";
import { SNAPSHOT_KEY, type Env } from "./env";
import { withFireWeather } from "./fire-weather";
import { projectMapStatus, snapshotBoundary } from "./map-status";
import { countyState, LookupError } from "./lookup";
import { CHANNELS } from "./notification-audience";
import { transitionNotice, type Transition } from "./notification-message";
import { drainOutbox, enqueueNotices } from "./notification-outbox";
import { withReportDates } from "./report-dates";
import { loadActive, loadIndex, loadMapStates, loadState, readPublication, SnapshotRevisionUnavailable } from "./snapshot-store";
import { lastChangedByState, type ActiveProjection, type SnapshotIndex, type StateSnapshot } from "./snapshot-v2";
import { withCurrentLinks } from "./source-links";
import { mergeSources } from "./sources/merge";
import { SOURCES } from "./sources/registry";
import { applyChecks, applySourceChecks, readHeads, reportChecks, sourceInputs, type SourceHead } from "./sources/state";
import { isActive } from "./sources/types";

export type { Transition } from "./notification-message";
export { STALE_MS } from "./sources/merge";
export { withCurrentLinks } from "./source-links";

function errorText(reason: unknown): string {
  return (reason instanceof Error ? reason.message : String(reason)).slice(0, 300);
}

export function buildSnapshot(
  prev: Snapshot | null,
  adapters: Adapter[],
  results: PromiseSettledResult<CountyStatus[]>[],
  now: Date,
): { snapshot: Snapshot; transitions: Transition[] } {
  return mergeSources(prev, adapters.map((source, i) => {
    const result = results[i];
    if (result.status === "fulfilled") return { source, rows: result.value, checked: now.toISOString() };
    const rows = Object.values(prev?.counties ?? {}).filter((row) =>
      row.sourceId ? row.sourceId === source.id : row.state === source.state);
    const prior = prev?.sources.find(({ id }) => id === source.id);
    return { source, rows: rows.map(withReportDates), checked: now.toISOString(), error: errorText(result.reason),
      lastGood: prior?.lastSuccessfulAt ?? undefined, failedSince: prior?.failedSince };
  }), now);
}

// Parsing the core snapshot costs a few ms of CPU. Reuse it within an isolate for a minute.
const memo = new WeakMap<KVNamespace, { until: number; snapshot: Snapshot }>();
const MEMO_MS = 60_000;

function memoizeLegacy(env: Env, snapshot: Snapshot) {
  const now = Date.now();
  memo.set(env.KV, { snapshot, until: Math.min(now + MEMO_MS, snapshotBoundary(snapshot, now)) });
}

export async function readSnapshot(env: Env, fresh = false): Promise<Snapshot | null> {
  const cached = memo.get(env.KV);
  if (!fresh && cached && Date.now() < cached.until) return cached.snapshot;
  const snapshot = await env.KV.get<Snapshot>(SNAPSHOT_KEY, { type: "json" });
  if (!snapshot) return null;
  withCurrentLinks(snapshot);
  if (env.SOURCE_QUEUE) {
    const heads = await publicHeads(env);
    applyChecks(snapshot, heads, new Date());
  }
  memoizeLegacy(env, snapshot);
  return snapshot;
}

export function transitionInsert(db: D1Database, transitions: Transition[]) {
  return db.prepare(`INSERT INTO transitions (fips, old_status, new_status, at)
    SELECT value ->> 'fips', value ->> 'oldStatus', value ->> 'newStatus', value ->> 'at' FROM json_each(?)`)
    .bind(JSON.stringify(transitions));
}

export function alertNotices(transitions: Transition[], snapshot: SnapshotData) {
  return transitions
    .filter((t) => t.oldStatus === "ban" || t.newStatus === "ban" || t.oldStatus === "restricted" || t.newStatus === "restricted")
    .map((transition) => {
      const row = snapshot.counties[transition.fips];
      return transition.notice ?? transitionNotice(transition, row && countyDecision(row, Date.parse(snapshot.generated)));
    });
}

export async function refresh(env: Env, adapters?: Adapter[], scheduledTime?: number): Promise<Snapshot> {
  const prev = await readSnapshot(env, true);
  const now = new Date();
  let result: Pick<ReturnType<typeof mergeSources>, "snapshot" | "transitions">;
  if (adapters) {
    const results: PromiseSettledResult<CountyStatus[]>[] = [];
    for (const adapter of adapters) {
      try { results.push({ status: "fulfilled", value: await adapter.fetch() }); }
      catch (reason) { results.push({ status: "rejected", reason }); }
    }
    result = buildSnapshot(prev, adapters, results, now);
  } else {
    result = mergeSources(prev, await sourceInputs(SOURCES, prev, now), now);
  }
  const { snapshot, transitions } = result;
  await env.KV.put(SNAPSHOT_KEY, JSON.stringify(snapshot));
  memoizeLegacy(env, snapshot);
  for (const s of snapshot.sources) if (!s.ok && s.mode !== "manual") console.warn(`source ${s.id} failed: ${s.error}`);

  if (transitions.length) {
    try {
      await transitionInsert(env.DB, transitions).run();
      const notices = alertNotices(transitions, snapshot);
      await enqueueNotices(env, `cron-${scheduledTime ?? snapshot.generated}`, notices, CHANNELS);
    } catch (err) {
      console.error("transition handling failed", err);
    }
  }
  if (scheduledTime !== undefined) await drainOutbox(env);
  return snapshot;
}

async function legacyOrInitial(env: Env, fresh: boolean, initialize: boolean): Promise<Snapshot> {
  const snapshot = await readSnapshot(env, fresh);
  if (snapshot) return snapshot;
  if (!env.SOURCE_QUEUE && initialize) return refresh(env);
  // A fresh deployment starts serving coverage immediately. The hourly queue fills in status.
  const now = new Date();
  return mergeSources(null, SOURCES.map((source) => ({
    source, rows: [], checked: now.toISOString(), error: isActive(source) ? "Awaiting first source refresh" : source.error,
  })), now).snapshot;
}

type Memo<T> = { until: number; value: T };
type ReadCache = {
  index?: Memo<SnapshotIndex>;
  heads?: Memo<Map<string, SourceHead>>;
  active?: Memo<ActiveProjection>;
  bans?: Memo<ReturnType<typeof formatNationalBans>> & { revision: string; key: string; heads: Map<string, SourceHead> };
  map?: MapStatus;
  states: Map<string, Memo<StateSnapshot> & { heads?: Map<string, SourceHead> }>;
};
const readCache = new WeakMap<KVNamespace, ReadCache>();
const keep = <T>(value: T): Memo<T> => ({ value, until: Date.now() + MEMO_MS });

function publicHeads(env: Env, ids?: string[]) {
  return readHeads(env.DB, ids).catch((error) => {
    console.warn("Source check times unavailable", errorText(error));
    return new Map<string, SourceHead>();
  });
}

/** A request pins one catalog, so even border lookups follow the same publication. */
export function snapshotReader(env: Env, { fresh = false, initialize = true } = {}) {
  let cache = readCache.get(env.KV);
  if (!cache) readCache.set(env.KV, cache = { states: new Map() });
  const memo = cache;
  const reusable = (entry: Memo<unknown> | undefined) => !fresh && entry && Date.now() < entry.until;
  let index: Promise<SnapshotIndex | null> | undefined;
  let legacy: Promise<Snapshot> | undefined;
  let nextBoundary = Infinity;
  const recordBoundary = (boundary: number, entry?: Memo<unknown>) => {
    nextBoundary = Math.min(nextBoundary, boundary);
    if (entry) entry.until = Math.min(entry.until, boundary);
    if (memo.heads) memo.heads.until = Math.min(memo.heads.until, boundary);
    if (memo.index) memo.index.until = Math.min(memo.index.until, boundary);
  };
  const old = () => (legacy ??= legacyOrInitial(env, fresh, initialize));
  const catalog = () => (index ??= (async () => {
    if (memo.index && reusable(memo.index)) return memo.index.value;
    const value = await loadIndex(env);
    if (value) memo.index = keep(value);
    return value;
  })());
  async function withCatalog<T>(read: (pinned: SnapshotIndex | null) => Promise<T>): Promise<T> {
    const pinned = await catalog();
    try {
      return await read(pinned);
    } catch (error) {
      if (!(error instanceof SnapshotRevisionUnavailable) || !pinned) throw error;
      const latest = (await readPublication(env.DB))?.catalog;
      if (!latest || latest.revision === pinned.revision) throw error;
      console.warn("Snapshot catalog lagged retained revisions", pinned.revision);
      index = Promise.resolve(latest);
      memo.index = keep(latest);
      return read(latest);
    }
  }
  const allHeads = async () => {
    if (memo.heads && reusable(memo.heads)) return memo.heads.value;
    const heads = await publicHeads(env);
    memo.heads = keep(heads);
    return heads;
  };
  const active = async (idx: SnapshotIndex) => {
    const cached = memo.active;
    if (cached && reusable(cached) && cached.value.revision === idx.revision) return cached.value;
    const projection = await loadActive(env, idx);
    memo.active = keep(projection);
    return projection;
  };

  function countyView<T extends SnapshotData>(snapshot: T, heads: Map<string, SourceHead>, now: Date, published?: Record<string, string>): T {
    const counties: SnapshotData["counties"] = {};
    for (const row of Object.values(snapshot.counties)) counties[row.fips] = { ...row };
    const view = { ...snapshot, counties, sources: snapshot.sources.map((source) => ({ ...source })) };
    withCurrentLinks(view);
    applyChecks(view, heads, now, published);
    return view;
  }

  function stateView(shard: StateSnapshot, idx: SnapshotIndex, heads: Map<string, SourceHead> | undefined, now: Date, weather: boolean): SnapshotData {
    const view = { ...shard, generated: idx.generated, weatherChecked: idx.weatherChecked ?? shard.weatherChecked };
    const published = heads ? countyView(view, heads, now, idx.orderChecks) : view;
    return weather ? withFireWeather(published, now.getTime(), idx.weatherChecked) : published;
  }

  async function stateAt(idx: SnapshotIndex | null, st: string, { checks = true, weather = true } = {}): Promise<SnapshotData> {
    if (!idx) {
      const snapshot = await old();
      const now = new Date();
      const checked = checks ? countyView(snapshot, new Map(), now) : snapshot;
      const view = weather ? withFireWeather(checked, now.getTime()) : checked;
      if (checks) recordBoundary(snapshotBoundary(view, now.getTime()));
      return view;
    }
    let entry = memo.states.get(st);
    if (!entry || !reusable(entry) || entry.value.revision !== idx.states[st]?.revision) {
      const shard = await loadState(env, idx, st);
      if (!shard) return { generated: idx.generated, counties: {}, changed: {}, sources: [] };
      entry = keep(shard);
      memo.states.set(st, entry);
    }
    const shard = entry.value;
    let heads: Map<string, SourceHead> | undefined;
    if (checks) {
      if (memo.heads && reusable(memo.heads)) heads = memo.heads.value;
      else {
        heads = entry.heads ??= await publicHeads(env,
          shard.sources.filter((source) => source.mode !== "manual").map(({ id }) => id));
      }
    }
    const now = new Date();
    const view = stateView(shard, idx, heads, now, weather);
    if (checks) recordBoundary(snapshotBoundary(view, now.getTime()), entry);
    return view;
  }

  const state = (st: string, options?: Parameters<typeof stateAt>[2]) => withCatalog((idx) => stateAt(idx, st, options));

  return {
    state,
    nextBoundary: () => nextBoundary,
    async county(fips: string, options?: Parameters<typeof state>[1]) {
      return state(countyState(fips), options);
    },
    async forCounties(fips: string[]) {
      const states = [...new Set(fips.map(countyState))];
      return withCatalog(async (idx) => new Map(await Promise.all(states.map(async (st) => [st, await stateAt(idx, st)] as const))));
    },
    mapStatus: () => withCatalog(async (idx) => {
      if (!idx) {
        const snapshot = await stateAt(idx, "");
        return projectMapStatus(snapshot.generated, [snapshot], Date.now());
      }
      if (!fresh && memo.map?.revision === idx.revision && Date.now() < memo.map.expiresAt) return memo.map;
      const headsPromise = allHeads();
      const states = Object.keys(idx.states);
      const shards: StateSnapshot[] = [];
      const missing: string[] = [];
      for (const st of states) {
        const hit = memo.states.get(st);
        if (hit && reusable(hit) && hit.value.revision === idx.states[st]?.revision) shards.push(hit.value);
        else missing.push(st);
      }
      // D1 rows each fit under 2 MB; the KV bulk response cap is 25 MB.
      for (let start = 0; start < missing.length; start += 10) {
        for (const shard of await loadMapStates(env, idx, missing.slice(start, start + 10))) {
          memo.states.set(shard.state, keep(shard));
          shards.push(shard);
        }
      }
      const heads = await headsPromise;
      const now = new Date();
      const map = projectMapStatus(idx.revision, shards.map((shard) => stateView(shard, idx, heads, now, true)), now.getTime());
      map.expiresAt = Math.min(map.expiresAt, memo.heads?.until ?? Infinity);
      if (shards.length === states.length) memo.map = map;
      return map;
    }),
    async coverage() {
      const idx = await catalog();
      if (!idx) return old();
      const sources = idx.sources.map((source) => ({ ...source }));
      applySourceChecks(sources, await allHeads());
      return { generated: idx.generated, sources };
    },
    bans: (stateQuery?: string, page?: BansPage) => withCatalog(async (idx) => {
      const st = stateQuery?.trim().toUpperCase();
      if (st && page) throw new LookupError("Pagination applies to the national list.", 400);
      if (!idx || st) {
        const snapshot = await stateAt(idx, st ?? "");
        // Source health shows the latest poll, which can be newer than these reports. This holds
        // each source's last check of what is published here, by the rule county reports follow.
        const sourceChecks: Record<string, string> = {};
        if (idx && st) {
          const sources = idx.sources.filter((source) => source.state === st).map((source) => ({ ...source }));
          const heads = await publicHeads(env, sources.filter((s) => s.mode !== "manual").map(({ id }) => id));
          applySourceChecks(sources, heads);
          const checks = reportChecks(snapshot, heads, idx.orderChecks);
          for (const { id } of sources) {
            const checked = checks(id)?.checked;
            if (checked) sourceChecks[id] = checked;
          }
          snapshot.sources = sources;
        }
        const data = activeBans(snapshot, st);
        let paging;
        if (!st) {
          const window = page ?? bansPage();
          const revision = `legacy-${Date.parse(snapshot.generated)}`;
          const start = pageStart(window, revision, data.counties.length);
          const length = data.counties.length;
          data.counties = data.counties.slice(start, start + window.limit);
          paging = pageFields(revision, data.counties.length, start + data.counties.length, length);
        }
        return { data: { ...data, ...paging }, generated: data.generated, count: data.counties.length, nextBoundary, sourceChecks };
      }
      const window = page ?? bansPage();
      const [projection, heads] = await Promise.all([active(idx), allHeads()]);
      const cached = memo.bans;
      const key = `${window.limit}:${window.cursor ?? ""}`;
      const result = cached && reusable(cached) && cached.revision === idx.revision && cached.heads === heads && cached.key === key
        ? cached.value : formatNationalBans(projection, idx, heads, new Date(), window);
      if (result !== cached?.value) memo.bans = { value: result, revision: idx.revision, heads, key,
        until: Math.min(Date.now() + MEMO_MS, result.nextBoundary) };
      recordBoundary(result.nextBoundary, memo.active);
      return result;
    }),
    weather: () => withCatalog(async (idx) => {
      if (!idx) return stateAt(idx, "");
      const [projection, heads] = await Promise.all([active(idx), allHeads()]);
      const now = new Date();
      const view = projectWeather(projection, idx, heads, now);
      recordBoundary(snapshotBoundary(view, now.getTime()), memo.active);
      return view;
    }),
    async lastChanged() {
      const idx = await catalog();
      if (!idx) return lastChangedByState((await old()).changed ?? {});
      return Object.fromEntries(Object.entries(idx.states).map(([st, ref]) => [st, ref?.lastChanged]));
    },
  };
}

export type SnapshotReader = ReturnType<typeof snapshotReader>;
