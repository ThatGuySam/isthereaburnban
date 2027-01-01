import type { SourceFailure } from "../../shared/types";
import { BlockedError, HttpError, isSourceUnavailable } from "./lib/http";
import { RuleChangedError } from "./statutory-fallback";
import type { Source } from "./types";

function hasMoved(from: string, to: string): boolean {
  try {
    const original = new URL(from).hostname.replace(/^www\./, "");
    const actual = new URL(to).hostname.replace(/^www\./, "");
    return original !== actual && !original.endsWith(`.${actual}`) && !actual.endsWith(`.${original}`);
  } catch {
    return false;
  }
}

export function classifyFailure(reason: unknown, source: Pick<Source, "sourceUrl">): SourceFailure {
  if (reason instanceof RuleChangedError && reason.cause instanceof HttpError) reason = reason.cause;
  // An expired review leaves the block that made it necessary.
  else if (!(reason instanceof RuleChangedError) && reason instanceof Error && reason.cause instanceof BlockedError) reason = reason.cause;
  const message = reason instanceof Error ? reason.message : String(reason);
  if (message.startsWith("Expired publisher report: ")) return "stale-report";
  // Fallbacks and older heads carry the HTTP helper's message without its error type.
  const http = reason instanceof BlockedError || reason instanceof HttpError ? reason : undefined;
  const saved = typeof reason === "string"
    ? /^(https?:\/\/\S+) -> (?:(blocked) \(HTTP (\d{3})\):|HTTP (\d{3})$)/.exec(reason)
    : null;
  if (http || saved) {
    const url = http?.url ?? saved?.[1] ?? source.sourceUrl;
    const blocked = reason instanceof BlockedError || Boolean(saved?.[2]);
    const status = http?.status ?? Number(saved?.[3] ?? saved?.[4]);
    if (!blocked && (status === 408 || status === 429 || status >= 500)) return "transport";
    if ((blocked || (status >= 300 && status < 500 && status !== 304)) && hasMoved(source.sourceUrl, url)) return "moved";
    if (blocked) return "blocked";
    if (status === 404 || status === 410) return "gone";
  }
  if (reason instanceof RuleChangedError || /reviewed .*rule changed|^Publisher rule changed and needs review$/.test(message)) return "rule-changed";
  if ((reason instanceof TypeError || typeof reason === "string") &&
      /Invalid redirect value|\bis not a function\b|Cannot read properties of (?:undefined|null)/.test(message)) return "code";
  if (isSourceUnavailable(reason) || (typeof reason === "string" && message === "The operation was aborted due to timeout")) return "transport";
  if (message.includes("stale or undated HTTP response")) return "stale-http";
  if (/exceeded \d+ bytes/.test(message)) return "too-large";
  if (/missing \d+ counties|unexpected or duplicate county/.test(message)) return "roster";
  return "parse";
}
