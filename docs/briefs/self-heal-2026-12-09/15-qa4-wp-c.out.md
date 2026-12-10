VERDICT: REJECT

I reviewed `3b90f60` by reading the code only and ran nothing. The test, typecheck and full-suite results are the orchestrator's.

**Round 3 findings**
- **#1 (commondir):** fixed. `<common>/commondir` and `info/` are now hashed (`runtime.ts:82-83`). More importantly, the builder no longer has a Git directory: it gets a `git archive` export, `.git` is denied, and the launcher strips `-C`/`--add-dir`. Tested by the "static import rejects…" table and "imports edits and deletions…", which also shows no runner Git call in the builder directory.
- **#2 (deploy tree):** fixed and tested. After the gate, deploy uses a fresh worktree and checks the `node_modules` link (`runtime.ts:862-870`, test "deploy uses a fresh worktree after the gate").
- **#3 (deploy errors):** fixed and tested. `runPass` catches deploy errors (`pass.ts:395-404`), and holds appear in the digest and in `status`.

The redesign does remove the shared Git surface: there is no remaining place where the runner runs Git or Bun in a directory a sandboxed process can write. Two problems remain in how the runner reads and deletes the builder directory.

**Blocking findings**

1. **A builder can stop the runner for good, and nobody is told.** `workspace.ts:29`, `runtime.ts:372, 718, 988`
   - **Scenario:** a prompt-injected builder runs `chmod 000` (or `0500`) on a directory with files inside, inside its own export. No sandbox escape is needed.
   - `importBuilderFiles` fails on `readdirSync` with a plain error, so the build returns `wait`. Then `removeWorktree(builderPath)` → `rmSync(…, {recursive})` fails with EACCES in `finally`, so the entry stays in `worktrees.json`.
   - Every later pass calls `sweepWorktrees()` at `runtime.ts:988`. That call is outside any try, so `main` fails before `runPass` and before the interrupted-pass digest. The runner exits 1 every hour and `docs/repair-status.md` never changes.
   - **Smallest fix:**
     - Before removing an export, restore permissions without following symlinks (`/usr/bin/chmod -R u+rwX -- path`).
     - Catch errors per entry in `sweepWorktrees` and add a `worktree: stuck <path>` line to the digest.
     - Treat an unreadable entry during import as a `BuilderOutputError`, so the handoff goes to `needs-sam`.
     - Add a `test.each` row: `chmod 000 src/worker/sources/ia`.

2. **Swapping a file for a symlink during the import can leak Sam's secrets.** `workspace.ts:29-42`
   - **Scenario:** `lstatSync` checks the entry, then `readFileSync` and `readdirSync` open it again by path, which follows symlinks.
   - A builder starts a `setsid` loop that keeps swapping `fixtures/x.html` between a regular file and a symlink to a secret file (for example `~/.config/gh/hosts.yml`). It can do the same with a directory and a symlink to `~/.config/gh`. Then it exits.
   - Landlock does not kill a detached child. Unless mq2 kills the job's whole process group, the loop is still running during the import. The runner, with Sam's rights, then reads the secret into an allowlisted fixture.
   - The secret then sits in `candidate.patch`, goes to the reviewer model, and lands publicly if the reviewer misses it. The `nlink` check doesn't help, because the symlink target is never `lstat`ed.
   - **Smallest fix:**
     - Open files with `O_RDONLY|O_NOFOLLOW` and do the `isFile`, `nlink` and size checks with `fstat` on that descriptor.
     - Read directories with `O_DIRECTORY|O_NOFOLLOW` (or check `dev`/`ino` again after reading).
     - Or run the walk as `tar -c` inside a `bwrap` that binds only the export, read-only.
     - Also kill any leftover builder processes before importing.
     - This is no longer blocking if the orchestrator shows that mq2 kills the job's cgroup when the job ends. The descriptor fix is still worth doing.

**Non-blocking notes**
- **Spec gap (fidelity):** the spec's automatic `wrangler rollback` (step 8) is still not implemented. A regression only sets a hold and moves the handoff to `needs-sam`. The failure mode is safe (sources become unknown), but with `AUTO_DEPLOY=1` a bad deploy stays live until Sam acts. Sam should accept this explicitly before the switch is turned on.
- **Residual, needs reviewed hostile code:** the deploy gate and the executed gate mount their trees writable. A test that runs `chmod` would trigger finding 1's failure through `git worktree remove` or `rmSync`. Fix 1 covers this too.
- **Residual, unchanged:** the `staleMs` snapshot and the live `ok` still come from the candidate's own output. The gate sandbox still has no network namespace.
- **Landing race:** `mq2 commit --branch` happens after the `tip()` recheck. If mq2 rebases onto a newer tip, the commit lands on a base the executed gate never ran on. The deploy gate catches broken builds, not logic drift. Also, a file that becomes a directory makes `writeFileSync` fail with EISDIR, which returns `wait` instead of `needs-sam`.
- **Prompt injection into the reviewer:** a builder can add `src/worker/sources/**/CLAUDE.md` (it passes the allowlist), and the reviewer session loads it. It is visible in the diff, but you could reject that file name in `allowedPath`.
- **Disk:** builder output size is only checked after the build. A builder can fill the disk.
- **Correct:** `ops/tiki/repair` quoting, `set -euo pipefail`, argument checks and descriptor 9; `AUTO_DEPLOY` defaults to 0; the static gate's allowlist, file modes, deletions and test-deletion check; the reviewed tree equals the committed tree (`reviewedCommit`); no force push; seats go only through mq2 with no model substitution; 70 minutes of pass time fits within the 80-minute systemd limit.
