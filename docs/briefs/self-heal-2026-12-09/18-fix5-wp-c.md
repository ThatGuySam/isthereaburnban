# Brief: WP-C fix round 5 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`. Candidate `82cfe3d` was rejected with one blocking finding, in the automatic rollback added last round. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/17-qa5-wp-c.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder and never commit it.

Fix the blocking finding with offline tests that fail before and pass after:

1. **Rollback never fires on stale data.** Take the deployment baseline from a fresh coverage fetch immediately before submitting the deploy job. In `deploymentRegression`, a source counts as broken (branch 1) or additionally failing (branch 2) only when its failure began after the deploy: `time(failedSince ?? lastAttemptedAt) > time(deployment.at)`, and it was `ok` in that fresh baseline. Add a margin: a source whose first failed attempt is within the same hourly run that was already in flight when the deploy finished does not count unless it fails again in a later run. Tests: the reviewer's scenario A (healthy at pass start, failing since before the deploy, still failing after: no rollback); scenario B (six sources failing before the deploy finished: no rollback); and a true regression (ok in the fresh baseline, first failure after the deploy, class `code`: one rollback).

Also fix these notes:
- After a rollback, `last.json` must not name the rolled-back commit as deployed; record `rolledBack` and exclude it from the "already deployed" exemption.
- The agent-instruction-file check applies only to entries the builder added or changed.
- Handoff and state files are written atomically (write to a temporary file in the same directory, then rename); a corrupt closed handoff is reported in the digest and does not reset a source's budget.
- While coverage is unreachable, `docs/repair-status.md` is published at most once per day, not every pass.
- `verifyRollback` stops waiting for a source that has no scheduled attempt within 3 hours and reports what it could and could not confirm.
- README: say that a deploy which breaks the coverage endpoint itself is not rolled back automatically and shows as "coverage unreachable" in the digest; and list the two Wrangler assumptions (ordering of `deployments list --json`, no prompt from `rollback` without a terminal). Make the code independent of list ordering by selecting deployments by `created_on` timestamp, and pass whatever flag the Wrangler documentation gives for non-interactive confirmation (check the installed version's `--help` text in `node_modules/wrangler`, and do not run a command that changes production).

Do not change anything outside `ops/tiki/**` and `scripts/run-source.ts`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 300 words: commit ids, one line per item with the test name, the Wrangler flag answer with its source, check summaries, anything not done and why.
