VERDICT: REJECT

Reviewed commit `d1c775a` by reading the code only; I ran nothing. I trusted the orchestrator's test and `tsc` results.

**Round 2 status**
- **#1 (attempts carried over):** fixed and tested. `pass.ts:189-194` now carries attempts only from an open handoff, and there is a test for a repair that fails again more than 14 days later.
- **#2 (Git metadata):** fixed for what I named in round 2, and tested. The fix still misses one path; see finding 1.
- **#3 (launcher):** fixed and tested. A missing `builder.log.started` marker now sends the handoff to `needs-sam`.
- **#4 (fake `MANUAL`):** fixed and tested. The trusted gate writes `scratch/result`, which is outside the writable sandbox mounts.

**Blocking findings**

1. **The builder can still make runner Git calls run its code.** `runtime.ts:64-85`, then `:568`
   - **Scenario:** Git reads a `commondir` file in any Git directory, including the main checkout's `.git` itself. The snapshot covers `worktrees/*/commondir` but not `<common>/commondir`.
   - The builder needs write access to the common `.git` to commit. It writes `.git/commondir` pointing at a fake Git directory. That directory holds copied refs, an alternates file that points at the real objects, `config` with `filter.x.smudge=<cmd>`, and `info/attributes` with `* filter=x`.
   - The hash still matches and `protectedRefs()` shows the copied refs. Then `createWorktree(candidate)` checks files out and runs the smudge filter with Sam's full rights.
   - One prompt injection is enough. This depends on Git's `get_common_dir_noenv` behaviour, which I'm confident of but couldn't test.
   - **Smallest fix:** hash `<common>/commondir` (and `<common>/info/` to be safe). After the builder, require that `git rev-parse --git-common-dir` still equals `snapshot.directory`. Add one `test.each` row for this case.

2. **Deploy runs in a worktree the sandboxed tests could change.** `runtime.ts:813-826`
   - **Scenario:** the deploy gate mounts `path` writable (`gateSandbox(scratch, path, [path], …)`). A landed builder test can rewrite `package.json`'s `deploy` script or `astro.config.mjs`, or replace the `node_modules` symlink.
   - `bun run deploy` then runs outside the sandbox in that same worktree, with the Wrangler session. That runs builder code with Sam's rights and publishes a tree nobody reviewed.
   - Today `astro build` doesn't import adapter code, so this is new exposure. With `AUTO_DEPLOY=1` it needs no human step. The repair gate checks the tree after its tests; the deploy gate doesn't.
   - **Smallest fix:** remove the gate worktree after the checks and create a fresh worktree at `base` for `bun run deploy`. Also check the `node_modules` link before deploying.

3. **A blocked deploy stops the digest, and nobody is told.** `pass.ts:383-389`, `runtime.ts:790-794, 806, 822`
   - `deploy()` throws in several cases: a `regression.json` hold, a leftover `in-progress.json` after a timed-out deploy, a recorded landing mismatch, or the tip moving during checks. `runPass` doesn't catch the error, so the pass exits before `effects.digest`. The service has no `OnFailure=`.
   - **Scenario:** a regression is found at 03:00, so the line "deploy: regression" lands in a digest that is never sent, because it is before `DIGEST_HOUR`. From then on, every pass with a newer accepted repair throws at deploy. No digest is written and `docs/repair-status.md` stops updating.
   - The spec's rollback isn't implemented either, so a broken deploy stays live and Sam never hears about it.
   - **Smallest fix:** catch deploy errors in `runPass` and add `deploy: blocked (<reason>)` to the digest. List any hold under `deploy/` in every digest. Add a test.

**Non-blocking notes**
- **Attempts burned by time limits.** After a builder finishes, a `defer` (reviewer or gate out of time) throws away the builder's commit but keeps the attempt. The time windows add up to exactly 65 minutes (30 + 35), so a builder that uses nearly its full 30 minutes always defers. Three of these send the handoff to `needs-sam` within about 3 hours.
- **Failed builders never escalate.** A builder that hits its time limit or crashes has its attempt removed (`runtime.ts:544`), so it retries every 6 hours forever. Count the attempt once the launcher has started.
- **Residual, needs a reviewer miss:** the gate's "manual" result, the `staleMs` snapshot and the live `ok` all come from output of the candidate's own code. A candidate that overrides `console.log` could fake "manual". That closes the handoff as terminal and skips the post-deploy check. Deriving "manual" from the registry diff would remove this.
- **Residual, needs a reviewer miss:** the gate sandbox has no network namespace, so tests can reach abstract Unix sockets on the host, such as Xwayland's.
- **Manual deploy can't override the mismatch block.** `repair deploy` loads the config file, which overrides the environment. Once the config has `AUTO_DEPLOY=1`, a manual run is blocked too. Make the block depend on how deploy was started, not on the config value.
- **Wasted deploy gates.** Deploy starts with 30 minutes left but needs about 55 (25 for the gate, then 30 for the deploy), so the gate often runs for nothing. Check for the full 55 minutes up front.
- **Busy branch burns reviewer seats.** A "Base moved" defer reruns review and the gate every pass. If Sam's other agents push often, this can use up the 12 daily seats.
- **Config includes aren't covered.** Files pulled in by `include.path` in Git config aren't hashed.
- **`ops/tiki/repair` is still correct:** quoting, `set -euo pipefail`, argument checks and closing descriptor 9.
