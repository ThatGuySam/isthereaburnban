import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allowedPath, checkFreshness, staticGate } from "./gate";
import { deploymentRegression, classifyFailure, fingerprint, iso, PASS_LIMIT, ready, runPass, type BuildResult, type CoverageSource,
  type Deployment, type Failure, type Handoff, type PassEffects, type PassOptions } from "./pass";

const HOUR = 3_600_000;
const elapsedPassHours = (PASS_LIMIT + 60_000) / HOUR;
const NOW = Date.parse("2026-12-10T18:40:00Z");
const id = "ia-cedar-ema";
const defaults: PassOptions = { dryRun: false, autoDeploy: false, maxPerPass: 2, maxPerDay: 6 };

function cedar(overrides: Partial<CoverageSource> = {}): CoverageSource {
  return {
    id, state: "IA", mode: "full", ok: false, error: "Full source missing 98 counties",
    sourceUrl: "https://county.example/current", cadence: { kind: "hourly" },
    lastAttemptedAt: iso(NOW - 0.5 * HOUR), failedSince: iso(NOW - 96 * HOUR), ...overrides,
  };
}

function harness(source = cedar(), initialTime = NOW) {
  let now = initialTime;
  let sources = [source];
  let nextCoverage: CoverageSource[] | undefined;
  let buildResult: BuildResult = { kind: "failed", reason: "Test failed" };
  let localOk = false;
  let deployed: Deployment | undefined;
  let outage = 0;
  let offline = false;
  const saved = new Map<string, Handoff>();
  const calls: string[] = [];
  const digests: string[][] = [];
  const print: string[] = [];
  const effects: PassEffects = {
    now: () => now,
    coverage: async () => {
      if (offline) throw new Error("coverage unavailable");
      const current = sources;
      if (nextCoverage) {
        sources = nextCoverage;
        nextCoverage = undefined;
      }
      return current;
    },
    saveCoverage: () => calls.push("snapshot"),
    coverageFailures: (error) => outage = error ? outage + 1 : 0,
    handoffs: () => structuredClone([...saved.values()]),
    save: (item) => { saved.set(item.sourceId, structuredClone(item)); },
    adapterFiles: () => ["src/worker/sources/ia/county-status.ts"],
    triage: async () => {
      calls.push("triage");
      return { localRun: localOk ? { ok: true } : { ok: false, failure: "roster", error: "Missing 98 counties" } };
    },
    buildsToday: () => calls.filter((name) => name === "build").length,
    build: async (item) => {
      calls.push("build");
      if (buildResult.kind !== "wait") item.attempts.push({
        n: item.attempts.length + 1, at: iso(now), builder: "builder.log", gate: "test", review: "review.json",
      });
      return buildResult;
    },
    deploy: async () => { calls.push("deploy"); },
    deployment: () => deployed,
    regression: (note) => { calls.push(note); },
    digest: (lines) => { if (lines.length) digests.push(lines); },
    print: (line) => print.push(line),
  };
  return {
    run: (options: Partial<PassOptions> = {}) => runPass({ ...defaults, ...options }, effects),
    set: (change: Partial<CoverageSource>) => { sources = [cedar(change)]; },
    delay: (hours: number) => { now += hours * HOUR; },
    result: (result: BuildResult) => { buildResult = result; },
    localOk: () => { localOk = true; },
    deploy: (at: number, healthy: string[] = [], failing = [id]) => { deployed = { at: iso(at), commit: "fix", healthy, failing }; },
    goesOffline: () => { offline = true; },
    afterCoverage: (next: CoverageSource[]) => { nextCoverage = next; },
    setSources: (next: CoverageSource[]) => { sources = next; },
    effects,
    item: () => saved.get(id),
    calls, digests, print,
  };
}

describe("handoff eligibility", () => {
  const cases: [Failure, number, number][] = [
    ["rule-changed", 0, 0], ["code", 0, 0], ["moved", 1, 1], ["gone", 1, 1], ["roster", 1, 1],
    ["too-large", 1, 1], ["parse", 3, 2], ["transport", 24, 0], ["stale-http", 24, 0], ["stale-report", 24, 0], ["blocked", 72, 0],
  ];
  test.each(cases)("%s opens at the hourly threshold", (failure, age, checkGap) => {
    const start = NOW - age * HOUR;
    const source = cedar({ failure, failedSince: iso(start), lastAttemptedAt: iso(start + checkGap * HOUR) });
    expect(ready(source, NOW)).toBe(true);
    expect(ready(source, age === checkGap ? NOW - HOUR : NOW - 1)).toBe(false);
  });

  test("daily parse opens only after the next scheduled check in the publisher's time zone", () => {
    const first = Date.parse("2026-12-09T13:07:30Z");
    const source = cedar({ failure: "parse", cadence: { kind: "daily", zone: "America/Chicago", hours: [7] },
      failedSince: iso(first), lastAttemptedAt: iso(first) });
    expect(ready(source, NOW)).toBe(false);
    expect(ready({ ...source, lastAttemptedAt: iso(first + 24 * HOUR) }, NOW)).toBe(true);
  });

  test("daily sources can have more than one slot per day", () => {
    const first = Date.parse("2026-12-10T13:07:30Z");
    const source = cedar({ failure: "gone", cadence: { kind: "daily", zone: "America/Chicago", hours: [7, 11] },
      failedSince: iso(first), lastAttemptedAt: iso(first + 4 * HOUR) });
    expect(ready(source, NOW)).toBe(true);
  });

  test("Worker classes take precedence and old responses are classified locally", () => {
    expect(ready(cedar({ failure: "blocked", failedSince: iso(NOW - 2 * HOUR) }), NOW)).toBe(false);
    expect(ready(cedar({ failedSince: iso(NOW - 2 * HOUR) }), NOW)).toBe(true);
    const errors: [string, Failure][] = [
      ["Publisher reviewed permit rule changed", "rule-changed"],
      ["https://else.example/ -> blocked (HTTP 403): challenge", "moved"],
      ["https://county.example/ -> blocked (HTTP 403): challenge", "blocked"],
      ["https://county.example/ -> HTTP 410", "gone"],
      ["https://county.example/ -> HTTP 503", "transport"],
      ["stale or undated HTTP response", "stale-http"],
      ["exceeded 2100000 bytes", "too-large"],
      ["unexpected or duplicate county", "roster"],
      ["Invalid redirect value", "code"],
      ["missing table", "parse"],
    ];
    for (const [error, expected] of errors) expect(classifyFailure(error, cedar().sourceUrl)).toBe(expected);
  });
});

describe("a pass with injected coverage, git and mq2 effects", () => {
  const publicationWindows: [string, number, string][] = [
    ["2026-03-08T06:40:00Z", 8, "2026-03-08T12:00:00.000Z"],
    ["2026-03-08T06:40:00Z", 2, "2026-03-08T07:00:00.000Z"],
    ["2026-03-09T04:00:00Z", 8, "2026-03-09T12:00:00.000Z"],
  ];
  test.each(publicationWindows)("daily builds wait for the local publication window (%s, hour %i)", async (at, hour, opening) => {
    const now = Date.parse(at);
    const run = harness(cedar({
      failure: "code", cadence: { kind: "daily", zone: "America/New_York", hours: [hour, 11, 15] },
      failedSince: at, lastAttemptedAt: at,
    }), now);
    await run.run();
    expect(run.calls).toEqual(["snapshot"]);
    expect(run.item()).toMatchObject({ status: "open", attempts: [], nextAttemptAt: opening });

    run.delay((Date.parse(opening) - now) / HOUR);
    await run.run();
    expect(run.calls).toEqual(["snapshot", "snapshot", "triage", "build"]);
    expect(run.item()?.attempts).toHaveLength(1);
  });

  test("daily builds open at the earliest listed hour", async () => {
    const at = "2026-12-12T12:45:00.000Z";
    const run = harness(cedar({
      failure: "code", cadence: { kind: "daily", zone: "America/New_York", hours: [15, 8] },
      failedSince: at, lastAttemptedAt: at,
    }), Date.parse(at));

    await run.run();
    expect(run.calls).toEqual(["snapshot"]);
    expect(run.item()?.nextAttemptAt).toBe("2026-12-12T13:00:00.000Z");

    run.delay(0.25);
    await run.run();
    expect(run.calls).toEqual(["snapshot", "snapshot", "triage", "build"]);
  });

  test("a daily backoff moves forward past fall-back and never runs early", async () => {
    const now = Date.parse("2026-10-31T12:00:00Z");
    const run = harness(cedar({
      failure: "code", cadence: { kind: "daily", zone: "America/New_York", hours: [8, 11, 15] },
      failedSince: iso(now), lastAttemptedAt: iso(now),
    }), now);
    await run.run({ maxPerPass: 0 });
    const handoff = run.item()!;
    handoff.attempts = [1, 2].map((n) => ({ n, at: iso(now), builder: "builder.log", gate: null, review: null }));
    handoff.nextAttemptAt = iso(now + 24 * HOUR);
    run.effects.save(handoff);

    run.delay(1);
    await run.run();
    expect(run.item()?.nextAttemptAt).toBe(handoff.nextAttemptAt);

    run.delay(23);
    await run.run();
    expect(run.calls).toEqual(["snapshot", "snapshot", "snapshot"]);
    expect(run.item()).toMatchObject({
      status: "open", attempts: handoff.attempts, nextAttemptAt: "2026-11-01T13:00:00.000Z",
    });

    run.delay(1);
    await run.run();
    expect(run.item()?.attempts).toHaveLength(3);
  });

  test("a daily builder waits when triage crosses local midnight", async () => {
    const at = "2026-12-12T04:59:00.000Z";
    const run = harness(cedar({
      failure: "code", cadence: { kind: "daily", zone: "America/New_York", hours: [8] },
      failedSince: at, lastAttemptedAt: at,
    }), Date.parse(at));
    const triage = run.effects.triage;
    run.effects.triage = async (handoff) => {
      run.delay(2 / 60);
      return triage(handoff);
    };

    await run.run();
    expect(run.calls).toEqual(["snapshot", "triage"]);
    expect(run.item()).toMatchObject({ attempts: [], nextAttemptAt: "2026-12-12T13:00:00.000Z" });
  });

  test("an already built daily candidate can resume before publication", async () => {
    const at = "2026-12-12T06:40:00.000Z";
    const run = harness(cedar({
      failure: "code", cadence: { kind: "daily", zone: "America/New_York", hours: [8] },
      failedSince: at, lastAttemptedAt: at,
    }), Date.parse(at));
    run.effects.resume = () => true;
    run.effects.build = async () => ({ kind: "accepted", commit: "fix" });
    await run.run({ dryRun: true });
    expect(run.item()?.nextAttemptAt).toBe(at);

    await run.run();
    expect(run.calls).toEqual(["snapshot", "snapshot"]);
    expect(run.item()).toMatchObject({ status: "accepted", commit: "fix", attempts: [] });
  });

  test("dry run records triage and explains the build without effects past triage", async () => {
    const run = harness();
    await run.run({ dryRun: true, autoDeploy: true, source: id });
    expect(run.calls).toEqual(["snapshot", "triage"]);
    expect(run.item()?.status).toBe("open");
    expect(run.print).toEqual([`${id}: would build (roster)`]);
    expect(run.digests).toEqual([]);
  });

  test("dedupes numeric counts and query strings, then moves a changed fingerprint to history", async () => {
    expect(fingerprint("parse", "A7 https://example.com/path?stamp=123")).toBe(
      fingerprint("parse", "a22 https://example.com/path?stamp=456"));
    const run = harness();
    await run.run();
    const original = run.item();
    run.set({ error: "Full source missing 101 counties" });
    await run.run();
    expect(run.item()?.key).toBe(original?.key);
    expect(run.item()?.attempts).toHaveLength(1);
    run.set({ error: "Invalid redirect value" });
    await run.run({ dryRun: true });
    expect(run.item()?.history[0].key).toBe(original?.key);
    expect(run.item()?.attempts).toEqual([]);
    expect(run.item()?.failure).toBe("code");
  });

  test("backs off failed attempts and closes as needs-sam after attempt three", async () => {
    const run = harness();
    await run.run();
    expect(run.item()?.nextAttemptAt).toBe(iso(NOW + 6 * HOUR));
    run.delay(5);
    await run.run();
    expect(run.item()?.attempts).toHaveLength(1);
    run.delay(1);
    await run.run();
    expect(run.item()?.nextAttemptAt).toBe(iso(NOW + 30 * HOUR));
    run.delay(24);
    await run.run();
    expect(run.item()?.attempts).toHaveLength(3);
    expect(run.item()?.status).toBe("needs-sam");
  });

  test("a source gets only one reset across changing fingerprints", async () => {
    const run = harness();
    await run.run();
    run.set({ error: "Invalid redirect value" });
    await run.run();
    expect(run.item()?.attempts).toHaveLength(1);
    const lastProbe = run.item()?.triagedAt;
    run.set({ error: "Cannot read properties of undefined" });
    await run.run({ dryRun: true });
    expect(run.item()?.triagedAt).toBe(lastProbe);
    run.delay(6);
    await run.run();
    expect(run.item()?.attempts).toHaveLength(2);
    expect(run.item()?.history[1].attempts).toHaveLength(1);
    run.delay(24);
    run.set({ error: "Unexpected or duplicate county" });
    await run.run();
    expect(run.item()?.attempts).toHaveLength(3);
    expect(run.item()?.status).toBe("needs-sam");
    run.set({ error: "Rule changed in latest notice" });
    await run.run();
    expect(run.item()?.status).toBe("open");
    expect(run.item()?.attempts).toHaveLength(1);
  });

  test("a failure more than 14 days after repair gets a fresh three-attempt budget", async () => {
    const run = harness();
    await run.run();
    run.delay(6);
    await run.run();
    run.result({ kind: "accepted", commit: "fix" });
    run.delay(24);
    await run.run();
    expect(run.item()?.attempts).toHaveLength(3);
    run.deploy(NOW + 31 * HOUR);
    run.delay(2);
    run.set({ ok: true, lastAttemptedAt: iso(NOW + 32 * HOUR) });
    await run.run();
    expect(run.item()?.status).toBe("repaired");

    const recurrence = NOW + (32 + 15 * 24) * HOUR;
    run.delay(15 * 24);
    run.set({ failedSince: iso(recurrence - 2 * HOUR), lastAttemptedAt: iso(recurrence) });
    run.result({ kind: "failed", reason: "Still failing" });
    await run.run();
    expect(run.item()?.status).toBe("open");
    expect(run.item()?.attempts.map(({ n }) => n)).toEqual([1]);
    expect(run.item()?.history.at(-1)?.status).toBe("repaired");
    run.delay(6);
    await run.run();
    expect(run.item()?.status).toBe("open");
    run.delay(24);
    await run.run();
    expect(run.item()?.status).toBe("needs-sam");
    expect(run.item()?.attempts.map(({ n }) => n)).toEqual([1, 2, 3]);
  });

  test("probes have a cap and an elapsed pass skips build, digest and deploy", async () => {
    const run = harness();
    const backlog = Array.from({ length: 12 }, (_, index) => cedar({
      id: `new-${index}`, failedSince: iso(NOW - (4 + index) * HOUR),
    }));
    const probed: string[] = [];
    run.effects.triage = async (item) => {
      probed.push(item.sourceId);
      return { localRun: { ok: true } };
    };
    run.setSources(backlog);
    await run.run();
    expect(probed).toEqual(backlog.slice(-6).reverse().map(({ id }) => id));

    const expired = harness();
    expired.effects.triage = async () => {
      expired.delay(elapsedPassHours);
      return { localRun: { ok: false, failure: "roster", error: "Missing counties" } };
    };
    expired.effects.promote = async () => { expired.calls.push("promote"); return []; };
    expired.effects.digest = () => expired.calls.push("digest");
    await expired.run({ autoDeploy: true });
    expect(expired.calls).toEqual(["snapshot"]);

    const built = harness();
    built.result({ kind: "accepted", commit: "fix" });
    const build = built.effects.build;
    built.effects.build = async (item) => {
      const result = await build(item);
      built.delay(elapsedPassHours);
      return result;
    };
    built.effects.digest = () => built.calls.push("digest");
    await built.run({ autoDeploy: true });
    expect(built.item()?.status).toBe("accepted");
    expect(built.calls).toEqual(["snapshot", "triage", "build"]);
  });

  test("sorts candidates by full coverage, oldest failure, then least recent probe", async () => {
    const run = harness();
    const probed: string[] = [];
    run.effects.triage = async (item) => {
      probed.push(item.sourceId);
      return { localRun: { ok: false, failure: "roster", error: "Missing counties" } };
    };
    run.setSources([
      cedar({ id: "positive-oldest", mode: "positive-only", failedSince: iso(NOW - 7 * HOUR) }),
      cedar({ id: "full-recent-probe", failedSince: iso(NOW - 4 * HOUR) }),
      cedar({ id: "full-older", failedSince: iso(NOW - 5 * HOUR) }),
      cedar({ id: "full-unprobed", failedSince: iso(NOW - 4 * HOUR) }),
    ]);
    await run.run({ source: "full-recent-probe", dryRun: true });
    probed.length = 0;
    await run.run({ dryRun: true });
    expect(probed).toEqual(["full-older", "full-unprobed", "full-recent-probe", "positive-oldest"]);
  });

  test("a late builder leaves the pass build slot available to a pending repair", async () => {
    const run = harness();
    const next = "pending-repair";
    run.setSources([cedar(), cedar({ id: next, failedSince: iso(NOW - 90 * HOUR) })]);
    const considered: string[] = [];
    run.effects.build = async (item) => {
      considered.push(item.sourceId);
      return item.sourceId === id ? { kind: "late", reason: "Pass time budget reached" }
        : { kind: "accepted", commit: "a".repeat(40) };
    };
    await run.run({ maxPerPass: 1 });
    expect(considered).toEqual([id, next]);
    expect(run.item()).toMatchObject({ status: "open", nextAttemptAt: iso(NOW), attempts: [] });
  });

  test("automatic deploy waits when the gate and deploy cannot both fit", async () => {
    const run = harness();
    run.result({ kind: "accepted", commit: "a".repeat(40) });
    const build = run.effects.build;
    run.effects.build = async (item) => {
      const result = await build(item);
      run.delay(16 / 60);
      return result;
    };
    await run.run({ autoDeploy: true });
    expect(run.calls).not.toContain("deploy");
    await run.run({ autoDeploy: true });
    expect(run.calls).toContain("deploy");
  });

  test("the digest includes the command when a repair awaits manual deploy", async () => {
    const run = harness();
    run.result({ kind: "accepted", commit: "a".repeat(40) });
    await run.run();
    expect(run.digests).toEqual([[`${id}: accepted aaaaaaaaaaaa`, "Run `ops/tiki/repair deploy`"]]);
  });

  test("a source on the blocked list is reported once and never repaired, and its handoff resumes later", async () => {
    const run = harness(cedar({ mode: "positive-only", sourceUrl: "https://county.example/current",
      failure: "blocked", error: "https://county.example/current -> blocked (HTTP 403): Forbidden" }));
    await run.run();
    expect(run.calls).toContain("build");
    const before = run.item();
    run.calls.length = 0;
    run.digests.length = 0;
    run.delay(30 * 24);
    const sourceUrl = "https://www.fs.usda.gov/r05/example/alerts";
    run.set({ mode: "positive-only", sourceUrl, failure: "blocked", lastAttemptedAt: iso(NOW + 700 * HOUR),
      error: `${sourceUrl} -> blocked (HTTP 403): check not made. This site has refused our checks since 2026-12-22` });
    await run.run();
    expect(run.calls).not.toContain("triage");
    expect(run.calls).not.toContain("build");
    expect(run.digests).toEqual([[`${id}: blocked, not retried`]]);
    expect(run.item()).toEqual(before!);
    // Any other failure on the same site is still repaired.
    run.set({ mode: "positive-only", sourceUrl, failure: "rule-changed", error: "Reviewed rule changed", lastAttemptedAt: iso(NOW + 700 * HOUR) });
    await run.run();
    expect(run.calls).toContain("triage");
  });

  test("deploy errors reach the digest even when the deploy spent the pass budget", async () => {
    const run = harness();
    run.result({ kind: "accepted", commit: "a".repeat(40) });
    run.effects.deploy = async () => {
      run.delay(elapsedPassHours);
      throw new Error("recorded deploy hold");
    };
    await run.run({ autoDeploy: true });
    expect(run.digests).toEqual([[`${id}: accepted aaaaaaaaaaaa`, "deploy: blocked (recorded deploy hold)"]]);
  });

  test("leaves a seat failure open and reports the reason", async () => {
    const run = harness();
    run.result({ kind: "wait", reason: "mq2 q123 seat limit" });
    await run.run();
    expect(run.item()?.status).toBe("open");
    expect(run.item()?.attempts).toHaveLength(0);
    expect(run.item()?.note).toBe("mq2 q123 seat limit");
    expect(run.digests).toEqual([[`${id}: open (roster)`]]);
  });

  test("public repair status excludes the builder's free text", async () => {
    const run = harness();
    const detail = "builder text with arbitrary publisher content\nsecond line";
    run.result({ kind: "needs-sam", reason: detail });
    await run.run();
    expect(run.item()?.note).toBe(detail);
    expect(run.digests).toEqual([[`${id}: needs-sam (roster)`]]);
  });

  test("refreshes coverage before building and closes a recovered source", async () => {
    const run = harness();
    run.afterCoverage([cedar({ ok: true })]);
    await run.run();
    expect(run.calls).toEqual(["snapshot", "triage"]);
    expect(run.item()?.status).toBe("recovered");
    expect(run.digests).toEqual([]);
  });

  test("waits when the local run succeeds", async () => {
    const run = harness();
    run.localOk();
    await run.run();
    expect(run.calls).toEqual(["snapshot", "triage"]);
    expect(run.item()?.nextAttemptAt).toBe(iso(NOW + HOUR));
  });

  test("records a manual repair and defaults to no deploy", async () => {
    const run = harness();
    run.result({ kind: "manual", commit: "fix" });
    await run.run();
    expect(run.item()?.status).toBe("manual");
    expect(run.calls).not.toContain("deploy");
  });

  test("requires a post-deploy check to verify a repair and escalates quick recurrences", async () => {
    const run = harness();
    run.result({ kind: "accepted", commit: "fix" });
    await run.run({ autoDeploy: true });
    expect(run.calls).toContain("deploy");
    expect(run.item()?.status).toBe("accepted");
    run.deploy(NOW + HOUR);
    run.delay(2);
    run.set({ ok: true, lastAttemptedAt: iso(NOW + 0.5 * HOUR) });
    await run.run();
    expect(run.item()?.status).toBe("accepted");
    run.set({ ok: true, lastAttemptedAt: iso(NOW + 1.5 * HOUR) });
    await run.run();
    expect(run.item()?.status).toBe("repaired");
    run.delay(3);
    run.set({ lastAttemptedAt: iso(NOW + 4 * HOUR) });
    await run.run();
    expect(run.item()?.status).toBe("needs-sam");
    expect(run.item()?.note).toContain("within 14 days");
  });

  test("counts distinct failed live checks, then escalates a second failed repair", async () => {
    const run = harness();
    run.result({ kind: "accepted", commit: "fix" });
    await run.run();
    run.deploy(NOW + HOUR);
    run.delay(3);
    run.set({ lastAttemptedAt: iso(NOW + 2 * HOUR) });
    await run.run();
    await run.run();
    expect(run.item()?.status).toBe("accepted");
    run.set({ lastAttemptedAt: iso(NOW + 2.5 * HOUR) });
    await run.run();
    expect(run.item()?.status).toBe("open");
    expect(run.item()?.liveFailures).toBe(1);
    run.delay(6);
    await run.run();
    expect(run.item()?.status).toBe("accepted");
    run.deploy(NOW + 10 * HOUR);
    run.delay(3);
    run.set({ lastAttemptedAt: iso(NOW + 11 * HOUR) });
    await run.run();
    run.set({ lastAttemptedAt: iso(NOW + 11.5 * HOUR) });
    await run.run();
    expect(run.item()?.status).toBe("needs-sam");
    expect(run.item()?.liveFailures).toBe(2);
  });

  test("suppresses empty digests and reports consecutive coverage outages", async () => {
    const run = harness(cedar({ ok: true }));
    await run.run();
    expect(run.digests).toEqual([]);
    run.goesOffline();
    for (let index = 0; index < 5; index++) await expect(run.run()).rejects.toThrow("coverage unavailable");
    expect(run.digests[0]).toEqual(["coverage unreachable (1 consecutive failure)"]);
    await expect(run.run()).rejects.toThrow("coverage unavailable");
    expect(run.digests.at(-1)).toEqual(["coverage unreachable (6 consecutive failures)"]);
  });
});

describe("static gate with injected git diffs", () => {
  test.each(["ClAuDe.Md", "AGENTS.md", "gemini.md", ".Claude/config", ".CodeX/config",
    ".CursorRules", ".cUrSoR/config", ".AGENTS/config"])("allowlist rejects agent instructions %s", (path) => {
    expect(allowedPath(`src/worker/sources/ia/fixtures/${path}`)).toBe(false);
  });
  const raw = ":100644 100644 111111 222222 M\0";
  test("rejects paths outside the allowlist before inspecting a patch", () => {
    const result = staticGate(".", "base", "candidate", id, () => raw + "scripts/run-source.ts\0");
    expect(result).toMatchObject({ ok: false, needsSam: true, reason: expect.stringContaining("outside") });
  });

  test("rejects executable source under fixtures", () => {
    const result = staticGate(".", "base", "candidate", id, () =>
      ":000000 100644 000000 222222 A\0src/worker/sources/ia/fixtures/helper.ts\0");
    expect(result).toMatchObject({ ok: false, needsSam: true, reason: expect.stringContaining("data extension") });
  });

  test("static gate rejects additions outside the base-tree path grammar", () => {
    const path = "src/worker/sources/ct/fixtures/package.json";
    const result = staticGate(".", "base", "candidate", id, (_, ...args) => {
      if (args[0] === "ls-tree") return "src/worker/sources/ct/fire-danger.ts\0";
      if (args.includes("--raw")) return `:000000 100644 000000 222222 A\0${path}\0`;
      return "";
    });
    expect(result).toMatchObject({ ok: false, needsSam: true, reason: `Path outside the allowlist: ${path}` });
  });

  test("static gate reserves module stems from the base tree", () => {
    const module = "src/worker/sources/lib/helper";
    const data = "src/worker/sources/ct/zone-data";
    for (const path of [`${module}/index.ts`, `${data}.ts`, `${data}/nested/index.ts`]) {
      const result = staticGate(".", "base", "candidate", id, (_, ...args) => {
        if (args[0] === "ls-tree" && args.includes("base")) return `${module}.ts\0${data}.json\0`;
        if (args.includes("--raw")) return `:000000 100644 000000 222222 A\0${path}\0`;
        return "";
      });
      expect(result).toMatchObject({ ok: false, needsSam: true, reason: expect.stringContaining(path) });
    }
  });

  test("comments cannot replace validation", () => {
    const path = "src/worker/sources/ia/county-status.ts";
    const result = staticGate(".", "base", "candidate", id, (_, ...args) => {
      if (args[0] === "ls-tree") return `${path}\0`;
      if (args.includes("--raw")) return raw + `${path}\0`;
      return "@@ -1 +1 @@\n-  throw new Error('missing table');\n+  // throw new Error('missing table');\n";
    });
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("Removed validation") });
  });

  test("rejects a per-file reduction in validation", () => {
    const path = "src/worker/sources/ia/county-status.ts";
    const result = staticGate(".", "base", "candidate", id, (_, ...args) => {
      if (args[0] === "ls-tree") return `${path}\0`;
      if (args.includes("--raw")) return raw + `${path}\0`;
      return "@@ -1 +1 @@\n-  if (!required) throw new Error('missing table');\n+  if (!required) return [];\n";
    });
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("Removed validation") });
  });
});

test("a new code failure after deploy records a regression and suppresses deployment", async () => {
  const run = harness();
  run.result({ kind: "accepted", commit: "fix" });
  await run.run();
  run.deploy(NOW + HOUR, [id], []);
  run.delay(2);
  run.set({ failure: "code", failedSince: iso(NOW + 1.5 * HOUR), lastAttemptedAt: iso(NOW + 1.5 * HOUR) });
  await run.run({ autoDeploy: true });
  expect(run.calls).toContain(`Deploy regression: ${id} now fails with code`);
  expect(run.calls).not.toContain("deploy");
});

test("static gate rejects a raised staleness window", () => {
  const path = "src/worker/sources/ia/county-status.ts";
  const result = staticGate(".", "base", "candidate", id, (_, ...args) => {
    if (args[0] === "ls-tree") return `${path}\0`;
    if (args.includes("--raw")) return `:100644 100644 111111 222222 M\0${path}\0`;
    return "@@ -1 +1 @@\n-  staleMs: 6 * 3_600_000,\n+  staleMs: 12 * 3_600_000,\n";
  });
  expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("staleMs") });
});

test("static gate passes a dated fixture, regression test and repair-log entry to the executed gate", () => {
  const directory = "src/worker/sources/ia";
  const paths = [
    `${directory}/county-status.ts`, `${directory}/county-status.test.ts`,
    `${directory}/fixtures/current-2026-12-10.html`, `${directory}/fixtures/readme.md`,
    "docs/fetchers-log.md",
  ];
  const result = staticGate(".", "base", "candidate", id, (_, ...args) => {
    if (args[0] === "ls-tree") return `${paths[0]}\0`;
    if (args.includes("--raw")) return paths.map((path, index) =>
      `${index >= 1 && index <= 3 ? ":000000 100644 000000 222222 A" : ":100644 100644 111111 222222 M"}\0${path}\0`).join("");
    if (args.at(-1)?.endsWith("readme.md")) return "+2026-12-10 https://county.example/current\n";
    if (args.at(-1) === "docs/fetchers-log.md") return `+- 2026-12-10 ${id}: parser fix. lesson: roster\n`;
    return "";
  });
  expect(result).toMatchObject({ ok: true, paths, tests: [paths[1]], fixtures: paths.slice(2, 4), lesson: "roster" });
});

test("static gate escalates changes to HTTP age and referenced constants", () => {
  const path = "src/worker/sources/ia/county-status.ts";
  const before = "const HOUR = 60 * 60 * 1000;\nconst WINDOW = HOUR * 6;\nconst limits = { staleMs: WINDOW, maxResponseAgeMs: HOUR };\n";
  for (const after of [
    before.replace("60 * 60", "90 * 60"),
    before.replace("maxResponseAgeMs: HOUR", "maxResponseAgeMs: WINDOW"),
    before.replace("HOUR * 6", "HOUR * 9"),
  ]) {
    const removed = before.split("\n").find((line) => !after.includes(line));
    const added = after.split("\n").find((line) => !before.includes(line));
    const result = staticGate(".", "base", "candidate", id, (_, ...args) => {
      if (args[0] === "ls-tree") return `${path}\0`;
      if (args.includes("--raw")) return `:100644 100644 111111 222222 M\0${path}\0`;
      if (args[0] === "show") return args[1].startsWith("base:") ? before : after;
      return `@@ -1 +1 @@\n-${removed}\n+${added}\n`;
    });
    expect(result).toMatchObject({ ok: false, needsSam: true, reason: expect.stringContaining("freshness") });
  }
});

test("executed gate measures every registered staleMs before and after review", () => {
  const root = mkdtempSync(join(tmpdir(), "itabb-freshness-"));
  const registry = "src/worker/sources/registry.ts";
  const writeRegistry = (side: string, source: string) => {
    mkdirSync(join(root, side, "src/worker/sources"), { recursive: true });
    writeFileSync(join(root, side, registry), source);
  };
  try {
    const base = join(root, "base");
    const candidate = join(root, "candidate");
    writeRegistry("base", 'const HOUR = 60; export const SOURCES = [{ id: "other-source", staleMs: HOUR * 6 }];');
    for (const source of [
      'const HOUR = 90; export const SOURCES = [{ id: "other-source", staleMs: HOUR * 6 }];',
      'export const SOURCES = [{ id: "other-source" }];',
      'export const SOURCES = [];',
    ]) {
      writeRegistry("candidate", source);
      expect(() => checkFreshness(base, candidate)).toThrow("Source other-source lost or increased staleMs");
    }
    writeRegistry("candidate", 'export const SOURCES = [{ id: "other-source", staleMs: 300 }];');
    expect(() => checkFreshness(base, candidate)).not.toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the freshness gate exempts only the source demoted by the registry diff", () => {
  const before = JSON.stringify([["cedar", 60], ["other", 60]]);
  const after = JSON.stringify([["cedar", null], ["other", 60]]);
  expect(() => checkFreshness("base", "candidate", (_, cwd) => cwd === "base" ? before : after, "cedar")).not.toThrow();
  expect(() => checkFreshness("base", "candidate", (_, cwd) => cwd === "base" ? before : "[]", "cedar"))
    .toThrow("Source other lost or increased staleMs");
});

test("confirmed expired positive-only publications stay visible without spending builds", async () => {
  const error = "Expired publisher report: old bulletin";
  expect(classifyFailure(error)).toBe("stale-report");
  const run = harness(cedar({ mode: "positive-only", error, failedSince: iso(NOW - 9 * 24 * HOUR) }));
  run.effects.triage = async () => ({ localRun: { ok: false, failure: "stale-report", error } });
  await run.run();
  expect(run.calls).not.toContain("build");
  expect(run.item()?.nextAttemptAt).toBe(iso(NOW + 24 * HOUR));
  expect(run.digests.at(-1)).toContain(id + ": failed (stale-report, 9d)");
  run.set({ ok: true, error: undefined });
  await run.run();
  expect(run.item()?.status).toBe("recovered");
});

test("only a recovered, identical midnight gap gets one poll of rollback grace", () => {
  const at = Date.parse("2026-12-13T08:08:00Z");
  const gap = cedar({ id: "ca-imperial-burn-day", mode: "positive-only", state: "CA",
    cadence: { kind: "daily", hours: [0, 9], zone: "America/Los_Angeles" },
    error: "ca-imperial-burn-day: no current dated decisions", failedSince: iso(at),
    lastAttemptedAt: iso(at), lastSuccessfulAt: iso(at - 6 * HOUR) });
  const prior = { ...gap, lastAttemptedAt: iso(at - 24 * HOUR), failedSince: iso(at - 24 * HOUR) };
  const others = Array.from({ length: 5 }, (_, i) => cedar({ id: "other-" + i, lastAttemptedAt: iso(at), failedSince: iso(at) }));
  const deploy = { at: iso(at - HOUR), healthy: [gap, ...others].map(s => s.id), failing: [], commit: "release" };
  const check = (current = gap, history = [prior]) => deploymentRegression(deploy, [...others, current], () => history);
  expect(check()).toBeUndefined();
  expect(check(gap, [])).toBeDefined();
  expect(check(gap, [{ ...prior, sourceUrl: "https://other.example/" }])).toBeDefined();
  expect(check(gap, [{ ...prior, error: "unknown" }])).toBeDefined();
  expect(check({ ...gap, mode: "full" })).toBeDefined();
  expect(check({ ...gap, lastSuccessfulAt: null })).toBeDefined();
  expect(check({ ...gap, lastAttemptedAt: iso(at + HOUR) })).toBeDefined();
  expect(check({ ...gap, failure: "code" })?.sourceIds).toEqual([gap.id]);
});

test("a spent daily budget permits only due infrastructure rechecks, never a build", async () => {
  const run = harness();
  const original = run.effects.triage;
  await run.run({ maxPerDay: 0 });
  expect(run.calls).toEqual(["snapshot"]);
  run.effects.triage = async () => ({ localRun: { ok: false, failure: "infrastructure", error: "dependencies missing" } });
  await run.run();
  expect(run.item()?.triageHeldAt).toBe(iso(NOW));
  run.effects.triage = original;
  run.delay(1);
  await run.run({ maxPerDay: 0 });
  expect(run.item()?.triageHeldAt).toBeUndefined();
  expect(run.item()?.status).toBe("open");
  expect(run.calls).toEqual(["snapshot", "snapshot", "snapshot", "triage"]);
  await run.run();
  expect(run.calls.at(-1)).toBe("build");
});
