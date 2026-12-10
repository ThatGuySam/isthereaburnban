WP-C fix 10 is pushed to `feat/repair-runner`. Commits `6181c90`, `f00176e`, `112630f`, `80c94c4`, `e9ee498`, and `e6b63b1`. All changes are under `ops/tiki/`.

- **Reviewer evidence and prompt** — `the read-only reviewer gets its evidence inside a disposable export` checks the full evidence bundle, comparison with previously accepted inputs, explicit rejection for unreadable inputs, and exclusion from landing.
- **Verdict parsing** — `a completed review clears the pending candidate` uses the saved live transcript and malformed output. `a completed review survives a failed verdict write without another seat` covers interrupted persistence.
- **Builder retries** — `the next builder gets previous feedback and a capped operator note` checks reviewer reasons, gate summaries, and the documented 8 KiB note cap.
- **Seat selftests** — `selftest requires a rejection quoting the token from the reviewer diff` and `selftest checks the restricted mq2 builder` cover the reviewer token and the harmless read probe against the main checkout’s `package.json`.
- **Queue and launcher holds** — `mq2 interruptions retry without a launcher hold`, `builder accounting distinguishes launcher failures`, and `a launcher hold lets an already-built candidate resume` cover automatic retry, local-only stderr, and review, gate, and landing progress under a hold.

`bun test ops/tiki` passed 189 tests. `bun test` passed 1,099 tests. `bunx tsc --noEmit` and `git diff --check` passed.

The live `ops/tiki/repair selftest` remains for the orchestrator to run.