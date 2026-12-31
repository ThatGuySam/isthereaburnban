import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { SourceHealth } from "../../src/shared/types";
import { isHeld } from "../../src/worker/sources/lib/blocked-hosts.ts";
import type { Cadence } from "../../src/worker/sources/types";
import { repeatPatternLines } from "./patterns";

export const failures = [
  "transport", "blocked", "moved", "gone", "stale-http", "stale-report",
  "too-large", "rule-changed", "roster", "code", "parse",
] as const;
export type Failure = typeof failures[number];

export function classifyFailure(error: string, sourceUrl?: string): Failure {
  if (error.startsWith("Expired publisher report: ")) return "stale-report";
  const response = error.match(/(https?:\/\/[^\s]+)\s*->\s*(?:blocked \()?HTTP \d+/i);
  if (response && sourceUrl) {
    try {
      // These publishers use subdomains for the same service.
      const domain = (url: string) => new URL(url).hostname.replace(/^www\./, "").match(
        /[^.]+\.(?:co\.uk|org\.uk|gov\.uk|com\.au|[a-z]+)$/i,
      )?.[0] ?? new URL(url).hostname;
      if (domain(response[1]) !== domain(sourceUrl)) return "moved";
    } catch {
      // Old coverage can omit or truncate URLs.
    }
  }
  if (/\bblocked\b|HTTP (?:401|403|451)\b|access denied|captcha|challenge page/i.test(error)) return "blocked";
  if (/rule changed/i.test(error)) return "rule-changed";
  if (/HTTP (?:404|410)\b/i.test(error)) return "gone";
  if (/stale or undated HTTP response/i.test(error)) return "stale-http";
  if (/exceeded [\d,]+ bytes/i.test(error)) return "too-large";
  if (/missing \d+ counties|unexpected or duplicate county|no county roster/i.test(error)) return "roster";
  if (/invalid redirect value|is not a function|cannot read properties of/i.test(error)) return "code";
  if (/HTTP (?:408|429|5\d\d)\b|timed?\s*out|timeout|aborterror|aborted|socket|network|fetch failed|unable to connect|connection|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|certificate/i.test(error)) return "transport";
  return "parse";
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BACKOFF = [6, 24, 72];
export const PASS_LIMIT = 85 * 60_000;
export const BUILDER_MINUTES = 30;
export const REVIEWER_MINUTES = 10;
export const GATE_MINUTES = 40;
export const DEPLOY_MINUTES = 30;
export const DEPLOY_WINDOW = GATE_MINUTES + DEPLOY_MINUTES;
const MAX_PROBES = 6;
export const iso = (ms: number) => new Date(ms).toISOString();
const time = (date?: string | null) => date ? Date.parse(date) : NaN;
export const day = (ms: number) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit",
}).format(ms);

export type CoverageSource = Pick<SourceHealth,
  "id" | "state" | "mode" | "ok" | "error" | "officialUrl" | "failedSince" | "lastAttemptedAt" | "lastSuccessfulAt"
> & { sourceUrl?: string; cadence?: Cadence | null; failure?: Failure };

type Status = "open" | "building" | "reviewing" | "accepted" | "repaired" | "recovered" | "manual" | "needs-sam";
export type Attempt = {
  n: number; at: string; builder: string; buildReceipt?: string; gate: string | null; review: string | null; reviewReasons?: string[];
};
export type Probe = {
  at: string; httpStatus: number; finalUrl: string; bytes: number; sha256: string; body: string;
  requestedUrl?: string; userAgent?: string; error?: string;
};
type LocalResult = { ok: true } | { ok: false; error: string; failure: Failure | "infrastructure" };
export type Handoff = {
  schema: 1; key: string; sourceId: string; state: string; mode: CoverageSource["mode"];
  cadence: Cadence; sourceUrl?: string; officialUrl?: string; adapterFiles: string[];
  failure: Failure; error: string; fingerprint: string; failedSince: string;
  lastAttemptedAt?: string | null; lastSuccessfulAt?: string | null;
  openedAt: string; status: Status; attempts: Attempt[]; nextAttemptAt: string;
  seatLimitRetries?: string[];
  probe?: Probe; localRun?: LocalResult; triagedAt?: string; triageHeldAt?: string;
  history: Omit<Handoff, "history">[];
  note?: string; closedAt?: string; acceptedAt?: string; commit?: string;
  remoteCommit?: string;
  deployGateRequired?: true;
  liveFailures?: number; liveChecks?: string[]; promotion?: string;
};

export type Deployment = { at: string; commit: string; failing: string[]; healthy: string[] };
export type BuildResult =
  | { kind: "accepted" | "manual"; commit: string; deployGateRequired?: true }
  | { kind: "wait" | "failed" | "defer" | "late" | "active"; reason: string }
  | { kind: "needs-sam"; reason: string; remoteCommit?: string };

export type PassEffects = {
  now(): number;
  coverage(): Promise<CoverageSource[]>;
  saveCoverage(sources: CoverageSource[]): void;
  coverageFailures(error?: string): number;
  handoffs(): Handoff[];
  handoffUnreadable?(sourceId: string): boolean;
  save(handoff: Handoff): void;
  adapterFiles(id: string): string[];
  triage(handoff: Handoff): Promise<{ probe?: Probe; localRun: LocalResult }>;
  buildsToday(at: number): number;
  resume?(handoff: Handoff): boolean;
  build(handoff: Handoff): Promise<BuildResult>;
  deployment(): Deployment | undefined;
  previousDayCoverage?(attempt: number): CoverageSource[];
  deploy(): Promise<void>;
  regression(note: string, sourceIds: string[]): void | Promise<void>;
  verifyRollback?(sources: CoverageSource[]): void;
  verifyPromotions?(sources: CoverageSource[], deployment: Deployment | undefined, now: number): void;
  prepareWork?(): Promise<number>;
  workBlocked?(): boolean;
  buildersBlocked?(): boolean;
  promote?(sources: CoverageSource[], builds: number, takeProbe: () => boolean): Promise<Handoff[]>;
  digest(lines: string[]): void;
  print(line: string): void;
};

export type PassOptions = {
  source?: string; dryRun: boolean; autoDeploy: boolean; maxPerPass: number; maxPerDay: number;
};

export function recordTriage(handoff: Handoff, result: Awaited<ReturnType<PassEffects["triage"]>>, now: number) {
  Object.assign(handoff, result, { triagedAt: iso(now) });
  if (!result.localRun.ok && result.localRun.failure === "infrastructure") {
    handoff.triageHeldAt ??= handoff.triagedAt;
    handoff.nextAttemptAt = iso(now + HOUR);
  } else {
    delete handoff.triageHeldAt;
  }
}

function failureOf(source: CoverageSource): Failure {
  return source.failure ?? classifyFailure(source.error ?? "", source.sourceUrl);
}

/** Its publisher is on the blocked list, so no check or repair is tried until the line is removed. */
const held = (source: CoverageSource) => !source.ok && isHeld(source.sourceUrl, failureOf(source));

export function fingerprint(failure: Failure, error: string): string {
  const normalized = error.toLowerCase().replace(/(https?:\/\/[^\s?#]+)\?[^\s]*/g, "$1")
    .replace(/\d+/g, "#");
  return createHash("sha256").update(`${failure}|${normalized}`).digest("hex").slice(0, 12);
}

// The Worker enqueues the hourly source run at :07 UTC.
const CRON_OFFSET = 7 * 60_000;
const hourlyRun = (at: number) => Math.floor((at - CRON_OFFSET) / HOUR);

function slots(cadence: Cadence, first: number, last: number, limit: number, includeFirst = true) {
  if (!(last >= first)) return 0;
  const firstHour = hourlyRun(first);
  const lastHour = hourlyRun(last);
  if (cadence.kind === "hourly") return Math.min(limit, 1 + lastHour - firstHour);

  const clock = new Intl.DateTimeFormat("en-CA", {
    timeZone: cadence.zone, dateStyle: "short", timeStyle: "short", hourCycle: "h23",
  });
  const found = new Set<string>();
  for (let hour = lastHour; hour >= firstHour && found.size < limit; hour--) {
    const at = hour * HOUR + CRON_OFFSET;
    const local = clock.format(at);
    const hourOf = (ms: number) => Number(clock.formatToParts(ms).find(({ type }) => type === "hour")?.value);
    const current = hourOf(at);
    const previous = hourOf(at - HOUR);
    const scheduled = cadence.hours.findLast((entry) => entry <= current);
    // DST can skip a scheduled hour. The Worker polls when that local window first becomes due.
    if ((includeFirst && hour === firstHour) ||
        (scheduled !== undefined && (previous < scheduled || previous > current))) found.add(local);
  }
  return found.size;
}

export function hasScheduledAttempt(cadence: Cadence, after: number, through: number) {
  const nextRun = (hourlyRun(after) + 1) * HOUR + CRON_OFFSET;
  return slots(cadence, nextRun, through, 1, false) > 0;
}

function localMinute(clock: Intl.DateTimeFormat, at: number) {
  const [hour, minute] = clock.format(at).split(":").map(Number);
  return hour * 60 + minute;
}

export function ready(source: CoverageSource, now: number): boolean {
  if (source.ok || source.mode === "manual" || !source.cadence || !source.error) return false;
  const first = time(source.failedSince ?? source.lastAttemptedAt);
  const last = time(source.lastAttemptedAt ?? source.failedSince);
  const age = now - first;
  if (!(age >= 0 && last >= first && last <= now)) return false;

  switch (failureOf(source)) {
    case "rule-changed":
    case "code": return true;
    case "transport":
    case "stale-report":
    case "stale-http": return age >= DAY;
    case "blocked": return age >= 3 * DAY;
    case "parse": {
      const hourly = source.cadence.kind === "hourly";
      const required = hourly ? 3 : 2;
      return (!hourly || age >= 3 * HOUR) && slots(source.cadence, first, last, required) >= required;
    }
    default: return slots(source.cadence, first, last, 2) >= 2;
  }
}

export function terminal(status: Status): boolean {
  return ["repaired", "recovered", "manual", "needs-sam"].includes(status);
}

function close(handoff: Handoff, status: Status, now: number, note?: string) {
  Object.assign(handoff, { status, note, closedAt: iso(now) });
}

function reconcile(source: CoverageSource, old: Handoff | undefined, now: number, effects: PassEffects) {
  if (old?.status === "accepted") return old;
  if (source.mode === "manual" || source.ok) {
    if (old && !terminal(old.status)) close(old, source.mode === "manual" ? "manual" : "recovered", now);
    return old;
  }
  // An open handoff waits unchanged, so it can resume or recover once the host is off the list.
  if (held(source)) return old;
  const { cadence, error } = source;
  if (!cadence || !error) return old;
  const failure = failureOf(source);
  const hash = fingerprint(failure, error);
  if (old?.fingerprint === hash && ["manual", "needs-sam"].includes(old.status)) return old;
  if (old?.fingerprint === hash && !terminal(old.status)) {
    Object.assign(old, { error, mode: source.mode, sourceUrl: source.sourceUrl, officialUrl: source.officialUrl, cadence,
      lastAttemptedAt: source.lastAttemptedAt, lastSuccessfulAt: source.lastSuccessfulAt });
    return old;
  }
  const repeat = old?.status === "repaired" && old.fingerprint === hash &&
    now - time(old.closedAt) <= 14 * DAY && time(source.lastAttemptedAt) > time(old.closedAt);
  if (!repeat && !ready(source, now)) return old;

  const { history = [], ...previous } = old ?? {};
  const open = old && !terminal(old.status) ? old : undefined;
  const openHistory = history.slice(history.findLastIndex((item) => terminal(item.status)) + 1);
  const resetUsed = open && openHistory.some((item, index) =>
    item.fingerprint !== (openHistory[index + 1] ?? open).fingerprint);
  const carry = open && (open.fingerprint === hash || resetUsed);
  const attempts = carry ? open.attempts.map((attempt) => ({ ...attempt })) : [];
  const next: Handoff = {
    schema: 1, key: `${source.id}:${hash}`, sourceId: source.id, state: source.state, mode: source.mode,
    cadence, sourceUrl: source.sourceUrl, officialUrl: source.officialUrl, adapterFiles: effects.adapterFiles(source.id),
    failure, error, fingerprint: hash, failedSince: source.failedSince ?? source.lastAttemptedAt ?? iso(now),
    lastAttemptedAt: source.lastAttemptedAt, lastSuccessfulAt: source.lastSuccessfulAt,
    triagedAt: old?.triagedAt ?? old?.probe?.at,
    openedAt: iso(now), status: "open", attempts, nextAttemptAt: carry ? open.nextAttemptAt : iso(now),
    seatLimitRetries: carry ? open.seatLimitRetries : undefined,
    history: old ? [...history, previous as Omit<Handoff, "history">] : [],
  };
  if (repeat) close(next, "needs-sam", now, "Same failure returned within 14 days of repair");
  else if (attempts.length >= 3) close(next, "needs-sam", now, "Repair attempt budget exhausted");
  return next;
}

export function verify(handoff: Handoff, source: CoverageSource, deploy: Deployment | undefined, now: number) {
  if (handoff.status !== "accepted" || !deploy || time(deploy.at) <= time(handoff.acceptedAt)) return;
  const checked = source.lastAttemptedAt;
  if (!checked || time(checked) <= Math.max(time(deploy.at), time(handoff.acceptedAt))) return;
  if (source.ok) {
    close(handoff, "repaired", now);
    return;
  }
  const checks = handoff.liveChecks ??= [];
  if (!checks.includes(checked)) checks.push(checked);
  if (checks.length < 2) return;
  handoff.liveFailures = (handoff.liveFailures ?? 0) + 1;
  handoff.liveChecks = [];
  handoff.note = "Fix failed live";
  if (handoff.liveFailures >= 2 || handoff.attempts.length >= 3) {
    close(handoff, "needs-sam", now, handoff.note);
  } else {
    handoff.status = "open";
    handoff.nextAttemptAt = iso(now + (BACKOFF[handoff.attempts.length - 1] ?? 6) * HOUR);
  }
}

export async function finishBuild(handoff: Handoff, build: PassEffects["build"], now: () => number) {
  let result: BuildResult;
  try {
    result = await build(handoff);
  } catch (error) {
    result = { kind: "wait", reason: error instanceof Error ? error.message : String(error) };
  }
  const finished = now();
  switch (result.kind) {
    case "accepted":
    case "manual":
      Object.assign(handoff, { commit: result.commit, acceptedAt: iso(finished), note: undefined,
        deployGateRequired: result.deployGateRequired });
      if (result.kind === "manual") close(handoff, "manual", finished);
      else handoff.status = "accepted";
      break;
    case "needs-sam":
      Object.assign(handoff, { remoteCommit: result.remoteCommit });
      close(handoff, "needs-sam", finished, result.reason);
      break;
    case "active":
      handoff.note = result.reason;
      break;
    case "defer":
    case "late":
      Object.assign(handoff, { status: "open", note: result.reason });
      break;
    case "failed":
    case "wait":
      if (result.kind === "failed" && handoff.attempts.length >= 3) close(handoff, "needs-sam", finished, result.reason);
      else {
        handoff.status = "open";
        handoff.note = result.reason;
        handoff.nextAttemptAt = iso(finished + (BACKOFF[Math.max(0, handoff.attempts.length - 1)] ?? 72) * HOUR);
      }
      break;
  }
  return result.kind;
}

function digestLines(handoffs: Handoff[], sources: CoverageSource[], now: number, failures: number,
  deployed: Deployment | undefined, manualDeploy: boolean) {
  const lines: string[] = [];
  let awaitingDeploy = false;
  for (const handoff of handoffs.sort((left, right) => left.sourceId.localeCompare(right.sourceId))) {
    const { sourceId, status, failure, commit, note, closedAt, promotion } = handoff;
    const label = promotion ? `promote/${promotion}` : sourceId;
    if ((status === "accepted" || status === "manual") && commit && /^[0-9a-f]{40,64}$/.test(commit) &&
        (!deployed || time(handoff.acceptedAt) > time(deployed.at))) {
      lines.push(`${label}: ${status} ${commit.slice(0, 12)}${handoff.deployGateRequired ? " (deploy gate required after base changed)" : ""}`);
      awaitingDeploy = true;
    }
    if ((status === "needs-sam" && closedAt && day(time(closedAt)) === day(now)) ||
        note?.startsWith("Fix failed live") || note?.startsWith("mq2 ") || note?.startsWith("First repair awaits review")) {
      lines.push(`${label}: ${status} (${failure})`);
    }
  }
  for (const source of sources) {
    if (held(source)) {
      lines.push(`${source.id}: blocked, not retried`);
      continue;
    }
    if (source.ok || source.mode !== "positive-only" || now - time(source.failedSince) <= 7 * DAY ||
        (failureOf(source) !== "stale-report" && handoffs.some(({ sourceId, status }) => sourceId === source.id && !terminal(status)))) continue;
    lines.push(`${source.id}: failed (${failureOf(source)}, ${Math.floor((now - time(source.failedSince)) / DAY)}d)`);
  }
  lines.push(...repeatPatternLines(handoffs, now));
  if (failures) lines.push(`coverage unreachable (${failures} consecutive ${failures === 1 ? "failure" : "failures"})`);
  if (manualDeploy && awaitingDeploy) lines.push("Run `ops/tiki/repair deploy`");
  return lines;
}

// A midnight poll can precede the publisher's first dated decision. Only discount
// the first poll when yesterday's same scheduled run failed identically and recovered.
function midnightGap(source: CoverageSource) {
  const { cadence, id, error, sourceUrl } = source;
  const at = time(source.lastAttemptedAt);
  return source.ok === false && source.mode === "positive-only" && sourceUrl &&
    cadence?.kind === "daily" && cadence.zone === "America/Los_Angeles" && cadence.hours.includes(0) &&
    time(source.failedSince) === at && Number.isFinite(at) && failureOf(source) === "parse" &&
    error === id + ": no current dated decisions" &&
    new Intl.DateTimeFormat("en-US", { timeZone: cadence.zone, hour: "2-digit", hourCycle: "h23" }).format(at) === "00";
}

export function deploymentRegression(deployment: Deployment, sources: CoverageSource[],
  previousDayCoverage?: PassEffects["previousDayCoverage"]) {
  const deployedAt = time(deployment.at);
  const deployRun = hourlyRun(deployedAt);
  const healthy = new Set(deployment.healthy);
  const failing = sources.filter((source) => {
    const firstFailed = time(source.failedSince ?? source.lastAttemptedAt);
    const lastAttempt = time(source.lastAttemptedAt);
    return source.mode !== "manual" && !source.ok && healthy.has(source.id) && firstFailed > deployedAt &&
      (hourlyRun(firstFailed) > deployRun || hourlyRun(lastAttempt) > deployRun);
  });
  const broken = failing.filter((source) => failureOf(source) === "code");
  if (broken.length) return { note: `Deploy regression: ${broken[0].id} now fails with code`, sourceIds: broken.map(({ id }) => id) };
  if (failing.length <= 5) return;
  const midnight = failing.find(midnightGap);
  const history = midnight && previousDayCoverage?.(time(midnight.lastAttemptedAt));
  const unexpected = failing.filter((source) => !history || !midnightGap(source) ||
    !history.some((prior) => prior.id === source.id && midnightGap(prior) &&
      prior.sourceUrl === source.sourceUrl && prior.officialUrl === source.officialUrl &&
      hourlyRun(time(prior.lastAttemptedAt)) === hourlyRun(time(source.lastAttemptedAt)) - 24 &&
      time(source.lastSuccessfulAt) > time(prior.lastAttemptedAt) && time(source.lastSuccessfulAt) <= deployedAt));
  if (unexpected.length > 5) {
    return { note: "Deploy regression: more than five additional sources are failing",
      sourceIds: unexpected.map(({ id }) => id) };
  }
}

export async function runPass(options: PassOptions, effects: PassEffects, started = effects.now()) {
  const inTime = () => effects.now() < started + PASS_LIMIT;
  let probes = 0;
  const takeProbe = () => {
    if (!inTime() || probes >= MAX_PROBES) return false;
    probes++;
    return true;
  };
  const deferUntilPublication = (handoff: Handoff) => {
    const { cadence } = handoff;
    if (cadence.kind !== "daily") return false;
    const now = effects.now();
    const firstMinute = Math.min(...cadence.hours) * 60;
    const clock = new Intl.DateTimeFormat("sv-SE", {
      timeZone: cadence.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    if (localMinute(clock, now) >= firstMinute) return false;

    // Walk UTC minutes so a skipped or repeated local hour resolves to the first eligible instant.
    const minuteMs = 60_000;
    let opening = Math.floor(now / minuteMs) * minuteMs;
    do {
      opening += minuteMs;
    } while (localMinute(clock, opening) < firstMinute);
    handoff.nextAttemptAt = iso(opening);
    effects.save(handoff);
    return true;
  };
  let handoffs = new Map(effects.handoffs().map((entry) => [entry.sourceId, entry]));
  let sources: CoverageSource[];
  try {
    sources = await effects.coverage();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const count = effects.coverageFailures(reason);
    if (!options.dryRun && inTime()) {
      effects.digest(digestLines([...handoffs.values()], [], started, count, effects.deployment(), !options.autoDeploy));
    }
    throw error;
  }
  effects.coverageFailures();
  effects.saveCoverage(sources);
  if (!options.dryRun) effects.verifyRollback?.(sources);
  if (options.source && !sources.some(({ id }) => id === options.source)) throw new Error(`Unknown coverage source: ${options.source}`);
  const selected = options.source ? sources.filter(({ id }) => id === options.source) : sources;
  const deployment = effects.deployment();
  const regression = deployment && started - time(deployment.at) <= 2 * HOUR ? deploymentRegression(deployment, sources, effects.previousDayCoverage) : undefined;
  for (const source of options.dryRun ? selected : sources) {
    if (effects.handoffUnreadable?.(source.id)) continue;
    const handoff = reconcile(source, handoffs.get(source.id), started, effects);
    if (!handoff) continue;
    if (!options.autoDeploy || !regression) verify(handoff, source, deployment, started);
    handoffs.set(source.id, handoff);
    effects.save(handoff);
  }
  if (regression && !options.dryRun) await effects.regression(regression.note, regression.sourceIds);
  if (!regression && !options.dryRun) effects.verifyPromotions?.(sources, deployment, started);
  let builds = 0;
  if (effects.prepareWork) {
    builds = await effects.prepareWork();
    handoffs = new Map(effects.handoffs().map((entry) => [entry.sourceId, entry]));
  }
  const workBlocked = () => effects.workBlocked?.() === true;
  const candidates = workBlocked() ? [] : [...handoffs.values()].filter((entry) => entry.status === "open" &&
    selected.some((source) => source.id === entry.sourceId && !source.ok && source.mode !== "manual" && !held(source)) &&
    time(entry.nextAttemptAt) <= started);
  candidates.sort((left, right) =>
    Number(right.mode === "full") - Number(left.mode === "full") ||
    time(left.failedSince) - time(right.failedSince) ||
    (left.triagedAt ?? left.probe?.at ?? "").localeCompare(right.triagedAt ?? right.probe?.at ?? "") ||
    left.openedAt.localeCompare(right.openedAt));

  for (const handoff of candidates) {
    if (!inTime() || workBlocked()) break;
    if (effects.resume?.(handoff)) {
      if (!options.dryRun) {
        await finishBuild(handoff, effects.build, effects.now);
        effects.save(handoff);
        continue;
      }
      if (handoff.cadence.kind === "daily") continue;
    }
    if (deferUntilPublication(handoff)) continue;
    if (!options.dryRun && effects.buildersBlocked?.()) continue;
    const budgetSpent = !options.dryRun && (builds >= options.maxPerPass ||
      effects.buildsToday(effects.now()) >= options.maxPerDay);
    // A due infrastructure recheck uses the probe allowance, never a build slot.
    if (budgetSpent && !handoff.triageHeldAt) continue;
    if (!takeProbe()) continue;
    const triage = await effects.triage(handoff);
    recordTriage(handoff, triage, effects.now());
    effects.save(handoff);
    if (handoff.triageHeldAt) {
      effects.print(`${handoff.sourceId}: triage infrastructure hold`);
      continue;
    }
    if (triage.localRun.ok) {
      handoff.nextAttemptAt = iso(effects.now() + (handoff.cadence.kind === "hourly" ? HOUR : DAY));
      effects.save(handoff);
      effects.print(`${handoff.sourceId}: local run passed, waiting for another slot`);
      continue;
    }
    // A working parser cannot make an expired upstream report current.
    if (handoff.mode === "positive-only" && handoff.failure === "stale-report" &&
        triage.localRun.failure === "stale-report") {
      handoff.nextAttemptAt = iso(effects.now() + DAY);
      effects.save(handoff);
      effects.print(`${handoff.sourceId}: publisher report expired, checking again tomorrow`);
      continue;
    }
    if (triage.localRun.failure === "transport" && started - time(handoff.failedSince) < DAY) {
      handoff.nextAttemptAt = iso(time(handoff.failedSince) + DAY);
      effects.save(handoff);
      effects.print(`${handoff.sourceId}: transport failure; waiting for 24 h`);
      continue;
    }
    if (budgetSpent) {
      effects.print(`${handoff.sourceId}: infrastructure recovered, waiting for build budget`);
      continue;
    }
    effects.print(`${handoff.sourceId}: ${options.dryRun ? "would build" : "build candidate"} (${handoff.failure})`);
    if (options.dryRun || !inTime()) continue;
    const latest = (await effects.coverage()).find(({ id }) => id === handoff.sourceId);
    if (!latest) continue;
    const refreshed = reconcile(latest, handoff, effects.now(), effects);
    if (refreshed) {
      handoffs.set(latest.id, refreshed);
      effects.save(refreshed);
    }
    if (!inTime() || refreshed !== handoff || handoff.status !== "open" ||
        fingerprint(failureOf(latest), latest.error ?? "") !== handoff.fingerprint) continue;
    if (deferUntilPublication(handoff)) continue;

    if (await finishBuild(handoff, effects.build, effects.now) !== "late") builds++;
    effects.save(handoff);
  }
  if (!candidates.length && !workBlocked()) effects.print(options.source ? `${options.source}: no repair due` : "No repairs due");
  if (options.dryRun || (!inTime() && !regression)) return;
  const promoted = options.source || regression || workBlocked() ? [] : await effects.promote?.(sources, builds, takeProbe) ?? [];
  const entries = [...handoffs.values(), ...promoted];
  let deployError: string | undefined;
  if (!workBlocked() && !effects.buildersBlocked?.() && started + PASS_LIMIT - effects.now() >= DEPLOY_WINDOW * 60_000 && options.autoDeploy && !regression && entries.some((entry) =>
    (!options.source || entry.sourceId === options.source) && (entry.status === "accepted" || entry.status === "manual") && entry.commit &&
    (!deployment || time(entry.acceptedAt) > time(deployment.at)))) {
    try {
      await effects.deploy();
    } catch (error) {
      deployError = error instanceof Error ? error.message : String(error);
    }
  }
  if (!inTime() && !deployError && !regression) return;
  const lines = digestLines(entries, sources, effects.now(), 0, effects.deployment(), !options.autoDeploy);
  if (regression) lines.push("deploy: regression");
  if (deployError) lines.push(`deploy: blocked (${deployError})`);
  effects.digest(lines);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  void import("./runtime").then(({ main }) => main(process.argv.slice(2))).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
