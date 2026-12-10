VERDICT: REJECT

I reviewed commit `82cfe3d` by reading the code only and ran nothing. The test, full-suite and typecheck results are the orchestrator's.

**Round 4 findings**
- **#1 (a builder can stop the runner):** fixed and tested.
  - Before removing anything, `removeWorktree` restores owner permissions with `chmod -R -P u+rwX` and skips symlink roots (`runtime.ts:775-776`).
  - `cleanWorktrees` catches errors per entry and records `worktree: stuck`.
  - `sweepWorktrees` and the metadata check now run inside `main`'s try, which writes a digest on failure.
  - An unreadable entry during import becomes a `BuilderOutputError`.
  - Tests: the "chmod 000 directory" row, "an undeletable leftover worktree…" and "an unreadable handoff…".
- **#2 (time-of-check race in the import):** fixed and tested.
  - Directories are opened with `O_DIRECTORY|O_NOFOLLOW` and walked through `/proc/self/fd/N`. Files are opened with `O_NOFOLLOW`, and type, link count and size come from `fstat` on that descriptor (`workspace.ts:44-84`).
  - The mq2 cgroup fact covers the leftover-process half.
  - Test: "a fixture swapped for an outside symlink…".

**Blocking findings**

1. **Automatic rollback fires on the runner's stale baseline.** Files: `pass.ts:299-310`, `pass.ts:405`, `runtime.ts:999` and `runtime.ts:1017-1019`.
   - **Why the baseline is stale:** `runPass` passes the coverage it fetched at pass start into `deploy(sources)`, and that becomes the deployment's `healthy`/`failing` baseline. A deploy can start up to 15 minutes into the pass, and gate plus deploy can take another 55, so `deployment.at` can be up to 70 minutes after the baseline. The hourly source cron runs inside that gap on the old Worker.
   - **Scenario A (one source is enough):**
     - The pass starts at :40 and source X is healthy.
     - At :00 the old Worker runs X, and it fails with class `code` because the publisher changed its page.
     - The deploy finishes at :10.
     - At the next :00, X fails again on the new Worker. Its `lastAttemptedAt` is now after `deployment.at`.
     - At :40, branch 1 reports "X now fails with code". With `AUTO_DEPLOY=1`, `regression()` runs `wrangler rollback` against production.
     - The result: a good deploy is rolled back to a version that fails the same way, a deploy hold is set, and every accepted handoff moves to `needs-sam`.
     - Publisher changes happen often (they are why this runner exists), so this can follow most deploys.
   - **Scenario B (branch 2):** branch 2 has no freshness check at all. Six sources that start failing before the deploy finishes (for example, a vendor outage at the :00 run) count as "more than five additional" failures and trigger a rollback.
   - **Why it matters:** this is exactly the "false regression signal from the runner's own stale data" the rollback must never act on. No test covers it.
   - **Smallest fix:**
     - In `deploymentRegression`, count a source as broken (branch 1) or as additionally failing (branch 2) only if `time(source.failedSince ?? source.lastAttemptedAt) > time(deployment.at)`.
     - In `deploy()`, take the baseline from a fresh `coverage()` right before submitting the deploy job, not from the pass's `sources`.
     - Add a test: a source healthy at pass start, failing since before `deployment.at`, still failing after it. Expect no rollback call.

**Non-blocking notes**
- **Correct on the rollback path:**
  - It rolls back only when the active deployment ID and version match the runner's recorded deploy. The recorded `previousVersion` is checked to be a UUID.
  - The `rollback` marker is saved with status `started` before the command runs, so a crash mid-rollback never retries.
  - It is skipped when `in-progress.json` exists, never runs in dry runs, and runs from a fresh checkout.
  - It is confirmed through `deployments list` afterwards. A failure leaves a hold.
  - With `AUTO_DEPLOY=0` it only reports.
- **Unverified Wrangler assumptions:** the code assumes `deployments list --json` lists the oldest deployment first and that `rollback` does not prompt when there is no terminal. The tests are offline. If either assumption is wrong, the runner fails safe (skip, or a hold), not unsafe. Check one real `deployments list --json` output before turning on `AUTO_DEPLOY=1`.
- **Rollback can wait forever on a slow source:** `verifyRollback` waits for a fresh attempt from every regressed source. A source that never runs again (for example, removed, or on a weekly schedule) leaves the status at "awaiting fresh coverage" indefinitely. The hold still applies, so this is safe.
- **No rollback if the deploy breaks the coverage endpoint:** coverage then throws before the regression check, so nothing rolls back. The spec's signal shares this limit, but say so in the README.
- **`last.json` still names the rolled-back commit:** once Sam clears `regression.json`, the landing-mismatch exemption ("already present at the last successful deploy") treats that commit as deployed. Recording `rolledBack` and excluding it from `last` would close this.
- **A future instruction file in the repo would stop all builds:** the agent-instruction check runs on every imported entry, unchanged ones included. If a tracked `AGENTS.md` or `.claude/` is ever added to the repo, every build goes to `needs-sam`. Check only changed entries. There are none in the tree today.
- **Hourly commits during an outage:** while coverage is down, each pass leaves `pass-in-progress.json` in place. The next pass treats it as interrupted and publishes `docs/repair-status.md` every hour. This behaviour predates this round.
- **A corrupt handoff resets its source (needs corruption):** an unreadable `closed/<id>.json` is skipped, so the source can be reopened and its attempt budget reset. Writing handoffs atomically closes this.
- **Correct elsewhere:**
  - Instruction-file rejection and file/directory type changes go to `needs-sam`.
  - The 200 MiB check cancels the builder through mq2.
  - A landing on a different parent is marked `deployGateRequired`, and the deploy gate runs on the tip regardless.
  - `AUTO_DEPLOY` defaults to 0.
  - `ops/tiki/repair` did not change this round.
  - Rollback fits within the 80-minute systemd limit.
