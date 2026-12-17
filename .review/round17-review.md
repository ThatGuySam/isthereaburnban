VERDICT: REJECT

I'm rejecting `ef1f0ce` for one blocking defect. It was already in earlier candidates and no earlier round reported it, but it is the same kind of hole as round 16. I only read files; I didn't run anything. The orchestrator's test, suite and `tsc` results are taken as reported.

**Blocking findings**

1. **Triage runs builder-editable adapter code outside the sandbox, as Sam.** `ops/tiki/runtime.ts:307`
   - **What happens:** `command(["bun", "scripts/run-source.ts", handoff.sourceId], repo)` goes straight to `spawnSync` (`gate.ts:7-12`). There is no `gateSandbox`, no `env -i`, and it runs in the timer's own checkout. `scripts/run-source.ts:2-4` imports `src/worker/sources/registry`, `state` and `types`. Through the registry it loads every adapter under `src/worker/sources/**`, which the allowlist lets builders edit. It also loads `lib/dates.ts`, so the round-16 fix closed one entry point while this one stays open.
   - **Scenario:** A prompt injection on a publisher page leads the builder to put top-level code into any adapter, or into `lib/*.ts`. The reviewer accepts a plausible diff, and the gate runs it, but inside bwrap.
     - The commit lands, and Sam's checkout is updated, which is the same assumption round 16 relied on.
     - On the next pass with any due handoff, triage imports that module unsandboxed, with Sam's full environment and home directory: SSH and git push credentials, wrangler OAuth (so it can deploy or roll back), mq2, and the checkout's own `.dev.vars`.
     - This happens every hour, and in `--dry-run` too.
   - **Why the new guard misses it:** the new test (`gate.test.ts:41-58`) only scans `ops/tiki/*.ts`, and this path goes through a subprocess.
   - **Smallest fix:**
     - Export the base tree into the pass folder with `exportTree` (`workspace.ts:10`). Being git-ignored, `.dev.vars` doesn't come along, and neither do Sam's uncommitted files.
     - Run `gateSandbox(gateScratch(folder), exported, realpath(node_modules), { readOnly: true })` followed by `process.execPath scripts/run-source.ts <id>`. The sandbox already keeps the network and clears the environment, which is what a live probe needs.
     - Add a test: a fixture adapter whose import writes `$HOME/marker` or reads an env canary. Assert that the marker never appears in the real HOME and the canary never shows up in the output.

**Round-16 items: fixed and tested**
- **Blocking (dates import):** `pass.ts` no longer imports anything from `src/` at runtime; only the two type imports remain.
  - `localMinute` with `sv-SE` and `hourCycle: "h23"` returns `HH:MM` correctly, including midnight as `00`.
  - Guard test "runner runtime imports stay in ops/tiki, protected core, or packages":
    - Bun's `scanImports` sees static imports, re-exports, literal `import()` and `require`, and drops type-only imports.
    - It can only fail safe. A symlinked repo path would cause a false failure, never a false pass.
    - `lib/http.ts` has no imports, so there is no transitive leak from the protected core today.
  - The other runtime imports, `import("./runtime")`, `import("./registry-diff")` and `typescript/unstable/*`, all point at protected `ops/tiki` code or packages.
  - `registry-diff.ts` only parses source text through a virtual file system, with `noResolve`; it executes nothing.
  - The deploy-time execution of builder code (`runtime.ts:1739-1740`) is the intended deploy, which stays behind a manual run or `AUTO_DEPLOY`.
- **Earliest hour:** `Math.min(...cadence.hours)` is used, and the test with hours `[15, 8]` in New York checks an opening at 13:00Z and the build on the next run.
- **`retry`:** it now loads `pendingPath(id)` directly and refuses whenever `.commit` is set. The test is parameterized for an unchanged and a changed fingerprint, and checks that both files are byte-identical afterwards.

**Other criteria, rechecked on `ef1f0ce`**
- `AUTO_DEPLOY` defaults to 0 and only accepts 0 or 1 (`runtime.ts:216`). Deploy is reachable only through `repair deploy` or that switch.
- The gate order, landing path, lock, and argument validation in `ops/tiki/repair` are unchanged since round 16, and I found no regressions in them.
- `builder-bin/codex` keeps `set -euo pipefail` and strips network and config overrides.

**Non-blocking notes**
- **Non-JSON output wedges triage:** at `runtime.ts:308`, if `run-source` exits 0 but prints anything else first (say, an adapter `console.log` a builder adds), `JSON.parse` throws.
  - The pass then aborts at the same handoff every hour, and the handoffs behind it are never triaged.
  - Fix: parse only the last stdout line, inside a `try`, and fall back to the existing `transport` result.
- **Guard test coverage:** extend it to scan `scripts/run-source.ts`'s transitive imports, or to assert that triage goes through the sandbox wrapper. Also assert that every `SHARED_CORE` file has no relative imports outside `SHARED_CORE`.
- **`SHARED_CORE` mismatch:** it lists `state.ts`, `types.ts` and others, which `run-source` imports. After the fix those run sandboxed anyway, so this matters less.
- **Spec wording:** amendment 2 says tests run "outside the sandbox" after the reviewer. The implementation sandboxes them, which is stricter and acceptable.
