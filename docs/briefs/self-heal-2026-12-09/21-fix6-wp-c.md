# Brief: WP-C fix 6, queue waits (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner` (fast-forwarded to `v2-cloudflare`, which contains the accepted runner). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

## What happened in the first live pass (2026-12-10 09:17 UTC)

`ops/tiki/repair run --source ct-deep-fire-danger` submitted builder job q5622. The machine was saturated (145 jobs queued by other sessions, CPU 100% busy) and the job never started. After 30 minutes the runner cancelled it with "mq2 q5622 time limit". No attempt was counted (correct), but one of the six daily builds was consumed and nothing was built. On this machine long queue waits are normal, so as written the runner would rarely build anything.

## Fix

1. Time limits for builder, reviewer and gate jobs count from when mq2 reports the job `running` (or `starting`), not from submission. Read `mq2 status` output and the mq2 README (`/home/tiki/Code/notes-search/scripts/machine-queue-v2/README.md`) for how to tell.
2. A job that is still `queued` when the pass must end is left in the queue with its receipt. The next pass adopts it: if it is queued it keeps waiting (within that pass's own deadline), if it is running it is polled with the limit counted from its start, if it finished the pass continues from its output. A queued job never consumes an attempt. A daily build is consumed when the builder starts, not when it is submitted. Only one builder job per handoff may exist at a time, and a queued job older than 24 hours is cancelled and reported in the digest.
3. A handoff whose builder is queued or running across passes must not be re-triaged into a second build, and its export directory must survive pass cleanup until the job is terminal.
4. Submit the runner's mq2 jobs with `--priority 100`, the same level mq2 gives commands submitted from inside a job, so they are not passed indefinitely. Make it a config value `MQ2_PRIORITY` (default 100) and document it.
5. `repair status` shows queued and running jobs with their age.

Each change needs an offline test that fails before and passes after (inject mq2 states over time: queued for longer than the old limit then running then done; queued across two passes; queued over 24 hours). Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 250 words: commit ids, one line per item with the test name, check summaries, anything not done and why.
