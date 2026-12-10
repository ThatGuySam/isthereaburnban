# Brief: WP-C fix 13, the real executed gate (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner` (fast-forwarded to `v2-cloudflare`, which has the accepted runner `6e2dd6c`). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

## What happened live (2026-12-10, timer now detached)

The runner's second Connecticut candidate passed the static gate and the real reviewer (accept, parsed under the strict rule), and the orchestrator approved its tree. The executed gate (mq2 job q6091) then failed. The candidate's own regression test behaved correctly (failed on the base, as required). The failure was the gate's full `bun test`: 994 pass, 124 fail, and every failure is one of the runner's own tests under `ops/tiki/` running inside the gate's isolation (`env -i`, minimal `PATH`, throwaway `HOME`, nested Bubblewrap). Typical errors: `mq2 status: Executable not found in $PATH: "mq2"`, `ENOENT ... /tmp/itabb-runner-*/submissions`, `FAIL builder selftest: /usr/bin/bash -c: 1`. The list is in `docs/briefs/self-heal-2026-12-09/evidence/gate-failures-2026-12-10.txt`. The builder agent had also reported runner test failures inside its sandbox.

A candidate cannot change `ops/tiki/**` (the static allowlist forbids it), so the runner's own tests say nothing about a repair.

## Fix

1. The executed gate, and the deploy gate, run the project test suite without the runner's tests: everything except `ops/tiki/**` (for example `bun test src scripts`, or an explicit path filter; verify the chosen form really excludes `ops/tiki` and really includes every other test file, by comparing file counts with a full run). The builder prompt tells the agent the same command, so it does not chase runner test failures. `tsc` and the bench stay as they are.
2. Wall-clock CPU-budget tests (for example `src/worker/snapshot-budget.test.ts`, the Iowa and Washington fixture timing tests) fail intermittently when Tiki is loaded and must not sink a good repair: when the gate's suite fails, rerun only the failed test files once (parse the failing file names from the output); the gate passes when the rerun passes. Do not skip or weaken any test. A test that fails twice fails the gate. Record both runs in the gate log.
3. Extend `ops/tiki/repair selftest` with a gate check that exercises the real executed-gate path end to end on a no-op candidate: export the current base, apply a trivial allowlisted change that keeps behaviour (for example a line appended to `docs/fetchers-log.md`), and run the same sandboxed gate job through mq2 that a repair uses (suite, typecheck, bench; skip the "regression test must fail on base" and live-source steps, which need a real repair), requiring the trusted result file to say pass. PASS or FAIL lines as for the other seats. Add a flag `--seat builder|reviewer|gate` to run one check. The orchestrator will run it.
4. A gate failure in which none of the failing test files are under the candidate's changed paths or their source directory, and the same files also fail on the base in that gate environment, is an infrastructure failure: do not charge the attempt, keep the reviewed candidate, record a `gate` hold that stops new builds (monitoring continues) and clears when `repair selftest --seat gate` passes. Keep it simple: one extra base run only when the candidate run failed.

Each change needs an offline test that fails before and passes after. Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 250 words: commit ids, the exact gate test command and the file counts that show its coverage, one line per item with the test name, check summaries, anything not done and why.
