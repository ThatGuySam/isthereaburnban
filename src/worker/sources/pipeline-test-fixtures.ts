// @ts-nocheck -- bun test and SQLite types are not installed.
import { Database } from "bun:sqlite";
import { afterEach } from "bun:test";
import { readFileSync } from "node:fs";
import { INDEX_KEY } from "../snapshot-v2";

const stores = [];
afterEach(() => { for (const store of stores.splice(0)) store.close(); });

export function sandbox() {
  const sqlite = new Database(":memory:");
  stores.push(sqlite);
  sqlite.exec("PRAGMA foreign_keys = ON;");
  for (const file of ["0001_init.sql", "0002_notification_ops.sql", "0003_source_refresh.sql", "0004_state_snapshots.sql", "0005_notification_outbox.sql", "0006_pipeline_monitor.sql", "0008_snapshot_chunks.sql", "0009_source_first_seen.sql"]) {
    sqlite.exec(readFileSync(new URL(`../../../migrations/${file}`, import.meta.url), "utf8"));
  }
  const keys = new Map();
  const metadata = new Map();
  const gets = [];
  const puts = [];
  const messages = [];
  const continuations = [];
  const alerts = [];
  const prepare = (sql, args = []) => {
    const query = sqlite.query(sql);
    return {
      bind: (...args) => prepare(sql, args),
      execute: () => ({ meta: { changes: query.run(...args).changes } }),
      run: async () => ({ meta: { changes: query.run(...args).changes } }),
      first: async (field) => {
        const result = query.get(...args);
        return field ? result?.[field] ?? null : result;
      },
      all: async () => ({ results: query.all(...args) }),
    };
  };
  const failure = { key: null, finalize: false };
  const env = {
    DB: {
      prepare(sql) {
        if (sql.startsWith("DELETE FROM snapshot_run") && failure.finalize) {
          return { bind: () => ({ run: async () => { throw new Error("D1 interrupted after alert"); } }) };
        }
        return prepare(sql);
      },
      batch: async (statements) => sqlite.transaction(() => statements.map((statement) => statement.execute()))(),
    },
    KV: {
      get: async (key, type) => {
        gets.push(key);
        const read = (key) => {
          const value = keys.get(key);
          return !value ? null : type === "json" || type?.type === "json" ? JSON.parse(value) : value;
        };
        return Array.isArray(key) ? new Map(key.map((key) => [key, read(key)])) : read(key);
      },
      getWithMetadata: async (key) => ({ value: keys.get(key), metadata: metadata.get(key) }),
      put: async (key, value, options) => {
        if (key === failure.key) throw new Error("interrupted KV write");
        puts.push(key);
        keys.set(key, value);
        metadata.set(key, options?.metadata);
      },
    },
    SOURCE_QUEUE: {
      sendBatch: async (batch) => messages.push(...batch),
      send: async (body, options) => {
        if (body.kind === "publish") continuations.push(body);
        else messages.push({ body, ...options });
      },
    },
  };
  const sendNotices = async (_, runId, notices) => {
    if (!alerts.some((alert) => alert.runId === runId)) alerts.push({ runId, notices });
  };
  const catalog = () => JSON.parse(keys.get(INDEX_KEY));
  const snapshot = () => {
    const index = catalog();
    const get = sqlite.query("SELECT snapshot FROM snapshot_state WHERE state = ? AND revision = ?");
    const shards = Object.entries(index.states).map(([state, ref]) => JSON.parse(get.get(state, ref.revision).snapshot));
    return { ...index, counties: Object.assign({}, ...shards.map((shard) => shard.counties)),
      changed: Object.assign({}, ...shards.map((shard) => shard.changed)),
      fireWeather: Object.assign({}, ...shards.map((shard) => shard.fireWeather)) };
  };
  return { env, failure, messages, continuations, alerts, gets, puts, keys, sqlite, sendNotices, catalog, snapshot };
}

export const row = (status, checked, extra = {}) => ({
  fips: "41039", county: "Lane County", state: "OR", status, label: status, checked,
  since: null, expires: null, sourceUpdated: null,
  sourceName: "Fixture issuer", sourceUrl: "https://www.example.gov/feed",
  officialUrl: "https://www.example.gov/status", ...extra,
});
export const source = (id, fetch, extra = {}) => ({
  id, state: "OR", coverage: "live", scope: "county", cadence: { kind: "hourly" }, mode: "full",
  expectedFips: ["41039"], stack: "HTML", sourceName: id, sourceUrl: "https://www.example.gov/feed", officialUrl: "https://www.example.gov/status",
  fetch, ...extra,
});
