import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { SOURCES } from "../src/worker/sources/registry";
import type { ActiveSource } from "../src/worker/sources/types";
import { RuleChangedError } from "../src/worker/sources/statutory-fallback";
import { HttpError } from "../src/worker/sources/lib/http";

/**
 * Rechecks the dated local reviews against their official documents and renews exact matches.
 *
 *   bun scripts/renew-reviews.ts check <results.json> [id ...]   read each publisher, save the outcomes
 *   bun scripts/renew-reviews.ts apply <results.json>            move `reviewedAt` for the matches only
 *
 * A match means this run read the publisher's own document and it reproduced the reviewed digest.
 * A changed, missing or unreadable document keeps its old date and is left for a person.
 * An interrupted check resumes from its results file.
 */

export type Outcome = "match" | "changed" | "unread";
export type Recheck = { outcome: Outcome; checkedAt: string; detail?: string };
type Reviews = Record<string, [reviewedAt: string, fingerprint: string, fixture: string]>;

const REVIEWS = new URL("../src/worker/sources/lib/local-reviews.json", import.meta.url);
const readJson = <T>(path: string | URL): T => JSON.parse(readFileSync(path, "utf8"));
/** Publishers read at once. Pages on one host are read one at a time, with a pause between them. */
const HOSTS_AT_ONCE = 8;
const HOST_PAUSE_MS = 2_000;

export async function recheck(source: Pick<ActiveSource, "fetch">, now = new Date()): Promise<Recheck> {
  const checkedAt = now.toISOString();
  try {
    const result = await source.fetch({ now });
    const { routes, fallback } = "rows" in result ? result : {};
    if (!fallback && routes?.some(({ id, status }) => id === "publisher" && status === "ok")) return { outcome: "match", checkedAt };
    return { outcome: "unread", checkedAt, detail: fallback?.reason ?? "The publisher's document was not read" };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const changed = error instanceof RuleChangedError || error instanceof HttpError && (error.status === 404 || error.status === 410);
    return { outcome: changed ? "changed" : "unread", checkedAt, detail };
  }
}

/** Moves the date of each match to the day it was read. Everything else keeps its review as it was. */
export function renew(reviews: Reviews, results: Record<string, Recheck>): Reviews {
  return Object.fromEntries(Object.entries(reviews).map(([id, review]) => {
    const result = results[id];
    if (result?.outcome !== "match") return [id, review];
    const day = `${result.checkedAt.slice(0, 10)}T00:00:00.000Z`;
    return [id, day > review[0] ? [day, review[1], review[2]] : review];
  }));
}

/** One review per line, as the file is kept. */
export const formatReviews = (reviews: Reviews) =>
  `{\n${Object.entries(reviews).map(([id, review]) => `  ${JSON.stringify(id)}: [${review.map((part) => JSON.stringify(part)).join(", ")}]`).join(",\n")}\n}\n`;

async function check(path: string, ids: string[]) {
  const reviews: Reviews = readJson(REVIEWS);
  const results: Record<string, Recheck> = existsSync(path) ? readJson(path) : {};
  const wanted = new Set(ids.length ? ids : Object.keys(reviews));
  const hosts = new Map<string, ActiveSource[]>();
  for (const source of SOURCES as ActiveSource[]) {
    if (!wanted.has(source.id) || !reviews[source.id] || results[source.id]) continue;
    const { host } = new URL(source.sourceUrl);
    hosts.set(host, [...hosts.get(host) ?? [], source]);
  }
  // Longest first, so one busy host does not run alone at the end.
  const queue = [...hosts.values()].sort((a, b) => b.length - a.length);
  await Promise.all(Array.from({ length: HOSTS_AT_ONCE }, async () => {
    for (let group = queue.shift(); group; group = queue.shift()) {
      for (const source of group) {
        results[source.id] = await recheck(source);
        writeFileSync(path, JSON.stringify(results, null, 1) + "\n");
        await new Promise((resolve) => setTimeout(resolve, HOST_PAUSE_MS));
      }
    }
  }));
  const count = (outcome: Outcome) => Object.values(results).filter((result) => result.outcome === outcome).length;
  console.log(`match ${count("match")} · changed ${count("changed")} · unread ${count("unread")}`);
}

if (process.argv[1]?.endsWith("renew-reviews.ts")) {
  const [command, path, ...ids] = process.argv.slice(2);
  if (command === "check" && path) await check(path, ids);
  else if (command === "apply" && path) {
    writeFileSync(REVIEWS, formatReviews(renew(readJson(REVIEWS), readJson(path))));
  } else throw new Error("Usage: renew-reviews.ts check|apply <results.json> [id ...]");
}
