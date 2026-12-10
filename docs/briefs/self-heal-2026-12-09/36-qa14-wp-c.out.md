VERDICT: REJECT

**Blocking findings**

1. **A gate hold can repeat forever without escalating, and it blocks all repair work.** Files: `ops/tiki/gate.ts:240-250` (compare against the base), `ops/tiki/runtime.ts:926-950` (`holdGate`), `runtime.ts:1413-1416`, `runtime.ts:1107`, `runtime.ts:1971`.
   - **Scenario:** a candidate for `src/worker/sources/ct/` changes data that `src/worker/sources/queue.test.ts` depends on.
     - `queue.test.ts` fails in the full suite, so the candidate caused this failure.
     - The rerun runs that file alone, and it fails again. `common.md` lists a known flake in this file when it runs alone.
     - `outsideChangedPaths` puts it outside `ct/`. The base comparison also runs the file alone, and it fails on the base for the same flake reason. So the runner calls it infrastructure, refunds the attempt and saves `gate-hold.json`.
     - Sam runs `repair selftest --seat gate`, as the hold message tells him. The selftest runs the full suite on the base, which passes, so the hold is cleared.
     - The next pass reruns the gate on the same saved candidate, and the hold comes back.
   - **Why it never ends:** every cycle removes the attempt, so `attempts.length` never reaches 3 and the handoff never escalates. `workBlocked()` includes `gateHold`, so builds, promotions and `recoverLandings` stop for every source. `repair retry ID` (`runtime.ts:2030`) resets attempts but leaves the pending file and the hold, so the only way out is deleting state by hand, which isn't documented.
   - **Deliberate trigger:** a hostile candidate can cause the same loop with the stderr attribution trick in note 1, by naming any file that flakes when run alone on the base.
   - **Calibration:** the hold is published, but the runner is stuck and the remedy it advertises does not clear the cause.
   - **Smallest fix:** allow at most one gate hold per saved tree. Record the tree in `pending` (or `gate-hold.json`). If the same tree gets an infrastructure result again after a hold was cleared, take the normal `failed` path: charge the attempt and remove the pending file. Also have `retry ID` remove that handoff's pending file. Better still, run the base comparison the same way the selftest does (the full project suite), so the two checks cannot disagree.

**Answers to the round-14 questions**

- **Faking the infrastructure result:** not possible. `trusted/` is mounted inside the sandbox as a read-only (0555) tmpfs.
- **Making the base fail the same way:** not possible. The comparison runs on the pristine base export before the candidate's tests are copied in. The candidate's sandbox can only read the base export. `--unshare-pid` with `--die-with-parent` stops a background process from outliving the run. A hold only defers the candidate and never lands it. A candidate can force holds, which is covered by finding 1.
- **Gate selftest:** it cannot be faked. It runs host-side `gate.ts` from the main checkout on an export of the current base, and builders cannot write there. The pass marker is written on the host.
- **Exclusion pattern:** see note 2.

**Non-blocking notes**

1. **The rerun trusts which file stderr says failed** (`gate.ts:41-59`, `71-83`). Adapter code running inside a failing safety test can write a fake heading such as `scripts/ok.test.ts:` to stderr just before bun prints `(fail) …`. The failure is then blamed on a passing file, only that file is rerun, and the gate (and the deploy gate) passes while a real test fails. So yes, a candidate whose own tests fail can land this way.
   - I did not mark it blocking because it needs deliberately deceptive adapter code that the reviewer missed. Code that checks whether it is under test and behaves differently already defeats the executed gate.
   - **Fix:** make the retry run the full project suite again, so a pass never depends on the parsed file list. Keep the parsed list only to choose files for the base comparison.
2. **`--path-ignore-patterns=ops/tiki/**`:** I could not confirm whether bun anchors this pattern at the repo root. If it doesn't, a builder could put its test under `src/worker/sources/ops/tiki/`, which the allowlist accepts. The suite would then never run it on the candidate, and only the "must fail on the base" check would see it. **Fix:** reject that path segment in `allowedPath`, or add a test showing the pattern is anchored.
3. **Time budget:** the worst case of the gate's timeouts is now about 27 minutes (32 for a promotion), against `GATE_MINUTES = 25`. If mq2 kills the job, it takes the normal charged-failure path, which is safe but loses an attempt. Add the retry and comparison time to `GATE_MINUTES`, and check that the 80-minute systemd timeout still covers a full pass.
4. **Refund:** `holdGate` rebuilds the build-ledger job name from the folder layout. If that layout changes, the refund silently does nothing. Storing the receipt name in the attempt would be sturdier.
5. **Rerun of someone's own flaky test:** a flaky or order-dependent test the candidate wrote only weakens that test. The check that it fails on the base is unchanged, and a file that fails twice still fails.
6. **Other criteria in the delta:**
   - `--seat` is checked in both bash and TypeScript.
   - Running the freshness check on the pristine base, before the candidate's tests are copied in, is an improvement.
   - In what I checked, the safety properties were not changed by round 14:
     - `AUTO_DEPLOY` still defaults to 0 and gates deploy.
     - Seats still run only through mq2.
     - Landing still checks the reviewed tree and rechecks the base.
     - The lock is unchanged.

I read the round-14 delta and the gate and runtime code it touches; I did not re-read the full candidate patch line by line, so outside the delta this verdict leans on code I spot-checked. The fix brief (`35-fix13-wp-c.md`) is not in this worktree, so I could not check the delta against it.
