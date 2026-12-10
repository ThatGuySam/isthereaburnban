Pushed `1a1354a` and `f780c31` to `feat/repair-runner`.

1. **Git metadata.** “ordinary Git config writes while a builder is queued let the candidate land” failed before and passed after. The tests cover `git config branch.x.remote origin`, `git push -u`, and holds triggered by `core.fsmonitor`, filters, aliases, and hooks.
2. **Hold reporting.** “a real hook edit during a queued build publishes the hold and fails after monitoring” verifies publication from a fresh checkout, notification, and a non-zero exit after coverage is saved. The deploy and regression test verifies daily and hold-change publication. `repair status` exits zero and prints holds first.
3. **Stale holds.** “a stale Git metadata hold prints its removal command and coverage still runs” verifies the exact `rm` command and uses the file’s modification time when the old record lacks a start date.

`mq2 commit` runs synchronously and bypasses the job queue. [main.rs:69](/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/main.rs:69), [commit.rs:128](/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/commit.rs:128)

**Checks passed.** `bun test ops/tiki` (141), `bun test` (1,051), and `bunx tsc --noEmit`. `bun run bench:sources` completed with six CPU-budget advisories. Service failure behavior was verified through the offline CLI.