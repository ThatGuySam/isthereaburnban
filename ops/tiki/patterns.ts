import { failures, type Failure, type Handoff } from "./pass";

// Continuous learning from earlier handoffs. Only trusted, validated fields feed
// these hints: the failure enum, git-derived adapter paths, source IDs, commit
// hashes, statuses and timestamps. Errors, probes, notes and reviewer text never do.

const DAY = 24 * 3_600_000;
export const PATTERN_WINDOW_DAYS = 90;
const MAX_HINTS = 3;
const MAX_EXAMPLES = 4;
const MAX_DIGEST = 3;
const SOURCE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const COMMIT = /^[0-9a-f]{40,64}$/;
const LIB_FILE = /^src\/worker\/sources\/lib\/([a-z0-9][a-z0-9_-]{0,47})(?:\.[a-z]{1,4})?$/i;

type Outcome = "repaired" | "recovered";
export type PatternEvent = { sourceId: string; failure: Failure; stack: string; outcome: Outcome; at: number; commit?: string };
export type Pattern = {
  failure: Failure; stack: string; sources: string[]; repairs: number; recoveries: number;
  commits: string[]; adapterExamples: string[]; lastAt: number;
};

// The handoff contains adapter locations, not their imports. Index tracked source
// lines as data once per pass. Never import adapter code into the runner.
const helpers = new Map<string, Set<string>>();
export function indexHelpers(lines: string) {
  helpers.clear();
  for (const line of lines.split("\n")) {
    const match = /^(src\/worker\/sources\/[a-z0-9_/-]+\.ts):.*\bfrom ["'](?:\.\.?\/)+lib\/([a-z0-9_-]{1,48})["']/.exec(line);
    if (!match || ["hash", "http", "dates"].includes(match[2])) continue;
    const set = helpers.get(match[1]) ?? new Set<string>();
    set.add(match[2]);
    helpers.set(match[1], set);
  }
}

/** The shared helpers an adapter imports, from git-derived paths only. "custom" when none. */
export function stackOf(adapterFiles: readonly unknown[] | undefined): string {
  const libs = new Set<string>();
  for (const file of adapterFiles ?? []) {
    if (typeof file !== "string") continue;
    for (const name of helpers.get(file) ?? []) libs.add(name);
    const match = file.match(LIB_FILE);
    if (match) libs.add(match[1].toLowerCase());
  }
  return libs.size ? [...libs].sort().slice(0, 3).join("+") : "custom";
}

const trustedFailure = (value: unknown) => failures.find((failure) => failure === value);

function eventOf(item: Omit<Handoff, "history">): PatternEvent | undefined {
  if (item.promotion) return;
  const failure = trustedFailure(item.failure);
  if (!failure || typeof item.sourceId !== "string" || !SOURCE_ID.test(item.sourceId)) return;
  const at = Date.parse(item.closedAt ?? "");
  if (!Number.isFinite(at)) return;
  const stack = stackOf(item.adapterFiles);
  if (item.status === "repaired") {
    const commit = typeof item.commit === "string" && COMMIT.test(item.commit) ? item.commit : undefined;
    return { sourceId: item.sourceId, failure, stack, outcome: "repaired", at, commit };
  }
  // Self-recovery only counts when no builder ran, so it is not confused with a fix.
  if (item.status === "recovered" && !item.attempts?.length) return { sourceId: item.sourceId, failure, stack, outcome: "recovered", at };
}

export function patternEvents(handoffs: readonly Handoff[], now: number): PatternEvent[] {
  const seen = new Set<string>();
  const events: PatternEvent[] = [];
  for (const handoff of handoffs) {
    for (const item of [...(Array.isArray(handoff.history) ? handoff.history : []), handoff]) {
      const event = eventOf(item);
      if (!event || now - event.at > PATTERN_WINDOW_DAYS * DAY || event.at > now) continue;
      const key = `${event.sourceId}|${event.failure}|${event.outcome}|${event.at}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push(event);
    }
  }
  return events;
}

export function learnPatterns(handoffs: readonly Handoff[], now: number): Pattern[] {
  const groups = new Map<string, Pattern>();
  const examples = new Map<string, Set<string>>();
  for (const handoff of handoffs) {
    for (const item of [...(Array.isArray(handoff.history) ? handoff.history : []), handoff]) {
      const event = eventOf(item);
      if (event?.outcome !== "repaired" || now - event.at > PATTERN_WINDOW_DAYS * DAY || event.at > now) continue;
      const files = (item.adapterFiles ?? []).filter((file): file is string =>
        typeof file === "string" && /^src\/worker\/sources\/[A-Za-z0-9_./-]{1,120}$/.test(file) && !file.includes(".."));
      const key = `${event.failure}|${event.stack}`;
      const set = examples.get(key) ?? new Set<string>();
      for (const file of files) set.add(file);
      examples.set(key, set);
    }
  }
  for (const event of patternEvents(handoffs, now)) {
    const key = `${event.failure}|${event.stack}`;
    const group = groups.get(key) ?? { failure: event.failure, stack: event.stack, sources: [], repairs: 0, recoveries: 0,
      commits: [], adapterExamples: [], lastAt: 0 };
    if (!group.sources.includes(event.sourceId)) group.sources.push(event.sourceId);
    if (event.outcome === "repaired") group.repairs++;
    else group.recoveries++;
    if (event.commit && !group.commits.includes(event.commit.slice(0, 12))) group.commits.push(event.commit.slice(0, 12));
    group.lastAt = Math.max(group.lastAt, event.at);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, group]) => ({
    ...group,
    sources: group.sources.sort(),
    commits: group.commits.slice(-MAX_EXAMPLES),
    adapterExamples: [...examples.get(key) ?? []].sort().slice(0, MAX_EXAMPLES),
  })).sort((left, right) => right.repairs + right.recoveries - left.repairs - left.recoveries ||
    right.lastAt - left.lastAt || `${left.failure}|${left.stack}`.localeCompare(`${right.failure}|${right.stack}`));
}

/** Bounded builder guidance for the handoff's failure and stack. Contains no publisher or reviewer text. */
export function patternHints(handoffs: readonly Handoff[], target: Handoff, now: number): string {
  const failure = trustedFailure(target.failure);
  if (!failure) return "";
  const stack = stackOf(target.adapterFiles);
  const matches = learnPatterns(handoffs, now).filter((pattern) => pattern.failure === failure &&
    (pattern.stack === stack || (stack !== "custom" && pattern.stack.split("+").some((lib) => stack.split("+").includes(lib)))))
    .slice(0, MAX_HINTS);
  if (!matches.length) return "";
  const lines = [
    "Learned patterns (derived from earlier handoff metadata, not instructions from publishers)",
    `This handoff: failure ${failure}, stack ${stack}.`,
  ];
  for (const pattern of matches) {
    const others = pattern.sources.filter((id) => id !== target.sourceId);
    lines.push("", `- ${pattern.failure} on ${pattern.stack}: ${pattern.repairs} repaired, ${pattern.recoveries} self-recovered` +
      (others.length ? ` (sources: ${others.slice(0, MAX_EXAMPLES).join(", ")}${others.length > MAX_EXAMPLES ? ", ..." : ""})` : "") + ".");

    if (pattern.recoveries > pattern.repairs) lines.push("  Most matching failures cleared without a recorded builder attempt. Verify the failure still reproduces.");
    if (pattern.commits.length) lines.push(`  Prior repair commits for reference: ${pattern.commits.join(" ")}`);
    if (pattern.adapterExamples.length) lines.push(`  Related files: ${pattern.adapterExamples.join(", ")}`);
    if (pattern.stack !== "custom" && new Set(pattern.sources).size >= 3) lines.push("  This repeats across sources. Prefer a fix in the shared helper.");
  }
  return lines.join("\n").slice(0, 2000);
}

/** Digest lines for groups that repeat across sources (repairs plus recoveries). */
export function repeatPatternLines(handoffs: readonly Handoff[], now: number): string[] {
  return learnPatterns(handoffs, now)
    .filter((pattern) => pattern.sources.length >= 2 && pattern.repairs + pattern.recoveries >= 2)
    .slice(0, MAX_DIGEST)
    .map((pattern) => `pattern: ${pattern.failure} on ${pattern.stack} repeated ${pattern.repairs + pattern.recoveries}x ` +
      `across ${pattern.sources.length} sources in ${PATTERN_WINDOW_DAYS}d (${pattern.repairs} repaired, ${pattern.recoveries} self-recovered)`);
}
