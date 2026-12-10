# Brief: WP-A, Worker self-healing and alerts (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-a` (git worktree, branch `feat/self-heal-worker`). Edit only this worktree. `node_modules` is a symlink; never commit it. Do not launch a browser.

Read `docs/briefs/self-heal-2026-12-09/common.md`, then `docs/self-heal-spec.md` in full. The amendments at the end of the spec override its body.

## Goal

Implement, in this order, committing and pushing after each part with `mq2 commit -m MESSAGE --branch feat/self-heal-worker -- PATH...`:

1. **WP-A1**: rule R1 (failure class on the head and in public `SourceHealth`).
2. **WP-A2**: rules R2 (deferred retry for transient transport failures), R5 (one no-cache retry on a stale response), R7 (blocked sources polled at most daily after 72 hours).
3. **WP-B**: alerts. R3 (stalled queue versus failed publisher), one combined notice per monitor run, no real-time alert for `blocked` or `rule-changed`, and a once-a-day ops notice that lists non-full automated sources failing for more than 7 days (count, and up to 15 ids with class), sent only when that list changed since the last one. Keep email and push rendering working: check `src/worker/email-message.ts` and `notification-message.ts` and update their tests and `docs/email-examples/` if the incident shape changes.

Constraints:
- No D1 migration unless truly unavoidable; the spec explains why none should be needed. If one is unavoidable it must be safe to apply before the Worker deploy, and you must say so in the report.
- Unchanged hours must still write zero KV entries. A failure-class change may republish once.
- The rejected rules in the spec stay rejected. Nothing may make a status more permissive.
- Smallest code that meets the acceptance tests. Match the existing terse style. Update `docs/fetchers.md` "Pipeline operations" in a few plain sentences.

## Done means

- The acceptance tests named in the spec's build plan for WP-A1, WP-A2 and WP-B exist and pass.
- `bun test`, `bunx tsc --noEmit`, `bun run bench:sources` pass; paste the summary lines.
- Final message under 400 words: commits, what each rule does and where, test evidence, decisions you made, anything left undone and why.

Stop rule: if a rule cannot be implemented safely as specified, implement the rest, and report that rule with your reasoning. Do not weaken a test to pass.
