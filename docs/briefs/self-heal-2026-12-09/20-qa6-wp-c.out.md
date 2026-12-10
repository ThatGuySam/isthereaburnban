VERDICT: ACCEPT

I reviewed commit `28e3a2b` by reading the code only and ran nothing. The test, full-suite and typecheck results are the orchestrator's, and their rerun is still pending. Prior rounds' verdicts were not carried over.

**Round 5 finding (rollback on a stale baseline): fixed and tested**
- **Fresh baseline:** `deploy()` now fetches coverage right before submitting the deploy job, after the gate (`runtime.ts:1059-1060`). The pass-start `sources` argument is gone. It records `baselineAt`, and a receipt without it never rolls back automatically (`runtime.ts:979`).
- **Freshness rule:** `deploymentRegression` (`pass.ts:310`) counts a source only if all of these hold:
  - it is not manual and was healthy in the baseline;
  - `failedSince ?? lastAttemptedAt` is after `deployment.at`;
  - its first failure or its latest attempt falls in a later hourly run than the run in flight when the deploy finished.
  - Both the code-failure rule and the more-than-five rule use this filter. That closes scenario A and scenario B.
- **The fallback is safe:** for every failing source, the Worker sends `failedSince = head.failedSince ?? head.checked` (`publication.ts:155`). It carries over unbroken across failure-class changes (`state.ts:155`), so the `lastAttemptedAt` fallback doesn't reopen scenario A.
- **Hourly-run margin:** `CRON_OFFSET` matches the `7 * * * *` cron (`wrangler.jsonc:21`).
  - A failure in the run that is in flight when the deploy finishes needs a failed attempt in a later run.
  - The source queue runs one message at a time (`max_concurrency: 1`, batch size 1), so at most one old-code invocation can finish after the swap.
  - Worst case for detection: a deploy at :07:30 is detected at the next-but-one pass at :40, 1h33m later, inside the 2-hour window.
- **Tests:** runtime tests at lines 713 (scenario A, failure during the deploy gate), 741 (scenario B, six failures before deploy) and 759 (in-flight run, then a later attempt, then exactly one rollback). The pass test now sets `failedSince`.
- **Other rollback hardening checks out:**
  - The rollback state is a stepwise marker: `started`, then `coverage`, then `verified` or `inconclusive`.
  - A rolled-back receipt no longer counts as deployed, so it cannot exempt a landing mismatch (test at line 809).
  - A crash mid-rollback leaves `status: started`, and `regression()` then returns early with the hold kept.
  - Wrangler history is sorted by `created_on` and fails closed on missing or tied timestamps.
  - `--yes` is passed to `wrangler rollback`.
  - Verification gives up after 3 hours and still keeps the hold.

**New code: no blocking defects found**
- **Atomic writes:** `write()` uses a random-named temp file opened with `wx`, renames it, and deletes it on failure. Stray `.new` files never match `*.json`.
- **Stricter handoff validation:** handoffs are matched to their file name and checked against the schema. Every field it checks is always written. An invalid handoff pauses its source and shows up in the digest, so the source's attempt budget is no longer reset.
- **Agent-instruction check:** it now looks only at changed files and new directories. New or edited instruction files are still rejected, and deletions still go through the allowlist.
- **Outage digests:** an outage clears the start marker. The interruption override doesn't apply while coverage is failing, so publication stays at once a day. The local status still records every outage.

**Criteria 2–7:** nothing that would change my earlier conclusions has changed.
- `AUTO_DEPLOY` still defaults to 0, and deploy is still reachable only by hand or that switch.
- The gate, landing and import paths are unchanged apart from the instruction check above.
- `ops/tiki/repair` is unchanged.
- The rollback still fits within the 80-minute systemd limit.

**Non-blocking notes**
1. **Clock-skew margin (improvement):** `deployment.at` comes from the desktop clock, but the source timestamps come from Cloudflare. If the desktop clock runs slow by more than the delay between the version swap and the receipt being saved, an old-code attempt can count as fresh. Using the new deployment's `created_on` from Wrangler as `at` would remove this.
2. **Expected by the spec:** a publisher change, or a shared-vendor outage hitting six or more sources, on the first run after a deploy will roll back a good deploy. The spec's signal can't tell these apart. The result is no more permissive: the previous version also reports unknown, and the hold stops further deploys. Mention it in the README.
3. **Redeploy after clearing the hold:** the regressing commit stays on `v2-cloudflare`. Once Sam deletes `regression.json`, the next pass that has an accepted handoff redeploys the tip. The README says "resolve before clearing"; spell out that this means revert.
4. **After a rollback, older mismatches block every scheduled deploy:** recorded mismatches that were deployed before the rollback now block scheduled deploys until `--force-reviewed` is used. This fails closed and appears in the digest. Using the last deploy that was not rolled back would avoid the friction.
5. **Corrupt handoff that recorded a mismatch (needs corruption first):** an unreadable handoff's `remoteCommit` drops out of `knownMismatches`. If the matching `pending/` file is gone too, the deploy-gate exemption check no longer sees that mismatch. The new atomic writes make this unlikely.
6. **Before turning on `AUTO_DEPLOY=1`:** check one real `wrangler deployments list --json` output for `created_on`, and run `wrangler rollback --help` with the deployed Wrangler version to confirm `--yes`. If either is wrong, the runner fails closed with a hold, not unsafe.
7. **Status display:** after a rollback, `repair status` lists every accepted commit under "Awaiting deploy". It's display-only and misleading.
