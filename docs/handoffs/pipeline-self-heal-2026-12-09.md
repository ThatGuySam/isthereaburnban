# Pipeline alerts, self-healing and the local repair agent: where to pick up

Start here for the work Sam asked for on 2026-12-09: fix the real source pipeline problems behind the alert emails, make the updater recover on its own, and add a local agent on Tiki that receives handoffs for failures the code cannot fix.

Status: in progress (orchestrated by Claude Code, session of 2026-12-09).

## Where things stand (parked 2026-12-12 20:20 UTC)

The alert causes are fixed and deployed (Worker self-heal merge `1c24f4d`, quick fixes `29f07a4`; live versions `55007182` then `6c028c0a`). The local repair runner (`ops/tiki/`) passed 20 Opus QA rounds, was merged at `86219ab` on 2026-12-11, and runs from the systemd user timer at :40 each hour with `AUTO_DEPLOY=1`. As of 2026-12-12 20:17 UTC, `ops/tiki/repair status` shows 31 recovered, 43 open and 10 needs-Sam. No repair has landed yet (no `~/.local/state/itabb-repair/first-approved`). All 12 builds so far ended as reported needs-Sam: the page is gone, blocked or stale, or the change needs a policy decision. The public digest is [`docs/repair-status.md`](../repair-status.md).

### Read next

- [`docs/self-heal-spec.md`](../self-heal-spec.md): the design and its amendments. Read this before changing the runner.
- [`ops/tiki/README.md`](../../ops/tiki/README.md): runner commands, state layout and first-landing approval.
- The progress log below: what happened, round by round.
- [`docs/briefs/self-heal-2026-12-09/48-qa20-wp-c.out.md`](../briefs/self-heal-2026-12-09/48-qa20-wp-c.out.md): the accepting review. Its non-blocking notes are still open.

### Threads

- The Claude Code orchestration session for this work. Session `97d7c1af-1716-532d-827d-5ff234fa8a03`; reopen with `claude --resume 97d7c1af-1716-532d-827d-5ff234fa8a03`. It holds the full QA history and Sam's instruction to push and deploy as work becomes ready.

### Not written down elsewhere

- Sam authorized agents to push and deploy as work becomes ready (2026-12-10). The orchestrator is therefore expected to write the first-landing approval, `$STATE/approve/<id>` containing the tree hash, once a candidate passes review and the executed gate. The file `approve/ct-deep-fire-danger` is stale: its tree `bc9080fd` belongs to the discarded first candidate. Replace it; don't reuse it.
- **Connecticut is starved.** Its daily window opens at 13:00 UTC (08:00 ET). By then, each Chicago day's 6 builds have already gone to other sources built after the 06:00 UTC reset. CT is open at attempt 2 of 3, and its `nextAttemptAt` of 2026-12-12 13:00 passed without a build. Options: reserve a build for window-gated handoffs, or sort due daily handoffs first.
- Decisions for Sam:
  - **MS:** should an empty table that persists about 6 h count as a real "no bans"? The alternative is to keep the status unknown.
  - **AK DNR permit zones:** use an off-season freshness window, or keep it stale? The page is unchanged since Nov 24 and the layer was last edited Sep 15.
  - **The other needs-Sam handoffs** (`repair status`, `docs/repair-status.md`) are gone, blocked or parse cases the builders refused to guess. Each needs a new URL, a manual mode or retirement.
- Lesson from 20 rounds: running the real tools found defects that code reading missed. `repair selftest` (all seats) must pass before any runner change merges.

### Next

1. Check `ops/tiki/repair status` and `journalctl --user -u itabb-repair.service`.
2. Fix the CT starvation in the runner. Brief Sol, run Opus QA on the new hash, run `repair selftest`, then merge.
3. When a candidate reaches review accept and the gate passes, write its tree hash to `approve/<id>`. Watch it land and auto-deploy, then confirm the source shows ok on `/api/v1/coverage`.
4. Bring Sam the MS and AK decisions and the needs-Sam list.

## What the evidence says

- 14 alert emails from Nov 25 to Dec 10: IA (5, Nov 25), SD (5, Nov 26 to 30), IN (3, Dec 1), TX (1, Dec 10 00:22 UTC).
- TX, IN and SD recovered without a change. The four IA county sources (`ia-cedar-ema`, `ia-decatur-ema`, `ia-mills-ema`, `ia-pottawattamie-ema`) still fail with "full source missing 98 counties".
- Alerts only watch `mode: "full"` sources (14 of 1,178). The public coverage API showed 95 failing automated sources at 2026-12-10 02:09 UTC. The list is in [`docs/audits/failing-sources-2026-12-10T0209Z.json`](../audits/failing-sources-2026-12-10T0209Z.json).
- Rough classes: parser drift 31, timeout 17, blocked 403 17, stale 11, reviewed rule changed 9, `redirect: "error"` code bug 4, other HTTP 3, 404 2, body too large 1.

## Plan

1. Quick fixes (branch `fix/pipeline-quickfixes`, worktree `~/Code/.itabb-quickfix`): the redirect bug, the IA mode error, the body cap.
2. Triage of all 95 failures with live probes: `docs/audits/source-failure-triage-2026-12-09.md`.
3. Architecture spec for Worker self-healing and the Tiki repair agent: `docs/self-heal-spec.md`.
4. Build both from the spec, with a blocking QA gate.
5. Use the repair agent to drain the backlog from step 2.

Briefs and agent reports: [`docs/briefs/self-heal-2026-12-09/`](../briefs/self-heal-2026-12-09).

## Limits found

- This session may not query or migrate the production D1 database. Deploys were later authorized by Sam (2026-12-10); see "Where things stand".

## Progress log

- 2026-12-09: evidence gathered, plan and wave 1 briefs written. Nothing deployed.
- 2026-12-09 (evening): quick fixes verified (885 tests, typecheck) and merged to `v2-cloudflare` (`29f07a4`). Triage and spec committed. Worker self-healing (`feat/self-heal-worker`) and the runner (`feat/repair-runner`) are in QA round 2.
- 2026-12-09: Sam said agents should push and deploy work as it becomes ready. DEPLOY 1 STARTING: `bun run deploy` of `v2-cloudflare` with the quick fixes (no migration). Check the Worker version list before repeating.
- DEPLOY 1 DONE: `0652dcd` deployed as Worker version `55007182-92b3-42c6-a5c5-6c58923703cf` (job q4965). Live verification of the nine repaired sources follows the next hourly run.
- Deploy 1 verified live at 06:10 UTC on 2026-12-10: the two Alaska Nixle, two New Hampshire and three of four Iowa sources report ok (`ia-mills-ema` timed out that hour); San Bernardino waits for its 15:07 UTC slot. Failing automated sources: 95 to 91.
- QA gate, Worker self-healing: Sonnet rejected `697d614`, accepted `343a00c` (round 2). Merged to `v2-cloudflare` as `1c24f4d`; source tree identical to the accepted commit.
- QA gate, runner: Opus rejected `ae67976` and `6c03298`; fix round 2 running. Gate open.
- DEPLOY 2 STARTING: `1c24f4d` (Worker self-healing and alerts, no migration), after `bun test` and typecheck on the merged tip in the same job.
- DEPLOY 2 DONE: `5a2ebf1` (910 tests, typecheck) deployed as Worker version `6c028c0a-7c1f-4341-a7e3-2b77d2f0c6da` at about 06:21 UTC on 2026-12-10 (job q5350). Previous version for rollback: `55007182-92b3-42c6-a5c5-6c58923703cf`. Verification follows the 07:07 UTC run.
- Deploy 2 verified live at 07:14 UTC: failure classes publish, timeout retries ran at 07:13, all four Iowa sources ok. New real failure unrelated to the deploys: `ms` (statewide Mississippi) fails since 03:08 UTC with "rendered table does not confirm an empty edition".
- QA gate, runner: Opus rejected `d1c775a` (round 3). Fix round 3 changes the design so the builder never shares a git directory with the runner. Gate open.
- Deploy 2 verified live at 07:14 UTC: failure classes publish, timeout retries ran at 07:13, all four Iowa sources ok. New real failure unrelated to the deploys: `ms` (statewide Mississippi) fails since 03:08 UTC with "rendered table does not confirm an empty edition".
- QA gate, runner: Opus rejected `d1c775a` (round 3). Fix round 3 changes the design so the builder never shares a git directory with the runner. Gate open.
- QA gate, runner: Opus rejected `3b90f60` (round 4) with two findings (a builder could wedge the runner; a symlink race in the file import). Fix round 4 running; it also adds automatic rollback under `AUTO_DEPLOY=1`. Gate open.
- QA gate, runner: Opus rejected `82cfe3d` (round 5) with one finding: automatic rollback could fire on a stale baseline. Round 4 findings confirmed fixed. Fix round 5 running. Gate open.
- Mississippi (`ms`): a Sol builder was asked to accept a genuinely empty table only with three agreeing signals. It declined and changed nothing: the feed, the rendered row markers and the saved "no current burn bans" text all come from the same stored rows, so a failed table import looks identical to a real empty edition. `ms` stays failing; counties keep the last verified rows through the freshness window, then go unknown. Open decision for Sam: accept an empty edition after it has persisted for several hourly checks, or keep Mississippi unknown while the table is empty.
- Runner fix round 5 done (`28e3a2b`); QA round 6 running.
- QA gate, runner: Opus ACCEPTED `28e3a2b` (round 6); orchestrator rerun 999 tests, typecheck clean. Merged to `v2-cloudflare` as `d1c58a8`. Next: first live repair pass by hand with AUTO_DEPLOY=0, orchestrator reviews the first landing, then attach the timer.
- First live runner pass (09:17 UTC, `ct-deep-fire-danger`): builder job q5622 never left the mq2 queue (145 jobs queued by other sessions) and the runner cancelled it at its 30-minute limit. Nothing built or landed. Fix 6 in progress: limits count from job start, queued jobs carry across passes, runner jobs use priority 100. The change needs Opus re-review before the timer is attached.
- QA gate, runner with the queue fix: Opus rejected `fc8d8e1` (round 7): an adopted builder would trip the git-metadata hold, and a queued job made passes skip post-deploy monitoring. Fix round 7 running. The timer is not attached.
- QA gate, runner: Opus rejected `a3091d0` (round 8) with one finding: ordinary `.git/config` writes by other sessions could still trip the git hold, and the hold was silent. Round 7 monitoring finding confirmed fixed. Fix round 8 running.
- QA gate, runner: Opus ACCEPTED `f780c31` (round 9). Orchestrator rerun: 141 runner tests pass, typecheck clean, full suite 1,050 of 1,051 (the one failure, `snapshot-budget.test.ts` CPU budget, passes alone and is a wall-clock timing flake under load; the runner branch does not touch `src/`). Merged to `v2-cloudflare`. Follow-up: the CPU-budget tests can fail the runner's executed gate when Tiki is loaded.
- RUNNER ATTACHED 2026-12-10 12:27 UTC: `ops/tiki/repair attach` enabled `itabb-repair.timer` (hourly at :40). Config `~/.config/itabb-repair/config`: `AUTO_DEPLOY=0`, `MAX_BUILDS_PER_PASS=1`, `MAX_BUILDS_PER_DAY=3` (kept low because the Codex weekly allowance is nearly used). The first landing waits for the orchestrator to approve its tree in `~/.local/state/itabb-repair/approve/<id>`. Wrangler `deployments list --json` checked: oldest first with `created_on`, as the runner assumes. Stop it with `ops/tiki/repair detach`.
- RUNNER DETACHED 2026-12-10 14:15 UTC. Its first two real builder jobs (q5770 `ms`, q5802 `ak-dnr-permit-zones`) failed at Codex session start: the restricted permission profile denies `<export>/.git`, which does not exist, and the sandbox helper aborts. Offline tests never ran the real Codex. Fix 9 in progress, with a `repair selftest` that exercises the real launcher. Nothing was built or landed by the runner.
- Fix 9 (`e722b38`): launcher profile corrected, `repair selftest` and `repair retry` added, start-up failures no longer charged as attempts. Live self-test with the real Codex passed all five checks (marker, job done, token written, outside read refused, network refused). Opus ACCEPTED `e722b38` (round 10); orchestrator rerun 159 runner tests, 1,069 full suite, typecheck clean. Merged to `v2-cloudflare`.
- RUNNER RE-ATTACHED 2026-12-10 (after round 10), `AUTO_DEPLOY=0`, 1 build per pass, 3 per day. Attempts for `ms` and `ak-dnr-permit-zones` cleared with `repair retry`. First landing still waits for orchestrator approval.
- Follow-ups from round 10 notes: selftest read probe is circular (it reads a path the profile explicitly denies); agent stderr lines reach `docs/repair-status.md`; a Codex hard limit becomes a launcher hold that needs a manual selftest; a launcher hold also stalls review and landing of built candidates.
- Runner live results, 2026-12-10: 15:40 UTC `ms` built by the real sandboxed builder (q5922), which declined safely (`needs-sam`). 16:40 UTC `ct-deep-fire-danger` produced the first real candidate (tree `a086a818`, static checks passed; it parses "X, Y counties LOW, all other counties MODERATE"). The real reviewer (q5987) could not read the diff and probe outside its working directory, and the runner could not parse its fenced-JSON verdict. Orchestrator's own read of the patch: it also makes a bare "is LOW" headline with no county text an error, which the old parser accepted; do not land it as is.
- RUNNER DETACHED again 2026-12-10 16:55 UTC. Fix 10 in progress (reviewer inputs inside its export, tolerant verdict parsing, reviewer selftest, feedback into the next builder attempt).
- Fix 10 (`e6b63b1`): real two-seat selftest passed (builder sandbox and Opus reviewer). Opus rejected it in round 11 with two findings: the tolerant verdict parser let a quoted accept block override the reviewer's reject, and seat-limit detection read agent text, which could dodge the attempt budget. Fix round 11 running. Timer detached.
- QA gate, runner: Opus rejected `6c6edb7` (round 12): the verdict scanner could still lose a bare reject after an unmatched bracket. Seat-limit finding confirmed fixed. Fix round 12 replaces the scanner with strict acceptance (the whole reply must be one JSON accept object, anything else is a reject).
- Fix 12 (`6e2dd6c`): strict verdict acceptance. Opus ACCEPTED `6e2dd6c` (round 13); orchestrator rerun 206 runner tests, 1,116 full suite, typecheck clean. Merged to `v2-cloudflare`.
- RUNNER ATTACHED 2026-12-10 17:57 UTC on `6e2dd6c` (merged). Second Connecticut candidate (tree `bc9080fd`, base `b553e40`): builder used the operator note, the real Opus reviewer read all inputs and accepted, static gate passed, executed gate queued (q6091). Orchestrator read the patch and approved that tree for the first landing (`~/.local/state/itabb-repair/approve/ct-deep-fire-danger`).
- `AUTO_DEPLOY=1` set 2026-12-10 18:10 UTC in `~/.config/itabb-repair/config`, on Sam's instruction that agents deploy work as it becomes ready. The runner now deploys accepted repairs after its deploy gate and rolls back its own deploy on a post-deploy regression. Turn off with `AUTO_DEPLOY=0`; stop everything with `ops/tiki/repair detach`.
- RUNNER DETACHED 2026-12-10 20:10 UTC. The Connecticut candidate's executed gate (q6091) failed: the gate ran the whole suite inside its isolation and 124 of the runner's own `ops/tiki` tests cannot run there (no `mq2` on the minimal PATH, nested sandbox). The candidate's own test behaved correctly. Nothing landed or deployed. Fix 13 in progress: gate excludes `ops/tiki`, reruns failed timing tests once, and `repair selftest` gains a real gate check. `AUTO_DEPLOY=1` remains set in the config but the timer is off.

### 2026-12-10 14:30 UTC — fix 13 done, round 14 running
- Fix 13 (Sol, q6171) pushed `1b29e8f..30d938c` on `feat/repair-runner`: gates exclude `ops/tiki/**`, failed test files rerun once, `repair selftest --seat gate`, `gate` hold for failures that reproduce on the pristine base. Builder report `35-fix13-wp-c.last.md`.
- Running: Opus round 14 (q6221, prompt `36-qa14-wp-c.md`), test rerun (q6220), live selftest of all seats from `.itabb-wp-c`.
- Next: on accept + green selftest, merge to `v2-cloudflare`, push, `ops/tiki/repair attach`, watch CT through gate → landing → auto deploy.

### 2026-12-10 ~15:00 UTC — round 14 rejected, fix 14 dispatched
- Live selftest of all seats (builder, reviewer, gate) PASSED on `30d938c`. Tests: runner 218 pass, filtered project suite 910 pass, tsc clean.
- Opus round 14 REJECT (`36-qa14-wp-c.out.md`): gate hold can loop forever on the same tree (refund every time, selftest clears it, hold returns). Notes: rerun trusts stderr file names (landing bypass), `ops/tiki` pattern anchoring, gate minutes vs timeout, refund receipt.
- Fix 14 brief `37-fix14-wp-c.md` sent through sol-run (log `37-fix14.solrun.log`). Next: round 15 review + test rerun + selftest, then merge/attach/CT.

### 2026-12-10 21:15 UTC — runner accepted (round 15), merged, timer attached
- Fix 14 (`6fd8287..7fd199e`). Opus round 15 ACCEPT on `7fd199e` (`38-qa15-wp-c.out.md`). Tests: runner 223 pass, filtered suite 910 pass, tsc clean. Live selftest all seats PASS on `7fd199e`.
- Merged `0623fe9` into `v2-cloudflare`, pushed. `repair attach` done; a pass started 21:13 UTC. Builds left today 0/6, so only the pending CT candidate (approved tree `bc9080fd`) can move: gate → landing → AUTO_DEPLOY.
- Open non-blocking: refuse `retry` while `pending.commit` is set (QA15 note 1); held tree keeps refund (note 2).

### 2026-12-11 08:30 UTC — runner rounds 16–20, accepted and merged
- First live build (CT, 06:40 UTC = 01:40 ET) rejected by the real reviewer: page still showed the previous day's report. Fix 15: daily sources build only from their earliest cadence hour in their zone; builder must report stale captures.
- Rounds 16–19 each found a real way for a landed candidate to get code run unsandboxed or loaded instead of reviewed code: runner import from `lib/dates.ts` (fix 16), triage running adapters unsandboxed (fix 17, now in `gateSandbox` on an export), `lib/http.tsx` shadowing (fix 18, confirmed on Tiki), planted `src/worker/sources/node_modules/zod` (confirmed). Fix 19 replaced the denylist with a positive path grammar and dropped `git add -f`.
- Opus round 20 ACCEPT on `3a6cba9` (`48-qa20-wp-c.out.md`); tests 249 / 910 / tsc clean; live selftest all seats PASS. Merged `86219ab` into `v2-cloudflare` and pushed; timer still attached.
- Live: AK `ak-dnr-permit-zones` escalated needs-Sam by its builder (page identical to Nov 24 fixture, layer edited Sep 15, beyond 48 h freshness; no explicit current statement). MS also needs Sam. CT open, attempt 2 of 3; next attempt 2026-12-12 06:47 UTC is deferred by the window to 13:00 UTC (08:00 ET).
- First landing still needs the tree approval in `$STATE/approve/<id>`; orchestrator approves once a candidate passes review and gate (Sam authorized deploys).
- Non-blocking from round 20: reject `dist` fixture segment; reserve base directory stems for new files; mention top-level code files in the prompt.
