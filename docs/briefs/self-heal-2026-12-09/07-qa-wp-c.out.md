VERDICT: REJECT

I read all the files but ran nothing. A few findings depend on how `mq2` behaves, and I've said where.

**Blocking findings**

1. **The builder can plant git hooks or config that the runner then runs outside the sandbox.** `runtime.ts:243`, `:258`, `:371`, `:468`
   - Scenario: the builder has to commit (see `prompts/builder.md:7`), so it can write to the shared `.git`. A prompt injection in a publisher page gets it to set `core.fsmonitor` or `core.hooksPath`, or to add `.git/hooks/post-checkout`. The runner's next `git status` (in `cleanCandidate`), `git worktree add` or `mq2 commit` then runs that code with Sam's full rights, before the reviewer has seen anything. It also affects Sam's main checkout.
   - Smallest fix: pass `-c core.hooksPath=/dev/null -c core.fsmonitor=false` on every runner git call. Hash `.git/config`, `.git/worktrees/*/config*` and `.git/hooks` before and after the builder runs, and send the handoff to `needs-sam` if anything changed.

2. **Code files under `fixtures/` skip every content check.** `gate.ts:84`
   - Scenario: the builder adds `src/worker/sources/ia/fixtures/h.ts` with a browser User-Agent, a raised freshness window or a removed `throw`, and imports it from the adapter. The User-Agent, validation and `staleMs` checks never look at that file, so only the reviewer stands in the way.
   - Smallest fix: allow only data extensions under `fixtures/` (`.html`, `.json`, `.txt`, `.xml`, `.csv`, `.pdf`, `.md`), or run the content checks on every non-binary file there.

3. **The `staleMs` check only catches literal `staleMs:` lines.** `gate.ts:45-52`, `:95-98`
   - Scenario: most sources set it through a constant, for example `staleMs: RECHECK_WINDOW` (`ak/nixle-notices.ts:124`), `dayMs * 1.5` (`az/local-stages.ts:23`) or `maxAge`. Raising `RECHECK_WINDOW` or `HOUR` changes no `staleMs` line, so the gate passes. `maxResponseAgeMs` values can also be raised freely, because the check only counts lines.
   - Smallest fix: in `testGate`, which runs after review, load `SOURCES` from both the base and the candidate and fail if any source's `staleMs` or `maxResponseAgeMs` got larger.

4. **Landing never confirms that the remote got the reviewed tree.** `runtime.ts:466-476`, `:236-238`
   - Only the local `--no-push` commit is checked against `tree`. A second `mq2 commit --branch` then lands. If `mq2` rebases onto a tip that moved after the check at `:466`, an unreviewed tree lands, and the recorded `commit` SHA never appears on the remote.
   - Crash recovery at `:321` then fails too: if another commit has landed since, it doesn't recognise the landing. The patch no longer applies, so the handoff waits forever and never becomes `accepted`.
   - `tip()` reads `FETCH_HEAD`, which every worktree shares, so a fetch from another session in between (for example of `master`) gives the wrong base.
   - Smallest fix: fetch into `refs/remotes/origin/v2-cloudflare` and read that ref. After landing, fetch again and require that the tip's tree equals `tree` and its parent equals `base`. Otherwise send the handoff to `needs-sam` and record the remote SHA.

5. **A pass can run past the 80-minute systemd timeout.** `pass.ts:310-326`, `runtime.ts:217-233`
   - Scenario: triage has no time limit. Handoffs whose local run passes, or that hit `transport`, don't count as builds and come back every hour. Each one costs up to 90 s (a 30 s curl plus the 60 s `run-source` limit). With the audit backlog, triage alone passes 80 minutes, systemd kills the pass, and no build ever runs.
   - After `mq2 cancel`, polling has no limit. Landing (180 s), the digest commit and deploy start after the 76-minute check.
   - Smallest fix: one pass deadline of about 70 minutes, checked in the candidate loop and before landing, digest and deploy. Also put a time limit on the wait after cancel.

6. **The test gate runs builder-written code with Sam's full environment.** `runtime.ts:441-443`, `:245`
   - Scenario: a test calls `bunx wrangler deploy` using Sam's wrangler login, or writes into `node_modules`, which is a symlink to the main checkout's. That breaks criterion 2 and leaves changes that persist into later gates and manual deploys. The spec allows tests outside the sandbox, but nothing requires Sam's real `HOME`.
   - Smallest fix: run the gate job under `env -i HOME="$(mktemp -d)" PATH=… TMPDIR=…` with no `CLOUDFLARE_*` variables, and give it a read-only copy of `node_modules`.

7. **The attempt counter resets on every fingerprint change, not once.** `pass.ts:183-193`
   - Scenario: an error message whose wording keeps changing gets a fresh `attempts: []` each time. The source never reaches `needs-sam` and uses up to 6 builds a day indefinitely.
   - Smallest fix: keep the previous attempts if `history` already holds a reset for this source.

**Non-blocking notes**
- When `AUTO_DEPLOY=1`, `regression()` records a hold but never runs `wrangler rollback`, unlike spec step 8. The README documents this. It's the safer choice, but it differs from the spec.
- After an interrupted build, the attempt is only removed when there are already 3 (`pass.ts:177`), so a crash uses up a real attempt.
- Worktrees and `repair/*` branches left behind by a crash (`*-<started>` names) are never swept.
- Agents can probably read `~/Code/isthereaburnban/.dev.vars` (whether they can depends on `mq2`'s sandbox read scope). Fixture content is published unchecked, so a builder could commit a secret.
- A comment containing `// throw new` satisfies the validation-removal count.
- File descriptor 9, which holds the lock, is passed on to `mq2` child processes. If one of them is a long-lived daemon, it holds the lock and every later pass exits 0 without doing anything.
- `docs/repair-status.md` publishes `NEEDS-SAM` text that comes from agent output.
- `ops/tiki/repair` is fine for quoting, `set -euo pipefail` and argument checks.
