import { AsyncLocalStorage } from "node:async_hooks";
import type { HtmlParts } from "./lib/html";
import { sha256 } from "./lib/hash";

// A poll can fetch several pages concurrently. Never mix observations between polls.
// Only retain the hash, not publisher text, URLs, or arbitrary field names.
const shapes = new AsyncLocalStorage<Set<string>>();

export function observeHtml(parts: HtmlParts) {
  const set = shapes.getStore();
  if (!set || set.size >= 32) return;
  const tags = new Set(parts.blocks.slice(0, 256).map(b => b.tag));
  const widths = parts.tables.slice(0, 16).map(t => t.rows[0]?.length ?? 0);
  set.add("html:" + [...tags].sort().join(",") + "/" + widths.sort().join(","));
}

export function observeGrid(rows: { tag: string }[][], wrapped: boolean) {
  const set = shapes.getStore();
  if (!set || set.size >= 32) return;
  const tags = new Set(rows.slice(0, 8).flatMap(row => row.slice(0, 64).map(cell => cell.tag)));
  set.add("grid:" + Number(wrapped) + "/" + [...tags].sort().join(","));
}

export function observeFields(kind: "json" | "arcgis", record: unknown) {
  const set = shapes.getStore();
  if (!set || set.size >= 32 || !record || typeof record !== "object" || Array.isArray(record)) return;
  const keys = Object.keys(record);
  if (keys.length && keys.length <= 128) set.add(kind + JSON.stringify(keys.sort()).slice(0, 4096));
}

export async function observePoll<T>(fetch: () => Promise<T>) {
  const set = new Set<string>();
  const result = await shapes.run(set, fetch);
  const signature = set.size && set.size < 32 ? await sha256(JSON.stringify([...set].sort())) : undefined;
  return { result, signature };
}
