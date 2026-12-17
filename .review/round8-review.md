VERDICT: REJECT

I reviewed commit `a3091d0` by reading the code only and ran nothing. Earlier verdicts were not carried over. I had no write tool, so there is no plan file and I made no changes.

**Round 7 blocking findings**
- **#2 (monitoring skipped while a job is queued): fixed and tested.** `runPass` now does all monitoring before it adopts a saved job: coverage, reconcile and verify, regression check and rollback, then `verifyPromotions` (`pass.ts:358-371`). A queued job now waits only 3 minutes per pass (`runtime.ts:402`). The test "queued builder leaves time to detect and roll back" covers this.
- **#1 (Git-metadata hold): only partly fixed.** Refs, `gitdir` and `commondir` are no longer compared, and the tests cover a digest push, a fetch and a `worktree add`. But the comparison still hashes the whole `config` file, which ordinary Git use rewrites. See blocking finding 1.

**Blocking findings**

1. **Ordinary `.git/config` writes by other sessions still trip the hold, and the hold is now silent** (`ops/tiki/runtime.ts:88`, `:451`, `:1245`, `:1322`).
   - **Cause:** `gitMetadata` hashes the bytes and file mode of `config`. That file changes whenever anyone sets up branch tracking in the shared repo, for example `git push -u origin feat/x`, `git switch -c x origin/x` or `git branch -u`. Each of these adds a `[branch "x"]` section. The PR workflow on this machine does this routinely.
   - **Scenario:** a builder waits in the queue, which can now take hours. Another session pushes a branch with `-u`. When the builder finishes, `checkBuilderMetadata` saves `git-metadata-hold.json` and the handoff closes as `needs-sam`.
   - **Result:** from then on `workBlocked()` stops all triage, builds, landings and deploys. `digest()` writes only the local `status.md` and returns before publishing, because of `existsSync(metadataHold)` at `:1245`. The notify hook therefore never runs either. In round 7 the next pass threw and the unit failed. Now `main` exits 0. Sam gets no published digest and no failed unit: the runner is stuck and silently doing nothing until someone opens `repair status`. Rollback notes from passes during the hold are not published either.
   - **Why it buys little:** the builder works on a `git archive` export. Its sandbox denies `:root` and the export's `.git`, so a real tamper would need a sandbox escape. The check is defence in depth, and false positives are its main cost.
   - **Smallest fix (both parts):**
     - Compare only config keys that can execute code: `core.hooksPath`, `core.fsmonitor`, `core.sshCommand`, `core.pager`, `core.editor`, `include*`, `filter.*`, `diff.*.textconv`/`command`, `merge.*.driver`, `gpg.*`, `credential.*`, `remote.*.uploadpack`/`receivepack`, `alias.*`. Read them with `git config --file <dir>/config --get-regexp`. Keep hashing `hooks/` and `info/`.
     - Make a pass that ends with a hold exit non-zero, so systemd shows the failure.
   - **Test to add:** run `git config branch.x.remote origin` while a builder is queued, then check that it lands and no hold is written.

**What holds in the new code**
- **Reviewed tree:** a resumed reviewer or gate verdict is reused only if `stage.tree === tree` (`:810`, `:819`). There is a test where the rebuilt tree differs.
- **Launcher timeout:** the launcher wraps Codex in `/usr/bin/timeout --kill-after=10s`. The 32-minute value comes from the runner, not the builder.
- **Paused and failed jobs:** a paused job stays pending, keeps monitoring running and is reported after 24 hours. A failing `mq2 log` no longer leaves the receipt behind.
- **Pass cap:** an adopted builder now uses a slot in the per-pass build cap (`prepareWork` returns 1).
- **Old snapshots:** a version-1 snapshot fails the attempt; it does not create a hold.
- **Rollback ordering:** a rollback that now runs before adoption still skips while `deploy/in-progress.json` exists (`:1097`), so it cannot race a pending deploy job.
- **Recovery after a hold clears:** the handoff stays `building` and `recoverInterruptedBuilds` reopens it on the next unheld pass.
- **Blocked work:** landings, the worktree sweep, promotion and deploy are all skipped under `workBlocked()`.
- **Defaults and limits:** `AUTO_DEPLOY` still defaults to 0. The worst-case pass still fits within `TimeoutStartSec=80min`. `ops/tiki/repair` is unchanged and sound.

**Non-blocking notes**
1. **Digest during a queued job:** the digest now publishes with `mq2 commit` while a repair job is queued. If real `mq2 commit` waits behind that job, the 180-second timeout throws and the pass is marked interrupted. Check this against real mq2.
2. **Reconcile before adoption:** reconcile now runs before adoption. If a source recovers while its builder is queued, the handoff closes and the finished builder's output is dropped as "missing matching handoff". That is safe, but the build has already been charged.
3. **Paused jobs:** a paused job has no runtime limit inside the runner; only the launcher's 32-minute kill applies once Codex starts. A paused reviewer or gate is bounded only by mq2.
4. **Start-time precedence:** `firstStartedAt` now takes precedence over mq2's `started=`. A late first observation can extend the runtime the runner allows, though the launcher's timeout still caps the builder.
5. **Seat budget:** a seat is still reserved at submission, so a job cancelled after 24 hours in the queue still uses one (round 7 note 5).
6. **Old hold files:** a hold from an older version can never match, so someone has to delete it by hand. The README says this.
