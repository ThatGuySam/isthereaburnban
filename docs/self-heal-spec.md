# Self-healing and the local repair agent

## Context and inputs

95 automated sources were failing at 2026-12-10 02:09 UTC. Today only the 14 `full` sources can send an alert, and each late one sends its own email. The other 1,164 never alert. Sam asked for two things: a Worker that recovers from the failures code can handle, and a local agent on Tiki that repairs the adapters when code can't.

**Not read:** `/home/tiki/Code/ecosystem/updater/**`. The file tools refused paths outside this repo. The runner's command shapes (`mq2 commit`, the notifier, the lock) come from the brief, not from that source. Builder C must copy the exact `mq2` flags and the notifier call from `ecosystem/updater/tiki/repair` and record them in `ops/tiki/README.md`.

**Facts the design relies on**
- Source health is a JSON column in `source_refresh.health` (`src/worker/sources/state.ts:13-28`). New health fields need no migration.
- The public coverage API (`src/worker/api.ts:23`) already gives each source's `ok`, `error`, `failedSince`, `lastAttemptedAt`, `lastSuccessfulAt` and `cadence`. It lacks only a failure class.
- `fetchSource` already retries once within 5 s (`lib/http.ts:182-187`). Workers follow redirects across hosts by default. Navajo's "blocked" is really a move to a `wordpress.com` login, and Waycross's 500 is a redirect to `Error.aspx`.
- The monitor already deletes issues that have cleared (`monitor.ts:90`), so issues auto-resolve. It sends one notice per issue (`monitor.ts:99-108`).

## Layer 1: what the Worker heals without a model

All failure classes come from one function, `classifyFailure(reason, source)`, in the new file `src/worker/sources/failure.ts`. It returns one of:

`transport | blocked | moved | gone | stale-http | too-large | rule-changed | roster | code | parse`

### R1. Record the failure class
- **Trigger:** any `pollSource` failure.
- **Action:** write `health.failure` on the source head, copy it to `SourceHealth.failure` in `applySourceChecks`, and add it to the `materialRevisions` tuple so a class change republishes.
- **How each class is decided:**
  - `BlockedError` or `HttpError` whose URL host differs from `sourceUrl`'s registrable domain → `moved`
  - `BlockedError` otherwise → `blocked`
  - `RuleChangedError`, or "reviewed … rule changed" → `rule-changed`
  - `HttpError` 404 or 410 → `gone`
  - `isSourceUnavailable` without a block → `transport`
  - "stale or undated HTTP response" → `stale-http`
  - "exceeded N bytes" → `too-large`
  - "missing N counties" or "unexpected or duplicate county" → `roster`
  - a `TypeError` naming an API misuse (for example "Invalid redirect value", "is not a function") → `code`
  - anything else → `parse`
- **Safety:** it only adds a label. Status logic is untouched.
- **Code:** `failure.ts`, `state.ts`, and `SourceHealth` in `src/shared/types.ts`.
- **Tests:** `failure.test.ts` has a table of every distinct error string in `docs/audits/failing-sources-2026-12-10T0209Z.json` mapped to its expected class. `state.test.ts` checks the class is stored and cleared on success.

### R2. Retry a timeout or 5xx once later in the same slot
- **Trigger:** class `transport`, and the message is not already a retry.
- **Action:** `pollSource(..., { deferTransient: true })` returns `"deferred"` without writing the head. The consumer then sends `{ kind: "source", id, slot, retry: 1 }` with `delaySeconds: 240`. On the second failure the head is written as usual.
- **Group messages:** a group re-enqueues only the failed id, as a single message.
- **Merge timing:** the merge already waits up to 15 minutes for heads still behind the slot. A retry that lands later is picked up next hour, which is the existing behaviour for late polls.
- **Safety:** the source fetches again and goes through the same validation. Blocked sources are never retried.
- **Code:** `state.ts`, `queue.ts` (`SourceMessage` gets `retry?: 1`).
- **Tests:** in `queue.test.ts`, a timeout followed by success publishes with no failure. Two timeouts write one failure. A blocked response is not retried. A group retries only the failed member.
- **Budget:** about 20 extra queue operations a day. Timeouts cost wall time, not CPU.

### R3. Tell "queue never ran" apart from "publisher failed"
- **Trigger:** the existing two-missed-checks condition.
- **Action:**
  - If `head.slot < overdue[1]`, the job never ran. All such sources join one issue, `stalled`: "Queue did not run N source jobs (oldest slot …); check dead letters."
  - Otherwise the issue is `overdue/<id>`, with the detail "`<id>` failed two scheduled checks: `<failure>`: `<error>`".
- **Safety:** wording and grouping only.
- **Code:** `monitor.ts`.
- **Tests:** `monitor.test.ts` covers a head older than both overdue slots and a recent head that failed.

### R4. Moved pages
- **Same-host redirects:** already followed by `fetch`. No change.
- **Cross-host:** classify only (R1 → `moved`), and the handoff opens after 2 failed slots.
- **Rejected:** automatically adopting the new host. A login, parking or aggregator page on another host is not official evidence. Only the agent, with a reviewer, may change `sourceUrl`.

### R5. Freshness checks on hosts without good cache headers
- **Trigger:** the `maxResponseAgeMs` check fails inside `fetchSource`.
- **Action:** retry once at once with `cache-control: no-cache` and `pragma: no-cache`, asking the cache to revalidate. If the response is still stale, throw as today, and the class is `stale-http`.
- **Safety:** this only asks for a fresher copy and identifies honestly.
- **Rejected:** dropping or loosening the check automatically. A cached old "no ban" page could then publish. Replacing the header check with a date read from the page is an adapter repair for the agent.
- **Code:** `lib/http.ts`.
- **Tests:** in `lib/helpers.test.ts`, a stale response followed by a fresh one succeeds and the second request carries `no-cache`. Two stale responses throw.

### R6. Pinned-hash "reviewed rule changed" sources
- **Action:** classify as `rule-changed`. The existing suspension of the statutory fallback stays. The handoff opens on the first failed slot.
- **Rejected:** automatically re-pinning the hash.
- **Agent path:** see the handoff contract. The agent may re-pin only when the reviewer confirms that nothing in the rule region that sets the status changed.

### R7. Reproducible blocks
- **Trigger:** `head.blocked`, `failedSince` older than 72 h, and at least 3 failures.
- **Action:** `isDue` polls the source at most once per 24 h after `head.checked`.
- **Alerts:** class `blocked` never pages in real time. It reaches the agent, whose job is to make the source manual with a reason, or move it to another official endpoint.
- **Safety:** polling less cannot grant permission. The source is already failing and goes unknown when its evidence goes stale.
- **Code:** `schedule.ts` (`isDue` gets the head), `queue.ts` `enqueueSources`.
- **Tests:** `schedule.test.ts` checks backoff starts at 72 h and ends on the first success.

### R8. Off-season or empty pages
- **Rejected for Layer 1.** Code cannot tell "season closed" from "page broken" without reading the page.
- **Agent fix:** a positive-only parser may return `[]` only when it matches an explicit publisher off-season or "no current restrictions" phrase captured in a fixture. It must never return `none`. The empty result publishes no claim; the county stays unknown.

### Rules rejected because they could publish a wrong permissive status
- Extending `staleMs` during an outage.
- Accepting undated responses.
- Re-pinning a hash automatically.
- Mapping an empty page to `none`.
- Following a cross-host move to adopt it.
- Retrying a block with another User-Agent.
- Turning on a statutory fallback for a source not marked `recurring`.

## Handoff feed and contract

**Feed:** the runner derives handoffs from the public `/api/v1/coverage`. The only Worker change it needs is R1's `failure` field. There is no new endpoint, and no token reaches Tiki's agents.

**Dedupe:**
- `fingerprint` = the first 12 hex characters of `sha256(failure + "|" + normalized error)`. Normalizing lowercases the text, strips URL query strings and replaces digit runs with `#`.
- `key` = `sourceId:fingerprint`.
- Each source has at most one open handoff. If the fingerprint changes while it is open, the old one goes into `history` and the attempt counter resets once.
- If a source closed as `repaired` fails again with the same fingerprint within 14 days, it goes to `needs-sam`, because the fix did not hold.

**When a handoff opens.** Failed slots are counted from `failedSince` and the cadence.

| Class | Opens after |
| --- | --- |
| `rule-changed`, `code` | 1 failed slot |
| `moved`, `gone`, `roster`, `too-large` | 2 failed slots |
| `parse` | hourly: 3 slots and 3 h; daily: 2 slots |
| `transport`, `stale-http` | 24 h of continuous failure |
| `blocked` | 72 h (R7) |

**Attempts:** at most 3 builder attempts, spaced 6 h, 24 h and 72 h after the last failure. Before each attempt the runner checks coverage again; if the source is `ok`, the handoff closes as `recovered`.

**States:** `open → building → reviewing → accepted → repaired`. A handoff can also end as `recovered`, `manual` or `needs-sam`.
- `accepted`: landed on `v2-cloudflare`, waiting for deploy and live verification.
- `repaired`: verified `ok` on the live API.
- `manual`: the registry entry is now `mode: "manual"` with an `error` reason.
- `needs-sam`: attempts are used up, the reviewer rejected a content change, the fix failed live twice, or the fix needs a file outside the allowlist.

**One handoff** (`~/.local/state/itabb-repair/handoffs/<sourceId>.json`):

```json
{
  "schema": 1,
  "key": "ia-cedar-ema:3f9a1c2b7d10",
  "sourceId": "ia-cedar-ema",
  "state": "IA",
  "mode": "full",
  "cadence": { "kind": "hourly" },
  "sourceUrl": "https://cedarcounty.iowa.gov/emergency_management/",
  "officialUrl": "https://cedarcounty.iowa.gov/emergency_management/",
  "adapterFiles": ["src/worker/sources/ia/county-status.ts"],
  "failure": "roster",
  "error": "ia-cedar-ema: full source missing 98 counties",
  "fingerprint": "3f9a1c2b7d10",
  "failedSince": "2026-11-25T05:07:40.000Z",
  "lastAttemptedAt": "2026-12-10T02:08:09.808Z",
  "lastSuccessfulAt": "2026-11-25T04:07:40.932Z",
  "openedAt": "2026-12-10T02:40:00.000Z",
  "status": "open",
  "attempts": [
    { "n": 1, "at": "…", "builder": "passes/…/builder.log", "gate": "fail: bun test", "review": null }
  ],
  "nextAttemptAt": "2026-12-10T08:40:00.000Z",
  "probe": {
    "at": "…", "httpStatus": 200, "finalUrl": "…", "bytes": 48211,
    "sha256": "…", "body": "passes/…/probe.body"
  },
  "localRun": { "ok": false, "error": "ia-cedar-ema: full source missing 98 counties" },
  "history": []
}
```

The runner fills `adapterFiles` with `grep -rlF '"<id>"' src/worker/sources`.

## Runner on Tiki

**Files in this repo**
- `ops/tiki/repair`: bash entry point with `run | attach | detach | status | deploy`.
- `ops/tiki/itabb-repair.service`: `Type=oneshot`, `ExecStart=%h/Code/isthereaburnban/ops/tiki/repair run`, `TimeoutStartSec=80min`, `OnFailure=` to the notifier.
- `ops/tiki/itabb-repair.timer`: `OnCalendar=*:40`, `Persistent=true`. It runs after the :07 cron and the :22 monitor.
- `ops/tiki/pass.ts`: one pass, in Bun with no dependencies, plus `pass.test.ts`.
- `ops/tiki/gate.ts`: the checks with no model.
- `ops/tiki/prompts/builder.md` and `ops/tiki/prompts/reviewer.md`.
- `ops/tiki/README.md`.
- `scripts/run-source.ts <id>`: runs one registered source's `fetch` and `normalize` locally against the live publisher and prints `{ ok, rows | error, failure }`.

**Config:** `~/.config/itabb-repair/config` holds `AUTO_DEPLOY=0`, `MAX_BUILDS_PER_PASS=2`, `MAX_BUILDS_PER_DAY=6` and `DIGEST_HOUR=7`. The notifier credential lives in `~/.config/itabb-repair/env` (mode 600) and is read only by the runner.

**State layout** under `~/.local/state/itabb-repair/`:
- `lock`
- `coverage/<ts>.json` (keeps 48)
- `handoffs/*.json` and `closed/*.json`
- `passes/<ts>/`: `triage.json`, `probe.body`, `builder.log`, `review.json`, `gate.log`
- `lessons.jsonl`
- `deploy/last.json`
- `digest/<date>.md` and `digest/last-sent`

**Commands**
- `repair run`: `flock -n "$STATE/lock" bun ops/tiki/pass.ts`. If a pass already holds the lock, it exits 0.
- `repair attach` / `repair detach`: `systemctl --user enable --now` or `disable --now itabb-repair.timer`.
- `repair status`: timer state, lock holder, handoffs by status, last pass, accepted commits not yet deployed, days left in the budget.
- `repair deploy`: `bun test && bunx tsc --noEmit && bun run deploy` from the `v2-cloudflare` tip, then writes `deploy/last.json` with the commit and time. Sam runs it by hand; the runner runs it only when `AUTO_DEPLOY=1`.

**One pass**
1. `curl -fsS https://isthereaburnban.com/api/v1/coverage`, save it, then open, update and close handoffs as above.
2. **Triage, no model.** For each due handoff:
   - Run one probe: `curl -sS -L --max-time 30 -A "$UA"` with `$UA` read from `lib/http.ts`, at most one request per host per 2 s.
   - Run `bun scripts/run-source.ts <id>`.
   - Local run is `ok` → wait one more slot (likely `recovered`).
   - `transport` reproduces and the 24 h threshold isn't met → back off.
   - Anything else → builder.
3. **Builder seat.** Take at most `MAX_BUILDS_PER_PASS` handoffs, oldest `needs-sam` risk first, then full sources, then age.
   - Create a worktree: `git worktree add ~/Code/.itabb-repair/<id>-<n> -b repair/<id>-<n> v2-cloudflare`. It has no `.dev.vars` because that file is git-ignored.
   - Run the builder: `env -i HOME="$HOME" PATH="$PATH" TMPDIR="$TMPDIR" timeout 30m claude -p --model claude-opus-5-5 --permission-mode acceptEdits --allowedTools "Read,Edit,Write,Glob,Grep,Bash(bun test:*),Bash(bunx tsc:*),Bash(bun run bench:sources),Bash(bun scripts/run-source.ts:*),Bash(curl -sS -A *),Bash(git diff:*),Bash(git add:*),Bash(git commit:*)" < prompt`, from inside the worktree.
4. **Gate, no model.** All of these must pass:
   - Every path in `git diff --name-only v2-cloudflare...` is under `src/worker/sources/**` (adapters, fixtures and tests), `src/data/states.json` or `docs/fetchers-log.md`.
   - The diff does not change `USER_AGENT`, add a `user-agent` header, or delete test files.
   - In each file, the diff does not remove more lines matching `throw new|rejects\.toThrow|maxResponseAgeMs|expectedFips|reportingFips` than it adds.
   - It does not raise any `staleMs`.
   - It adds a dated fixture and a test.
   - The new test fails on the base: copy the changed test and fixtures into a base worktree and run `bun test <file>`; it must fail.
   - `bun test`, `bunx tsc --noEmit` and `bun run bench:sources` pass.
   - `bun scripts/run-source.ts <id>` returns `ok` against the live page. A `manual` demotion skips this check.
5. **Reviewer seat.** A fresh session in the same worktree, with no builder transcript, runs `timeout 10m claude -p --model claude-opus-5-5 --allowedTools "Read,Glob,Grep,Bash(git diff:*),Bash(git show:*)"`. Its input is the handoff, the diff, the probe body and the safety rules. It returns `{"verdict":"accept"|"reject","reasons":[…]}`.
   - For a `rule-changed` re-pin, it rejects any diff in dates, hours, the permit requirement, the issuing authority or the scope wording; the handoff then goes to `needs-sam`.
   - Reject → the next attempt, or `needs-sam` after the third.
6. **Land.** `mq2 commit` with message `fix(sources): <id>: <one line>` lands fast-forward on `v2-cloudflare`, re-running the gate if the base moved, then pushes. Status becomes `accepted`. Remove the worktree.
7. **Deploy switch.** If `AUTO_DEPLOY=1` and accepted commits are newer than `deploy/last.json`, run `repair deploy` at most once per pass. Agents cannot touch migrations, so a repair never needs a remote D1 migration.
8. **Post-deploy check.** An `accepted` handoff becomes `repaired` when coverage shows the source `ok` with `lastAttemptedAt` after both the deploy time and the accept time.
   - Still failing after 2 attempts since the deploy → reopen with the next attempt and the note "fix failed live". The second time → `needs-sam`. A failed repair only leaves that source unknown, which is safe, so there is no rollback for this case.
   - Within 2 slots of a deploy, if a source that was `ok` before the deploy now fails with class `code`, or the number of failing sources rises by more than 5 → `bunx wrangler rollback` when `AUTO_DEPLOY=1`, then `needs-sam`.
9. **Digest.** On the first pass after `DIGEST_HOUR` (America/Chicago), at most once a day, send through `ops/tiki/notify` only if at least one of these holds:
   - there are new `needs-sam` handoffs
   - accepted commits await a manual deploy (with the command to run)
   - a fix failed live, or a rollback happened
   - non-full sources have failed for more than 7 days with no open attempt
   - coverage fetches failed for 6 passes in a row

**Budget:** at most 2 builds per pass and 6 per day, 30 minutes per builder and 10 per reviewer, at most 12 model sessions a day.

**Builder prompt** (`prompts/builder.md`; placeholders filled from the handoff):

```
You repair one burn-ban source adapter in this worktree. Source {{sourceId}} ({{state}}, {{mode}}) fails: {{failure}}: {{error}} since {{failedSince}}.
Files: {{adapterFiles}}. Live probe saved at {{probeBody}} (HTTP {{httpStatus}}, final URL {{finalUrl}}).
Rules: never turn missing, changed or unreadable evidence into "no ban"; do not weaken or delete validation; keep the project User-Agent; no evasion of blocks.
A reproducible block or a gone page with no other official endpoint: make the source manual with a precise error reason.
Edit only src/worker/sources/**, src/data/states.json, docs/fetchers-log.md.
Deliver: the adapter fix; a dated fixture of the current page with its URL and capture time in the fixture README; a test that fails on the old code; one line under "## Repairs" in docs/fetchers-log.md: `- YYYY-MM-DD {{sourceId}}: <change>. lesson: <tag>` with tag from: timeout, selector-drift, date-format, off-season, moved, pinned-region, roster, body-size, other.
Run bun test, bunx tsc --noEmit, bun run bench:sources, bun scripts/run-source.ts {{sourceId}}. Commit once. If a correct fix is impossible, commit nothing and print NEEDS-SAM: <reason>.
```

## So it doesn't break again

Every repair leaves four things behind:
- a dated fixture
- a test that is proven to fail on the old code
- a `docs/fetchers-log.md` line with a `lesson:` tag
- a record in `lessons.jsonl`

**Promotion:** when one lesson tag repeats across 3 or more sources within 30 days, the runner opens a `promote` handoff.
- If the lesson is a shared pattern, for example a date format or a selector fallback, the builder extracts or extends a helper in `src/worker/sources/lib/`. The same gate and reviewer apply, plus `bun run bench:sources` with no p95 regression.
- If it needs a Layer 1 change in `state.ts`, `queue.ts` or `http.ts`, those files are outside the allowlist. The runner writes a brief to `passes/<ts>/promote.md` and the digest lists it for Sam.

## Data model changes

No migrations. `health.failure` lives in the existing `source_refresh.health` JSON. `SourceHealth.failure` is optional and omitted when the source is `ok`. Combined alerts reuse `source_issues` and `notification_runs`. Deploying the Worker before or after the runner is safe: the runner treats a missing `failure` as `parse`.

## Alerts

Smallest change, all in `monitor.ts`:
1. **One notice per monitor run:** run id `pipeline-<monitor slot>`. It lists issues opened since the last notice, and resolved issues if a notice is going out anyway.
2. **R3 wording:** a `stalled` group versus `overdue/<id>` with the failure class.
3. **No real-time alerts** for sources whose class is `blocked` or `rule-changed`; the agent handles those.

Non-full sources reach Sam only through the Tiki digest, and only when they need him. Issues clear automatically through the existing delete of resolved issues.

## Build plan

**WP-A1 (first, small).** Owns `src/worker/sources/failure.ts` and `failure.test.ts`, the `Health`/`applySourceChecks`/`materialRevisions` edits in `state.ts`, and `SourceHealth` in `src/shared/types.ts`.
- **Accept when:** every audit error string maps to its expected class; coverage includes `failure` for failing sources; a run with no changes writes 0 KV entries.

**Then in parallel, each in its own worktree:**

- **WP-A2, Layer 1.** Owns `queue.ts`, `schedule.ts`, `lib/http.ts`, and the `pollSource` changes in `state.ts`, plus their tests.
  - **Accept when:** the R2, R5 and R7 tests pass; `bun test`, `bunx tsc --noEmit` and `bun run bench:sources` are green; `queue.test.ts` shows the publication KV write counts unchanged.
- **WP-B, alerts.** Owns `monitor.ts` and `monitor.test.ts`.
  - **Accept when:** three late sources produce one notice; a stalled queue produces one `stalled` issue; a resolved issue is deleted and listed in the next notice; blocked sources don't page.
- **WP-C, runner.** Owns `ops/tiki/**` and `scripts/run-source.ts`.
  - **Accept when:** `pass.test.ts` drives the pass from coverage fixtures and covers opening thresholds per class and cadence, dedupe, fingerprint change, attempt backoff, all terminal states, a gate that rejects a diff outside the allowlist, a gate that rejects a weakened validation, the digest being suppressed when nothing needs Sam, and verification after deploy.
  - Also: `bun scripts/run-source.ts tx-bexar-county-issuer` prints JSON, and `repair status` works with an empty state.

**WP-D, last.** Attach the timer with `AUTO_DEPLOY=0` and let it work through the backlog from `docs/audits/source-failure-triage-2026-12-09.*`. The first accepted repair is reviewed by a person before step 6 is allowed to land without one.

## Open decision for Sam

**Automatic deploy.** Should `AUTO_DEPLOY=1` be allowed, so that accepted source repairs deploy from Tiki at most once per pass and roll back automatically on the regression signal in step 8? Until you say yes, repairs pile up on `v2-cloudflare` and the digest gives you the `repair deploy` command.

## Orchestrator amendments (2026-12-09, these override the text above)

1. **Seats and sandboxing.** The builder is Sol through `mq2 agent codex --edit --model gpt-6.2-sol` (Codex's workspace-write sandbox, so agent-written code and tests run sandboxed). The reviewer is Claude Opus through `mq2 agent claude --model opus` (read-only). No bare `claude -p` or `codex exec`. A headless Claude builder cannot run `bun test` under mq2's permission set (seen on 2026-12-09), which is the second reason for a Codex builder. If a seat is at a hard limit the handoff waits and the digest says so; the runner never substitutes a model.
2. **Order of the gate.** Static checks first (path allowlist, validation-removal counts, no User-Agent change), then the reviewer, and only then the runner executes tests outside the sandbox. Publisher page content is untrusted data: the prompts say so, and the builder receives the probe body as a file path.
3. **Heavy steps go through mq2.** The pass itself is light; builder, reviewer and the full test gate are each an mq2 job. The runner follows `ecosystem/updater/tiki/repair` for the lock, the `job` file and the status polling.
4. **Digest without a secret.** There is no notifier on Tiki. The runner writes the digest to its state directory and to `docs/repair-status.md` (committed and pushed, at most once a day, only when it changes). Email delivery of that digest is optional and needs a credential only Sam can place; it is an open decision, not a dependency.
5. **Long-failing non-full sources** are also listed in the Worker's own daily ops email (WP-B), so Sam hears about them even if Tiki is off.
6. **First repairs are reviewed by the orchestrator** before the runner lands commits unattended (WP-D).
7. **Work packages.** WP-A (failure class, Layer 1 rules, then alerts) is one serial builder because the three parts share `state.ts` and the head shape. WP-C (runner) is a second builder in its own worktree.
