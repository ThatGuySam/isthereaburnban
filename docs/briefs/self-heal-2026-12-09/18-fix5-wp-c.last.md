Pushed `a5cdf0f`, `3e89183`, and `28e3a2b` to `feat/repair-runner`.

- **Scenario A** — `a failure that starts during the deploy gate does not trigger rollback`. The runner fetches fresh coverage immediately before submitting deploy.
- **Scenario B** — `six failures that predate deploy completion do not trigger rollback`.
- **Hourly margin** — `a failure in the deploy's hourly run needs a later failed attempt to trigger rollback`. Runs are inferred from the `:07` UTC cron boundary.
- **True regression** — `a fresh post-deploy code regression rolls back once and verifies coverage`.
- **Deployment receipt** — `a rolled-back commit cannot exempt a landing mismatch`.
- **Builder instructions** — `unchanged tracked instructions pass import and edited instructions are rejected`.
- **Atomic state** — `an interrupted state rename preserves the handoff and removes the temporary file`.
- **Attempt budget** — `corrupt closed handoffs preserve the source budget and appear in the digest`.
- **Coverage outage** — `a coverage outage publishes at most one digest per day`. The README documents why “coverage unreachable” prevents automatic rollback.
- **Rollback follow-up** — `rollback verification skips a source scheduled beyond three hours` and `rollback verification reports recovered, failing, and unconfirmed sources`.
- **Wrangler** — `Wrangler sorts deployment history and rolls back with --yes`. History is sorted by `created_on`. Installed Wrangler 4.167.0’s `rollback --help` lists `-y, --yes`; Cloudflare also documents `--message` for skipping the standard prompts. [Wrangler rollback docs](https://developers.cloudflare.com/workers/wrangler/commands/workers/#rollback)

`bun test ops/tiki` passed 114 tests. `bun test` passed 999. Both TypeScript checks passed. The source benchmark completed with CPU-budget review notices. Wrangler verification used offline fixtures as requested.