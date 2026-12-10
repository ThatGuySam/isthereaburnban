Pushed `e948717`, `8485694`, and `82cfe3d` to `origin/feat/repair-runner`. `.review/` stayed untracked.

- Cleanup and digest — `static import rejects builder output containing chmod 000 directory` and `an undeletable leftover worktree reaches the digest and repair status`.
- Import race — `a fixture swapped for an outside symlink during import never enters the candidate`.
- Agent instructions — `allowlist rejects agent instructions %s` and `static import rejects builder output containing a nested Claude instruction file`.
- Type changes route to `needs-sam` — `static import rejects builder output containing a file replaced by a directory` and the reverse case.
- Export cap — `the polling runner cancels an active builder when its export exceeds 200 MiB`.
- Landing race and README — `a landing on a different parent marks the handoff and still requires the deploy gate`.
- Automatic rollback — `automatic rollback records the prior Worker, waits for fresh coverage, and runs once` and `a regression only reports with %s`, including `AUTO_DEPLOY=0` and external deployments.

mq2 starts jobs with `KillMode=control-group` and records a terminal state only after the unit’s cgroup disappears. Import therefore waits for mq2’s terminal state. [main.rs:946](/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/main.rs:946), [main.rs:1024](/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/main.rs:1024), [main.rs:1122](/home/tiki/Code/notes-search/scripts/machine-queue-v2/src/main.rs:1122)

Wrangler 4.167.0 uses `bunx wrangler deployments list --json` and `bunx wrangler rollback <version-id> --message <reason>`. The runner checks the live deployment ID immediately before rollback. Wrangler offers no atomic guard against an external deploy in that interval. Production deploy and rollback commands stayed unrun. [Deployments list](https://developers.cloudflare.com/workers/wrangler/commands/workers/#deployments-list), [rollback](https://developers.cloudflare.com/workers/wrangler/commands/workers/#rollback)

`bun test ops/tiki` passed 103 tests and `bun test` passed 988. Both TypeScript checks and `bun run bench:sources` passed.