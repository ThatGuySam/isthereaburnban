# Tiki repair runner

`ops/tiki/repair run` reads public coverage, records handoffs, and probes eligible publishers with the project's User-Agent. It runs the existing Worker normalizer locally through `bun scripts/run-source.ts <id>`. When the local run succeeds, the runner waits for a later publisher slot. Use `repair run --dry-run --source ia-cedar-ema` to see this triage and any prospective build. Dry runs write local evidence and handoff state.

## Queue and landing

The entry point uses the ecosystem runner's nonblocking `flock`, a state `job` file, and the second column of `mq2 status ID`. Scheduled runs skip an active pass or queued job. The pass runs directly in Bun so it can wait for child jobs without holding a queue reservation. It submits the following jobs and polls every ten seconds.

```sh
mq2 agent codex --edit --model gpt-6.2-sol --prompt FILE --cwd WORKTREE --output FILE --name itabb-repair-build-ID
mq2 agent claude --model opus --prompt FILE --cwd WORKTREE --output FILE --name itabb-repair-review-ID
mq2 submit --class test --name itabb-repair-gate-ID --cwd WORKTREE -- bun /path/to/ops/tiki/gate.ts ...
```

The builder leaves one local commit. The runner checks the candidate statically, gives the diff and probe to a fresh read-only reviewer, then queues the regression test on the original adapter, the full tests, TypeScript, the source benchmark, and a live run. A documented manual demotion skips the live run. A seat error leaves the handoff open with the job receipt. A ready handoff gets an initial attempt, followed by six- and 24-hour retry delays after failed attempts. The third failed repair attempt escalates. Queue errors consume daily seat budget and preserve the repair attempt budget.

The runner stages the checked patch on a detached worktree and uses `mq2 commit -m MESSAGE --branch v2-cloudflare -- PATH...` to land. It reruns review and tests when the base changes. For the first repair, the orchestrator reviews the pending patch and gate evidence. Approve the specific tree by placing its full hash on one line in `$STATE/approve/<id>`. The handoff note has the patch path and tree hash. A successful first landing writes `$STATE/first-approved`; later candidates use the normal gate. Repeated lesson tags across three sources in 30 days open a promotion handoff. Shared helper candidates go through the same gate and a base-to-candidate p95 comparison. Worker infrastructure changes go to Sam with a brief.

## Configuration and state

The runner reads shell assignments from `~/.config/itabb-repair/config`.

```sh
AUTO_DEPLOY=0
MAX_BUILDS_PER_PASS=2
MAX_BUILDS_PER_DAY=6
DIGEST_HOUR=7
```

State defaults to `~/.local/state/itabb-repair` and can be isolated with `ITABB_REPAIR_STATE`. `repair status` shows the timer, lock, handoffs, last pass, deploy backlog, and today's build budget. Pass folders hold per-source probe bodies, prompts, receipts, and gate logs. The runner keeps the last 48 coverage snapshots.

After the digest hour in America/Chicago, a pass with actionable changes writes `digest/YYYY-MM-DD.md` and publishes changed content to `docs/repair-status.md` through `mq2 commit`, at most once that day. The optional notification hook is an executable at `~/.config/itabb-repair/notify`. It receives the local digest path.

`repair deploy` verifies the remote `v2-cloudflare` tip and runs `bun run deploy`. Accepted changes become repaired after coverage reports a successful post-deploy check. A regression records a hold and escalates for operator review and rollback. Resolve the recorded regression or reconcile an interrupted deploy before clearing its marker in `$STATE/deploy/`.

`repair attach` links and enables the user units from `~/Code/isthereaburnban`. The timer runs at minute 40 each hour and catches missed runs after downtime. `repair detach` disables it.
