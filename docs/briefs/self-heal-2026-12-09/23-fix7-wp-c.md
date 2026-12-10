# Brief: WP-C fix round 7 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`. Candidate `fc8d8e1` was rejected with two blocking findings caused by jobs now living across passes. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/22-qa7-wp-c.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Fix both blocking findings with the reviewer's fixes, each with an offline test that fails before and passes after:

1. **Git-metadata comparison only covers what a builder could change.** Limit the builder before/after comparison to `hooks`, `config`, `config.worktree`, `info` and per-worktree `config*` in the common git directory. Drop remote-tracking refs, the local branch ref and other worktrees' `gitdir`/`commondir` from that comparison (the builder has no access to the git directory, and landing verifies the remote separately). Legitimate activity by other sessions (fetch, push, `git worktree add`, the runner's own digest commit) while a builder is queued must not create a hold. A hold that does occur must not stop monitoring (see 2), only builds and landings. Tests: the digest publishes while a builder is queued; another session fetches and adds a worktree while a builder is queued; a real hook or config edit still creates the hold.
2. **Monitoring always runs.** Every pass, before adopting or waiting on any job and regardless of holds: fetch coverage, reconcile and verify accepted handoffs, run `verifyRollback` and `deploymentRegression`, and count coverage outages. Only triage, builds, landing and deploy are skipped when a job is unresolved or a hold exists. Waiting on a queued job must not use up the pass: poll an adopted queued job for at most a few minutes, then leave it for the next pass. Test: deploy, then a queued builder, then a pass inside the two-hour window detects the regression and (with `AUTO_DEPLOY=1`) rolls back once.

Also fix the non-blocking notes:
- `mq2 log` failing (for example for a job cancelled while queued) must not leave a receipt stuck; check real `mq2 log` behaviour for a cancelled queued job by reading the mq2 source, and handle the error.
- A `paused` job older than 24 hours is reported in the digest and `repair status`; the runner does not cancel a job someone paused by hand, and it does not block monitoring.
- An adopted builder counts toward `MAX_BUILDS_PER_PASS`.
- A resumed reviewer verdict applies only when the rebuilt candidate tree equals the tree the reviewer saw.
- An adopted running job with no known start time is given the time it has left measured from when the runner first saw it running, recorded in the receipt, not a fresh full limit each pass.
- Between passes a running builder is not observed. Pass an mq2 job timeout at submission if mq2 supports one (check `mq2 submit --help` and `mq2 agent --help`), set to the builder limit plus margin, so the 30-minute limit holds without the runner watching. Say what you found.

Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 300 words: commit ids, one line per item with the test name, the mq2 answers with file and line, check summaries, anything not done and why.
