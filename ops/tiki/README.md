# Tiki repair runner

`ops/tiki/repair run` reads public coverage, records handoffs, and probes eligible publishers with the project's User-Agent. It runs the Worker normalizer through `bun scripts/run-source.ts <id>` in a read-only export of the base commit. The sandbox keeps network access and gives the probe a fresh HOME and read-only dependencies. When the local run succeeds, the runner waits for a later publisher slot. Use `repair run --dry-run --source ia-cedar-ema` to see this triage and any prospective build. Dry runs write local evidence and handoff state.

New daily candidates can start from the first configured publication hour until local midnight in the publisher's time zone. A due handoff outside that window waits until the next opening. Saved candidates can resume review, gating, or landing at any hour.

## Queue and landing

The parent shell holds a nonblocking `flock` and closes its descriptor in child processes. Scheduled runs skip a pass that already holds the lock. Each pass checks coverage, verifies accepted handoffs and watches for deployment regressions before adopting a saved mq2 job. The runner keeps the job's exports and scratch files until it reaches a terminal state. After an interruption, the runner checks the receipt before cleaning up recorded worktrees and branches or reconciling a landing.

Each pass has an 85-minute deadline and probes at most six handoffs. The systemd unit times out at 95 minutes. The runner takes full sources first, then the oldest failures, with the least recently probed first when failure times match. A new builder requires 82 minutes for the builder, reviewer, 40-minute gate and a two-minute margin. A deploy starts with at least 70 minutes for its gate and deployment. Each deploy gate command has a ten-minute timeout. A time deferral after a build leaves the patch in that pass's directory so a later pass can resume at review or the executed gate without another build.

The builder, reviewer and gate runtime limits start at mq2 dispatch. If dispatch time is missing, the runner records when it first sees the job starting or running. The builder launcher also sends a termination signal after 32 minutes, with a ten-second grace before killing the process. Repair and gate jobs can wait in the queue for three minutes of polling per pass. Active jobs keep their receipts. The runner cancels a job still queued after 24 hours and reports it in the local report and next published digest. Jobs paused by an operator stay paused and appear in the digest and `repair status` when the job is at least 24 hours old. The runner polls every ten seconds and allows up to 30 seconds for cancellation to finish. The production deploy command itself remains bounded by the pass deadline.

### Builder and test isolation

A plain `mq2 agent codex --edit` uses Codex workspace-write permissions. Its shell can read files outside the worktree under the host user's permissions, including local project credentials and the Wrangler session. mq2 enables shell network access when it grants Git access for commits. See the [mq2 README](https://github.com/ThatGuySam/notes-search/blob/main/scripts/machine-queue-v2/README.md) and [Codex permissions](https://learn.chatgpt.com/docs/permissions).

The runner exports the base with `git archive` into a disposable directory outside Git. mq2 starts in its runner-owned parent directory, so its Git discovery never enters the export, including when a job resumes. The restricted launcher sets the Codex working directory to the export and uses mq2's `--skip-git-repo-check`. The runner puts `builder-bin/` first on the submission PATH and requires its `builder.log.started` marker. The launcher blocks the export's `.git` path and command network access. It limits reads to the export, saved probe and handoff data, dependencies, and the tools and scratch space needed for checks. It disables hosted search, browser tools, apps and user-configured MCP servers. Codex still contacts its model service. The builder leaves its edits as files.

The runner waits for mq2 to drain the builder's cgroup, then reads the export through open directory and file descriptors without following symlinks. It compares file hashes and executable bits with the original export. It imports only changed allowlisted regular files and applies allowlisted deletions in a runner-owned worktree. Instruction files and directories, file-type changes, and unreadable entries send the handoff to `needs-sam`. The runner checks the export's apparent size at each poll and cancels the builder if it exceeds 200 MiB. It checks the size again before import. The runner-provisioned dependency link is checked and excluded from import. Review and gate jobs get separate disposable copies of the staged tree. The read-only reviewer gets the handoff, full diff, saved HTTP response and capture metadata, static gate result, and old versions of changed files under `.repair-review/` in its copy. The review copy of a response is capped at 128 KiB including a truncation marker. Its metadata keeps the full response's SHA-256 and byte count. Landing uses the runner-owned worktree. The runner stores the verdict and the final message from the mq2 output file with the pass. Acceptance requires one JSON verdict object, either bare or in one code fence. Extra text rejects the candidate, and the runner records the original reply.

Direct runner Git commands disable hooks and filesystem monitoring. The runner hashes `hooks/` and `info/` and compares execution-related settings in `config`, `config.worktree` and each linked worktree's `config*` files. Landing verifies the remote separately. A change to the snapshot sends the handoff to `needs-sam` and records a hold in `$STATE/git-metadata-hold.json`. Coverage monitoring and local status reports continue during the hold.

To inspect the hold, open `git-metadata-hold.json` for the common Git directory and snapshot hash. Once the builder job has stopped, inspect the metadata against its expected values. Restoring a version 3 snapshot clears the hold on the next run. Status marks older holds stale and prints the command to remove the file after you verify or repair the metadata. A queued builder with an older snapshot must retry before its output can be reviewed.

The static gate allows data extensions under `fixtures/` and escalates edits to freshness expressions or their referenced constants. After review, the executed gate compares registered `staleMs` limits and rejects increases or missing limits. It runs the regression test on the original adapter, the project suite (`bun test --path-ignore-patterns='ops/tiki/**'`), TypeScript, the source benchmark and the live check. The deploy gate uses the same project suite. The runner parses the before and after registry files as text. A new literal `mode: "manual"` entry for the affected source, with a reason and `cadence: null`, skips that source's live and freshness checks.

Gate subprocesses run with `env -i`, a temporary home and a read-only Bubblewrap mount of the dependency tree. The trusted gate writes its outcome outside all writable mounts. The gate shares the host network namespace, so sandboxed code can reach abstract Unix sockets on the host. The freshness snapshot and live `ok` still come from candidate code executed after review.

The runner checks for a queued job before retrying an mq2 submission error. Structured agent errors and launcher stderr from runs that never entered a model turn can establish a seat limit. The builder and reviewer share three seat-limit retries per handoff without charging a failed attempt. Further seat limits count toward the usual backoff and escalation. The runner charges a builder attempt to its dispatch date after the job runs. When the launcher itself fails, the runner records a launcher hold without charging an attempt. That hold pauses new builders while coverage, review, gates and landing for saved candidates can proceed. The first two stderr lines appear in local status. Published reports include the hold reason.

After six consecutive repair passes with an mq2 submission error, the runner publishes a `queue` hold. Submissions continue retrying during the hold. The first successful submission clears it. A clean repair pass also clears it after 24 hours without a submission.

The executed gate and deploy gate rerun the full filtered project suite once after a failed run. When the executed gate's retry reports failures outside the repair's changed paths and source directories, it runs the full filtered suite against the unmodified base. If the same files fail there, the runner refunds the build attempt, preserves the reviewed patch, and records a `gate` hold. Coverage monitoring continues. A passing `ops/tiki/repair selftest --seat gate` clears the hold so the candidate can resume. Each saved candidate gets one hold, even if the base advances. If its gate fails again, the runner charges the attempt and drops the saved candidate. `ops/tiki/repair retry ID` also drops that handoff's saved candidate and clears its gate hold.

Run `ops/tiki/repair selftest` on Tiki to check the builder, reviewer, and executed gate through mq2. Use `--seat builder|reviewer|gate` to select one. The builder must write a token inside its export and be denied a network request and a read of the main checkout's `package.json`. The read-only reviewer must reject and quote a token from a diff inside its export. The gate appends a comment to the fetcher log in an export of the current base, then runs the project tests, TypeScript and source benchmark. It requires a trusted pass result. The command prints PASS or FAIL for each check and clears a launcher hold after both model seats pass in the same run.

Run `ops/tiki/repair selftest --seat triage` to make a live NWS request through the same sandbox used during a repair pass.

Failed repair attempts use six- and 24-hour retry delays, with the third failure escalating. An open handoff can reset its attempt budget once when its error fingerprint changes. A new handoff starts with a fresh budget after the previous one closes. The next builder prompt labels the previous attempt's reviewer reasons and gate summary as untrusted data. Each entry is limited to 512 characters and the feedback block is capped at 4 KiB. The runner takes executed-gate failure summaries from the trusted gate's result directory. To add guidance for the builder, write `$STATE/notes/<id>.md` using the source ID or promotion tag. The prompt includes up to the first 8 KiB of that file.

After fixing an infrastructure problem, run `ops/tiki/repair retry <id>` to clear a handoff's attempt history and seat-limit retry count. The runner refuses the reset while that handoff has an active mq2 job or a candidate with an unconfirmed landing.

### Reviewed landing

The runner fetches `refs/remotes/origin/v2-cloudflare` and stages the checked patch in a detached worktree. It verifies the local commit's tree and parent before pushing and checks the candidate's files on the remote tip afterward. Changes to those files that differ from the reviewed tree record the remote SHA and send the handoff to `needs-sam`. If the base moved before landing and every candidate path and the reviewed diff are unchanged, the runner keeps the review and runs the executed gate on the new base. A retry at the same base reuses the gate result. Recovery can find the reviewed commit after unrelated commits land on top. If the landing ends up on a different parent from the executed gate's base, the handoff records `deployGateRequired`. Every deploy, including automatic deploys and a manually approved override, must pass the deploy gate on the current remote tip.

For the first repair, approve the precise tree by placing its full hash on one line in `$STATE/approve/<id>`. The handoff note has the patch path and tree hash. A successful first landing writes `$STATE/first-approved`. Repeated lesson tags across three sources in 30 days open a promotion handoff. Shared helper candidates go through the same gate and a base-to-candidate p95 comparison. Worker infrastructure changes go to Sam with a brief.

### Learned patterns

`patterns.ts` groups repaired and self-recovered handoffs (including their history) from the last 90 days by failure class and stack. The stack is the set of shared helpers under `src/worker/sources/lib/` imported by the git-derived adapter files, or `custom`. Only trusted fields are used: the failure enum, validated source IDs, hex commits, adapter paths, statuses and timestamps. Error text, probes, notes and reviewer reasons never enter a hint. The builder prompt gets up to three matching patterns with counts, earlier fix commits and related files. The digest lists up to three `pattern:` lines for groups that repeat across two or more sources.

## Configuration and state

The runner reads shell assignments from `~/.config/itabb-repair/config`.

```sh
AUTO_DEPLOY=0
MAX_BUILDS_PER_PASS=2
MAX_BUILDS_PER_DAY=6
MQ2_PRIORITY=100
DIGEST_HOUR=7
```

The runner submits mq2 jobs at priority 100 by default, matching jobs submitted from inside mq2. The queue still applies its capacity checks.

State defaults to `~/.local/state/itabb-repair` and can be isolated with `ITABB_REPAIR_STATE`. `repair status` exits successfully and prints holds first, followed by handoffs, the last pass, the deploy backlog, today's build budget, active mq2 job ages, the timer and the lock. It shows time since submission for queued jobs and time since dispatch for running jobs. Cleanup restores owner permissions before removing a writable checkout or export and skips symlink targets. A failed removal appears as `worktree: stuck <path>` in status and the digest, and the next pass retries it. Pass folders hold per-source probe bodies, prompts, receipts, gate logs and a digest when there is something to report. The runner keeps the last 48 coverage snapshots.

After the digest hour in America/Chicago, a pass with actionable changes writes `digest/YYYY-MM-DD.md` and publishes changed identifiers, failure classes, states and counts to `docs/repair-status.md` through `mq2 commit`, at most once that day. A pass records its start before doing work. If it exits before clearing that marker, the next pass can publish an interruption even if the daily digest already ran. Coverage outages appear as “coverage unreachable” in each local digest and follow the daily publication cap. An unreadable handoff appears in the digest and pauses repairs for that source. Agent output stays in the local handoff and logs. The optional notification hook at `~/.config/itabb-repair/notify` receives the local digest path.

Each hold appears in the digest with its kind and start date. Hold changes can publish immediately and leave the regular daily digest due. Local paths stay in the local report and `repair status`. An active deploy job appears in the queue status. If it finishes without a confirmed deployment, its receipt remains visible as a hold for reconciliation. During a Git metadata hold, publication uses a fresh checkout from the literal origin URL. `repair run` exits non-zero with an active hold after monitoring and digest publication, so the systemd service shows a failure.

`repair deploy` verifies the remote `v2-cloudflare` tip in a sandboxed gate and runs `bun run deploy` from a fresh worktree at that commit. A recorded landing mismatch in the tip's history blocks deployment unless it was already present at the last successful deploy. After reviewing the current tip, an operator can run `repair deploy --force-reviewed <full-tip-commit>` to override that mismatch. Scheduled deploys have no override. Deploy errors appear in the pass digest. Accepted changes become repaired after coverage reports a successful post-deploy check.

Before each deploy the runner records the single active Worker version and fetches a fresh coverage baseline. It checks the finished deploy's version receipt against the deployment history. A missing or inconsistent receipt leaves a deploy hold for reconciliation.

A regression within two hours records a deploy hold and escalates to `needs-sam`. A source must be healthy in the fresh baseline and start failing after deploy. A failure from the hourly run in flight at deploy completion needs a second failed attempt in a later run. With `AUTO_DEPLOY=1` and a matching live deployment ID, the runner uses a fresh checkout to run `bunx wrangler rollback <previous-version-id> --message <reason> --yes` once. `AUTO_DEPLOY=0` reports the regression and leaves the rollback to the operator.

Two Wrangler assumptions are covered by the runner:

- The installed `deployments list --json` emits oldest first. The runner sorts by `created_on` and requires a single active version at 100% traffic.
- The service runs without a terminal. The runner passes `--yes` to accept the default rollback confirmation and `--message` to supply the reason. Wrangler 4.167.0's local `rollback --help` documents `--yes`. [Wrangler rollback documentation](https://developers.cloudflare.com/workers/wrangler/commands/workers/#rollback)

After Wrangler confirms the restored version, the digest reports which sources recovered, still fail, or could not be checked. Coverage verification waits at most three hours for scheduled checks. If a deploy breaks the coverage endpoint itself, the digest shows “coverage unreachable” and automatic rollback cannot run. Resolve the recorded regression or reconcile an interrupted deploy before clearing its marker in `$STATE/deploy/`.

`repair attach` links and enables the user units from `~/Code/isthereaburnban`. The timer runs at minute 40 each hour and catches missed runs after downtime. `repair detach` disables it.

During the two-hour deploy watch, the first Pacific midnight poll of a daily positive-only source can repeat yesterday's exact “no current dated decisions” error. Exclude it from the count threshold only with the same source and URLs, a matching previous-day poll and an intervening success before deploy. Missing history, changed errors and subsequent attempts count normally within the watch. Code failures still trigger immediately. This changes rollback attribution only. Coverage, expiry and repair triage still see every failed poll.

### December 20 triage recovery

The Bexar County and Salt Lake City handoffs still reported missing dependencies
after node_modules was restored. All six daily builds had already been used.
A due infrastructure hold can now use a normal probe slot even when builds are
exhausted. A working sandbox clears only the infrastructure hold. The underlying
source still needs its own successful coverage check. No extra build is allowed.
Pass tests q15985 passed 63/63. Check both handoffs after the next scheduled
pass. Do not clear them manually or infer a public burn status from a probe.
