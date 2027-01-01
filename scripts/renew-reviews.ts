import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { SOURCES } from "../src/worker/sources/registry";
import type { ActiveSource } from "../src/worker/sources/types";
import { RuleChangedError } from "../src/worker/sources/statutory-fallback";
import { fetchSource, HttpError, isSourceUnavailable } from "../src/worker/sources/lib/http";

/**
 * Rechecks the dated local reviews against their official documents and renews exact matches.
 *
 *   bun scripts/renew-reviews.ts check <results.json> [id ...]   read each publisher, save the outcomes
 *   bun scripts/renew-reviews.ts apply <results.json>            move `reviewedAt` for the matches only
 *
 * A match means this run read the publisher's own document and it reproduced the reviewed digest.
 * An old PDF can stay online after its replacement, so a PDF with a separate official page must also
 * still be linked there. A changed, missing, unlinked or unreadable document keeps its old date and
 * is left for a person. So does a rule edited since it was checked.
 * An interrupted check resumes from its results file.
 */

const OUTCOMES = ["match", "changed", "unlinked", "unread"] as const;
export type Recheck = { outcome: (typeof OUTCOMES)[number]; checkedAt: string; detail?: string };
/** The fingerprint ties a result to the rule, scope and evidence it was checked against. */
type Results = Record<string, Recheck & { fingerprint: string }>;
type Reviews = Record<string, [reviewedAt: string, fingerprint: string, fixture: string]>;

const REVIEWS = new URL("../src/worker/sources/lib/local-reviews.json", import.meta.url);
const readJson = <T>(path: string | URL): T => JSON.parse(readFileSync(path, "utf8"));
/** Publishers read at once. Pages on one host are read one at a time, with a pause between them. */
const HOSTS_AT_ONCE = 8;
const HOST_PAUSE_MS = 2_000;

const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const page = (url: string) => url.replace(/#.*$/, "");

/**
 * Whether a page links to the document, on any host, by its path or its CivicPlus document number.
 * A query counts too, unless the path already names a PDF. The same file name in another folder is
 * no match, because that is how a replacement is often posted.
 */
export async function linksDocument(response: Response, pageUrl: string, documentUrl: string): Promise<boolean> {
  const key = (url: string) => {
    const { pathname, search } = new URL(url.replaceAll("&amp;", "&"), pageUrl);
    let path = pathname;
    try { path = decodeURIComponent(path); } catch { /* A stray percent sign: compare the path as written. */ }
    path = path.toLowerCase().replace(/\/$/, "");
    return path.match(/\/documentcenter\/view\/\d+/)?.[0] ?? (path.endsWith(".pdf") ? path : path + search);
  };
  const wanted = key(documentUrl);
  let found = false;
  await new HTMLRewriter().on("a[href], iframe[src], embed[src], object[data]", {
    element(link) {
      const url = link.getAttribute("href") ?? link.getAttribute("src") ?? link.getAttribute("data") ?? "";
      if (URL.canParse(url, pageUrl) && key(url) === wanted) found = true;
    },
  }).transform(response).text();
  return found;
}

export async function recheck(source: Pick<ActiveSource, "fetch" | "sourceUrl" | "officialUrl" | "review">, now = new Date()): Promise<Recheck> {
  const checkedAt = now.toISOString();
  try {
    const result = await source.fetch({ now });
    const { routes, fallback } = "rows" in result ? result : {};
    if (fallback || !routes?.some(({ id, status }) => id === "publisher" && status === "ok")) {
      return { outcome: "unread", checkedAt, detail: fallback?.reason ?? "The publisher's document was not read" };
    }
    if (!source.review?.pinned.includes(": pdf SHA-256") || page(source.officialUrl) === page(source.sourceUrl)) return { outcome: "match", checkedAt };
  } catch (error) {
    const detail = message(error);
    // A connection that drops partway through a document is reported as a changed rule, with the real error as its cause.
    const dropped = error instanceof Error && isSourceUnavailable(error.cause);
    const changed = error instanceof RuleChangedError && !dropped || error instanceof HttpError && (error.status === 404 || error.status === 410);
    return { outcome: changed ? "changed" : "unread", checkedAt, detail };
  }
  try {
    const reply = await fetchSource(page(source.officialUrl), { headers: { accept: "text/html" } });
    if (reply.notModified) throw new Error("Unexpected 304");
    const { response } = reply;
    if (await linksDocument(response, response.url || source.officialUrl, source.sourceUrl)) return { outcome: "match", checkedAt };
    return { outcome: "unlinked", checkedAt, detail: `The PDF is unchanged, but ${page(source.officialUrl)} does not link to it` };
  } catch (error) {
    return { outcome: "unread", checkedAt, detail: `Official page: ${message(error)}` };
  }
}

/** Moves the date of each match to the day it was read. Everything else keeps its review as it was. */
export function renew(reviews: Reviews, results: Results): Reviews {
  return Object.fromEntries(Object.entries(reviews).map(([id, review]) => {
    const result = results[id];
    if (result?.outcome !== "match" || result.fingerprint !== review[1]) return [id, review];
    const day = `${result.checkedAt.slice(0, 10)}T00:00:00.000Z`;
    return [id, day > review[0] ? [day, review[1], review[2]] : review];
  }));
}

/** One review per line, as the file is kept. */
export const formatReviews = (reviews: Reviews) =>
  `{\n${Object.entries(reviews).map(([id, review]) => `  ${JSON.stringify(id)}: [${review.map((part) => JSON.stringify(part)).join(", ")}]`).join(",\n")}\n}\n`;

async function check(path: string, ids: string[]) {
  const reviews: Reviews = readJson(REVIEWS);
  const results: Results = existsSync(path) ? readJson(path) : {};
  const wanted = new Set(ids.length ? ids : Object.keys(reviews));
  const hosts = new Map<string, ActiveSource[]>();
  for (const source of SOURCES as ActiveSource[]) {
    if (!wanted.has(source.id) || !reviews[source.id] || results[source.id]?.fingerprint === reviews[source.id][1]) continue;
    const { host } = new URL(source.sourceUrl);
    hosts.set(host, [...hosts.get(host) ?? [], source]);
  }
  // Longest first, so one busy host does not run alone at the end.
  const queue = [...hosts.values()].sort((a, b) => b.length - a.length);
  await Promise.all(Array.from({ length: HOSTS_AT_ONCE }, async () => {
    for (let group = queue.shift(); group; group = queue.shift()) {
      for (const source of group) {
        results[source.id] = { ...await recheck(source), fingerprint: reviews[source.id][1] };
        writeFileSync(path, JSON.stringify(results, null, 1) + "\n");
        await new Promise((resolve) => setTimeout(resolve, HOST_PAUSE_MS));
      }
    }
  }));
  console.log(OUTCOMES.map((outcome) => `${outcome} ${Object.values(results).filter((result) => result.outcome === outcome).length}`).join(" · "));
}

if (process.argv[1]?.endsWith("renew-reviews.ts")) {
  const [command, path, ...ids] = process.argv.slice(2);
  if (command === "check" && path) await check(path, ids);
  else if (command === "apply" && path) {
    writeFileSync(REVIEWS, formatReviews(renew(readJson(REVIEWS), readJson(path))));
  } else throw new Error("Usage: renew-reviews.ts check|apply <results.json> [id ...]");
}
