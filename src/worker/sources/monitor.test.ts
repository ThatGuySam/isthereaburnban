// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { BlockedError, HttpError } from "./lib/http";
import { pipelineStatus, runSourceMonitor } from "./monitor";
import { row, sandbox, source } from "./pipeline-test-fixtures";
import { HOUR_MS } from "./schedule";
import { pollSource } from "./state";
import { RuleChangedError, statutoryFailover } from "./statutory-fallback";

const initial = Date.parse("2026-11-23T17:07Z");
const nextHour = initial + HOUR_MS;
const poll = (box, src, slot) => pollSource(box.env, src, slot, new Date(slot));
const at = (hour) => initial + hour * HOUR_MS;
const check = (box, sources, hour) => runSourceMonitor(box.env, sources, at(hour) + 16 * 60_000, at(hour));
const notices = (box, channel = "email") => box.sqlite.query("SELECT run_id, notices FROM notification_outbox WHERE channel = ? ORDER BY id")
  .all(channel).map(({ run_id, notices }) => ({ runId: run_id, ...JSON.parse(notices)[0] }));
const feed = (id, failAt) => source(id, async ({ now }) => {
  const error = failAt(now.getTime());
  if (error) throw error;
  return { rows: [row("ban", now.toISOString())] };
});

test("three late sources produce one combined notice per monitor slot", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const sources = ["alpha", "beta", "gamma"].map((id) => feed(id, (slot) => slot > initial ? new Error("Page changed") : undefined));
  for (let i = 0; i <= 3; i++) {
    for (const src of sources) await poll(box, src, at(i));
    expect(await check(box, sources, i)).toBe(i === 2);
  }
  expect(await check(box, sources, 2)).toBe(false);
  expect(notices(box)).toMatchObject([{ runId: `pipeline-${at(2)}`, pipeline: {
    opened: sources.map(({ id }) => `${id} failed two scheduled checks: parse: Page changed`), resolved: [],
  } }]);
});

test("jobs that never ran share one stalled issue, while a recent failed job names its publisher error", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const publisher = feed("publisher", (slot) => slot > initial ? new HttpError("https://www.example.gov/feed", 410) : undefined);
  const sources = [feed("alpha", () => undefined), feed("beta", () => undefined), publisher];
  for (const src of sources) await poll(box, src, initial);
  await check(box, sources, 0);
  for (const hour of [1, 2]) await poll(box, publisher, at(hour));
  expect(await check(box, sources, 2)).toBe(true);
  const stalled = `Queue did not run 2 source jobs (oldest slot ${new Date(at(1)).toISOString()}); check dead letters.`;
  const failed = "publisher failed two scheduled checks: gone: https://www.example.gov/feed -> HTTP 410";
  expect((await pipelineStatus(box.env, sources)).issues).toMatchObject([
    { id: "overdue/publisher", detail: failed }, { id: "stalled", detail: stalled },
  ]);
  expect(notices(box)).toMatchObject([{ pipeline: { opened: [failed, stalled] } }]);
});

test("resolved issues are deleted on a quiet hour and listed in the next notice", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const sources = [
    feed("first", (slot) => slot > initial && slot < at(3) ? new Error("First page changed") : undefined),
    feed("second", (slot) => slot >= at(4) ? new Error("Second page changed") : undefined),
  ];
  for (let i = 0; i <= 5; i++) {
    for (const src of sources) await poll(box, src, at(i));
    expect(await check(box, sources, i)).toBe(i === 2 || i === 5);
    if (i === 3) expect((await pipelineStatus(box.env, sources)).issues).toEqual([]);
  }
  expect(notices(box)[1].pipeline).toEqual({
    opened: ["second failed two scheduled checks: parse: Second page changed"],
    resolved: ["first failed two scheduled checks: parse: First page changed"],
  });
});

test("blocked and rule-changed sources stay visible without paging", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const sources = [
    feed("blocked", (slot) => slot > initial ? new BlockedError("https://www.example.gov/feed", 403, "Forbidden") : undefined),
    feed("changed", (slot) => slot > initial ? new RuleChangedError("Publisher rule changed") : undefined),
  ];
  for (let i = 0; i <= 2; i++) {
    for (const src of sources) await poll(box, src, at(i));
    expect(await check(box, sources, i)).toBe(false);
  }
  expect((await pipelineStatus(box.env, sources)).issues.map(({ id }) => id)).toEqual(["overdue/blocked", "overdue/changed"]);
  // A pre-deploy head can have the review flag and no failure class.
  box.sqlite.run(`UPDATE source_refresh SET health = json_remove(health, '$.failure') WHERE id = 'changed'`);
  expect(await check(box, sources, 4)).toBe(false);
  expect(notices(box)).toEqual([]);
});

test("blocked backoff preserves the issue and openedAt between daily polls", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const blocked = feed("blocked", (slot) => slot > initial
    ? new BlockedError("https://www.example.gov/feed", 403, "Forbidden") : undefined);
  const sources = [blocked];
  for (const hour of [0, 1, 2, 72]) {
    await poll(box, blocked, at(hour));
    await check(box, sources, hour);
  }
  const { issues } = await pipelineStatus(box.env, sources);
  expect(issues).toMatchObject([{ id: "overdue/blocked", openedAt: at(2) + 16 * 60_000 }]);
  for (const hour of [75, 96, 99]) {
    if (hour === 96) await poll(box, blocked, at(hour));
    await check(box, sources, hour);
    expect((await pipelineStatus(box.env, sources)).issues).toEqual(issues);
  }
  expect(notices(box)).toEqual([]);
});

test("cross-host block backoff neither resolves nor pages the same issue twice", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const moved = feed("moved", (slot) => slot > initial
    ? new BlockedError("https://other.example/feed", 403, "Forbidden") : undefined);
  const other = feed("other", (slot) => slot >= at(74) ? new Error("Page changed") : undefined);
  const sources = [moved, other];
  for (const hour of [0, 1, 2, 72, 73, 74, 75, 96]) {
    if (hour <= 72 || hour === 96) await poll(box, moved, at(hour));
    await poll(box, other, at(hour));
    await check(box, sources, hour);
  }
  expect(notices(box)).toMatchObject([
    { runId: `pipeline-${at(2)}`, pipeline: { opened: [
      "moved failed two scheduled checks: moved: https://other.example/feed -> blocked (HTTP 403): Forbidden",
    ], resolved: [] } },
    { runId: `pipeline-${at(75)}`, pipeline: { opened: [
      "other failed two scheduled checks: parse: Page changed",
    ], resolved: [] } },
  ]);
});

test("the daily ops digest shows every overdue source and compares the whole list", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  box.sqlite.run(`INSERT INTO push_subscriptions (endpoint, p256dh, auth, fips_json, created, is_test, is_canary)
    VALUES ('canary', '', '', '[]', '', 1, 1), ('public', '', '', '[]', '', 0, 0)`);
  let changed = false;
  const overdue = Array.from({ length: 16 }, (_, i) => source(`local-${String(i).padStart(2, "0")}`, async () => {
    if (i === 15 && changed) throw new HttpError("https://www.example.gov/feed", 404);
    throw new Error("Changed markup");
  }, { mode: "positive-only" }));
  const recent = source("recent", async () => { throw new Error("Changed markup"); }, { mode: "positive-only" });
  const full = feed("full", () => new Error("Changed markup"));
  const sources = [...overdue, recent, full, { ...recent, id: "manual", mode: "manual", cadence: null }];
  for (const src of overdue) await poll(box, src, at(-8 * 24));
  await poll(box, recent, at(-7 * 24) + 16 * 60_000);
  for (const hour of [-1, 0]) await poll(box, full, at(hour));
  expect(await check(box, sources, 0)).toBe(true);
  const first = notices(box)[0];
  expect(first.pipeline).toEqual({ opened: ["full failed two scheduled checks: parse: Changed markup"], resolved: [],
    digest: { count: 16, sources: overdue.map(({ id }) => `${id} (parse) — drops in 6d`) } });
  expect(notices(box, "push")).toEqual([first]);
  expect(box.sqlite.query("SELECT recipient FROM notification_outbox WHERE channel = 'push'").all()).toEqual([{ recipient: "canary" }]);

  changed = true;
  await poll(box, overdue[15], at(1));
  expect(await check(box, sources, 1)).toBe(false);
  const active = overdue;
  expect(await check(box, active, 24)).toBe(true);
  expect(notices(box)[1].pipeline.digest.sources).toEqual([...overdue.slice(0, 15).map(({ id }) => `${id} (parse) — drops in 5d`),
    "local-15 (gone) — drops in 5d"]);
  // The countdown moves daily, but an unchanged list is not resent.
  expect(await check(box, [...active].reverse(), 48)).toBe(false);
  expect(await check(box, [], 49)).toBe(true);
  expect(notices(box).at(-1).pipeline.digest).toEqual({ count: 0, sources: [] });
  expect(await check(box, [], 73)).toBe(false);
});

test("a blocked primary served by a reviewed backup gets its own digest line, and a lapsed backup rejoins the failing list", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  let backup = true;
  const pinned = source("pinned", async ({ now, monitorRoutes }) => statutoryFailover({
    now, monitorRoutes, reviewedAt: new Date(at(-9 * 24)).toISOString(),
    primary: { id: "live", fetch: async () => { throw new BlockedError("https://www.example.gov/feed", 403, "Cloudflare challenge"); }, parse: () => [] },
    secondary: { id: "copy", identity: "https://copy.example/rule", changedMessage: "copy changed",
      verify: async () => { if (!backup) throw new BlockedError("https://copy.example/rule", 403, "Forbidden"); return "match"; } },
    reviewedRows: () => [{ ...row("restricted", now.toISOString()), standing: true }],
  }), { mode: "positive-only", recurring: true });
  const plain = source("plain", async () => { throw new Error("Changed markup"); }, { mode: "positive-only" });
  for (const src of [pinned, plain]) await poll(box, src, at(-8 * 24));
  await poll(box, pinned, at(-1));
  expect(await check(box, [pinned, plain], 0)).toBe(true);
  const reviewBy = new Date(at(-9 * 24) + 180 * 86_400_000).toISOString().slice(0, 10);
  expect(notices(box)[0].pipeline.digest).toEqual({ count: 1, sources: ["plain (parse) — drops in 6d"],
    onBackup: [`pinned (blocked); review expires ${reviewBy}`] });

  backup = false;
  await poll(box, pinned, at(23));
  expect(await check(box, [pinned, plain], 24)).toBe(true);
  const { digest } = notices(box)[1].pipeline;
  expect(digest).toEqual({ count: 2, sources: [expect.stringMatching(/^pinned \(/), "plain (parse) — drops in 5d"] });
});

test("sources on the blocked list are listed once, with the backup's expiry, and an unchanged list is not resent", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const sourceUrl = "https://www.fs.usda.gov/r05/example/alerts";
  const refused = async () => { throw new BlockedError(sourceUrl, 403, "check not made. This site has refused our checks since 2026-12-22"); };
  const reviewedAt = new Date(at(-80 * 24)).toISOString();
  const backed = source("backed", ({ now, monitorRoutes }) => statutoryFailover({
    now, monitorRoutes, reviewedAt, primary: { id: "live", fetch: refused, parse: () => [] },
    tertiary: { id: "saved", identity: "saved" }, reviewedRows: () => [row("restricted", now.toISOString())],
  }), { mode: "positive-only", recurring: true, sourceUrl, review: { reviewedAt, pinned: "rule", urls: [sourceUrl], file: "x.ts" } });
  const bare = source("bare", refused, { mode: "positive-only", sourceUrl });
  const changed = source("changed", async () => { throw new RuleChangedError("rule changed"); }, { mode: "positive-only", sourceUrl });
  const sources = [backed, bare, changed];
  for (const src of sources) await poll(box, src, at(-9 * 24));
  await poll(box, backed, at(-1));
  await check(box, sources, 0);
  const day = (hour) => new Date(at(hour)).toISOString().slice(0, 10);
  const first = notices(box)[0].pipeline.digest;
  expect(first).toMatchObject({ count: 1, sources: ["changed (rule-changed) — drops in 5d"],
    blocked: [`backed: reviewed backup until ${day(10 * 24)}`, `bare: no backup, leaves the site ${day(5 * 24)}`] });
  expect(first.onBackup).toBeUndefined();
  expect(first.dropped).toBeUndefined();
  // The review reminder is still sent.
  expect(first.reviews).toMatchObject({ count: 1, next: day(10 * 24) });
  const status = await pipelineStatus(box.env, sources, at(0));
  expect(status.sources.map(({ held }) => held)).toEqual([
    { since: "2026-12-22", note: expect.any(String), backupUntil: new Date(at(10 * 24)).toISOString() },
    { since: "2026-12-22", note: expect.any(String), backupUntil: null }, undefined]);

  await poll(box, backed, at(23));
  await poll(box, bare, at(23));
  await check(box, sources, 24);
  expect(notices(box).filter(({ pipeline }) => pipeline.digest)).toHaveLength(1);
  // Leaving the site and an expired backup are changes, so each is sent.
  await check(box, sources, 6 * 24);
  expect(notices(box).at(-1).pipeline.digest.blocked[1]).toBe("bare: no backup, not shown publicly");
  await poll(box, backed, at(10 * 24 + 1));
  await check(box, sources, 11 * 24);
  expect(notices(box).at(-1).pipeline.digest.blocked[0]).toBe("backed: no backup, not shown publicly");
});

test("the digest counts down to the public cutoff, collapses dropped sources and restores them on success", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  let recovered = false;
  const dead = source("dead", async ({ now }) => {
    if (!recovered) throw new BlockedError("https://www.example.gov/feed", 403, "Forbidden");
    return { rows: [row("ban", now.toISOString())] };
  }, { mode: "positive-only" });
  const dying = source("dying", async () => { throw new Error("Changed markup"); }, { mode: "positive-only" });
  const deadFull = feed("dead-full", () => new Error("Changed markup"));
  await poll(box, dead, at(-15 * 24));
  await poll(box, deadFull, at(-20 * 24));
  await poll(box, dying, at(-8 * 24));
  const sources = [dead, dying, deadFull];
  await check(box, sources, 0);
  expect(notices(box).at(-1).pipeline.digest).toEqual({ count: 1, sources: ["dying (parse) — drops in 6d"], dropped: ["dead", "dead-full"] });
  expect((await pipelineStatus(box.env, sources, at(0))).sources).toMatchObject([
    { id: "dead", dropped: true }, { id: "dying", dropped: false, dropsAt: new Date(at(6 * 24)).toISOString() }, { id: "dead-full", dropped: true },
  ]);
  // The countdown moves, but the same list is not resent.
  const sent = notices(box).length;
  await check(box, sources, 24);
  expect(notices(box).slice(sent).filter(({ pipeline }) => pipeline.digest)).toEqual([]);

  recovered = true;
  await poll(box, dead, at(47));
  await check(box, sources, 48);
  expect(notices(box).at(-1).pipeline.digest).toEqual({ count: 1, sources: ["dying (parse) — drops in 4d"], dropped: ["dead-full"] });
  expect((await pipelineStatus(box.env, sources, at(48))).sources[0]).toMatchObject({ id: "dead", dropped: false, dropsAt: null });
});

test("ops alerts once per overdue or incomplete roster incident and excludes public recipients", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const full = source("or", async ({ now }) => ({ rows: now.getTime() === initial ? [
    row("none", now.toISOString()),
    row("none", now.toISOString(), { fips: "41051", county: "Multnomah County" }),
  ] : [row("none", now.toISOString())] }), { expectedFips: ["41039", "41051"] });
  await poll(box, full, initial);
  expect(await runSourceMonitor(box.env, [full], initial + 16 * 60_000)).toBe(false);
  await poll(box, full, nextHour);
  const oneMiss = nextHour + 16 * 60_000;
  expect(await runSourceMonitor(box.env, [full], oneMiss)).toBe(true);
  expect(await runSourceMonitor(box.env, [full], oneMiss)).toBe(false);
  const twoMisses = oneMiss + 3_600_000;
  expect(await runSourceMonitor(box.env, [full], twoMisses)).toBe(true);
  const status = await pipelineStatus(box.env, [full], twoMisses);
  expect(status.issues.map(({ id }) => id).sort()).toEqual(["overdue/or", "roster/OR"]);
  expect(status.sources[0]).toMatchObject({ mapped: 1, expected: 2, consecutiveFailures: 1,
    lastAttempt: new Date(nextHour).toISOString(), lastSuccess: new Date(initial).toISOString(), nextDue: nextHour + 2 * 3_600_000 });
  expect(box.sqlite.query("SELECT origin, audience FROM notification_runs").all()).toEqual([
    { origin: "ops", audience: "ops" }, { origin: "ops", audience: "ops" },
  ]);
  expect(box.sqlite.query("SELECT DISTINCT recipient FROM notification_outbox").all()).toEqual([{ recipient: "ops" }]);
  const [roster, overdue] = box.sqlite.query("SELECT notices FROM notification_outbox ORDER BY id").all()
    .map(({ notices }) => JSON.parse(notices)[0]);
  expect(roster.pipeline.opened).toEqual(["OR roster coverage dropped. or mapped 1 of 2 expected counties."]);
  expect(overdue.pipeline.opened).toEqual(["or failed two scheduled checks: roster: or: full source missing 1 counties"]);
});

test("a newly added source is not overdue before its own first two slots", async () => {
  const box = sandbox();
  box.env.OPS_ALERT_EMAIL = "ops@example.test";
  const old = source("or", async ({ now }) => ({ rows: [row("none", now.toISOString())] }));
  await poll(box, old, initial);
  expect(await runSourceMonitor(box.env, [old], initial + 16 * 60_000)).toBe(false);
  const added = source("wa", async () => ({}));
  const deployedAt = initial + 5 * 3_600_000 + 20 * 60_000;
  await poll(box, old, initial + 5 * 3_600_000);
  expect(await runSourceMonitor(box.env, [old, added], deployedAt)).toBe(false);
  expect(await runSourceMonitor(box.env, [old, added], deployedAt + 3_600_000)).toBe(false);
  expect((await pipelineStatus(box.env, [added], deployedAt + 3_600_000)).issues).toEqual([]);
  expect(await runSourceMonitor(box.env, [old, added], deployedAt + 2 * 3_600_000)).toBe(true);
  expect((await pipelineStatus(box.env, [added], deployedAt + 2 * 3_600_000)).issues.map(({ id }) => id))
    .toEqual(["stalled"]);
});
