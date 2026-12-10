# Blocking QA: Worker self-healing and alerts (read-only review)

You are the required QA seat for candidate commit `343a00c` on branch `feat/self-heal-worker`. Working directory is that worktree. You cannot run commands; the orchestrator ran `bun test` (910 pass), `tsc` (clean) and the bench on this commit. Read:

- `.review/common.md` (safety rules, they outrank everything)
- `docs/self-heal-spec.md` (the spec; amendments at the end override the body; rules R1, R2, R3, R5, R7 and the Alerts section are in scope)
- `.review/candidate.patch` (the full diff against `v2-cloudflare`), and any source file you need for context.

Acceptance criteria:
1. Each in-scope rule is implemented as specified and its acceptance tests exist and actually test the behaviour.
2. Nothing can make a published burn status more permissive, extend how long old evidence is served, or weaken validation. Check the R2 deferral (a deferred poll must not leave a source looking healthy or skip the head update forever, including when the retry message is lost or the source is in a poll group), the R5 no-cache retry, and the R7 backoff (must end on success; must not hide a source that recovered).
3. Queue and publication invariants hold: merge readiness, `source_jobs` cleanup, one retry at most, zero KV writes in unchanged hours, no unbounded re-enqueue.
4. Alerts: one notice per monitor run, resolved issues listed, no real-time page for `blocked` or `rule-changed`, the daily long-failure digest sends only when its list changed, existing notification dedupe (`notification_runs`) still works, and email and push rendering are intact.
5. Project constraints: "ultra simple" core, no new runtime dependency without a strong reason (the patch adds one to `package.json`: judge whether it is justified or should be replaced by a few lines), no migration, terse style.

Hunt for real defects: wrong conditions, off-by-one slots, races between retry and merge, a class that can never be reached, tests that pass for the wrong reason. Do not report style preferences.

Output exactly:
- `VERDICT: ACCEPT` or `VERDICT: REJECT` on the first line, for commit `343a00c`.
- Blocking findings, numbered, each with file and line, the failure scenario, and the smallest fix.
- Non-blocking notes (short).
Under 600 words.

## Round 2

Your round 1 review of `697d614` is in `.review/round1-review.md`. The builder's changes since then are in `.review/round2.patch`; `.review/candidate.patch` is the full diff of the new candidate `343a00c`. The orchestrator's rerun of the full suite reports 910 tests passing and a clean typecheck. Verify each round 1 blocking finding is actually fixed and tested, check the new code for new defects, then give a verdict on the whole candidate `343a00c` against the same criteria. Earlier approval or rejection does not carry over.
