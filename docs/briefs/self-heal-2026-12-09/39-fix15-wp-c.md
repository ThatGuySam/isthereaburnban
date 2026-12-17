# Brief: WP-C fix 15, build daily sources only inside their publication window (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner` (fast-forwarded to `v2-cloudflare`, which has the accepted runner from round 15). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

## What happened live (2026-12-11)

The runner is attached. Its first build window opened at 06:40 UTC. It built a Connecticut candidate at 01:40 Eastern, before DEEP publishes the day's report. The page still showed the previous day's report, so the real Opus reviewer correctly rejected it: there was no same-day capture to prove the fix (`docs/briefs/self-heal-2026-12-09/evidence/ct-review-2026-12-11.json`). That charged attempt 2. The 24-hour backoff puts attempt 3 at 06:47 UTC tomorrow, again before publication, so the handoff would escalate to needs-Sam for a timing reason. The handoff carries `cadence: {kind: "daily", zone: "America/New_York", hours: [8, 11, 15]}`.

## Fix

1. In `ops/tiki/pass.ts` candidate selection, a handoff with `cadence.kind === "daily"` may start a build (probe, triage, build) only when the current local time in `cadence.zone` is at or after the first hour in `cadence.hours` and before the end of that local day. Outside the window, set `nextAttemptAt` to the next window opening (today's first hour if it is still ahead, otherwise tomorrow's) and skip without probing, building or charging anything. Use `Intl` with the zone; handle DST days correctly. Hourly and other cadences are unchanged. Resuming an already built candidate (review, gate, landing) is not restricted.
2. When a backoff lands outside the window, the window rule above moves it forward; it never makes a handoff try sooner than its backoff.
3. `repair retry ID` refuses while that handoff's pending candidate has a `commit` (an unconfirmed landing), with a clear message (round 15 note 1).
4. Builder prompt: tell the builder that for a daily source the probe must show the report for the source's local date; if it doesn't, it should stop and report instead of moving test clocks back to make a stale capture pass.

Each change needs an offline test that fails before and passes after (include a DST transition day and a zone west of UTC). Change nothing outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test --path-ignore-patterns='ops/tiki/**'`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 200 words: commit IDs, one line per item with its test name, check summaries, anything not done and why.
