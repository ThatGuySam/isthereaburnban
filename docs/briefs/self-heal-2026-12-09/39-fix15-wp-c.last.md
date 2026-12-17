Pushed four commits to `origin/feat/repair-runner`.

- `195b911`, `a131d66` — Daily builds wait for publication through DST and local midnight. Tests: `daily builds wait for the local publication window`, `a daily builder waits when triage crosses local midnight`, and `an already built daily candidate can resume before publication`.
- `195b911` — Backoff can move later to the next opening. Test: `a daily backoff moves forward past fall-back and never runs early`.
- `5ac3e1e` — `repair retry` refuses to discard an unconfirmed landing. Test: `retry preserves a pending candidate with an unconfirmed landing`.
- `040a52f` — The builder must report stale captures and stop. Test: `the daily builder prompt requires a current local report and rejects clock rollback`.

All requested checks passed: 231 runner tests, 910 project tests, and `bunx tsc --noEmit`. Live rollout awaits a merge from the task branch.