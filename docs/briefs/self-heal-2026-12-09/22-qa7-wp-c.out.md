I couldn't write the plan file in this session (I have no write tool). The review is below and I made no changes.

VERDICT: REJECT

I reviewed commit `fc8d8e1` by reading the code only and ran nothing. Earlier verdicts were not carried over.

**Blocking findings**

1. **An adopted builder almost always trips the Git-metadata hold, which then stops every later pass** (`ops/tiki/runtime.ts:928`, `:445-447`, `:106-107`, `:77-98`, `:118-124`).
   - **Cause:** the builder's `snapshot` is taken when the job is submitted. It is compared only when the job finishes, which can now be hours later in another pass.
   - **What the snapshot covers:** a hash of every worktree's `gitdir`/`commondir` files, plus `refs/remotes/` and `refs/heads/v2-cloudflare`.
   - **Scenario:** the builder queues, and the pass continues to `digest()`. The digest creates a `digest-*` worktree and pushes with `mq2 commit`, which moves `refs/remotes/origin/*`. Any other session's `git fetch`, push or `git worktree add` in the shared repo does the same. On this machine that happens constantly while a job waits.
   - **Result:** when the builder finishes, `checkBuilderMetadata` saves `git-metadata-hold.json` and the handoff closes as needs-sam. From then on `metadataBlocked()` throws at the start of every pass, because the refs never match again. The runner is stuck until Sam steps in. Before this change the window was at most about 30 minutes; it is now the normal path.
   - **Smallest fix:** a sandboxed builder with `.git` denied can only change files the hash already reads: `hooks`, `config`, `config.worktree`, `info` and per-worktree `config*`. Limit the builder comparison to those. Drop `refs/remotes/` and other worktrees' `gitdir`/`commondir`; landing already checks the remote through `reviewedCommit`/`recoverLanding`. Add a test where the digest publishes while a builder is queued.

2. **While any job is queued, post-deploy checks are skipped, and the 2-hour regression window can expire** (`ops/tiki/runtime.ts:1356-1362`, `ops/tiki/pass.ts:357`).
   - **Cause:** `adoptJob` polls a queued job until the 70-minute pass deadline. If the job is still unresolved, `main` returns before `runPass`.
   - **What gets skipped:** fetching coverage, `verifyRollback`, `deploymentRegression`, `verify()` of accepted handoffs, and counting coverage outages.
   - **Scenario:** a deploy lands during the hourly run then in flight. The next pass has no evidence yet, but submits a builder that queues. The pass after that is the only one still inside `started - deployment.at <= 2h`, and it returns early. The regression is never detected and no rollback happens. The digest says only "will resume next pass", so the missed check is silent. Queue waits here last hours, up to 24.
   - **Smallest fix:** run the monitoring part of `runPass` (coverage, `verifyRollback`, reconcile/verify, regression) before `adoptJob`, or when the queue stays unresolved. Skip only triage, builds and deploy in that case. Add a test: deploy, then a queued builder, then a pass inside the window detects the regression.

**Delta checks that hold**
- **One job at a time:** `submitJob` refuses while any receipt exists, so there are never two builders.
- **No re-triage:** a handoff in `building`/`reviewing` is not a triage candidate.
- **Correct handoff:** adoption matches `workId` and `key` and skips terminal handoffs.
- **No double import:** the receipt is removed before the output is imported.
- **Stale reviewer/gate results:** they are rejected unless `pending.base` and `pending.tree` match the receipt.
- **Base recheck:** landing still calls `tip() !== base`, then the reviewed-commit check.
- **Launcher marker and size:** the marker check and both export-size checks also run for adopted builders.
- **Budget:** a build is charged once per job name on its dispatch date. An attempt is recorded once per `resultPath`, only when the marker exists.
- **Cleanup:** every cleanup path, including `sweepWorktrees`, is skipped while a receipt exists.
- **Deploy gate reuse:** it requires the same base and an age under 70 minutes.
- **Deploy job:** it still stops at the pass deadline. If it is left pending, `in-progress.json` stays and blocks further deploys (fails closed).
- **Systemd timeout:** the worst case is about 77 minutes against `TimeoutStartSec=80min`.
- **Shell script and `AUTO_DEPLOY`:** `ops/tiki/repair` is sound, and `AUTO_DEPLOY` still defaults to 0.

**Non-blocking notes**
1. **`mq2 log` now throws** (`runtime.ts:429`, was `command`). If real mq2 returns an error for a job cancelled while queued (the 24-hour expiry), the receipt is never cleared and every pass ends as "active". The test fixture always succeeds here. Confirm against mq2, or use `command`.
2. **A `paused` job never expires,** because only `queued` has a 24-hour deadline. A job someone pauses by hand blocks the runner indefinitely.
3. **Time limits aren't enforced between passes.** A builder dispatched late runs unobserved, without the 30-minute limit or the 200 MiB check, until the next pass, up to about 50 minutes. Its output is then thrown away as "time limit". mq2's own job timeout, if it has one, would bound this.
4. **Per-pass cap:** an adopted builder isn't counted in `MAX_BUILDS_PER_PASS`, so one pass can run three builders. The daily cap still holds.
5. **Seat budget:** a seat is reserved at submission, so a job cancelled after 24 hours in the queue still uses one.
6. **Reviewer verdict on a different tree:** if a resumed reviewer's candidate rebuilds to a different tree, the old verdict would still apply. Today the patch applies deterministically, but adding `previous && pending.tree === previous.tree` would make it explicit.
7. **Resumed runtime:** with no `started=` in the mq2 metadata and no observed start, an adopted running job gets a fresh full runtime.
