VERDICT: REJECT

This review is for commit `6c03298`. I read the files but ran nothing. Findings 2 and 3 depend on how `mq2` works, which I couldn't read.

**Round 1 status**
- #2 (fixtures), #4 (landing), #5 (time budget) and #6 (gate environment) are fixed and tested.
- #3 is fixed. `staleMs` is checked by running the code; `maxResponseAgeMs` only gets the stricter static escalation, which is enough for the code as it stands.
- #1 is partly fixed (see finding 2).
- #7 is fixed for open handoffs but now applies too widely (see finding 1).

**Blocking findings**

1. **Attempts carry over from closed handoffs.** `pass.ts:185-199`
   - The spec (line 104) resets attempts once, and only while a handoff is open. `reconcile` now copies `old.attempts` from closed handoffs too, and `resetUsed` looks through the source's whole history.
   - Scenario: a source is repaired on its third attempt. Weeks later (more than 14 days) it fails with the same fingerprint, and the new handoff closes at once as `needs-sam` ("Repair attempt budget exhausted").
   - The same happens to any source once one reset is in its history. Every later failure inherits old attempts, so automatic repair stops for good.
   - Smallest fix: carry attempts, and look for an earlier reset, only when `old` is not closed. Count only history entries since the last closure. Add a test for repaired then failing again.

2. **The builder can still make runner git calls run its code.** `runtime.ts:61-80`, `:529-534`
   - To commit, the builder needs write access to `.git/worktrees/<name>/`. The snapshot hashes only `config*` there, not `commondir` or `gitdir`, and not the worktree's own `.git` file.
   - Scenario: the builder points `commondir` at a fake git directory it controls. That directory's config defines `filter.x.clean`, and the worktree gets `.gitattributes` with `* filter=x` plus an index with stale timestamps.
   - The runner's `git status` in `cleanCandidate` then runs that filter with Sam's full rights. The `-c` overrides cover only hooks and fsmonitor.
   - Smallest fix: add `worktrees/*/{commondir,gitdir}` and `<builderPath>/.git` to the snapshot. Read the builder's result from the main repo (`git -C repo rev-parse refs/heads/<branch>`, and diff there) rather than discovering git from inside the builder's worktree.

3. **The Codex sandbox wrapper isn't proven to run, and nothing notices if it doesn't.** `runtime.ts:507-510`, `:518-528`, `builder-bin/codex`
   - The narrow permission profile only applies if `mq2` resolves `codex` through the submitter's `PATH`. The runner sets `PATH` on the submit process, but it passes everything else via `--env`. That suggests jobs may not inherit the submitter's environment.
   - The test's fake `mq2` runs jobs inline, so it can't show the difference.
   - Scenario: the `mq2` daemon runs the real `codex` with plain workspace-write and network on. A prompt-injected builder then reads `~/Code/isthereaburnban/.dev.vars` or the Wrangler session and sends it out. The runner continues as normal.
   - Smallest fix: pass `--env PATH=<builder-bin>:…`. After a job finishes as `done`, require `${resultPath}.started` to exist, and send the handoff to `needs-sam` if it's missing.

4. **Test output can fake the `MANUAL` marker.** `runtime.ts:625`, `gate.ts:171,177,198`
   - `/^MANUAL$/m` matches anywhere in the gate log, and the log includes output from tests the builder wrote.
   - Scenario: a builder test prints `MANUAL`. The repair closes as `manual`, which skips the post-deploy check. If the fix then fails live with the same error, `reconcile` (line 174) keeps it closed forever, and full sources are never reported in the digest.
   - Smallest fix: check only the log's last non-empty line, or have the gate write its result to a file in the gate's scratch folder.

**Non-blocking notes**
- With `AUTO_DEPLOY=1`, `deploy()` (`runtime.ts:754`) doesn't refuse when a `remoteMismatch` (an unreviewed tree) is on the tip.
- A deploy can start with one minute left and be cancelled partway through `bun run deploy`. It should require about 30 minutes left before starting.
- `queue` starts jobs with only one minute left. A builder submitted late is always cancelled but still uses a daily build and a model session.
- The candidate sort (`pass.ts:320`) changed from the spec's "needs-sam risk, then full sources, then age" to least recently probed. This isn't recorded as a decision.
- `sweepWorktrees` force-deletes any local `repair/<x>-[1-3]` branch, including ones that are Sam's own or another session's.
- A legitimate `.git/config` write by a concurrent session (for example `git push -u`) during a build blocks the runner until someone acts. The README should say the hold file can be removed after inspection.
- A failed push during a race, or a crash before the push followed by someone else's commit, is reported as "remote landing differs" instead of being retried.
- The digest no longer includes the deploy command, which spec step 9 asks for.
- The builder can still move local refs, such as `refs/heads/v2-cloudflare` in the main checkout. Refs aren't snapshotted.
- Whether the reviewer can read `.dev.vars` depends on `mq2`'s read scope.
- The gate's full `bun test` includes `runtime.test.ts`, which runs Bubblewrap inside Bubblewrap. Check this works on Tiki, or every gate will fail.
- `ops/tiki/repair` is fine: quoting, `set -euo pipefail`, argument checks and closing descriptor 9 are all correct.
