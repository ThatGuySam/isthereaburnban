# Brief: WP-C fix round 2 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`. Candidate `6c03298` was rejected. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/11-qa2-wp-c.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder and never commit it.

Fix all four blocking findings, each with an offline test that fails before and passes after:

1. Attempts and the single reset apply only within one open handoff; a closed handoff's attempts never carry into a new one. Test: repaired on attempt 3, fails again after 14 days, gets a fresh handoff with a full budget.
2. Builder cannot redirect runner git calls: snapshot `worktrees/*/{commondir,gitdir}` and the builder worktree's `.git` file; read the builder's result from the main repository (`git -C <repo> rev-parse refs/heads/<branch>` and diff there), never by discovering git from inside the builder's worktree. Also snapshot local refs the builder must not move (`refs/heads/v2-cloudflare` and remote-tracking refs); a change sends the handoff to `needs-sam`.
3. The restricted Codex profile must be proven to have run. Read the mq2 source to see how a job's environment and `PATH` are built (`/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/`), then make the wrapper selection explicit (`--env PATH=...` if that is what mq2 honours) and require the wrapper's `.started` marker after a `done` job; missing marker means `needs-sam` and no landing. State in your report exactly how mq2 resolves the binary, with file and line.
4. The gate result comes from a result file the gate writes in its own scratch folder (outside anything the tests can write), never from scanning log text.

Also fix these notes:
- With `AUTO_DEPLOY=1`, `deploy()` refuses when the remote tip is not a tree the runner reviewed and landed or a commit that was already there at the last successful deploy check (in other words: other people's commits on the branch are fine, a recorded `remoteMismatch` is not).
- A deploy starts only with at least 30 minutes of the pass left; a builder is queued only with enough time left to finish (builder limit plus reviewer limit plus gate); otherwise it waits for the next pass and uses no budget.
- Candidate order follows the spec: full sources first, then oldest failure, with least recently probed as the tie-break. Record it in the README.
- `sweepWorktrees` deletes only worktrees and branches recorded in the runner's own state as created by it.
- The README says how to inspect and clear a git-metadata hold, and that a concurrent session's legitimate `.git/config` write can trigger one.
- A failed or raced push is retried on the next pass when the remote tip is still the recorded base or has only advanced with commits that do not touch the candidate's files; "remote landing differs" is only for a remote tip whose tree for the candidate's files differs from the reviewed tree.
- The digest includes the `ops/tiki/repair deploy` command when accepted commits await a manual deploy.
- Confirm on this machine that the executed gate can run the full `bun test` inside its isolation, including `ops/tiki` tests that themselves start a sandbox; if nested sandboxing fails, exclude only those runner tests from the gate's run (the builder cannot edit `ops/tiki/**` anyway) and say so.

Do not change anything outside `ops/tiki/**` and `scripts/run-source.ts`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 350 words: commit ids, one line per item with the test name, the mq2 environment answer, check summaries, anything not done and why.
