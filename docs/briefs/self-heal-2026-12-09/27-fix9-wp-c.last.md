WP-C fix 9 is pushed to `feat/repair-runner`. Commits `692c588`, `e5959e7`, `ba70b12`, `fa7d9de`, `c5dcc6a`, `354cdb7`, `e722b38`.

The q5802 stderr showed Bubblewrap failing at `.git` before Codex started a turn. Codex 0.175.0 mounts a read-only directory for an absent `.git`. The explicit deny then tried to mount a file at that same path. The runner now inherits Git protection, keeps command networking disabled, and explicitly denies the hostname canary. [Codex mount code](https://github.com/openai/codex/blob/rust-v0.175.0/codex-rs/linux-sandbox/src/bwrap.rs#L1140-L1195) · [Permissions docs](https://learn.chatgpt.com/docs/permissions)

- Launcher profile — `an interrupted builder preserves inherited Git protection`.
- Selftest and hold clearance — `selftest checks the restricted mq2 builder`, eight cases with injected mq2.
- Failure accounting, stderr and continued monitoring — `builder accounting distinguishes launcher failures`.
- Retry — `retry validates the handoff and refuses its active mq2 job` and `retry clears attempts and backoff on an exhausted handoff`.
- Daily digest — `a hold report before the digest hour leaves the daily report due`.
- Private paths — `a stale Git metadata hold prints its removal command and coverage still runs`.
- Deploy reporting — `a queued automatic deploy appears as a job until it needs reconciliation`.
- Publish errors — `a failing notification hook preserves the digest publish error`.

Final mq2 checks passed. `bun test ops/tiki` passed 159 tests, `bun test` passed 1,069, and `bunx tsc --noEmit` passed. The Iowa fixture timing test passed on rerun after exceeding its threshold once.

The live selftest remains for the orchestrator, as requested.