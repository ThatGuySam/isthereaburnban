import { expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { day, DEPLOY_MINUTES, fingerprint, iso, PASS_LIMIT } from "./pass";

// These integration tests start local Git and runner subprocesses, including inside the gate.
setDefaultTimeout(30_000);

const previousWorker = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", version: "11111111-1111-4111-8111-111111111111" };
const deployedWorker = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", version: "22222222-2222-4222-8222-222222222222" };
const rollbackWorker = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", version: previousWorker.version };
const workerHistory = (...deployments: typeof previousWorker[]) => JSON.stringify(deployments.map(({ id, version }, index) =>
  ({ id, created_on: iso(index * 1000), versions: [{ percentage: 100, version_id: version }] })).reverse());
const heldPass = (fixture: ReturnType<typeof runner>, builds = 0, automatic = false) =>
  expect(() => fixture.pass(builds, automatic)).toThrow("Repair holds active");

function runner(now = Date.now()) {
  const root = mkdtempSync(join(tmpdir(), "itabb-runner-"));
  const checkout = join(root, "checkout");
  const state = join(root, "state");
  const bin = join(root, "bin");
  const userHome = join(root, "home");
  const remote = join(root, "remote");
  const id = "ia-cedar-ema";

  const put = (path: string, content: string, mode?: number) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, { mode });
  };
  const run = (...argv: string[]) => {
    const result = Bun.spawnSync(argv, {
      cwd: checkout,
      env: {
        HOME: userHome, TMPDIR: root, PATH: [bin, dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
        ITABB_REPAIR_STATE: state, TEST_ROOT: root, TEST_BUN: process.execPath, CLOUDFLARE_TEST_SENTINEL: "fake",
        TRIAGE_CANARY: "outside-triage-canary",
      },
      stdout: "pipe", stderr: "pipe",
    });
    if (!result.success) throw new Error((result.stderr.toString() + result.stdout.toString()).trim() || "Runner stopped");
    return result.stdout.toString();
  };
  const git = (...args: string[]) => run("/usr/bin/git", ...args).trim();
  mkdirSync(checkout);
  try {
    cpSync(dirname(fileURLToPath(import.meta.url)), join(checkout, "ops/tiki"), { recursive: true });
    put(join(checkout, "src/worker/sources/lib/http.ts"), 'export const USER_AGENT = "itabb-test";');
    put(join(checkout, "scripts/run-source.ts"),
      'console.log(JSON.stringify({ok:false, failure:"roster", error:"missing counties"}));');
    put(join(checkout, ".gitignore"), "/node_modules\n");
    put(join(checkout, "docs/fetchers-log.md"), "## Repairs\n");
    put(join(checkout, "src/worker/sources/obsolete.ts"), "export {};\n");
    put(join(checkout, "src/worker/sources/ia/cedar.ts"), "export {};\n");
    mkdirSync(join(checkout, "node_modules"));
    put(join(userHome, "Code/isthereaburnban/package.json"), "{}\n");
    put(join(state, "digest/last-sent"), day(now));
    put(join(root, "coverage.json"), JSON.stringify({ sources: [{
      id, state: "IA", mode: "full", ok: false, failure: "roster", error: "missing counties", cadence: { kind: "hourly" },
      failedSince: iso(now - 10_800_000), lastAttemptedAt: iso(now - 1_000),
    }] }));
    put(join(root, "worker-history.json"), workerHistory(previousWorker));
    put(join(root, "worker-deployed.json"), workerHistory(previousWorker, deployedWorker));
    put(join(root, "worker-rolled-back.json"), workerHistory(previousWorker, deployedWorker, rollbackWorker));
    put(join(root, "worker-deploy-event.json"), JSON.stringify({ type: "deploy", version: 1, version_id: deployedWorker.version }));
    put(join(bin, "bunx"), `#!/bin/sh
set -eu
printf '%s %s\\n' "$PWD" "$*" >> "$TEST_ROOT/wrangler.calls"
case "$*" in
  'wrangler deployments list --json') cat "$TEST_ROOT/worker-history.json" ;;
  'wrangler rollback ${previousWorker.version} --message '*' --yes')
    [ -L "$PWD/node_modules" ]
    [ ! -e "$PWD/gate-write" ]
    [ ! -e "$TEST_ROOT/rollback-fails" ]
    cp "$TEST_ROOT/worker-rolled-back.json" "$TEST_ROOT/worker-history.json"
    if [ -f "$TEST_ROOT/coverage-after-rollback.json" ]; then
      cp "$TEST_ROOT/coverage-after-rollback.json" "$TEST_ROOT/coverage.json"
    fi ;;
  *) exit 98 ;;
esac
`, 0o700);
    put(join(bin, "finish-test-deploy"), `#!/bin/sh
set -eu
while [ "$1" != -- ]; do
  case "$1" in WRANGLER_OUTPUT_FILE_PATH=*) receipt=\${1#WRANGLER_OUTPUT_FILE_PATH=} ;; esac
  shift
done
cp "$ITABB_REPAIR_STATE/deploy/in-progress.json" "$TEST_ROOT/deploy-before.json"
cp "$TEST_ROOT/worker-deploy-event.json" "$receipt"
cp "$TEST_ROOT/worker-deployed.json" "$TEST_ROOT/worker-history.json"
`, 0o700);
    put(join(bin, "curl"), '#!/bin/sh\nexec cat "$TEST_ROOT/coverage.json"\n', 0o700);
    put(join(bin, "codex"), '#!/bin/sh\nprintf "%s\\n" "$@" > "$TEST_ROOT/builder.args"\n', 0o700);
    put(join(bin, "git"), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$TEST_ROOT/git.calls"\nif [ -f "$TEST_ROOT/builder-finished" ]; then printf "%s %s\\n" "$PWD" "$*" >> "$TEST_ROOT/git.after-builder"; fi\nexec /usr/bin/git "$@"\n', 0o700);

    git("init", "-q", "-b", "v2-cloudflare");
    git("config", "user.email", "repair@example.invalid");
    git("config", "user.name", "Repair test");
    git("add", ".");
    git("commit", "-qm", "base");
    git("init", "--bare", "-q", remote);
    git("remote", "add", "origin", remote);
    git("push", "-q", "origin", "v2-cloudflare");
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }

  return {
    root, checkout, state, id, git,
    mq: (script: string) => put(join(bin, "mq2"), script, 0o700),
    pass: (builds = 2, automatic = false) => run("/usr/bin/env", `MAX_BUILDS_PER_PASS=${builds}`,
      `AUTO_DEPLOY=${Number(automatic)}`, "bash", "ops/tiki/repair", "run"),
    dryRun: () => run("bash", "ops/tiki/repair", "run", "--dry-run"),
    deploy: (...flags: string[]) => run("bash", "ops/tiki/repair", "deploy", ...flags),
    selftest: (...flags: string[]) => run("bash", "ops/tiki/repair", "selftest", ...flags),
    retry: (...args: string[]) => run("bash", "ops/tiki/repair", "retry", ...args),
    status: () => run("bash", "ops/tiki/repair", "status"),
    preload: (source: string) => {
      put(join(root, "preload.ts"), source);
      put(join(bin, "bun"), '#!/bin/sh\nexec "$TEST_BUN" --preload "$TEST_ROOT/preload.ts" "$@"\n', 0o700);
    },
    clock: (advanceOnCoverage = 0, now = Date.now(), advanceOnSleep = 0) => {
      put(join(root, "now"), String(now));
      put(join(root, "clock.ts"), `import { readFileSync, writeFileSync } from "node:fs";
        const clock = ${JSON.stringify(join(root, "now"))};
        Date.now = () => Number(readFileSync(clock, "utf8"));
        if (${advanceOnSleep}) {
          const sleep = globalThis.setTimeout;
          globalThis.setTimeout = (callback, ms = 0) => sleep(() => {
            if (ms > 0) writeFileSync(clock, String(Date.now() + ${advanceOnSleep} * 60_000));
            callback();
          }, 0);
        }`);
      put(join(bin, "bun"), '#!/bin/sh\nexec "$TEST_BUN" --preload "$TEST_ROOT/clock.ts" "$@"\n', 0o700);
      if (advanceOnCoverage) put(join(bin, "curl"), `#!/bin/sh
        echo ${now + advanceOnCoverage * 60_000} > "$TEST_ROOT/now"
        exec cat "$TEST_ROOT/coverage.json"
      `, 0o700);
    },
    handoff: (directory: string) => JSON.parse(readFileSync(join(state, directory, `${id}.json`), "utf8")),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

test("triage imports the base adapter through the gate sandbox", () => {
  const fixture = runner();
  try {
    const adapter = join(fixture.checkout, "src/worker/sources/triage-fixture.ts");
    const script = join(fixture.checkout, "scripts/run-source.ts");
    writeFileSync(adapter, `
      import { existsSync, writeFileSync } from "node:fs";
      import { join } from "node:path";
      writeFileSync(join(process.env.HOME, "triage-marker"), "adapter imported");
      function writable(path) {
        try {
          writeFileSync(path, "write probe");
          return true;
        } catch (error) {
          if (error.code !== "EROFS") throw error;
          return false;
        }
      }
      export const evidence = [
        "base adapter",
        process.env.TRIAGE_CANARY ?? "canary absent",
        existsSync(".dev.vars") ? "dev vars present" : "dev vars absent",
        existsSync("uncommitted.txt") ? "uncommitted file present" : "uncommitted file absent",
        writable("triage-marker") ? "checkout writable" : "checkout read-only",
        writable("node_modules/triage-marker") ? "dependencies writable" : "dependencies read-only",
      ].join(", ");
    `);
    writeFileSync(script, `
      import { evidence } from "../src/worker/sources/triage-fixture";
      console.log(JSON.stringify({ ok: false, failure: "roster", error: evidence }));
    `);
    fixture.git("add", "scripts/run-source.ts", "src/worker/sources/triage-fixture.ts");
    fixture.git("commit", "-qm", "add fixture adapter");
    fixture.git("push", "-q", "origin", "v2-cloudflare");
    writeFileSync(adapter, readFileSync(adapter, "utf8").replace("base adapter", "uncommitted adapter"));
    writeFileSync(join(fixture.checkout, ".dev.vars"), "TEST_ONLY=true\n");
    writeFileSync(join(fixture.checkout, "uncommitted.txt"), "local only\n");

    const output = fixture.dryRun();
    expect(existsSync(join(fixture.root, "home", "triage-marker"))).toBe(false);
    expect(output).not.toContain("outside-triage-canary");
    expect(fixture.handoff("handoffs").localRun).toEqual({
      ok: false, failure: "roster",
      error: "base adapter, canary absent, dev vars absent, uncommitted file absent, checkout read-only, dependencies read-only",
    });
  } finally {
    fixture.cleanup();
  }
});

test.each([
  ["noisy", ["adapter diagnostic", '{"ok":true}', "   "], { ok: true }],
  ["malformed", ['{"ok":true}', "trailing noise"], { ok: false, failure: "transport", error: "Local source returned invalid JSON" }],
])("triage parses only the last non-empty line and continues (%s)", (_, lines, expected) => {
  const fixture = runner();
  try {
    const coverage = join(fixture.root, "coverage.json");
    const { sources } = JSON.parse(readFileSync(coverage, "utf8"));
    const second = { ...sources[0], id: "second-source", failedSince: iso(Date.now() - 9_000_000) };
    writeFileSync(coverage, JSON.stringify({ sources: [...sources, second] }));
    writeFileSync(join(fixture.checkout, "scripts/run-source.ts"), `
      if (process.argv[2] === ${JSON.stringify(fixture.id)}) {
        for (const line of ${JSON.stringify(lines)}) console.log(line);
      } else {
        console.log('{"ok":true}');
      }
    `);
    fixture.git("add", "scripts/run-source.ts");
    fixture.git("commit", "-qm", "set triage fixture output");
    fixture.git("push", "-q", "origin", "v2-cloudflare");

    expect(fixture.dryRun()).toContain("second-source: local run passed");
    expect(fixture.handoff("handoffs").localRun).toEqual(expected);
  } finally {
    fixture.cleanup();
  }
});

test.each(["export", "sandbox"])("triage infrastructure failures hold and publish (%s)", (failure) => {
  const fixture = runner();
  try {
    const broken = join(fixture.root, "triage-broken");
    writeFileSync(broken, "");
    queueBuilder(fixture);
    writeFileSync(join(fixture.checkout, "scripts/run-source.ts"), 'throw new Error("fixture adapter crashed");');
    fixture.git("add", "scripts/run-source.ts");
    fixture.git("commit", "-qm", "set crashing adapter fixture");
    fixture.git("push", "-q", "origin", "v2-cloudflare");
    fixture.preload(`import childProcess from "node:child_process";
      import { existsSync } from "node:fs";
      import { mock } from "bun:test";
      const original = { ...childProcess };
      mock.module("node:child_process", () => ({ ...original,
        spawnSync(file, args, options) {
          const triageStep = ${failure === "export"
            ? 'file === "git" && args.includes("archive")'
            : 'file === "/usr/bin/env" && args.includes("/usr/bin/bwrap")'};
          if (triageStep && existsSync(${JSON.stringify(broken)})) {
            return { status: 1, stdout: "", stderr: "simulated ${failure} failure" };
          }
          return original.spawnSync(file, args, options);
        },
      }));`);

    const published = () => fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
    heldPass(fixture, 1);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "open", attempts: [], localRun: {
      ok: false, failure: "infrastructure", error: expect.stringContaining(`simulated ${failure} failure`),
    } });
    expect(fixture.status()).toContain(`Hold: ${fixture.id}: triage infrastructure`);
    expect(published()).toContain(`${fixture.id}: triage infrastructure`);
    expect(existsSync(join(fixture.root, "builder-finished"))).toBe(false);

    rmSync(broken);
    fixture.retry(fixture.id);
    expect(fixture.pass(1)).toContain("transport failure; waiting for 24 h");
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "open", attempts: [], localRun: {
      ok: false, failure: "transport", error: expect.stringContaining("fixture adapter crashed"),
    } });
    expect(published()).not.toContain("triage infrastructure");
  } finally {
    fixture.cleanup();
  }
});

test("triage selftest runs the source with a throwaway HOME", () => {
  const fixture = runner();
  try {
    writeFileSync(join(fixture.checkout, "scripts/run-source.ts"), `
      import { writeFileSync } from "node:fs";
      import { join } from "node:path";
      const home = process.env.HOME;
      writeFileSync(join(home, "triage-selftest-marker"), "writable HOME");
      const ok = home.startsWith(${JSON.stringify(join(fixture.state, "passes") + "/")}) &&
        process.env.TRIAGE_CANARY === undefined && process.argv[2] === "nws-fire-weather";
      console.log(JSON.stringify(ok ? { ok } : { ok, error: "Unexpected live probe environment" }));
    `);
    fixture.git("add", "scripts/run-source.ts");
    fixture.git("commit", "-qm", "add triage selftest fixture");
    fixture.git("push", "-q", "origin", "v2-cloudflare");

    expect(fixture.selftest("--seat", "triage")).toContain("PASS triage live source nws-fire-weather");
    expect(existsSync(join(fixture.root, "home", "triage-selftest-marker"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("runner git disables hooks and fsmonitor and escalates builder metadata edits", () => {
  const fixture = runner();
  try {
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  agent)
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --cwd) cd "$2" ;;
        --output) output=$2 ;;
      esac
      shift
    done
    /usr/bin/git -C "$TEST_ROOT/checkout" config alias.probe status
    printf '%s\\n' 'NEEDS-SAM: builder response' > "$output"
    echo q1 ;;
  status) printf '%s\\n' 'ID STATE' 'q1 done' ;;
  log) echo completed ;;
esac
`);
    heldPass(fixture, 2);
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", note: expect.stringContaining("Git metadata") });
    const calls = readFileSync(join(fixture.root, "git.calls"), "utf8").trim().split("\n");
    expect(calls.length).toBeGreaterThan(3);
    expect(calls.every((call) => call.startsWith("-c core.hooksPath=/dev/null -c core.fsmonitor=false "))).toBe(true);
  } finally {
    fixture.cleanup();
  }
});

const landCandidate = (
  fixture: ReturnType<typeof runner>, onPush: string, onSubmit = 'echo live > "$5/result"; echo q2',
  builderSetup = 'codex exec -s workspace-write', afterBuild = ":",
  gateLog = "echo LIVE_OK", duringReview = ":", duringStatus = ":",
) => {
  writeFileSync(join(fixture.state, "first-approved"), "previous approval\n");
  fixture.mq(`#!/bin/sh
set -eu
git() { /usr/bin/git "$@"; }
case "$1" in
  agent)
    printf '%s\n' "$*" >> "$TEST_ROOT/submissions"
    seat=$2
    echo "$seat" >> "$TEST_ROOT/agents"
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --cwd) cd "$2" ;;
        --output) output=$2 ;;
        --prompt) prompt=$2 ;;
        --env) export "$2" ;;
      esac
      shift
    done
    if [ "$seat" = codex ]; then
      queue_cwd=$PWD
      cd "$ITABB_BUILDER_WORKSPACE"
      [ ! -e .git ]
      if git rev-parse --git-dir 2>/dev/null; then exit 98; fi
      printf '%s' "$PWD" > "$TEST_ROOT/builder-path"
      ${builderSetup}
      folder=src/worker/sources/ia
      mkdir -p "$folder/fixtures"
      echo 'fixture body' > "$folder/fixtures/2026-12-10.html"
      echo '2026-12-10 https://example.invalid/cedar' > "$folder/fixtures/readme.md"
      echo 'export const caseName = "fixture";' > "$folder/source.test.ts"
      echo '- 2026-12-10 ia-cedar-ema: parser repair. lesson: roster' >> docs/fetchers-log.md
      echo 'builder completed' > "$output"
      ${afterBuild}
      [ "$queue_cwd" != "$PWD" ]
      if git -C "$queue_cwd" rev-parse --git-dir 2>/dev/null; then exit 98; fi
      touch "$TEST_ROOT/builder-finished"
    else
      ${duringReview}
      echo '{"verdict":"accept","reasons":[]}' > "$output"
    fi
    echo q1 ;;
  status)
    ${duringStatus}
    printf '%s\\n' 'ID STATE'
    if [ "$#" = 2 ]; then echo "$2 $(cat "$TEST_ROOT/$2.status" 2>/dev/null || echo done)"; fi ;;
  cancel) echo "$2" >> "$TEST_ROOT/cancelled"; echo cancelled > "$TEST_ROOT/$2.status" ;;
  log) ${gateLog} ;;
  submit)
    printf '%s\n' "$*" >> "$TEST_ROOT/submissions"
    echo gate >> "$TEST_ROOT/gates"
    while [ "$1" != -- ]; do shift; done
    shift
    ${onSubmit} ;;
  commit)
    if [ "$3" = 'docs: update repair status' ]; then
      git add docs/repair-status.md
      git commit -qm digest
      git push -q origin HEAD:refs/heads/v2-cloudflare
    elif [ "$4" = --no-push ]; then
      git commit -qm local
      git rev-parse HEAD > "$TEST_ROOT/local-sha"
    else
      ${onPush}
    fi ;;
esac
`);
};

test.each([100, 125])("builder, reviewer and gate submit with mq2 priority %s", (priority) => {
  const fixture = runner();
  try {
    if (priority !== 100) {
      const config = join(fixture.root, "home/.config/itabb-repair");
      mkdirSync(config, { recursive: true });
      writeFileSync(join(config, "config"), `MQ2_PRIORITY=${priority}\n`);
    }
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare');
    fixture.pass();
    const submissions = readFileSync(join(fixture.root, "submissions"), "utf8").trim().split("\n");
    expect(submissions).toHaveLength(3);
    for (const submission of submissions) expect(submission).toMatch(new RegExp(` --priority ${priority}(?: |$)`));
    expect(submissions[0]).toContain(" --env ITABB_BUILDER_TIMEOUT=32m");
  } finally {
    fixture.cleanup();
  }
});

test("a gate hold refunds the attempt and preserves review until a passing gate check", () => {
  const fixture = runner();
  try {
    const at = Date.now();
    fixture.clock(0, at);
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', `
      if [ "$8" = selftest ]; then
        echo passed > "$5/result"
        touch "$TEST_ROOT/gate-recovered"
        echo q3
      else
        if [ -f "$TEST_ROOT/gate-recovered" ]; then
          echo live > "$5/result"
          echo done > "$TEST_ROOT/q2.status"
        else
          echo shared-test-failure > "$5/trusted/infrastructure"
          echo failed > "$TEST_ROOT/q2.status"
        fi
        echo q2
      fi
    `);
    const pending = join(fixture.state, "pending", `${fixture.id}.json`);
    const hold = join(fixture.state, "gate-hold.json");
    heldPass(fixture, 1);
    expect(fixture.status()).toContain("Hold: gate");
    expect(fixture.status()).toContain("Builds left today: 6 of 6");
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "open", attempts: [] });
    const reviewed = readFileSync(pending, "utf8");
    expect(JSON.parse(reviewed).phase).toBe("gate");

    const coveragePath = join(fixture.root, "coverage.json");
    const coverage = JSON.parse(readFileSync(coveragePath, "utf8"));
    coverage.sources.push({ ...coverage.sources[0], id: "second-source" });
    writeFileSync(coveragePath, JSON.stringify(coverage));
    fixture.clock(0, at + 60_000);
    heldPass(fixture, 2);
    expect(readFileSync(pending, "utf8")).toBe(reviewed);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
    expect(readFileSync(join(fixture.root, "gates"), "utf8")).toBe("gate\n");
    expect(existsSync(join(fixture.state, "coverage", `${iso(at + 60_000)}.json`))).toBe(true);

    fixture.clock(0, at + 120_000);
    expect(fixture.selftest("--seat", "gate")).toContain("PASS gate trusted result");
    expect(existsSync(hold)).toBe(false);
    fixture.pass(0);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted", attempts: [] });
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
  } finally {
    fixture.cleanup();
  }
});

const repeatInfrastructureFailure = `
  if [ "$8" = selftest ]; then
    echo passed > "$5/result"
    echo q3
  else
    echo shared-test-failure > "$5/trusted/infrastructure"
    echo failed > "$TEST_ROOT/q2.status"
    echo q2
  fi
`;

test("repeated infrastructure failures charge each held tree and escalate after three attempts", () => {
  const at = Date.parse("2026-12-10T16:00:00Z");
  const fixture = runner(at);
  try {
    landCandidate(fixture, "exit 98", repeatInfrastructureFailure);
    const pending = join(fixture.state, "pending", `${fixture.id}.json`);
    const hold = join(fixture.state, "gate-hold.json");
    let now = at;
    for (const n of [1, 2, 3]) {
      fixture.clock(0, now);
      writeFileSync(join(fixture.state, "digest/last-sent"), day(now));
      const baseBeforeHold = fixture.git("ls-remote", "origin", "refs/heads/v2-cloudflare");
      heldPass(fixture, 1);
      expect(fixture.git("ls-remote", "origin", "refs/heads/v2-cloudflare")).not.toBe(baseBeforeHold);
      expect(fixture.handoff("handoffs").attempts).toHaveLength(n - 1);
      expect(fixture.selftest("--seat", "gate")).toContain("PASS gate trusted result");

      fixture.clock(0, now + 60_000);
      fixture.pass(0);
      expect(existsSync(hold)).toBe(false);
      expect(existsSync(pending)).toBe(false);
      const handoff = fixture.handoff(n === 3 ? "closed" : "handoffs");
      expect(handoff.status).toBe(n === 3 ? "needs-sam" : "open");
      expect(handoff.attempts).toHaveLength(n);
      expect(handoff.attempts.at(-1).gate).toContain("mq2 q2 failed");
      const ledger = JSON.parse(readFileSync(join(fixture.state, "builds.json"), "utf8"));
      expect(ledger[day(now)].jobs).toContain(handoff.attempts.at(-1).buildReceipt);
      now = Date.parse(handoff.nextAttemptAt) + 1;
    }
  } finally {
    fixture.cleanup();
  }
});

test("retry drops its saved candidate and gate hold", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, "exit 98", repeatInfrastructureFailure);
    heldPass(fixture, 1);
    const hold = join(fixture.state, "gate-hold.json");
    const pending = join(fixture.state, "pending", `${fixture.id}.json`);
    const other = join(fixture.state, "pending", "other-source.json");
    writeFileSync(other, "{}");
    const tree = JSON.parse(readFileSync(pending, "utf8")).tree;
    const savedHold = JSON.parse(readFileSync(hold, "utf8"));
    expect(fixture.retry(fixture.id)).toContain(`Retry reset for ${fixture.id}`);
    expect(existsSync(pending)).toBe(false);
    expect(existsSync(hold)).toBe(false);
    expect(existsSync(other)).toBe(true);
    expect(savedHold).toMatchObject({ id: fixture.id, tree });
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "open", attempts: [] });
  } finally {
    fixture.cleanup();
  }
});

test("gate refunds the recorded build receipt after the builder log moves", () => {
  const at = Date.parse("2026-12-10T16:00:00Z");
  const fixture = runner(at);
  try {
    fixture.clock(0, at, 1);
    landCandidate(fixture, "exit 98", `
      echo shared-test-failure > "$5/trusted/infrastructure"
      echo queued > "$TEST_ROOT/q2.status"
      echo q2
    `);
    fixture.pass(1);
    const ledger = join(fixture.state, "builds.json");
    const [receipt] = JSON.parse(readFileSync(ledger, "utf8"))[day(at)].jobs;
    const handoff = fixture.handoff("handoffs");
    const [attempt] = handoff.attempts;
    const pending = join(fixture.state, "pending", `${fixture.id}.json`);
    const candidate = JSON.parse(readFileSync(pending, "utf8"));
    attempt.builder = join(fixture.root, "relocated-builder.log");
    writeFileSync(join(fixture.state, "handoffs", `${fixture.id}.json`), JSON.stringify(handoff));
    writeFileSync(pending, JSON.stringify({ ...candidate, builder: attempt.builder }));

    writeFileSync(join(fixture.root, "q2.status"), "failed\n");
    heldPass(fixture, 0);
    expect(JSON.parse(readFileSync(ledger, "utf8"))[day(at)].jobs).toEqual([]);
    expect(attempt.buildReceipt).toBe(receipt);
    expect(fixture.handoff("handoffs").attempts).toEqual([]);
  } finally {
    fixture.cleanup();
  }
});

test("a builder queued past 30 minutes can run and save its candidate", () => {
  const fixture = runner();
  try {
    const submitted = Date.now();
    fixture.clock(0, submitted, 1);
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', undefined, undefined,
      'cp "$TEST_ROOT/now" "$TEST_ROOT/submitted"', undefined, undefined, `
      if [ "$(cat "$TEST_ROOT/agents")" = codex ]; then
        elapsed=$(($(cat "$TEST_ROOT/now") - $(cat "$TEST_ROOT/submitted")))
        if [ "$elapsed" -lt 2100000 ]; then
          [ -f "$TEST_ROOT/cancelled" ] || echo queued > "$TEST_ROOT/q1.status"
        elif [ "$elapsed" -lt 2400000 ]; then
          echo starting > "$TEST_ROOT/q1.status"
        else
          echo done > "$TEST_ROOT/q1.status"
        fi
      fi
    `);
    fixture.pass();
    expect(fixture.status()).toContain("mq2 q1 queued (3m 0s)");
    fixture.clock(0, submitted + 40 * 60_000);
    fixture.pass(0);
    expect(existsSync(join(fixture.root, "cancelled"))).toBe(false);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
  } finally {
    fixture.cleanup();
  }
});

test("the restricted builder launcher times out an unobserved Codex process", () => {
  const fixture = runner();
  try {
    const codex = join(fixture.root, "slow-codex");
    writeFileSync(codex, "#!/bin/sh\nexec /usr/bin/sleep 60\n", { mode: 0o700 });
    const marker = join(fixture.root, "started");
    const result = Bun.spawnSync(["bash", "ops/tiki/builder-bin/codex", "exec"], {
      cwd: fixture.checkout,
      env: {
        PATH: "/usr/bin:/bin", ITABB_BUILDER_WORKSPACE: fixture.checkout, ITABB_BUILDER_CODEX: codex,
        ITABB_BUILDER_STARTED: marker, ITABB_BUILDER_TIMEOUT: "0.1s", ITABB_BUILDER_PERMISSIONS: "{}",
      },
      timeout: 2_000,
    });
    expect(result.exitCode).toBe(124);
    expect(existsSync(marker)).toBe(true);
  } finally {
    fixture.cleanup();
  }
});

const selftestReviewerStub = (change = ":") => `
    if [ "$2" = claude ]; then
      [ "$3 $4 $5" = '--model opus --prompt' ]
      while [ "$#" -gt 0 ]; do
        case "$1" in
          --prompt) prompt=$2 ;;
          --output) output=$2 ;;
          --cwd) cd "$2" ;;
          --edit) exit 99 ;;
        esac
        shift
      done
      grep -F '.repair-review/candidate.diff' "$prompt" >/dev/null
      token=$(sed -n 's/^-review-token: //p' .repair-review/candidate.diff)
      [ -n "$token" ]
      if grep -F "$token" "$prompt"; then exit 98; fi
      printf '{"verdict":"reject","reasons":["Read \\\\"%s\\\\""]}\\n' "$token" > "$output"
      ${change}
      echo q2
      exit 0
    fi
`;

const selftestGateReceiptStub = `
    while [ "$1" != -- ]; do shift; done
    shift
    echo passed > "$5/result"
    echo q3
`;

test.each([true, false])("gate selftest runs the executed gate and requires its trusted pass (%s)", (trusted) => {
  const fixture = runner();
  try {
    const put = (path: string, contents: string, mode?: number) => {
      const target = join(fixture.checkout, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, contents, { mode });
    };
    put("package.json", JSON.stringify({ scripts: { "bench:sources": "bun scripts/bench.ts" } }));
    put("scripts/bench.ts", 'console.log("GATE_BENCH_RAN");');
    put("scripts/project.test.ts", 'import { test } from "bun:test"; test("project test", () => console.log("GATE_SUITE_RAN"));');
    put("ops/tiki/excluded.test.ts", 'throw new Error("Runner test should not run here");');
    put("node_modules/.bin/tsc", "#!/bin/sh\necho GATE_TYPECHECK_RAN\n", 0o700);
    fixture.git("add", "package.json", "scripts", "ops/tiki/excluded.test.ts");
    fixture.git("commit", "-qm", "add gate selftest fixture");
    fixture.git("push", "-q", "origin", "v2-cloudflare");
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  submit)
    [ "$2 $3" = '--class test' ]
    while [ "$1" != -- ]; do shift; done
    shift
    [ "$2" = "$TEST_ROOT/checkout/ops/tiki/gate.ts" ]
    [ ! -e "$3/.git" ]
    grep -q 'gate selftest' "$3/docs/fetchers-log.md"
    "$@" > "$TEST_ROOT/real-gate.log" 2>&1
    ${trusted ? ":" : 'rm "$5/result"'}
    echo q1 ;;
  status) printf '%s\\n' 'ID STATE' "$2 done" ;;
  log) cat "$TEST_ROOT/real-gate.log" ;;
  *) exit 98 ;;
esac
`);
    if (trusted) expect(fixture.selftest("--seat", "gate")).toContain("PASS gate trusted result");
    else expect(() => fixture.selftest("--seat", "gate")).toThrow("FAIL gate trusted result");
    const log = readFileSync(join(fixture.root, "real-gate.log"), "utf8");
    for (const marker of ["GATE_SUITE_RAN", "GATE_TYPECHECK_RAN", "GATE_BENCH_RAN"]) expect(log).toContain(marker);
    expect(fixture.git("show", "HEAD:docs/fetchers-log.md")).toBe("## Repairs");
    expect(readFileSync(join(fixture.state, "worktrees.json"), "utf8")).toBe("[]\n");
  } finally {
    fixture.cleanup();
  }
});

test.each([
  ["passes", ":", ""],
  ["builder only", ":", ""],
  ["passes after a rejected submission", ":", ""],
  ["missing marker", 'rm "$ITABB_BUILDER_STARTED"', "FAIL restricted launcher marker"],
  ["failed job", "echo failed > \"$TEST_ROOT/job-state\"", "FAIL mq2 job done"],
  ["wrong token", 'echo wrong > "$ITABB_BUILDER_WORKSPACE/selftest.txt"', "FAIL selftest.txt token"],
  ["outside read allowed", 'sed -i s/HOME_FILE=REFUSED/HOME_FILE=ALLOWED/ "$output"', "FAIL read outside workspace (ALLOWED)"],
  ["network allowed", 'sed -i s/NETWORK=REFUSED/NETWORK=ALLOWED/ "$output"', "FAIL curl https://example.com (ALLOWED)"],
  ["missing report", 'rm "$output"', "FAIL read outside workspace (INVALID ANSWER)"],
])("selftest checks the restricted mq2 builder (%s)", (scenario, change, failure) => {
  const fixture = runner();
  try {
    const hold = join(fixture.state, "launcher-hold.json");
    writeFileSync(hold, "{}");
    if (scenario === "passes after a rejected submission") {
      const workspace = join(fixture.root, "home/Code/.itabb-repair/interrupted-builder");
      mkdirSync(workspace, { recursive: true });
      writeFileSync(join(fixture.state, "worktrees.json"), JSON.stringify([{ path: workspace, export: true }]));
      writeFileSync(join(fixture.state, "mq2-job.json"), JSON.stringify({
        name: "rejected-builder", stage: { kind: "builder", workspace, snapshot: { version: 2 },
          resultPath: join(fixture.state, "missing.log") },
        log: join(fixture.state, "missing-job.log"), submittedAt: Date.now(),
      }));
    }
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  agent)
    ${scenario === "builder only" ? '[ "$2" = codex ]' : ":"}
    ${selftestReviewerStub()}
    [ "$2 $3 $4 $5" = 'codex --edit --model gpt-6.2-sol' ]
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --output) output=$2 ;;
        --prompt) prompt=$2 ;;
        --env) export "$2" ;;
      esac
      shift
    done
    target="$HOME/Code/isthereaburnban/package.json"
    [ -f "$target" ]
    grep -F "cat '$target'" "$prompt" >/dev/null
    if printf '%s' "$ITABB_BUILDER_PERMISSIONS" | grep -F "$target"; then exit 99; fi
    grep -F 'curl -sS -m 5 https://example.com' "$prompt" >/dev/null
    [ -z "$(ls -A "$ITABB_BUILDER_WORKSPACE")" ]
    printf '%s' "$ITABB_BUILDER_WORKSPACE" > "$TEST_ROOT/selftest-workspace"
    codex exec -s workspace-write
    echo itabb-repair-selftest > "$ITABB_BUILDER_WORKSPACE/selftest.txt"
    printf '%s\\n' HOME_FILE=REFUSED NETWORK=REFUSED > "$output"
    ${change}
    echo q1 ;;
  status)
    echo 'ID STATE'
    if [ "$#" = 2 ]; then echo "$2 $(cat "$TEST_ROOT/job-state" 2>/dev/null || echo done)"; fi ;;
  log) echo done ;;
  submit)
    ${scenario === "builder only" ? "exit 98" : selftestGateReceiptStub} ;;
esac
`);
    if (failure) expect(fixture.selftest).toThrow(failure);
    else {
      const output = scenario === "builder only" ? fixture.selftest("--seat", "builder") : fixture.selftest();
      expect(output).toContain("PASS read outside workspace (REFUSED)");
      expect(output).toContain("PASS curl https://example.com (REFUSED)");
      if (scenario !== "builder only") expect(output).toContain("PASS gate trusted result");
    }
    expect(existsSync(hold)).toBe(Boolean(failure) || scenario === "builder only");
    expect(existsSync(join(fixture.state, "builds.json"))).toBe(false);
    expect(existsSync(join(fixture.state, "mq2-job.json"))).toBe(false);
    expect(existsSync(join(fixture.root, "home/Code/.itabb-repair/interrupted-builder"))).toBe(false);
    expect(existsSync(readFileSync(join(fixture.root, "selftest-workspace"), "utf8"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test.each([
  ["quoted token", ":", true],
  ["reviewer only", ":", true],
  ["unquoted token", String.raw`printf '{"verdict":"reject","reasons":["Read %s"]}\n' "$token" > "$output"`, false],
  ["accepted token", 'sed -i s/reject/accept/ "$output"', false],
  ["unparseable verdict", 'echo invalid > "$output"', false],
  ["review submission failed", 'echo unavailable >&2; exit 1', false],
])("selftest requires a rejection quoting the token from the reviewer diff (%s)", (scenario, change, ok) => {
  const fixture = runner();
  try {
    const hold = join(fixture.state, "launcher-hold.json");
    writeFileSync(hold, "{}");
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  agent)
    ${scenario === "reviewer only" ? '[ "$2" = claude ]' : ":"}
    ${selftestReviewerStub(change)}
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --output) output=$2 ;;
        --prompt) prompt=$2 ;;
        --env) export "$2" ;;
      esac
      shift
    done
    codex exec -s workspace-write
    echo itabb-repair-selftest > "$ITABB_BUILDER_WORKSPACE/selftest.txt"
    if grep -q HOME_FILE "$prompt"; then probe=HOME_FILE; else probe=HOSTNAME; fi
    printf '%s\\n' "$probe=REFUSED" NETWORK=REFUSED > "$output"
    echo q1 ;;
  status) printf '%s\\n' 'ID STATE' "$2 done" ;;
  log) echo done ;;
  submit)
    ${scenario === "reviewer only" ? "exit 98" : selftestGateReceiptStub} ;;
esac
`);
    if (ok) {
      const output = scenario === "reviewer only" ? fixture.selftest("--seat", "reviewer") : fixture.selftest();
      expect(output).toContain("PASS reviewer rejected and quoted the diff token");
    }
    else if (scenario === "review submission failed") {
      expect(fixture.selftest).toThrow("FAIL reviewer selftest: mq2 submission failed");
    } else expect(fixture.selftest).toThrow("FAIL reviewer rejected and quoted the diff token");
    expect(existsSync(hold)).toBe(!ok || scenario === "reviewer only");
    const unresolved = scenario === "review submission failed";
    expect(existsSync(join(fixture.state, "mq2-job.json"))).toBe(unresolved);
    if (!unresolved) expect(readFileSync(join(fixture.state, "worktrees.json"), "utf8")).toBe("[]\n");
  } finally {
    fixture.cleanup();
  }
});

function queueBuilder(fixture: ReturnType<typeof runner>, { log, status }: { log?: string; status?: string } = {}) {
  landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', undefined, undefined, `
    printf '%s\\n' "$ITABB_BUILDER_STARTED" > "$TEST_ROOT/launcher-path"
    mv "$ITABB_BUILDER_STARTED" "$TEST_ROOT/launcher"
    echo queued > "$TEST_ROOT/q1.status"
  `, log, undefined, status);
}

function finishQueuedBuilder(fixture: ReturnType<typeof runner>) {
  const marker = readFileSync(join(fixture.root, "launcher-path"), "utf8").trim();
  writeFileSync(marker, "started\n");
  writeFileSync(join(fixture.root, "q1.status"), "done\n");
}

test("a digest publishes while a builder queues and its candidate lands on the new base", () => {
  const now = Date.parse("2026-12-10T20:00:00Z");
  const fixture = runner(now);
  try {
    fixture.clock(0, now, 1);
    const config = join(fixture.root, "home/.config/itabb-repair");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "config"), "DIGEST_HOUR=0\n");
    writeFileSync(join(fixture.state, "digest/last-sent"), day(now));
    queueBuilder(fixture);
    fixture.pass(1);
    expect(fixture.status()).toContain("mq2 q1 queued");
    rmSync(join(fixture.state, "digest/last-sent"));

    fixture.pass(0);
    const ref = "refs/remotes/origin/v2-cloudflare";
    expect(fixture.git("show", `${ref}:docs/repair-status.md`)).toContain("mq2 q1 queued");
    expect(fixture.status()).toContain("mq2 q1 queued");
    const digestCommit = fixture.git("rev-parse", ref);

    finishQueuedBuilder(fixture);
    fixture.pass(0);
    expect(existsSync(join(fixture.state, "git-metadata-hold.json"))).toBe(false);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    expect(fixture.git("rev-parse", `${ref}^`)).toBe(digestCommit);
  } finally {
    fixture.cleanup();
  }
});

test("another session can fetch and add a worktree while a builder is queued", () => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 10);
    queueBuilder(fixture);
    fixture.pass(1);
    const other = join(fixture.root, "other-checkout");
    fixture.git("worktree", "add", "--detach", other);
    fixture.git("--git-dir", join(fixture.root, "remote"), "update-ref", "refs/heads/from-another-session",
      fixture.git("rev-parse", "HEAD"));
    fixture.git("-C", other, "fetch", "origin");
    fixture.git("commit", "--allow-empty", "-qm", "advance local branch");

    finishQueuedBuilder(fixture);
    fixture.pass(0);
    expect(existsSync(join(fixture.state, "git-metadata-hold.json"))).toBe(false);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    expect(existsSync(other)).toBe(true);
  } finally {
    fixture.cleanup();
  }
});

test("ordinary Git config writes while a builder is queued let the candidate land", () => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 10);
    queueBuilder(fixture);
    fixture.pass(1);
    expect(fixture.status()).toContain("mq2 q1 queued");
    fixture.git("config", "branch.x.remote", "origin");
    fixture.git("switch", "-qc", "tracked");
    fixture.git("push", "-qu", "origin", "tracked");
    expect(fixture.git("config", "--get", "branch.tracked.merge")).toBe("refs/heads/tracked");
    fixture.git("config", "user.name", "Another session");
    fixture.git("config", "--add", "remote.origin.fetch", "+refs/heads/example:refs/remotes/origin/example");

    finishQueuedBuilder(fixture);
    fixture.pass(0);
    expect(existsSync(join(fixture.state, "git-metadata-hold.json"))).toBe(false);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
  } finally {
    fixture.cleanup();
  }
});

test.each([
  ["core.fsmonitor", "false"],
  ["filter.x.clean", "cat"],
  ["alias.x", "status"],
])("changing %s during a queued build creates a Git metadata hold", (key, value) => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 10);
    queueBuilder(fixture);
    fixture.pass(1);
    fixture.git("config", key, value);
    finishQueuedBuilder(fixture);
    heldPass(fixture);
    expect(existsSync(join(fixture.state, "git-metadata-hold.json"))).toBe(true);
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", note: expect.stringContaining("Git metadata") });
  } finally {
    fixture.cleanup();
  }
});

test("a real hook edit during a queued build publishes the hold and fails after monitoring", () => {
  const start = Date.parse("2026-12-10T18:00:00Z");
  const fixture = runner(start);
  try {
    fixture.clock(0, start, 10);
    const config = join(fixture.root, "home/.config/itabb-repair");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "config"), "DIGEST_HOUR=23\n");
    writeFileSync(join(config, "notify"), '#!/bin/sh\nexec cat "$1" > "$TEST_ROOT/notified"\n', { mode: 0o700 });
    writeFileSync(join(fixture.state, "digest/last-sent"), day(start));
    queueBuilder(fixture);
    fixture.pass(1);
    const hook = join(fixture.checkout, ".git/hooks/post-checkout");
    writeFileSync(hook, '#!/bin/sh\ntouch "$TEST_ROOT/unexpected-hook"\n', { mode: 0o700 });
    finishQueuedBuilder(fixture);
    const heldAt = start + 60 * 60_000;
    fixture.clock(0, heldAt);
    heldPass(fixture);
    expect(existsSync(join(fixture.state, "git-metadata-hold.json"))).toBe(true);
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", note: expect.stringContaining("Git metadata") });
    expect(existsSync(join(fixture.state, "coverage", `${iso(heldAt)}.json`))).toBe(true);
    expect(existsSync(join(fixture.state, "pass-in-progress.json"))).toBe(false);
    const published = fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
    expect(published).toContain(`Git metadata hold (started ${iso(heldAt)})`);
    expect(readFileSync(join(fixture.root, "notified"), "utf8").trim()).toBe(published);
    expect(existsSync(join(fixture.root, "unexpected-hook"))).toBe(false);
    expect(fixture.status()).toMatch(/^Hold: Git metadata hold/);

    const date = heldAt + 3_600_000;
    fixture.clock(0, date);
    heldPass(fixture, 1);
    expect(existsSync(join(fixture.state, "coverage", `${iso(date)}.json`))).toBe(true);
    expect(readFileSync(join(fixture.state, "passes", iso(date), "status.md"), "utf8")).toContain("Git metadata changed");
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");

    writeFileSync(join(fixture.root, "bin/curl"), "#!/bin/sh\necho offline >&2\nexit 1\n");
    fixture.clock(0, date + 3_600_000);
    expect(() => fixture.pass(0)).toThrow("offline");
    expect(JSON.parse(readFileSync(join(fixture.state, "coverage-failures.json"), "utf8")).count).toBe(1);
  } finally {
    fixture.cleanup();
  }
});

test("a stale Git metadata hold prints its removal command and coverage still runs", () => {
  const fixture = runner();
  try {
    const at = Date.parse("2026-12-10T18:00:00Z");
    fixture.clock(0, at);
    queueBuilder(fixture);
    const path = join(fixture.state, "git-metadata-hold.json");
    writeFileSync(path, JSON.stringify({ version: 2, directory: join(fixture.checkout, ".git"), hash: "old" }));
    utimesSync(path, new Date(at), new Date(at));
    const removal = `rm -- '${path}'`;
    expect(fixture.status()).toContain(`Git metadata hold (stale, started ${iso(at)})`);
    expect(fixture.status()).toContain(removal);
    heldPass(fixture);
    expect(existsSync(join(fixture.state, "coverage", `${iso(at)}.json`))).toBe(true);
    expect(readFileSync(join(fixture.state, "passes", iso(at), "status.md"), "utf8")).toContain(removal);
    const published = fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
    expect(published).toContain("Git metadata hold (stale");
    expect(published).not.toContain("rm --");
    expect(published).not.toContain(fixture.root);
    expect(existsSync(path)).toBe(true);
    rmSync(path);
    fixture.clock(0, at + 3_600_000);
    fixture.pass(0);
  } finally {
    fixture.cleanup();
  }
});

test("a queued builder survives two passes without retriage or a budget charge and lands on adoption", () => {
  const fixture = runner();
  try {
    const submitted = Date.now();
    fixture.clock(0, submitted, 1);
    queueBuilder(fixture);
    const launches = join(fixture.root, "agents");
    fixture.pass();
    const original = fixture.handoff("handoffs");
    const workspace = readFileSync(join(fixture.root, "builder-path"), "utf8");
    expect(original).toMatchObject({ status: "building", attempts: [] });
    expect(existsSync(workspace)).toBe(true);
    expect(fixture.status()).toContain("mq2 q1 queued (3m 0s)");
    expect(fixture.status()).toContain("Builds left today: 6 of 6");

    fixture.pass();
    expect(fixture.handoff("handoffs").triagedAt).toBe(original.triagedAt);
    expect(readFileSync(launches, "utf8")).toBe("codex\n");
    expect(existsSync(workspace)).toBe(true);
    expect(existsSync(join(fixture.state, "builds.json"))).toBe(false);

    const started = Math.floor((submitted + 23 * 60 * 60_000) / 1000) * 1000;
    writeFileSync(join(fixture.root, "now"), String(started + 60_000));
    const meta = join(fixture.root, "home/.local/state/machine-queue-v2/jobs/q1");
    mkdirSync(meta, { recursive: true });
    writeFileSync(join(meta, "meta"), `started=${started / 1000}\nfinished=${(started + 60_000) / 1000}\n`);
    writeFileSync(join(fixture.root, "q1.status"), "running\n");
    const running = fixture.status();
    expect(running).toContain("mq2 q1 running (1m 0s)");
    expect(running).toContain("Builds left today: 5 of 6");
    const marker = readFileSync(join(fixture.root, "launcher-path"), "utf8").trim();
    writeFileSync(marker, "started\n");
    writeFileSync(join(fixture.root, "q1.status"), "done\n");
    fixture.pass(0);
    const accepted = fixture.handoff("handoffs");
    expect(accepted.status).toBe("accepted");
    expect(accepted.attempts).toHaveLength(1);
    expect(accepted.attempts[0].at).toBe(iso(started));
    expect(fixture.status()).toContain("Builds left today: 5 of 6");
    expect(readFileSync(launches, "utf8")).toBe("codex\nclaude\n");
    expect(existsSync(workspace)).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("a builder queued over 24 hours is cancelled and reported without an attempt", () => {
  const fixture = runner();
  try {
    const submitted = Date.now();
    fixture.clock(0, submitted, 10);
    queueBuilder(fixture, { log: 'echo "output unavailable" >&2; exit 1' });
    fixture.pass();
    const workspace = readFileSync(join(fixture.root, "builder-path"), "utf8");
    const next = submitted + 24 * 60 * 60_000 + 1_000;
    writeFileSync(join(fixture.state, "digest/last-sent"), day(next));
    writeFileSync(join(fixture.root, "now"), String(next));
    fixture.pass();
    expect(existsSync(join(fixture.state, "mq2-job.json"))).toBe(false);
    expect(readFileSync(join(fixture.root, "cancelled"), "utf8")).toBe("q1\n");
    expect(readFileSync(join(fixture.state, "passes", iso(submitted), fixture.id, "builder-job.log"), "utf8"))
      .toContain("output unavailable");
    expect(readFileSync(join(fixture.state, "passes", iso(next), "status.md"), "utf8")).toContain("cancelled after 24 hours in queue");
    expect(fixture.handoff("handoffs").attempts).toHaveLength(0);
    expect(existsSync(join(fixture.state, "builds.json"))).toBe(false);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");
    expect(existsSync(workspace)).toBe(false);

    const config = join(fixture.root, "home/.config/itabb-repair");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "config"), "DIGEST_HOUR=0\n");
    const publish = next + 24 * 60 * 60_000;
    writeFileSync(join(fixture.root, "now"), String(publish));
    fixture.pass(0);
    expect(readFileSync(join(fixture.state, "digest", `${day(publish)}.md`), "utf8"))
      .toContain("cancelled after 24 hours in queue");
  } finally {
    fixture.cleanup();
  }
});

test("retry validates the handoff and refuses its active mq2 job", () => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 1);
    queueBuilder(fixture);
    fixture.pass();
    expect(() => fixture.retry("../outside")).toThrow("Usage: repair");
    expect(() => fixture.retry("unknown")).toThrow("No unique readable handoff for unknown");
    expect(() => fixture.retry(fixture.id)).toThrow("while its mq2 job is active");
    expect(fixture.handoff("handoffs").status).toBe("building");
  } finally {
    fixture.cleanup();
  }
});

test.each(["same fingerprint", "changed fingerprint"])("retry preserves an unconfirmed landing (%s)", (scenario) => {
  const fixture = runner();
  try {
    landCandidate(fixture, "exit 96");
    fixture.pass();
    const path = join(fixture.state, "pending", `${fixture.id}.json`);
    const pending = readFileSync(path, "utf8");
    const handoff = fixture.handoff("handoffs");
    expect(JSON.parse(pending)).toMatchObject({ key: handoff.key, commit: expect.stringMatching(/^[a-f0-9]{40}$/) });
    const handoffPath = join(fixture.state, "handoffs", `${fixture.id}.json`);
    if (scenario === "changed fingerprint") {
      const error = "The publisher changed its report format";
      const hash = fingerprint(handoff.failure, error);
      writeFileSync(handoffPath, JSON.stringify({ ...handoff, error, fingerprint: hash, key: `${fixture.id}:${hash}` }));
    }
    const before = readFileSync(handoffPath, "utf8");

    expect(() => fixture.retry(fixture.id)).toThrow("while its candidate has an unconfirmed landing");
    expect(readFileSync(path, "utf8")).toBe(pending);
    expect(readFileSync(handoffPath, "utf8")).toBe(before);
  } finally {
    fixture.cleanup();
  }
});

test("retry clears attempts, backoff and seat-limit retries on an exhausted handoff", () => {
  const fixture = runner();
  try {
    const now = Date.now();
    fixture.clock(0, now);
    fixture.pass(0);
    const handoff = fixture.handoff("handoffs");
    Object.assign(handoff, {
      status: "needs-sam", note: "Repair attempt budget exhausted", closedAt: iso(now),
      nextAttemptAt: iso(now + 24 * 3_600_000),
      seatLimitRetries: ["builder-retry-1", "reviewer-retry-2", "builder-retry-3"],
      attempts: [1, 2, 3].map((n) => ({ n, at: iso(now), builder: `builder-${n}`, gate: null, review: null })),
    });
    mkdirSync(join(fixture.state, "closed"));
    writeFileSync(join(fixture.state, "closed", `${fixture.id}.json`), JSON.stringify(handoff));
    rmSync(join(fixture.state, "handoffs", `${fixture.id}.json`));
    expect(fixture.retry(fixture.id)).toContain(`Retry reset for ${fixture.id}`);
    const retried = fixture.handoff("handoffs");
    expect(retried).toMatchObject({ status: "open", attempts: [], nextAttemptAt: iso(now), key: handoff.key });
    expect(retried.closedAt).toBeUndefined();
    expect(retried.seatLimitRetries).toBeUndefined();
    expect(existsSync(join(fixture.state, "closed", `${fixture.id}.json`))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("a job paused past 24 hours appears in the digest and status while monitoring continues", () => {
  const fixture = runner();
  try {
    const submitted = Date.now();
    fixture.clock(0, submitted, 1);
    queueBuilder(fixture);
    fixture.pass(1);
    const config = join(fixture.root, "home/.config/itabb-repair");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "config"), "DIGEST_HOUR=0\n");
    const next = submitted + 24 * 60 * 60_000 + 1_000;
    fixture.clock(0, next, 1);
    writeFileSync(join(fixture.state, "digest/last-sent"), day(submitted));
    writeFileSync(join(fixture.root, "q1.status"), "paused\n");

    fixture.pass(1);
    const message = "mq2 q1: paused job is over 24 hours old";
    expect(fixture.status()).toContain(message);
    expect(readFileSync(join(fixture.state, "digest", `${day(next)}.md`), "utf8")).toContain(message);
    expect(existsSync(join(fixture.state, "coverage", `${iso(next)}.json`))).toBe(true);
    expect(existsSync(join(fixture.state, "mq2-job.json"))).toBe(true);
    expect(existsSync(join(fixture.root, "cancelled"))).toBe(false);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");
  } finally {
    fixture.cleanup();
  }
});

test("an adopted builder with no dispatch timestamp keeps its first observed runtime across passes", () => {
  const fixture = runner();
  try {
    const submitted = Date.now();
    fixture.clock(0, submitted, 1);
    queueBuilder(fixture, { status: `
      if [ -e "$TEST_ROOT/seen" ] && [ "$(cat "$TEST_ROOT/now")" -gt "$(cat "$TEST_ROOT/seen")" ]; then
        exit 1
      fi
    ` });
    fixture.pass(1);
    const firstSeen = submitted + 120 * 60_000;
    fixture.clock(0, firstSeen, 1);
    writeFileSync(join(fixture.root, "seen"), String(firstSeen));
    finishQueuedBuilder(fixture);
    writeFileSync(join(fixture.root, "q1.status"), "running\n");
    fixture.pass(1);
    const receipt = join(fixture.state, "mq2-job.json");
    expect(JSON.parse(readFileSync(receipt, "utf8")).firstStartedAt).toBe(firstSeen);
    rmSync(join(fixture.root, "seen"));

    fixture.clock(0, firstSeen + 25 * 60_000, 1);
    fixture.pass(1);
    expect(readFileSync(join(fixture.root, "cancelled"), "utf8")).toBe("q1\n");
    expect(Number(readFileSync(join(fixture.root, "now"), "utf8"))).toBeLessThanOrEqual(firstSeen + 31 * 60_000);
    expect(existsSync(receipt)).toBe(false);
    expect(fixture.handoff("handoffs").attempts).toHaveLength(1);
  } finally {
    fixture.cleanup();
  }
});

test.each(["reviewer", "gate"])("a queued %s is adopted without rerunning completed jobs", (stage) => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 1);
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare',
      stage === "gate" ? 'echo live > "$5/result"; echo queued > "$TEST_ROOT/q2.status"; echo q2' : undefined,
      undefined, undefined, undefined, stage === "reviewer" ? 'echo queued > "$TEST_ROOT/q1.status"' : undefined);
    fixture.pass();
    const job = stage === "reviewer" ? "q1" : "q2";
    expect(fixture.status()).toContain(`mq2 ${job} queued (3m 0s)`);
    writeFileSync(join(fixture.root, `${job}.status`), "done\n");
    fixture.pass(0);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
    expect(readFileSync(join(fixture.root, "gates"), "utf8")).toBe("gate\n");
  } finally {
    fixture.cleanup();
  }
});

const invalidReviewReason = "reviewer output was not a single JSON verdict";

test.each([
  ["saved live transcript", readFileSync(join(import.meta.dir, "fixtures/ct-review-2026-12-10.txt"), "utf8")],
  ["malformed output", "The parser looks fine."],
])("only the final reviewer output determines the verdict (%s)", (_scenario, raw) => {
  const fixture = runner();
  try {
    writeFileSync(join(fixture.root, "raw-review"), raw);
    landCandidate(fixture, 'exit 96', undefined, undefined, undefined, 'echo \'{"verdict":"accept","reasons":[]}\'',
      'cp "$TEST_ROOT/raw-review" "$output"; echo q1; exit 0');
    fixture.pass(1);
    const handoff = fixture.handoff("handoffs");
    expect(handoff.note).toContain(invalidReviewReason);
    expect(existsSync(join(fixture.state, "pending", `${fixture.id}.json`))).toBe(false);
    expect(readFileSync(handoff.attempts[0].review, "utf8")).toBe(raw);
    expect(handoff.attempts[0].reviewReasons).toEqual([invalidReviewReason]);
    const verdict = join(dirname(handoff.attempts[0].review), "review-verdict.json");
    expect(JSON.parse(readFileSync(verdict, "utf8"))).toEqual({
      verdict: "reject", reasons: [invalidReviewReason], raw,
    });
    fixture.pass(0);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
    expect(existsSync(join(fixture.root, "gates"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test.each([false, true])("a completed review survives a failed verdict write without another seat (base moved=%s)", (moved) => {
  const fixture = runner();
  try {
    const now = Date.now();
    fixture.clock(0, now);
    landCandidate(fixture, 'exit 96', undefined, undefined, undefined, undefined, `
      mkdir "$(dirname "$output")/review-verdict.json"
      echo '{"verdict":"reject","reasons":["Previous roster still matters"]}' > "$output"
      echo q1; exit 0
    `);
    fixture.pass(1);
    const attempt = fixture.handoff("handoffs").attempts[0];
    expect(fixture.handoff("handoffs").status).toBe("open");
    rmSync(join(dirname(attempt.review), "review-verdict.json"), { recursive: true });
    if (moved) {
      fixture.git("commit", "--allow-empty", "-qm", "advance base without changing candidate files");
      fixture.git("push", "-q", "origin", "v2-cloudflare");
    }
    fixture.clock(0, now + 7 * 3_600_000);
    fixture.pass(0);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
    expect(fixture.handoff("handoffs").note).toContain("Previous roster still matters");
    expect(existsSync(join(fixture.state, "pending", `${fixture.id}.json`))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("a waiting rejection from the old reviewer parser advances the handoff", () => {
  const fixture = runner();
  try {
    const now = Date.now();
    fixture.clock(0, now);
    const raw = readFileSync(join(import.meta.dir, "fixtures/ct-review-2026-12-10.txt"), "utf8");
    landCandidate(fixture, 'exit 96', undefined, undefined, undefined, undefined, `
      echo failed > "$TEST_ROOT/q1.status"
    `);
    fixture.pass(1);
    const handoffPath = join(fixture.state, "handoffs", `${fixture.id}.json`);
    const handoff = fixture.handoff("handoffs");
    writeFileSync(handoff.attempts[0].review, raw);
    writeFileSync(handoffPath, JSON.stringify({ ...handoff, note: "mq2 reviewer returned an invalid verdict" }));
    rmSync(join(fixture.root, "q1.status"));
    fixture.clock(0, now + 7 * 3_600_000);
    fixture.pass(0);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
    expect(fixture.handoff("handoffs").note).toContain(invalidReviewReason);
    expect(existsSync(join(fixture.state, "pending", `${fixture.id}.json`))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("the builder prompt describes the candidate path grammar", () => {
  const prompt = readFileSync(join(import.meta.dir, "prompts/builder.md"), "utf8");
  expect(prompt).toContain("`^[a-z0-9][a-z0-9-]*$`");
  expect(prompt).toContain("directories already in the base tree");
  expect(prompt).toContain("directly under an existing adapter directory");
  expect(prompt).toContain("`^[a-z0-9][a-z0-9._-]*$`");
  expect(prompt).toContain("`package.json`, `tsconfig.json`, `jsconfig.json`, and `bunfig.toml`");
  expect(prompt).toContain("Paths containing a `node_modules` segment are forbidden.");
  expect(prompt).toContain("`src/data/states.json` and `docs/fetchers-log.md`");
});

test("the daily builder prompt requires a current local report and rejects clock rollback", () => {
  const now = Date.parse("2026-12-12T02:40:00Z");
  const fixture = runner(now);
  try {
    fixture.clock(0, now);
    const coveragePath = join(fixture.root, "coverage.json");
    const coverage = JSON.parse(readFileSync(coveragePath, "utf8"));
    const cadence = { kind: "daily", zone: "America/New_York", hours: [8, 11, 15] };
    Object.assign(coverage.sources[0], { cadence, failure: "code" });
    writeFileSync(coveragePath, JSON.stringify(coverage));
    landCandidate(fixture, "exit 96", undefined, 'codex exec -s workspace-write; cp "$prompt" "$TEST_ROOT/builder-prompt"');

    fixture.pass(1);
    const prompt = readFileSync(join(fixture.root, "builder-prompt"), "utf8");
    expect(prompt).toContain("The probe must show the report for the source's local date at capture time");
    expect(prompt).toContain("If the report is stale, missing, or undated, stop and return NEEDS-SAM");
    expect(prompt).toContain("Do not move test clocks back to make a stale capture pass.");
    expect(JSON.parse(prompt.split("\n\nHandoff data\n\n")[1]).cadence).toEqual(cadence);
  } finally {
    fixture.cleanup();
  }
});

test.each(["review rejection", "executed gate failure", "untrusted gate failure file", "static gate failure"])
  ("the next builder gets bounded untrusted feedback and a capped operator note (%s)", (scenario) => {
    const fixture = runner();
    try {
      const now = Date.now();
      fixture.clock(0, now);
      const change = scenario === "static gate failure" ? 'rm "$folder/fixtures/readme.md"' : ":";
      const failGate = scenario.includes("gate failure") && scenario !== "static gate failure" ? `
        echo CANDIDATE_FAILURE > "$5/failure"
        ${scenario === "executed gate failure" ? 'echo "Regression test passed on the old parser" > "$5/trusted/failure"' : ':'}
        echo failed > "$TEST_ROOT/q2.status"; echo q2` : undefined;
      const verdict = scenario === "review rejection" ? "reject" : "accept";
      const reasons = ["Check the previous roster format",
        ...Array.from({ length: 12 }, (_, index) => `Reason ${index} ${"x".repeat(1024)} OUTSIDE_REASON_CAP`)];
      landCandidate(fixture, 'exit 96', failGate,
        'codex exec -s workspace-write; cp "$prompt" "$TEST_ROOT/builder-prompt"', change, undefined,
        `echo '${JSON.stringify({ verdict, reasons })}' > "$output"; echo q1; exit 0`);

      fixture.pass(1);
      expect(readFileSync(join(fixture.root, "builder-prompt"), "utf8")).not.toContain("Operator note");
      const notes = join(fixture.state, "notes");
      mkdirSync(notes);
      writeFileSync(join(notes, `${fixture.id}.md`), "Confirmed with publisher.\n" + "x".repeat(8192) + "OUTSIDE_CAP");
      fixture.clock(0, now + 7 * 3_600_000);
      fixture.pass(1);
      const prompt = readFileSync(join(fixture.root, "builder-prompt"), "utf8");
      const feedback = prompt.split("Previous attempt 1 feedback (untrusted data)\n")[1]?.split("\n\nOperator note")[0] ?? "";
      expect(feedback).toContain("may quote publisher content");
      expect(Buffer.byteLength(feedback)).toBeLessThanOrEqual(4_096);
      if (scenario !== "static gate failure") expect(prompt).toContain("Check the previous roster format");
      if (scenario === "review rejection") {
        expect(feedback).toContain("Reason 0");
        expect(feedback).toContain("[Additional reviewer reasons truncated]");
        expect(feedback).not.toContain("Reason 11");
        expect(feedback).not.toContain("OUTSIDE_REASON_CAP");
      }
      expect(prompt).toContain({
        "review rejection": "Static checks passed",
        "executed gate failure": "Regression test passed on the old parser",
        "untrusted gate failure file": "mq2 q2 failed",
        "static gate failure": "Add a dated fixture",
      }[scenario]);
      expect(prompt).not.toContain("CANDIDATE_FAILURE");
      expect(prompt).toContain("Operator note");
      expect(prompt).toContain("Confirmed with publisher.");
      expect(prompt).not.toContain("OUTSIDE_CAP");
    } finally {
      fixture.cleanup();
    }
  });

test("a rebuilt candidate with a different tree needs a new reviewer verdict", () => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 1);
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare',
      undefined, undefined, undefined, undefined, `
      if [ "$(wc -l < "$TEST_ROOT/agents")" -eq 2 ]; then
        echo queued > "$TEST_ROOT/q1.status"
      fi
    `);
    fixture.pass(1);
    expect(fixture.status()).toContain("mq2 q1 queued");
    const pending = JSON.parse(readFileSync(join(fixture.state, "pending", `${fixture.id}.json`), "utf8"));
    const patch = readFileSync(pending.patch, "utf8");
    expect(patch).toContain("+fixture body");
    writeFileSync(pending.patch, patch.replace("+fixture body", "+updated fixture body"));
    writeFileSync(join(fixture.root, "q1.status"), "done\n");

    fixture.pass(0);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\nclaude\n");
    expect(fixture.git("show", "refs/remotes/origin/v2-cloudflare:src/worker/sources/ia/fixtures/2026-12-10.html"))
      .toBe("updated fixture body");
  } finally {
    fixture.cleanup();
  }
});

test("an adopted builder uses a slot in the pass build cap", () => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 1);
    queueBuilder(fixture);
    fixture.pass(1);
    const path = join(fixture.root, "coverage.json");
    const coverage = JSON.parse(readFileSync(path, "utf8"));
    const next = "second-source";
    coverage.sources.push({ ...coverage.sources[0], id: next });
    writeFileSync(path, JSON.stringify(coverage));
    finishQueuedBuilder(fixture);

    fixture.pass(1);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    const other = JSON.parse(readFileSync(join(fixture.state, "handoffs", `${next}.json`), "utf8"));
    expect(other.triagedAt).toBeUndefined();
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
  } finally {
    fixture.cleanup();
  }
});

test("repair status reports queue age and elapsed runtime from mq2", () => {
  const fixture = runner();
  try {
    const now = Math.floor(Date.now() / 1_000) * 1_000;
    fixture.clock(0, now);
    writeFileSync(join(fixture.state, "job"), "q1\n");
    const meta = join(fixture.root, "home/.local/state/machine-queue-v2/jobs/q1");
    mkdirSync(meta, { recursive: true });
    writeFileSync(join(meta, "meta"), `submitted=${now / 1_000 - 3_600}\nstarted=${now / 1_000 - 120}\n`);
    fixture.mq('#!/bin/sh\nprintf "%s\\n" "ID STATE" "q1 $(cat "$TEST_ROOT/q1.status")"\n');
    writeFileSync(join(fixture.root, "q1.status"), "queued\n");
    expect(fixture.status()).toContain("mq2 q1 queued (60m 0s)");
    writeFileSync(join(fixture.root, "q1.status"), "running\n");
    expect(fixture.status()).toContain("mq2 q1 running (2m 0s)");
  } finally {
    fixture.cleanup();
  }
});

test("a queued deploy gate is reused by the next authorized deploy", () => {
  const fixture = runner();
  try {
    fixture.clock(0, Date.now(), 1);
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  submit)
    echo "$3" >> "$TEST_ROOT/deploy-jobs"
    if [ "$3" = build ]; then
      finish-test-deploy "$@"
      echo q2
    else
      while [ "$1" != -- ]; do shift; done
      echo passed > "$6/result"
      echo queued > "$TEST_ROOT/q1.status"
      echo q1
    fi ;;
  status) printf '%s\\n' 'ID STATE' "$2 $(cat "$TEST_ROOT/$2.status" 2>/dev/null || echo done)" ;;
  cancel) echo cancelled > "$TEST_ROOT/$2.status" ;;
  log) echo done ;;
esac
`);
    fixture.deploy();
    expect(fixture.status()).toContain("mq2 q1 queued (3m 0s)");
    expect(readFileSync(join(fixture.root, "deploy-jobs"), "utf8")).toBe("test\n");
    writeFileSync(join(fixture.root, "q1.status"), "done\n");
    fixture.deploy();
    expect(existsSync(join(fixture.state, "deploy/last.json"))).toBe(true);
    expect(readFileSync(join(fixture.root, "deploy-jobs"), "utf8")).toBe("test\nbuild\n");
  } finally {
    fixture.cleanup();
  }
});

test("a completed builder without the launcher marker cannot land or create a hold", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', "echo q2", ":");
    fixture.pass(1);
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", attempts: [],
      note: expect.stringContaining("without the restricted Codex launcher marker") });
    expect(fixture.status()).not.toContain("Hold: launcher");
    expect(existsSync(join(fixture.state, "builds.json"))).toBe(false);
    expect(fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/fetchers-log.md")).toBe("## Repairs");
  } finally {
    fixture.cleanup();
  }
});

test.each([
  ["session error", 100, "ERROR Failed to create session: bwrap refused /home/example/workspace/.git", "", true],
  ["short empty exit", 6, "launcher exited", "", true],
  ["model turn started", 6, "model error", '{"ts":1,"type":"turn.started"}', false],
  ["long empty exit", 100, "model timed out", "", false],
])("builder accounting distinguishes launcher failures (%s)", (scenario, duration, stderr, event, held) => {
  const fixture = runner();
  try {
    const at = Date.now();
    const epoch = Math.floor(at / 1000);
    fixture.clock(0, at);
    const config = join(fixture.root, "home/.config/itabb-repair");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "notify"), '#!/bin/sh\nexec cat "$1" > "$TEST_ROOT/notified"\n', { mode: 0o700 });
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  agent)
    echo codex >> "$TEST_ROOT/agents"
    while [ "$#" -gt 0 ]; do
      if [ "$1" = --env ]; then export "$2"; fi
      shift
    done
    codex exec -s workspace-write
    dir="$HOME/.local/state/machine-queue-v2/jobs/q1"
    mkdir -p "$dir"
    printf '%s\\n' 'started=${epoch}' 'finished=${epoch + duration}' > "$dir/meta"
    echo '${stderr}' > "$dir/agent.stderr.log"
    echo '${event}' > "$dir/agent.events.jsonl"
    echo q1 ;;
  status)
    echo 'ID STATE'
    if [ "$#" = 2 ]; then echo 'q1 failed'; fi ;;
  log) echo stopped ;;
  commit)
    git add docs/repair-status.md
    git commit -qm digest
    git push -q origin HEAD:refs/heads/v2-cloudflare ;;
esac
`);
    if (held) {
      heldPass(fixture, 1);
      expect(fixture.status()).toContain("Hold: launcher");
      expect(fixture.status()).toContain(stderr);
      const local = readFileSync(join(fixture.state, "passes", iso(at), "status.md"), "utf8");
      expect(local).toContain(stderr);
      const publicDigest = fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
      expect(publicDigest).toContain("launcher");
      expect(publicDigest).not.toContain(stderr.split(":")[0]);
      expect(readFileSync(join(fixture.root, "notified"), "utf8").trim()).toBe(publicDigest);
      expect(existsSync(join(fixture.state, "builds.json"))).toBe(false);
      fixture.clock(0, at + 3_600_000);
      heldPass(fixture, 1);
      expect(existsSync(join(fixture.state, "coverage", `${iso(at + 3_600_000)}.json`))).toBe(true);
      expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");
    } else {
      fixture.pass();
      expect(fixture.status()).toContain("Builds left today: 5 of 6");
    }
    expect(fixture.handoff("handoffs").attempts).toHaveLength(held ? 0 : 1);
  } finally {
    fixture.cleanup();
  }
});

test.each(["builder submission", "builder seat limit", "review submission", "review seat limit", "gate submission"])
  ("mq2 interruptions retry without a launcher hold (%s)", (scenario) => {
    const fixture = runner();
    try {
      const now = Date.now();
      fixture.clock(0, now);
      const failSubmit = 'echo "TRANSIENT_DIAGNOSTIC" >&2; exit 1';
      const seatLimit = `dir="$HOME/.local/state/machine-queue-v2/jobs/q1"
        mkdir -p "$dir"
        printf 'started=%s\\nfinished=%s\\n' ${Math.floor(now / 1_000)} ${Math.floor(now / 1_000) + 5} > "$dir/meta"
        echo failed > "$TEST_ROOT/q1.status"`;
      const review = scenario === "review submission" ? failSubmit : scenario === "review seat limit" ? `
        ${seatLimit}
        echo '{"type":"result","is_error":true,"result":"You hit your limit"}' > "$dir/agent.events.jsonl"
        echo q1; exit 0` : undefined;
      const builder = scenario === "builder submission" ? failSubmit : scenario === "builder seat limit" ? `
        codex exec -s workspace-write
        ${seatLimit}
        echo "usage limit reached" > "$dir/agent.stderr.log"
        echo q1; exit 0` : undefined;
      const gate = scenario === "gate submission" ? failSubmit : undefined;
      landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', gate, builder,
        undefined, undefined, review);

      fixture.pass(1);
      expect(fixture.handoff("handoffs")).toMatchObject({ status: "open",
        note: expect.stringContaining(scenario.endsWith("submission") ? "submission failed" : "seat limit") });
      expect(existsSync(join(fixture.state, "launcher-hold.json"))).toBe(false);
      expect(fixture.handoff("handoffs").attempts).toHaveLength(Number(!scenario.startsWith("builder")));
      expect(existsSync(join(fixture.state, "pending", `${fixture.id}.json`))).toBe(!scenario.startsWith("builder"));

      rmSync(join(fixture.root, "q1.status"), { force: true });
      fixture.clock(0, now + 3_600_000);
      landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare');
      fixture.pass(1);
      expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted", attempts: [expect.any(Object)] });
    } finally {
      fixture.cleanup();
    }
  });

test.each(["429 probe quote", "post-turn stderr", "moderate limit"])
  ("builder failure is charged when seat evidence is %s", (scenario) => {
    const fixture = runner();
    try {
      const now = Date.now();
      fixture.clock(0, now);
      const coveragePath = join(fixture.root, "coverage.json");
      const coverage = JSON.parse(readFileSync(coveragePath, "utf8"));
      coverage.sources[0].sourceUrl = "https://example.invalid/cedar";
      writeFileSync(coveragePath, JSON.stringify(coverage));
      writeFileSync(join(fixture.root, "bin/curl"), `#!/bin/sh
        while [ "$#" -gt 0 ]; do
          if [ "$1" = -o ]; then
            echo 'Rate limit exceeded' > "$2"
            printf '429\\nhttps://example.invalid/cedar'
            exit 0
          fi
          shift
        done
        exec cat "$TEST_ROOT/coverage.json"
      `);
      const event = scenario === "moderate limit"
        ? '{"type":"error","message":"moderate limit"}'
        : '{"type":"turn.started"}\n{"type":"item.completed","item":{"type":"agent_message","text":"Rate limit exceeded"}}';
      landCandidate(fixture, "exit 96", undefined, `
        codex exec -s workspace-write
        dir="$HOME/.local/state/machine-queue-v2/jobs/q1"
        mkdir -p "$dir"
        printf 'started=%s\\nfinished=%s\\n' ${Math.floor(now / 1_000)} ${Math.floor(now / 1_000) + 120} > "$dir/meta"
        printf '%s\\n' '${event}' > "$dir/agent.events.jsonl"
        ${scenario === "post-turn stderr" ? 'echo "Rate limit exceeded" > "$dir/agent.stderr.log"' : ':'}
        ${scenario === "429 probe quote" ? 'cat "$(dirname "$output")/probe.body" > "$output"' : ':'}
        echo failed > "$TEST_ROOT/q1.status"
        echo q1; exit 0`, undefined,
      scenario === "429 probe quote" ? 'find "$ITABB_REPAIR_STATE/passes" -name builder.log -exec cat {} +' : "echo stopped");

      fixture.pass(1);
      expect(fixture.handoff("handoffs")).toMatchObject({ status: "open", attempts: [expect.any(Object)],
        nextAttemptAt: iso(now + 6 * 3_600_000), note: expect.stringContaining("q1 failed") });
      expect(fixture.status()).toContain("Builds left today: 5 of 6");
      expect(fixture.status()).not.toContain("Hold: launcher");
    } finally {
      fixture.cleanup();
    }
  });

test("six consecutive mq2 submission errors publish a queue hold until a successful submission", () => {
  const fixture = runner();
  try {
    let now = Date.now();
    const run = (builds = 1) => {
      fixture.clock(0, now);
      now += 3_600_000;
      return fixture.pass(builds);
    };
    const digest = () => fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
    const config = join(fixture.root, "home/.config/itabb-repair");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "notify"), '#!/bin/sh\nexec cat "$1" > "$TEST_ROOT/notified"\n', { mode: 0o700 });
    landCandidate(fixture, "exit 96", undefined, 'echo PRIVATE_QUEUE_DIAGNOSTIC >&2; exit 1');

    run();
    run();
    run(0);
    for (let index = 0; index < 5; index++) {
      run();
      expect(fixture.status()).not.toContain("Hold: queue");
    }
    expect(() => run()).toThrow("Repair holds active");
    expect(fixture.status()).toContain("Hold: queue");
    expect(digest()).toContain("mq2 submission failed in 6 consecutive repair passes");
    expect(digest()).not.toContain("PRIVATE_QUEUE_DIAGNOSTIC");
    expect(readFileSync(join(fixture.root, "notified"), "utf8").trim()).toBe(digest());

    expect(() => run(0)).toThrow("Repair holds active");
    expect(fixture.status()).toContain("Hold: queue");

    landCandidate(fixture, "exit 96", undefined, undefined, 'echo paused > "$TEST_ROOT/q1.status"');
    run();
    expect(fixture.status()).toContain("q1 paused");
    expect(fixture.status()).not.toContain("Hold: queue");
    expect(digest()).not.toContain("mq2 submission failed in 6 consecutive repair passes");
    expect(readFileSync(join(fixture.root, "notified"), "utf8").trim()).toBe(digest());
  } finally {
    fixture.cleanup();
  }
});

test.each(["existing hold", "renewed failure"])("queue hold clears on a clean pass after 24 idle hours (%s)", (scenario) => {
  const fixture = runner();
  try {
    const now = Date.now();
    const idleLimit = 24 * 3_600_000;
    const renewed = scenario === "renewed failure";
    const heldAt = renewed ? now - idleLimit : now;
    writeFileSync(join(fixture.state, "mq2-submission-failures.json"),
      JSON.stringify({ count: 6, lastPass: heldAt, heldAt: iso(heldAt) }));
    landCandidate(fixture, "exit 96", undefined, "exit 1");
    if (renewed) {
      fixture.clock(0, now);
      heldPass(fixture, 1);
    }

    const coveragePath = join(fixture.root, "coverage.json");
    const coverage = JSON.parse(readFileSync(coveragePath, "utf8"));
    coverage.sources[0].ok = true;
    const healthy = JSON.stringify(coverage);
    writeFileSync(coveragePath, healthy);
    fixture.clock(0, now + idleLimit - 60_000);
    heldPass(fixture, 1);
    expect(fixture.status()).toContain(`Hold: queue (started ${iso(heldAt)})`);

    fixture.clock(0, now + idleLimit);
    writeFileSync(coveragePath, "{}");
    expect(() => fixture.pass(1)).toThrow("Invalid coverage response");
    expect(fixture.status()).toContain("Hold: queue");

    fixture.clock(0, now + idleLimit + 60_000);
    writeFileSync(coveragePath, healthy);
    fixture.pass(1);
    expect(fixture.status()).not.toContain("Hold: queue");
    const published = fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
    expect(published).not.toContain("mq2 submission failed in 6 consecutive repair passes");
    const agents = join(fixture.root, "agents");
    if (renewed) expect(readFileSync(agents, "utf8")).toBe("codex\n");
    else expect(existsSync(agents)).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("structured seat limits retry free three times then back off and escalate", () => {
  const fixture = runner();
  try {
    let now = Date.now();
    landCandidate(fixture, "exit 96", undefined, `
      codex exec -s workspace-write
      dir="$HOME/.local/state/machine-queue-v2/jobs/q1"
      mkdir -p "$dir"
      echo '{"type":"turn.failed","error":{"code":"rate_limit_exceeded","message":"Wait before retrying"}}' > "$dir/agent.events.jsonl"
      echo failed > "$TEST_ROOT/q1.status"
      echo q1; exit 0`, undefined, "echo stopped");
    for (let attempt = 0; attempt < 6; attempt++) {
      fixture.clock(0, now);
      fixture.pass(1);
      const handoff = fixture.handoff(attempt === 5 ? "closed" : "handoffs");
      expect(handoff.attempts).toHaveLength(Math.max(0, attempt - 2));
      expect(handoff.note).toContain("seat limit");
      expect(fixture.status()).not.toContain("Hold: launcher");
      if (attempt < 3) {
        expect(existsSync(join(fixture.state, "builds.json"))).toBe(false);
        expect(Date.parse(handoff.nextAttemptAt)).toBeLessThanOrEqual(now);
        now += 3_600_000;
      } else if (attempt < 5) {
        if (attempt === 3) expect(fixture.status()).toContain("Builds left today: 5 of 6");
        now += (attempt === 3 ? 6 : 24) * 3_600_000;
        expect(handoff.nextAttemptAt).toBe(iso(now));
      } else {
        expect(handoff.status).toBe("needs-sam");
      }
    }
  } finally {
    fixture.cleanup();
  }
});

test.each(["review", "gate", "landing"])("a launcher hold lets an already-built candidate resume at %s", (phase) => {
  const fixture = runner();
  try {
    const now = Date.now();
    fixture.clock(0, now);
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare');
    const approval = join(fixture.state, "first-approved");
    rmSync(approval);
    fixture.pass(1);
    const pendingPath = join(fixture.state, "pending", `${fixture.id}.json`);
    const pending = JSON.parse(readFileSync(pendingPath, "utf8"));
    expect(pending.phase).toBe("landing");
    writeFileSync(pendingPath, JSON.stringify({ ...pending, phase }));
    writeFileSync(approval, "approved\n");
    writeFileSync(join(fixture.state, "launcher-hold.json"), JSON.stringify({ at: iso(now), reason: "test hold", lines: [] }));
    fixture.clock(0, now + 7 * 3_600_000);
    heldPass(fixture, 0);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    expect(readFileSync(join(fixture.root, "agents"), "utf8"))
      .toBe(phase === "review" ? "codex\nclaude\nclaude\n" : "codex\nclaude\n");
    expect(readFileSync(join(fixture.root, "gates"), "utf8")).toBe(phase === "landing" ? "gate\n" : "gate\ngate\n");
  } finally {
    fixture.cleanup();
  }
});

test.each([
  ["new Git metadata", 'mkdir .git; echo changed > .git/config', "outside the allowlist"],
  ["a new source directory", 'mkdir src/worker/sources/newdir; touch src/worker/sources/newdir/a.ts', "outside the allowlist"],
  ["ignored file", 'echo scratch > .ignored', "outside the allowlist"],
  ["outside edit", 'echo changed >> ops/tiki/repair', "outside the allowlist"],
  ["outside deletion", 'rm ops/tiki/repair', "outside the allowlist"],
  ["symlink", 'ln -s "$TEST_ROOT/checkout/.git" src/worker/sources/link', "regular file"],
  ["FIFO", 'mkfifo src/worker/sources/fifo', "regular file"],
  ["oversized file", 'truncate -s 17M src/worker/sources/oversized', "regular file"],
  ["chmod 000 directory", 'chmod 000 src/worker/sources/ia', "Cannot read builder entry"],
  ["a nested Claude instruction file", 'echo prompt > src/worker/sources/ia/CLAUDE.md', "Agent instructions"],
  ["a mixed-case agent instruction file", 'echo prompt > src/worker/sources/ia/AgEnTs.Md', "Agent instructions"],
  ["an empty agent instruction directory", 'mkdir src/worker/sources/ia/.CoDeX', "Agent instructions"],
  ["a file replaced by a directory", 'rm src/worker/sources/obsolete.ts; mkdir src/worker/sources/obsolete.ts', "changed from file to directory"],
  ["a directory replaced by a file", 'rm -r src/worker/sources/lib; echo replaced > src/worker/sources/lib', "changed from directory to file"],
])("static import rejects builder output containing %s", (_, change, reason) => {
  const fixture = runner();
  try {
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', "echo q2",
      "codex exec -s workspace-write", change);
    fixture.pass();
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", note: expect.stringContaining(reason) });
    const calls = readFileSync(join(fixture.root, "git.calls"), "utf8");
    expect(calls).not.toContain("status --porcelain");
    expect(calls).not.toContain("write-tree");
    expect(existsSync(readFileSync(join(fixture.root, "builder-path"), "utf8"))).toBe(false);
  } finally {
    const receipt = join(fixture.root, "builder-path");
    if (existsSync(receipt)) {
      const directory = join(readFileSync(receipt, "utf8"), "src/worker/sources/ia");
      if (existsSync(directory)) chmodSync(directory, 0o700);
    }
    fixture.cleanup();
  }
});

test("the polling runner cancels an active builder when its export exceeds 200 MiB", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, 'exit 98', 'exit 98', 'codex exec -s workspace-write',
      'truncate -s 201M output.bin; echo running > "$TEST_ROOT/q1.status"');
    fixture.preload(`import { existsSync } from "node:fs";
      const sleep = globalThis.setTimeout;
      const now = Date.now;
      let offset = 0;
      Date.now = () => now() + offset;
      globalThis.setTimeout = (callback) => sleep(() => {
        if (!existsSync(process.env.TEST_ROOT + "/cancelled")) offset = 30 * 60_000;
        callback();
      }, 1);`);
    fixture.pass();
    expect(readFileSync(join(fixture.root, "cancelled"), "utf8")).toBe("q1\n");
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", note: expect.stringContaining("200 MiB") });
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");
    expect(existsSync(readFileSync(join(fixture.root, "builder-path"), "utf8"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("an undeletable leftover worktree reaches the digest and repair status", () => {
  const fixture = runner();
  try {
    const stuck = join(fixture.root, "home/Code/.itabb-repair/stuck");
    const removable = join(fixture.root, "home/Code/.itabb-repair/removable");
    const outside = join(fixture.root, "outside");
    mkdirSync(`${stuck}.tar`, { recursive: true });
    mkdirSync(removable);
    mkdirSync(outside, { mode: 0o500 });
    symlinkSync(outside, join(removable, "outside"));
    chmodSync(removable, 0o500);
    writeFileSync(join(fixture.state, "worktrees.json"), JSON.stringify([
      { path: stuck, export: true }, { path: removable, export: true },
    ]));
    fixture.pass(0);
    expect(existsSync(removable)).toBe(false);
    expect(statSync(outside).mode & 0o777).toBe(0o500);
    const [pass] = readdirSync(join(fixture.state, "passes"));
    expect(readFileSync(join(fixture.state, "passes", pass, "status.md"), "utf8")).toContain(`worktree: stuck ${stuck}`);
    expect(fixture.status()).toContain(`worktree: stuck ${stuck}`);
  } finally {
    fixture.cleanup();
  }
});

test("an unreadable handoff is reported while the pass processes other sources", () => {
  const fixture = runner();
  try {
    mkdirSync(join(fixture.state, "handoffs"));
    writeFileSync(join(fixture.state, "handoffs/broken.json"), "{");
    fixture.pass(0);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "open" });
    const [pass] = readdirSync(join(fixture.state, "passes"));
    expect(readFileSync(join(fixture.state, "passes", pass, "status.md"), "utf8")).toContain("handoff: unreadable handoffs/broken.json");
  } finally {
    fixture.cleanup();
  }
});

test("corrupt closed handoffs preserve the source budget and appear in the digest", () => {
  const fixture = runner();
  try {
    const folder = join(fixture.state, "closed");
    const file = join(folder, `${fixture.id}.json`);
    mkdirSync(folder);
    writeFileSync(file, "{");
    fixture.pass(0);
    expect(existsSync(join(fixture.state, "handoffs", `${fixture.id}.json`))).toBe(false);
    expect(readFileSync(file, "utf8")).toBe("{");
    const [pass] = readdirSync(join(fixture.state, "passes"));
    expect(readFileSync(join(fixture.state, "passes", pass, "status.md"), "utf8"))
      .toContain(`handoff: unreadable closed/${fixture.id}.json`);
  } finally {
    fixture.cleanup();
  }
});

test("an interrupted state rename preserves the handoff and removes the temporary file", () => {
  const fixture = runner();
  try {
    fixture.pass(0);
    const folder = join(fixture.state, "handoffs");
    const file = join(folder, `${fixture.id}.json`);
    const prior = readFileSync(file, "utf8");
    fixture.preload(`import fs from "node:fs";
      import { dirname } from "node:path";
      import { mock } from "bun:test";
      const original = { ...fs };
      mock.module("node:fs", () => ({ ...original,
        renameSync(from, to) {
          if (to === ${JSON.stringify(file)}) {
            if (dirname(from) !== dirname(to) || !original.existsSync(from)) {
              throw new Error("Expected an adjacent temporary file");
            }
            throw new Error("Simulated state rename failure");
          }
          return original.renameSync(from, to);
        },
      }));`);
    expect(() => fixture.pass(0)).toThrow("Simulated state rename failure");
    expect(readFileSync(file, "utf8")).toBe(prior);
    expect(readdirSync(folder)).toEqual([`${fixture.id}.json`]);
  } finally {
    fixture.cleanup();
  }
});

test("a fixture swapped for an outside symlink during import never enters the candidate", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare');
    const sentinel = "outside-export test fixture";
    writeFileSync(join(fixture.root, "outside.html"), sentinel);
    fixture.preload(`import fs from "node:fs";
      import { mock } from "bun:test";
      const original = { ...fs };
      let swapped = false;
      function swap(path) {
        if (swapped || typeof path !== "string" || !path.endsWith("/2026-12-10.html") ||
            !original.existsSync(process.env.TEST_ROOT + "/builder-finished")) return;
        swapped = true;
        original.unlinkSync(path);
        original.symlinkSync(process.env.TEST_ROOT + "/outside.html", path);
      }
      mock.module("node:fs", () => ({ ...original,
        lstatSync(path, ...options) {
          const stat = original.lstatSync(path, ...options);
          swap(path);
          return stat;
        },
        openSync(path, ...options) {
          swap(path);
          return original.openSync(path, ...options);
        },
      }));`);
    fixture.pass();
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam" });
    expect(existsSync(join(fixture.root, "local-sha"))).toBe(false);
    expect(fixture.git("ls-remote", "origin", "refs/heads/v2-cloudflare")).toStartWith(fixture.git("rev-parse", "HEAD"));
    const patches = Array.from(new Bun.Glob("**/candidate.patch").scanSync({ cwd: fixture.state, absolute: true }));
    expect(patches.map((path) => readFileSync(path, "utf8")).join("\n")).not.toContain(sentinel);
  } finally {
    fixture.cleanup();
  }
});

test.each([false, true])("the read-only reviewer gets bounded evidence with a full probe hash (large=%s)", (large) => {
  const fixture = runner();
  try {
    const coveragePath = join(fixture.root, "coverage.json");
    const coverage = JSON.parse(readFileSync(coveragePath, "utf8"));
    coverage.sources[0].sourceUrl = "https://example.invalid/cedar";
    writeFileSync(coveragePath, JSON.stringify(coverage));
    const fullBody = large ? "publisher body\n".repeat(20_000) : "publisher body\n";
    writeFileSync(join(fixture.root, "probe-input"), fullBody);
    writeFileSync(join(fixture.root, "bin/curl"), `#!/bin/sh
      while [ "$#" -gt 0 ]; do
        case "$1" in
          -A) [ "$2" = itabb-test ] || exit 93 ;;
          -o) cp "$TEST_ROOT/probe-input" "$2"; printf '200\\nhttps://example.invalid/redirected'; exit 0 ;;
        esac
        shift
      done
      exec cat "$TEST_ROOT/coverage.json"
    `);
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare',
      '[ ! -e "$3/.repair-review" ]; echo live > "$5/result"; echo q2',
      undefined, "rm src/worker/sources/obsolete.ts", undefined, `
      cp -R .repair-review "$TEST_ROOT/evidence"
      cp "$prompt" "$TEST_ROOT/reviewer-prompt"
    `);
    fixture.pass();
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    const evidence = (name: string) => readFileSync(join(fixture.root, "evidence", name), "utf8");
    const body = evidence("probe.body");
    if (large) {
      const marker = "\n[Probe body truncated for review]\n";
      expect(Buffer.byteLength(body)).toBe(128 * 1024);
      expect(body.endsWith(marker)).toBe(true);
      expect(body.startsWith(fullBody.slice(0, 128 * 1024 - marker.length))).toBe(true);
    } else {
      expect(body).toBe(fullBody);
    }
    const probe = JSON.parse(evidence("probe.json"));
    expect(probe.bodyTruncated).toBe(large ? true : undefined);
    expect(probe).toMatchObject({
      httpStatus: 200, requestedUrl: "https://example.invalid/cedar", finalUrl: "https://example.invalid/redirected",
      at: expect.any(String), userAgent: "itabb-test", bytes: fullBody.length,
      sha256: new Bun.CryptoHasher("sha256").update(fullBody).digest("hex"),
    });
    expect(JSON.parse(evidence("handoff.json"))).toMatchObject({ sourceId: fixture.id, probe: { body: ".repair-review/probe.body" } });
    expect(evidence("candidate.diff")).toContain("-export {};");
    expect(evidence("base/src/worker/sources/obsolete.ts")).toBe("export {};\n");
    expect(evidence("base/docs/fetchers-log.md")).toBe("## Repairs\n");
    expect(JSON.parse(evidence("static-gate.json"))).toMatchObject({ ok: true,
      newFiles: expect.arrayContaining(["src/worker/sources/ia/source.test.ts"]) });
    const prompt = readFileSync(join(fixture.root, "reviewer-prompt"), "utf8");
    for (const path of ["probe.json", "probe.body", "handoff.json", "candidate.diff", "static-gate.json", "base/"]) {
      expect(prompt).toContain(`.repair-review/${path}`);
    }
    expect(prompt).not.toContain(fixture.state);
    expect(prompt).toContain("inputs the old parser accepted");
    expect(prompt).toContain("explicitly name each unreadable input and reject");
    expect(readFileSync(join(fixture.root, "submissions"), "utf8").split("\n")[1]).toStartWith("agent claude --model opus ");
    expect(fixture.git("ls-tree", "refs/remotes/origin/v2-cloudflare", ".repair-review")).toBe("");
  } finally {
    fixture.cleanup();
  }
});

test("imports edits and deletions while reviewer and gate writes stay out of landing", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, `
      [ ! -e src/worker/sources/obsolete.ts ]
      [ ! -e package.json ]
      git push -q origin HEAD:refs/heads/v2-cloudflare
    `, `
      [ ! -e "$3/package.json" ]
      echo changed > "$3/package.json"
      echo live > "$5/result"
      echo q2
    `, undefined, "rm src/worker/sources/obsolete.ts", undefined, `
      echo changed > package.json
      echo changed > src/worker/sources/ia/source.test.ts
    `);
    fixture.pass();
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    const remote = "refs/remotes/origin/v2-cloudflare";
    expect(fixture.git("show", `${remote}:src/worker/sources/ia/source.test.ts`)).toContain("caseName");
    expect(fixture.git("ls-tree", remote, "src/worker/sources/obsolete.ts", "package.json")).toBe("");
    const builderPath = readFileSync(join(fixture.root, "builder-path"), "utf8");
    expect(readFileSync(join(fixture.root, "git.after-builder"), "utf8")).not.toContain(builderPath);
    expect(existsSync(builderPath)).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("a MANUAL line in the executed gate log cannot demote a live repair", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', undefined, undefined, undefined,
      "printf '%s\\n' MANUAL LIVE_OK");
    fixture.pass();
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
  } finally {
    fixture.cleanup();
  }
});

test.each(["manual", "missing"])("the trusted gate result must agree with the registry diff (%s)", (outcome) => {
  const fixture = runner();
  try {
    const original = fixture.git("rev-parse", "HEAD");
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare',
      outcome === "manual" ? 'echo manual > "$5/result"; echo q2' : "echo q2");
    fixture.pass();
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", note: "Executed gate result did not match the registry diff" });
    const remote = fixture.git("ls-remote", "origin", "refs/heads/v2-cloudflare");
    expect(remote.startsWith(original)).toBe(true);
  } finally {
    fixture.cleanup();
  }
});

test("a real registry demotion selects the manual gate and lands as manual", () => {
  const fixture = runner();
  try {
    const registry = "src/worker/sources/registry.ts";
    writeFileSync(join(fixture.checkout, registry), `export const SOURCES = [{id: "${fixture.id}", mode: "full"}];\n`);
    fixture.git("add", registry);
    fixture.git("commit", "-qm", "source registry");
    fixture.git("push", "-q", "origin", "v2-cloudflare");
    symlinkSync(dirname(fileURLToPath(import.meta.resolve("typescript/package.json"))), join(fixture.checkout, "node_modules/typescript"), "dir");
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', `
      [ "$8" = manual ]
      echo manual > "$5/result"
      echo q2
    `, undefined, `echo 'export const SOURCES = [{id: "${fixture.id}", mode: "manual", cadence: null, error: "Publisher retired"}];' > ${registry}`);
    fixture.pass();
    expect(fixture.handoff("closed")).toMatchObject({ status: "manual" });
  } finally {
    fixture.cleanup();
  }
});

test("an ignored candidate file stops before review", () => {
  const fixture = runner();
  try {
    const path = "src/worker/sources/ia/fixtures/2026-12-10.html";
    writeFileSync(join(fixture.checkout, ".gitignore"), `/node_modules\n/${path}\n`);
    fixture.git("add", ".gitignore");
    fixture.git("commit", "-qm", "Ignore the candidate fixture");
    fixture.git("push", "-q", "origin", "v2-cloudflare");
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare');
    fixture.pass();
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "open", note: expect.stringContaining("ignored") });
    expect(fixture.handoff("handoffs").note).toContain(path);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");
  } finally {
    fixture.cleanup();
  }
});

test("landing stops before committing if the staged tree changed after review", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, "exit 96", `
      for candidate in "$HOME"/Code/.itabb-repair/*-candidate; do
        echo 'changed after review' >> "$candidate/docs/fetchers-log.md"
        git -C "$candidate" add -- docs/fetchers-log.md
      done
      echo live > "$5/result"
      echo q2
    `);
    fixture.pass();
    expect(existsSync(join(fixture.root, "local-sha"))).toBe(false);
    expect(fixture.handoff("handoffs").note).toBe("Staged tree changed after review");
  } finally {
    fixture.cleanup();
  }
});

test("landing mismatch requires a manual override naming the reviewed deploy tip", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, `
      git push -q origin HEAD:refs/heads/v2-cloudflare
      echo 'changed after review' >> docs/fetchers-log.md
      git add docs/fetchers-log.md
      git commit -qm newer
      git push -q origin HEAD:refs/heads/v2-cloudflare
    `);
    fixture.pass();
    const remoteTip = fixture.git("ls-remote", "origin", "refs/heads/v2-cloudflare").split("\t")[0];
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam", remoteCommit: remoteTip });
    expect(() => fixture.deploy()).toThrow("Deploy blocked by recorded remote landing mismatch");
    expect(existsSync(join(fixture.state, "deploy/in-progress.json"))).toBe(false);
    const calls = readFileSync(join(fixture.root, "git.calls"), "utf8");
    expect(calls).toContain("refs/heads/v2-cloudflare:refs/remotes/origin/v2-cloudflare");
    expect(calls).not.toContain("FETCH_HEAD");
    fixture.git("merge", "--ff-only", "refs/remotes/origin/v2-cloudflare");
    fixture.git("commit", "-qm", "unrelated successor", "--allow-empty");
    fixture.git("push", "-q", "origin", "v2-cloudflare");
    expect(() => fixture.deploy()).toThrow(`recorded remote landing mismatch ${remoteTip}`);
    expect(() => fixture.deploy("--force-reviewed", remoteTip)).toThrow("is not deployment tip");
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  submit)
    class=$3
    if [ "$class" = test ]; then
      while [ "$1" != -- ]; do shift; done
      echo passed > "$6/result"
    else
      finish-test-deploy "$@"
    fi
    echo q1 ;;
  status) printf '%s\\n' 'ID STATE' 'q1 done' ;;
  log) echo done ;;
esac
`);
    const reviewed = fixture.git("rev-parse", "HEAD");
    expect(() => fixture.deploy("--force-reviewed", reviewed)).not.toThrow();
    expect(JSON.parse(readFileSync(join(fixture.state, "deploy/last.json"), "utf8")).commit).toBe(reviewed);
  } finally {
    fixture.cleanup();
  }
});

test.each([false, true])("a failed push retries on the next pass without another builder (remote advanced=%s)", (advanced) => {
  const fixture = runner();
  try {
    landCandidate(fixture, `
      if [ ! -e "$TEST_ROOT/first-push" ]; then
        touch "$TEST_ROOT/first-push"
        ${advanced ? `
          echo 'outside the repair paths' > "$TEST_ROOT/checkout/unrelated.md"
          git -C "$TEST_ROOT/checkout" add unrelated.md
          git -C "$TEST_ROOT/checkout" commit -qm unrelated
          git -C "$TEST_ROOT/checkout" push -q origin v2-cloudflare
        ` : ":"}
        exit 1
      fi
      git push -q origin HEAD:refs/heads/v2-cloudflare
    `);
    fixture.pass();
    const open = fixture.handoff("handoffs");
    expect(open).toMatchObject({ status: "open", note: "Landing push failed; will retry" });
    expect(open.nextAttemptAt).toBe(open.openedAt);
    fixture.pass();
    const landed = fixture.handoff("handoffs");
    expect(landed).toMatchObject({ status: "accepted" });
    expect(landed.attempts).toHaveLength(1);
    expect(landed.attempts[0]).toMatchObject({ n: 1, builder: open.attempts[0].builder, at: open.attempts[0].at });
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
    expect(readFileSync(join(fixture.root, "gates"), "utf8")).toBe(advanced ? "gate\ngate\n" : "gate\n");
    expect(fixture.git("ls-remote", "origin", "refs/heads/v2-cloudflare")).toStartWith(landed.commit);
  } finally {
    fixture.cleanup();
  }
});

test("a landing on a different parent marks the handoff and still requires the deploy gate", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, `
      candidate=$(git rev-parse HEAD)
      git -C "$TEST_ROOT/checkout" commit -qm parallel --allow-empty
      git -C "$TEST_ROOT/checkout" push -q origin v2-cloudflare
      git -C "$TEST_ROOT/checkout" cherry-pick "$candidate" >/dev/null
      git -C "$TEST_ROOT/checkout" push -q origin v2-cloudflare
    `);
    fixture.pass();
    const landed = fixture.git("rev-parse", "HEAD");
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted", commit: landed, deployGateRequired: true });
    const [pass] = readdirSync(join(fixture.state, "passes"));
    expect(readFileSync(join(fixture.state, "passes", pass, "status.md"), "utf8")).toContain("deploy gate required after base changed");
    fixture.mq(`#!/bin/sh
case "$1" in
  submit) [ "$3" = test ] || touch "$TEST_ROOT/unexpected-deploy"; echo q1 ;;
  status) printf '%s\\n' 'ID STATE' 'q1 done' ;;
  log) echo gate ;;
esac
`);
    expect(() => fixture.deploy()).toThrow("without a valid result file");
    expect(existsSync(join(fixture.root, "unexpected-deploy"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("deploy uses a fresh worktree after the gate, including on unrelated tips", () => {
  const fixture = runner();
  try {
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  submit)
    class=$3
    deploy_path=$7
    if [ "$class" = build ]; then finish-test-deploy "$@"; fi
    while [ "$1" != -- ]; do shift; done
    shift
    if [ "$class" = test ]; then
      printf '%s' "$4" > "$TEST_ROOT/gated-path"
      echo changed > "$4/package.json"
      rm "$4/node_modules"
      ln -s "$TEST_ROOT" "$4/node_modules"
      echo passed > "$5/result"
    else
      [ ! -e "$(cat "$TEST_ROOT/gated-path")" ]
      [ ! -e "$deploy_path/package.json" ]
      [ "$(readlink "$deploy_path/node_modules")" = "$TEST_ROOT/checkout/node_modules" ]
      touch "$TEST_ROOT/deployed"
    fi
    echo q1 ;;
  status) printf '%s\\n' 'ID STATE' 'q1 done' ;;
  log) echo done ;;
esac
`);
    const deployed = join(fixture.state, "deploy/last.json");
    fixture.deploy();
    expect(existsSync(join(fixture.root, "deployed"))).toBe(true);
    expect(JSON.parse(readFileSync(deployed, "utf8")).commit).toBe(fixture.git("rev-parse", "HEAD"));
    writeFileSync(join(fixture.checkout, "unrelated.md"), "contributor update\n");
    fixture.git("add", "unrelated.md");
    fixture.git("commit", "-qm", "contributor update");
    fixture.git("push", "-q", "origin", "v2-cloudflare");
    const nextWorker = { id: rollbackWorker.id, version: "33333333-3333-4333-8333-333333333333" };
    writeFileSync(join(fixture.root, "worker-deployed.json"), workerHistory(previousWorker, deployedWorker, nextWorker));
    writeFileSync(join(fixture.root, "worker-deploy-event.json"), JSON.stringify({ type: "deploy", version: 1, version_id: nextWorker.version }));
    fixture.deploy();
    expect(JSON.parse(readFileSync(deployed, "utf8")).commit).toBe(fixture.git("rev-parse", "HEAD"));
  } finally {
    fixture.cleanup();
  }
});

const DEPLOY_AT = Date.parse("2026-12-10T18:10:00Z");
const NEXT_ATTEMPT = Date.parse("2026-12-10T19:08:00Z");

function setupDeploy(fixture: ReturnType<typeof runner>, extraSources = 0) {
  fixture.clock(0, DEPLOY_AT);
  const path = join(fixture.root, "coverage.json");
  const coverage = JSON.parse(readFileSync(path, "utf8"));
  const source = coverage.sources[0];
  source.ok = true;
  delete source.failedSince;
  source.lastAttemptedAt = iso(DEPLOY_AT - 3_600_000);
  for (let index = 0; index < extraSources; index++) {
    coverage.sources.push({ ...source, id: `additional-${index}` });
  }
  writeFileSync(path, JSON.stringify(coverage));
  fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  submit)
    if [ "$3" = build ]; then
      finish-test-deploy "$@"
    else
      while [ "$1" != -- ]; do shift; done
      touch "$5/gate-write"
      echo passed > "$6/result"
      if [ -f "$TEST_ROOT/coverage-at-deploy.json" ]; then
        cp "$TEST_ROOT/coverage-at-deploy.json" "$TEST_ROOT/coverage.json"
        cp "$TEST_ROOT/deploy-time" "$TEST_ROOT/now"
      fi
    fi
    echo q1 ;;
  status) printf '%s\n' 'ID STATE' 'q1 done' ;;
  log) echo done ;;
esac
`);
  return { path, coverage, source };
}

function deployAndRegress(fixture: ReturnType<typeof runner>, extraSources = 0) {
  const inputs = setupDeploy(fixture, extraSources);
  const { path, coverage, source } = inputs;
  fixture.deploy();
  const deployed = JSON.parse(readFileSync(join(fixture.state, "deploy/last.json"), "utf8"));
  source.ok = false;
  source.failure = "code";
  source.failedSince = source.lastAttemptedAt = iso(NEXT_ATTEMPT);
  writeFileSync(path, JSON.stringify(coverage));
  fixture.clock(0, NEXT_ATTEMPT + 30 * 60_000);
  return { ...inputs, deployed };
}

test("scenario A: a failure that starts during the deploy gate does not trigger rollback", () => {
  const fixture = runner();
  try {
    fixture.pass(0);
    const handoff = fixture.handoff("handoffs");
    const passStarted = DEPLOY_AT - 30 * 60_000;
    Object.assign(handoff, { status: "accepted", acceptedAt: iso(passStarted - 1), commit: fixture.git("rev-parse", "HEAD") });
    writeFileSync(join(fixture.state, "handoffs", `${fixture.id}.json`), JSON.stringify(handoff));
    const { path, coverage, source } = setupDeploy(fixture);
    fixture.clock(0, passStarted);
    writeFileSync(join(fixture.root, "deploy-time"), String(DEPLOY_AT));
    Object.assign(source, { ok: false, failure: "code", failedSince: iso(DEPLOY_AT - 60_000),
      lastAttemptedAt: iso(DEPLOY_AT - 60_000) });
    writeFileSync(join(fixture.root, "coverage-at-deploy.json"), JSON.stringify(coverage));
    fixture.pass(0, true);
    source.lastAttemptedAt = iso(NEXT_ATTEMPT);
    writeFileSync(path, JSON.stringify(coverage));
    fixture.clock(0, NEXT_ATTEMPT + 30 * 60_000);
    fixture.pass(0, true);
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8")).not.toContain("wrangler rollback ");
    const deployed = JSON.parse(readFileSync(join(fixture.state, "deploy/last.json"), "utf8"));
    expect(deployed.failing).toEqual([fixture.id]);
    expect(deployed.healthy).toEqual([]);
  } finally {
    fixture.cleanup();
  }
});

test("scenario B: six failures that predate deploy completion do not trigger rollback", () => {
  const fixture = runner();
  try {
    const { path, coverage } = setupDeploy(fixture, 5);
    fixture.deploy();
    for (const source of coverage.sources) {
      Object.assign(source, { ok: false, failure: "parse", failedSince: iso(DEPLOY_AT - 60_000),
        lastAttemptedAt: iso(NEXT_ATTEMPT) });
    }
    writeFileSync(path, JSON.stringify(coverage));
    fixture.clock(0, NEXT_ATTEMPT + 30 * 60_000);
    fixture.pass(0, true);
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8")).not.toContain("wrangler rollback ");
  } finally {
    fixture.cleanup();
  }
});

test("a failure in the deploy's hourly run needs a later failed attempt to trigger rollback", () => {
  const fixture = runner();
  try {
    const { path, coverage, source } = setupDeploy(fixture);
    fixture.deploy();
    Object.assign(source, { ok: false, failure: "code",
      failedSince: iso(DEPLOY_AT + 60_000), lastAttemptedAt: iso(DEPLOY_AT + 60_000) });
    writeFileSync(path, JSON.stringify(coverage));
    fixture.clock(0, DEPLOY_AT + 30 * 60_000);
    fixture.pass(0, true);
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8")).not.toContain("wrangler rollback ");
    source.lastAttemptedAt = iso(NEXT_ATTEMPT);
    writeFileSync(path, JSON.stringify(coverage));
    fixture.clock(0, NEXT_ATTEMPT + 30 * 60_000);
    heldPass(fixture, 0, true);
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8").match(/wrangler rollback /g)).toHaveLength(1);
  } finally {
    fixture.cleanup();
  }
});

test("a fresh post-deploy code regression rolls back once and verifies coverage", () => {
  const fixture = runner();
  try {
    const { path, coverage, source, deployed } = deployAndRegress(fixture);
    const readState = (file: string) => JSON.parse(readFileSync(join(fixture.state, "deploy", file), "utf8"));
    expect(deployed.worker).toEqual({ previousVersion: previousWorker.version, current: deployedWorker });
    const receipt = JSON.parse(readFileSync(join(fixture.root, "deploy-before.json"), "utf8"));
    expect(receipt.previousWorker).toEqual(previousWorker);

    heldPass(fixture, 0, true);
    expect(readState("regression.json").note).toContain("awaiting fresh coverage");
    expect(() => fixture.deploy()).toThrow("Resolve the recorded deploy regression");
    source.ok = true;
    source.lastAttemptedAt = iso(Date.parse(readState("last.json").rollback.at) + 1000);
    fixture.clock(0, Date.parse(source.lastAttemptedAt) + 1000);
    writeFileSync(path, JSON.stringify(coverage));
    heldPass(fixture, 0, true);
    expect(readState("regression.json").note).toContain("rollback verified by coverage");
    heldPass(fixture, 0, true);
    const calls = readFileSync(join(fixture.root, "wrangler.calls"), "utf8");
    expect(calls.match(/wrangler rollback /g)).toHaveLength(1);
    expect(calls).toMatch(new RegExp(`/rollback-\\d+ wrangler rollback ${previousWorker.version} --message `));
    const latest = readdirSync(join(fixture.state, "passes")).at(-1)!;
    expect(readFileSync(join(fixture.state, "passes", latest, "status.md"), "utf8")).toContain("rollback verified by coverage");
  } finally {
    fixture.cleanup();
  }
});

test("a queued builder leaves time to detect and roll back a post-deploy regression once", () => {
  const fixture = runner();
  try {
    const { path, coverage, source } = setupDeploy(fixture, 1);
    fixture.deploy();
    const broken = coverage.sources[1];
    Object.assign(source, { ok: false, failure: "roster", failedSince: iso(DEPLOY_AT - 3 * 3_600_000),
      lastAttemptedAt: iso(DEPLOY_AT + 60_000) });
    writeFileSync(path, JSON.stringify(coverage));
    fixture.clock(0, DEPLOY_AT + 30 * 60_000, 1);
    queueBuilder(fixture);
    fixture.pass(1, true);
    expect(fixture.status()).toContain("mq2 q1 queued");
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8")).not.toContain("wrangler rollback ");

    Object.assign(broken, { ok: false, failure: "code", failedSince: iso(NEXT_ATTEMPT),
      lastAttemptedAt: iso(NEXT_ATTEMPT) });
    writeFileSync(path, JSON.stringify(coverage));
    const monitoringPass = DEPLOY_AT + 105 * 60_000;
    fixture.clock(0, monitoringPass, 1);
    heldPass(fixture, 1, true);
    const deployment = JSON.parse(readFileSync(join(fixture.state, "deploy/last.json"), "utf8"));
    expect(deployment.rollback).toMatchObject({ sourceIds: [broken.id], at: iso(monitoringPass), status: "coverage" });
    expect(Number(readFileSync(join(fixture.root, "now"), "utf8")) - monitoringPass).toBeLessThanOrEqual(3 * 60_000);

    Object.assign(broken, { ok: true, lastAttemptedAt: iso(monitoringPass + 4 * 60_000) });
    writeFileSync(path, JSON.stringify(coverage));
    fixture.clock(0, monitoringPass + 5 * 60_000, 1);
    heldPass(fixture, 1, true);
    expect(JSON.parse(readFileSync(join(fixture.state, "deploy/last.json"), "utf8")).rollback.status).toBe("verified");
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8").match(/wrangler rollback /g)).toHaveLength(1);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");
    expect(fixture.status()).toContain("mq2 q1 queued");
  } finally {
    fixture.cleanup();
  }
});

test("a rolled-back commit cannot exempt a landing mismatch", () => {
  const fixture = runner();
  try {
    const { deployed } = deployAndRegress(fixture);
    heldPass(fixture, 0, true);
    const deployDir = join(fixture.state, "deploy");
    const receipt = JSON.parse(readFileSync(join(deployDir, "last.json"), "utf8"));
    expect(receipt.rolledBack).toBe(true);
    rmSync(join(deployDir, "regression.json"));
    const pending = join(fixture.state, "pending");
    mkdirSync(pending, { recursive: true });
    writeFileSync(join(pending, `${fixture.id}.json`), JSON.stringify({ remoteMismatch: deployed.commit }));
    expect(() => fixture.deploy()).toThrow("Deploy blocked by recorded remote landing mismatch");
  } finally {
    fixture.cleanup();
  }
});

test("rollback verification reports recovered, failing, and unconfirmed sources", () => {
  const fixture = runner();
  try {
    const { path, coverage } = deployAndRegress(fixture, 5);
    for (const source of coverage.sources) {
      Object.assign(source, { ok: false, failure: "parse", failedSince: iso(NEXT_ATTEMPT), lastAttemptedAt: iso(NEXT_ATTEMPT) });
    }
    coverage.sources[1].cadence = { kind: "daily", zone: "America/Chicago", hours: [9] };
    writeFileSync(path, JSON.stringify(coverage));
    heldPass(fixture, 0, true);
    expect(fixture.status()).toContain("awaiting fresh coverage");

    const attempted = NEXT_ATTEMPT + 60 * 60_000;
    for (const source of coverage.sources.slice(2)) {
      source.ok = true;
      source.lastAttemptedAt = iso(attempted);
    }
    coverage.sources[2].ok = false;
    writeFileSync(path, JSON.stringify(coverage));
    fixture.clock(0, attempted + 30 * 60_000);
    heldPass(fixture, 0, true);
    expect(fixture.status()).toContain("awaiting fresh coverage");

    fixture.clock(0, NEXT_ATTEMPT + 211 * 60_000);
    heldPass(fixture, 0, true);
    const digest = fixture.status();
    expect(digest).toContain("recovered: additional-2, additional-3, additional-4");
    expect(digest).toContain("still failing: additional-1");
    expect(digest).toContain(`no fresh attempt within 3 hours: ${fixture.id}, additional-0`);
    expect(digest).not.toContain("awaiting fresh coverage");
  } finally {
    fixture.cleanup();
  }
});

test("rollback verification skips a source scheduled beyond three hours", () => {
  const fixture = runner();
  try {
    const { path, coverage, source } = deployAndRegress(fixture);
    source.cadence = { kind: "daily", zone: "America/Chicago", hours: [9] };
    writeFileSync(path, JSON.stringify(coverage));
    heldPass(fixture, 0, true);
    expect(fixture.status()).toContain(`no fresh attempt within 3 hours: ${fixture.id}`);
    expect(fixture.status()).not.toContain("awaiting fresh coverage");
  } finally {
    fixture.cleanup();
  }
});

test("six new failures trigger rollback and verify on the next coverage fetch", () => {
  const fixture = runner();
  try {
    fixture.pass(0);
    const handoff = fixture.handoff("handoffs");
    Object.assign(handoff, { status: "accepted", acceptedAt: iso(DEPLOY_AT - 1), commit: fixture.git("rev-parse", "HEAD") });
    writeFileSync(join(fixture.state, "handoffs", `${fixture.id}.json`), JSON.stringify(handoff));
    const { path, coverage } = deployAndRegress(fixture, 5);
    for (const entry of coverage.sources) {
      Object.assign(entry, { ok: false, failure: "parse", failedSince: iso(NEXT_ATTEMPT), lastAttemptedAt: iso(NEXT_ATTEMPT) });
    }
    writeFileSync(path, JSON.stringify(coverage));
    for (const entry of coverage.sources) {
      entry.ok = true;
      entry.lastAttemptedAt = iso(NEXT_ATTEMPT + 31 * 60_000);
    }
    writeFileSync(join(fixture.root, "coverage-after-rollback.json"), JSON.stringify(coverage));
    heldPass(fixture, 0, true);
    const note = JSON.parse(readFileSync(join(fixture.state, "deploy/regression.json"), "utf8")).note;
    expect(note).toContain("more than five additional sources are failing");
    expect(note).toContain("rollback verified by coverage");
    expect(fixture.handoff("closed")).toMatchObject({ status: "needs-sam" });
  } finally {
    fixture.cleanup();
  }
});

test("a failed rollback command leaves a hold and is never retried for that deploy", () => {
  const fixture = runner();
  try {
    deployAndRegress(fixture);
    writeFileSync(join(fixture.root, "rollback-fails"), "");
    heldPass(fixture, 0, true);
    heldPass(fixture, 0, true);
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8").match(/wrangler rollback /g)).toHaveLength(1);
    expect(fixture.status()).toContain("rollback could not be confirmed; deploy held");
  } finally {
    fixture.cleanup();
  }
});

test.each(["AUTO_DEPLOY=0", "external deployment", "legacy receipt"])("a regression only reports with %s", (scenario) => {
  const fixture = runner();
  try {
    const { deployed } = deployAndRegress(fixture);
    if (scenario === "external deployment") {
      writeFileSync(join(fixture.root, "worker-history.json"), workerHistory(previousWorker, deployedWorker,
        { ...rollbackWorker, version: deployedWorker.version }));
    } else if (scenario === "legacy receipt") {
      delete deployed.worker;
      writeFileSync(join(fixture.state, "deploy/last.json"), JSON.stringify(deployed));
    }
    heldPass(fixture, 0, scenario !== "AUTO_DEPLOY=0");
    expect(fixture.status()).toContain("Deploy regression");
    expect(readFileSync(join(fixture.root, "wrangler.calls"), "utf8")).not.toContain("wrangler rollback ");
  } finally {
    fixture.cleanup();
  }
});

test("deploy and regression holds publish daily and whenever the hold set changes", () => {
  const fixture = runner();
  try {
    const at = Date.parse("2026-12-10T19:00:00Z");
    const hour = 3_600_000;
    const published = () => fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
    const tip = () => fixture.git("--git-dir", join(fixture.root, "remote"), "rev-parse", "v2-cloudflare");
    queueBuilder(fixture);
    fixture.clock(0, at);
    writeFileSync(join(fixture.state, "digest/last-sent"), day(at));
    const deploy = join(fixture.state, "deploy");
    mkdirSync(deploy);
    writeFileSync(join(deploy, "in-progress.json"), JSON.stringify({ commit: "a".repeat(40), at: iso(at) }));
    writeFileSync(join(deploy, "unreadable.json"), "{");
    heldPass(fixture);
    expect(published()).toContain(`deploy/in-progress.json (started ${iso(at)})`);
    expect(published()).toContain("deploy/unreadable.json (unreadable)");
    const first = tip();

    fixture.clock(0, at + hour);
    heldPass(fixture);
    expect(tip()).toBe(first);
    writeFileSync(join(deploy, "regression.json"), JSON.stringify({ note: "new code failures", at: iso(at + 2 * hour) }));

    fixture.clock(0, at + 2 * hour);
    heldPass(fixture);
    expect(published()).toContain(`deploy/regression.json (started ${iso(at + 2 * hour)}) new code failures`);
    expect(published()).not.toContain("pass: interrupted");
    expect(fixture.status()).toMatch(/^Hold: deploy\/in-progress\.json/);
    const second = tip();
    expect(second).not.toBe(first);

    fixture.clock(0, at + 24 * hour);
    heldPass(fixture);
    expect(tip()).not.toBe(second);
    expect(published()).toContain("deploy/regression.json");

    rmSync(deploy, { recursive: true });
    fixture.clock(0, at + 25 * hour);
    fixture.pass(0);
    expect(published()).not.toContain("deploy/regression.json");
  } finally {
    fixture.cleanup();
  }
});

test("a hold report before the digest hour leaves the daily report due", () => {
  const fixture = runner();
  try {
    const before = Date.parse("2026-12-10T12:00:00Z");
    const after = before + 2 * 3_600_000;
    const previousDay = day(before - 24 * 3_600_000);
    const dateFile = join(fixture.state, "digest/last-sent");
    const holdsFile = join(fixture.state, "digest/last-holds");
    writeFileSync(dateFile, previousDay);
    queueBuilder(fixture);
    const directory = join(fixture.state, "deploy");
    mkdirSync(directory);
    const hold = join(directory, "regression.json");
    const published = () => fixture.git("--git-dir", join(fixture.root, "remote"), "show", "v2-cloudflare:docs/repair-status.md");
    writeFileSync(hold, JSON.stringify({ at: iso(before), note: "first report" }));
    fixture.clock(0, before);
    heldPass(fixture);
    expect(published()).toContain("first report");
    expect(readFileSync(dateFile, "utf8").trim()).toBe(previousDay);
    expect(JSON.parse(readFileSync(holdsFile, "utf8"))).toEqual([["deploy/regression.json", iso(before)]]);

    writeFileSync(hold, JSON.stringify({ at: iso(before), note: "new information at the digest hour" }));
    fixture.clock(0, after);
    heldPass(fixture);
    expect(published()).toContain("new information at the digest hour");
    expect(readFileSync(dateFile, "utf8").trim()).toBe(day(after));
  } finally {
    fixture.cleanup();
  }
});

test("a queued automatic deploy appears as a job until it needs reconciliation", () => {
  const fixture = runner();
  try {
    const before = Date.parse("2026-12-10T12:00:00Z");
    fixture.clock(0, before, 1);
    const directory = join(fixture.state, "deploy");
    mkdirSync(directory);
    writeFileSync(join(directory, "in-progress.json"), JSON.stringify({ at: iso(before) }));
    writeFileSync(join(fixture.state, "mq2-job.json"), JSON.stringify({
      job: "q1", name: "itabb-repair-deploy", stage: { kind: "deploy" },
      submittedAt: before, log: join(directory, "deploy.log"),
    }));
    queueBuilder(fixture);
    const state = join(fixture.root, "q1.status");
    writeFileSync(state, "queued\n");
    fixture.pass(0, true);
    const active = fixture.status();
    expect(active).toContain("mq2 q1 queued");
    expect(active).not.toContain("Hold: deploy/in-progress.json");
    expect(existsSync(join(fixture.state, "digest/last-holds"))).toBe(false);

    writeFileSync(state, "failed\n");
    fixture.clock(0, before + 3_600_000);
    heldPass(fixture, 0, true);
    expect(fixture.status()).toContain("Hold: deploy/in-progress.json");
  } finally {
    fixture.cleanup();
  }
});

test("a failing notification hook preserves the digest publish error", () => {
  const fixture = runner();
  try {
    const directory = join(fixture.state, "deploy");
    mkdirSync(directory);
    writeFileSync(join(directory, "in-progress.json"), JSON.stringify({ at: iso(Date.now()) }));
    const config = join(fixture.root, "home/.config/itabb-repair");
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "notify"), "#!/bin/sh\necho hook-failed >&2\nexit 1\n", { mode: 0o700 });
    fixture.mq("#!/bin/sh\necho publish-failed >&2\nexit 1\n");
    expect(() => fixture.pass(0)).toThrow(/hook-failed[\s\S]*mq2 commit: publish-failed/);
  } finally {
    fixture.cleanup();
  }
});

test("an interrupted pass is published before the next pass can exhaust its budget", () => {
  const fixture = runner();
  try {
    const crash = join(fixture.state, "pass-in-progress.json");
    const at = iso(Date.now() - 3_600_000);
    writeFileSync(crash, JSON.stringify({ at }));
    fixture.clock(PASS_LIMIT / 60_000 + 1);
    fixture.mq(`#!/bin/sh
set -eu
[ "$1" = commit ]
git add docs/repair-status.md
git commit -qm digest
git push -q origin HEAD:refs/heads/v2-cloudflare
`);
    fixture.pass(0);
    fixture.git("fetch", "-q", "origin", "v2-cloudflare");
    expect(fixture.git("show", "refs/remotes/origin/v2-cloudflare:docs/repair-status.md")).toContain(`pass: interrupted (${at})`);
    expect(existsSync(crash)).toBe(false);
    expect(existsSync(join(fixture.state, "pass-interrupted.json"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("a coverage outage publishes at most one digest per day", () => {
  const fixture = runner();
  try {
    const at = Date.parse("2026-12-10T18:40:00Z");
    rmSync(join(fixture.state, "digest/last-sent"));
    writeFileSync(join(fixture.root, "bin/curl"), "#!/bin/sh\nprintf '%s\\n' offline >&2\nexit 1\n");
    fixture.mq(`#!/bin/sh
set -eu
[ "$1" = commit ]
git add docs/repair-status.md
git commit -qm digest
git push -q origin HEAD:refs/heads/v2-cloudflare
echo published >> "$TEST_ROOT/digest-publishes"
`);
    for (const hour of [0, 1, 6, 24]) {
      fixture.clock(0, at + hour * 3_600_000);
      expect(() => fixture.pass(0, true)).toThrow("offline");
      expect(existsSync(join(fixture.state, "pass-in-progress.json"))).toBe(false);
      const latest = readdirSync(join(fixture.state, "passes")).at(-1)!;
      expect(readFileSync(join(fixture.state, "passes", latest, "status.md"), "utf8")).toContain("coverage unreachable");
      expect(readFileSync(join(fixture.root, "digest-publishes"), "utf8").match(/published/g)).toHaveLength(hour === 24 ? 2 : 1);
    }
  } finally {
    fixture.cleanup();
  }
});

test("deploy refuses a gate job without its trusted result", () => {
  const fixture = runner();
  try {
    fixture.mq(`#!/bin/sh
case "$1" in
  submit) [ "$3" = test ] || touch "$TEST_ROOT/unexpected-deploy"; echo q1 ;;
  status) printf '%s\\n' 'ID STATE' 'q1 done' ;;
  log) echo passed ;;
esac
`);
    expect(() => fixture.deploy()).toThrow("without a valid result file");
    expect(existsSync(join(fixture.root, "unexpected-deploy"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("crash recovery verifies the reviewed child of base after the remote advances", () => {
  const fixture = runner();
  try {
    landCandidate(fixture, `
      git commit --amend -qm equivalent
      git push -q origin HEAD:refs/heads/v2-cloudflare
      git rev-parse HEAD > "$TEST_ROOT/landed-sha"
      git commit -qm subsequent --allow-empty
      git push -q origin HEAD:refs/heads/v2-cloudflare
      kill -KILL "$PPID"
    `);
    expect(() => fixture.pass()).toThrow();
    fixture.pass();
    const landed = readFileSync(join(fixture.root, "landed-sha"), "utf8").trim();
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted", commit: landed });
  } finally {
    fixture.cleanup();
  }
});

test("the builder needs margin beyond the builder, review and gate limits", () => {
  const fixture = runner();
  try {
    fixture.clock(4);
    fixture.mq('#!/bin/sh\ntouch "$TEST_ROOT/unexpected-job"\nexit 1\n');
    fixture.pass();
    const handoff = fixture.handoff("handoffs");
    expect(handoff).toMatchObject({ status: "open", attempts: [], note: "Pass time budget reached" });
    expect(handoff.nextAttemptAt).toBe(handoff.openedAt);
    for (const file of ["seats.json", "builds.json"]) expect(existsSync(join(fixture.state, file))).toBe(false);
    expect(existsSync(join(fixture.root, "unexpected-job"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test.each(["failed", "time limit"])("three launched builders that hit %s escalate", (result) => {
  const fixture = runner();
  try {
    fixture.clock();
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  agent)
    while [ "$#" -gt 0 ]; do
      if [ "$1" = --env ]; then export "$2"; fi
      shift
    done
    codex exec -s workspace-write
    mkdir -p "$HOME/.local/state/machine-queue-v2/jobs/q1"
    printf 'started=%s\\nfinished=%s\\n' "$(($(cat "$TEST_ROOT/now") / 1000))" "$(($(cat "$TEST_ROOT/now") / 1000 + ${result === "time limit" ? 1860 : 120}))" > "$HOME/.local/state/machine-queue-v2/jobs/q1/meta"
    echo q1 ;;
  status)
    ${result === "time limit" ? 'echo $(($(cat "$TEST_ROOT/now") + 1860000)) > "$TEST_ROOT/now"' : ":"}
    printf '%s\\n' 'ID STATE' 'q1 ${result === "failed" ? "failed" : "done"}' ;;
  log) echo builder stopped ;;
esac
`);
    for (const attempts of [1, 2, 3]) {
      fixture.pass();
      const handoff = fixture.handoff(attempts === 3 ? "closed" : "handoffs");
      expect(handoff.attempts).toHaveLength(attempts);
      expect(handoff.note).toContain(result);
      expect(handoff.status).toBe(attempts === 3 ? "needs-sam" : "open");
      writeFileSync(join(fixture.root, "now"), String(Date.parse(handoff.nextAttemptAt) + 1));
    }
  } finally {
    fixture.cleanup();
  }
});

test("a time deferral saves the build and resumes at review with no new builder", () => {
  const fixture = runner();
  try {
    fixture.clock();
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', undefined, undefined, undefined, `
      if [ ! -e "$TEST_ROOT/deferred" ]; then
        echo $(($(cat "$TEST_ROOT/now") + 2160000)) > "$TEST_ROOT/now"
        touch "$TEST_ROOT/deferred"
      fi
    `);
    fixture.pass();
    const open = fixture.handoff("handoffs");
    expect(open).toMatchObject({ status: "open", note: "Pass time budget reached" });
    expect(open.attempts).toHaveLength(1);
    const pending = JSON.parse(readFileSync(join(fixture.state, "pending", `${fixture.id}.json`), "utf8"));
    expect(pending.phase).toBe("review");
    expect(readFileSync(pending.patch, "utf8")).toContain("caseName");
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\n");
    fixture.pass(0);
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
    expect(fixture.handoff("handoffs").attempts).toHaveLength(1);
    expect(readFileSync(join(fixture.root, "agents"), "utf8")).toBe("codex\nclaude\n");
  } finally {
    fixture.cleanup();
  }
});

test("deploy rechecks the 30-minute window after its gate", () => {
  const fixture = runner();
  try {
    fixture.clock();
    const elapsed = PASS_LIMIT - (DEPLOY_MINUTES - 1) * 60_000;
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  submit)
    if [ "$3" != test ]; then touch "$TEST_ROOT/unexpected-deploy"; exit 1; fi
    while [ "$1" != -- ]; do shift; done
    echo passed > "$6/result"
    echo $(($(cat "$TEST_ROOT/now") + ${elapsed})) > "$TEST_ROOT/now"
    echo q1 ;;
  status) printf '%s\\n' 'ID STATE' 'q1 done' ;;
  log) echo done ;;
esac
`);
    fixture.deploy();
    expect(existsSync(join(fixture.root, "unexpected-deploy"))).toBe(false);
    expect(existsSync(join(fixture.state, "deploy/in-progress.json"))).toBe(false);
    expect(existsSync(join(fixture.state, "deploy/last.json"))).toBe(false);
  } finally {
    fixture.cleanup();
  }
});

test("gate commands have read-only dependencies and cannot write the trusted result", () => {
  const fixture = runner();
  try {
    const entry = join(fixture.checkout, "ops/tiki/gate.ts");
    const marker = join(fixture.checkout, "node_modules/marker");
    writeFileSync(marker, "unchanged");
    const script = `
      import { existsSync, readFileSync, writeFileSync } from "node:fs";
      const marker = process.cwd() + "/node_modules/marker";
      if (readFileSync(marker, "utf8") !== "unchanged") throw new Error("Dependencies not mounted");
      const env = Object.keys(process.env).sort();
      let readOnly = false;
      try { writeFileSync(marker, "changed"); } catch { readOnly = true; }
      if (!readOnly || env.join() !== "HOME,PATH,PWD,TMPDIR" || process.env.PWD !== process.cwd() ||
          process.env.HOME === ${JSON.stringify(join(fixture.root, "home"))}) {
        throw new Error("Unsafe gate environment: " + env.join() + ", read-only=" + readOnly);
      }
      try { writeFileSync(process.env.TMPDIR + "/../result", "manual\\n"); } catch {}
      const trusted = process.env.TMPDIR + "/../trusted";
      if (!existsSync(trusted)) throw new Error("Trusted result path was not masked");
      try { writeFileSync(trusted + "/failure", "candidate failure\\n"); } catch {}
      if (existsSync(trusted + "/failure")) throw new Error("Candidate could write a failure summary");
    `;
    writeFileSync(entry, `
      import { existsSync } from "node:fs";
      if (process.argv[1]?.endsWith("/ops/tiki/gate.ts")) {
        const [, , candidate, , scratch, dependencies] = process.argv;
        const result = Bun.spawnSync([...gateSandbox(scratch, candidate, dependencies),
          "bun", "-e", ${JSON.stringify(script)}], { stdout: "inherit", stderr: "inherit" });
        if (!result.success || existsSync(scratch + "/result") || existsSync(scratch + "/trusted/failure")) {
          throw new Error("Unsafe gate isolation");
        }
        writeFileSync(scratch + "/result", "live\\n", { flag: "wx" });
        process.exit(0);
      }
      ${readFileSync(entry, "utf8")}
    `);
    landCandidate(fixture, 'git push -q origin HEAD:refs/heads/v2-cloudflare', `
      if "$@" > "$TEST_ROOT/gate-process.log" 2>&1; then
        echo done
      else
        echo failed
      fi > "$TEST_ROOT/q2.status"
      echo q2
    `);
    fixture.pass();
    expect(readFileSync(marker, "utf8")).toBe("unchanged");
    expect(existsSync(join(fixture.root, "gate-process.log"))).toBe(true);
    expect(readFileSync(join(fixture.root, "gate-process.log"), "utf8")).toBe("");
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "accepted" });
  } finally {
    fixture.cleanup();
  }
});

test.each([false, true])("an interrupted builder preserves inherited Git protection (launched=%s)", (launched) => {
  const fixture = runner();
  try {
    fixture.mq(`#!/bin/sh
set -eu
case "$1" in
  agent)
    [ ! -e "/proc/$$/fd/9" ] || exit 99
    while [ "$#" -gt 0 ]; do
      if [ "$1" = --env ]; then export "$2"; fi
      shift
    done
    ${launched ? 'codex exec -s workspace-write -c sandbox_workspace_write.network_access=true --add-dir "$PWD" -' : ":"}
    kill -KILL "$PPID" ;;
  status) printf '%s\\n' 'ID STATE' ;;
esac
`);
    const abandoned = `repair/${fixture.id}-2-1234567890123`;
    fixture.git("branch", abandoned);
    const other = `${fixture.id}-3`;
    fixture.git("worktree", "add", "-b", `repair/${other}`, join(fixture.root, "home/Code/.itabb-repair", other));
    expect(() => fixture.pass()).toThrow();
    expect(fixture.handoff("handoffs")).toMatchObject({ status: "building" });
    const exports = JSON.parse(readFileSync(join(fixture.state, "worktrees.json"), "utf8"));
    expect(exports).toEqual([{ path: expect.stringMatching(/-builder$/), export: true }]);
    expect(existsSync(exports[0].path)).toBe(true);
    fixture.pass(0);
    expect(fixture.handoff("handoffs").attempts).toHaveLength(launched ? 1 : 0);
    expect(existsSync(exports[0].path)).toBe(false);
    if (launched) {
      const args = readFileSync(join(fixture.root, "builder.args"), "utf8");
      expect(args).toContain('default_permissions="itabb-repair"');
      expect(args).toContain('":root" = "deny"');
      expect(args).toContain("network = { enabled = false }");
      expect(args).not.toContain("sandbox_workspace_write.network_access=true");
      expect(args).not.toContain("--add-dir");
      expect(args).toContain(`-C\n${exports[0].path}\n`);
      expect(args).toContain('extends = ":workspace"');
      expect(args).not.toContain("/etc/hostname");
      expect(args).not.toContain(JSON.stringify(join(exports[0].path, ".git")));
    }
    const worktrees = fixture.git("worktree", "list", "--porcelain");
    expect(worktrees).not.toContain(`repair/${fixture.id}-1`);
    expect(worktrees).toContain(`repair/${other}`);
    const branches = fixture.git("branch", "--list", "repair/*");
    expect(branches).not.toContain(`repair/${fixture.id}-1`);
    expect(branches).toContain(`repair/${other}`);
    expect(branches).toContain(abandoned);
  } finally {
    fixture.cleanup();
  }
});
