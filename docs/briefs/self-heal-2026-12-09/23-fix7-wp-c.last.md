Pushed `0a86d0c`, `36725ce`, `7860fc5`, and `a3091d0` to `feat/repair-runner`. All changes are under `ops/tiki/`.

- Git metadata — `a digest publishes while a builder queues and its candidate lands on the new base`, `another session can fetch and add a worktree while a builder is queued`, and `a real hook edit during a queued build holds repairs while coverage keeps running`.
- Monitoring — `a queued builder leaves time to detect and roll back a post-deploy regression once`.
- Log failure — `a builder queued over 24 hours is cancelled and reported without an attempt` now simulates a failed log command.
- Paused jobs — `a job paused past 24 hours appears in the digest and status while monitoring continues`.
- Build cap — `an adopted builder uses a slot in the pass build cap`.
- Reviewer reuse — `a rebuilt candidate with a different tree needs a new reviewer verdict`.
- Runtime accounting — `an adopted builder with no dispatch timestamp keeps its first observed runtime across passes`.
- Unobserved timeout — `the restricted builder launcher times out an unobserved Codex process`.

Both blockers reproduced offline before the fixes. New and adopted repair jobs now yield after three minutes of queue polling. Builders with older metadata snapshots must retry.

`mq2 log` exits 0 with empty output for a cancelled queued job. Both submission forms reject `--timeout`, so the launcher sends TERM at 32 minutes and allows ten seconds before KILL. [Log source](/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/main.rs:1267), [option parser](/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/main.rs:190).

`bun test ops/tiki` passed 136 tests. `bun test` passed all 1,046 on retry after two parser timing failures. `bunx tsc --noEmit` and `bun run bench:sources` passed.