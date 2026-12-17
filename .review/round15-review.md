VERDICT: ACCEPT

**Blocking findings**

None.

**Round 14 finding and notes 1–4: checks**

- **Hold loop (blocking finding), fixed.** I tried to get a gate hold to repeat on the same candidate without charging and could not:
  - `holdGate` (`ops/tiki/runtime.ts:936-946`) records `heldGate` in the pending file.
  - Every later rewrite of the pending file keeps it: `runtime.ts:1345` on a rebase, and spread copies at 1389, 1441, 1455 and 1036.
  - A new build cannot start while a pending file exists (`runtime.ts:1254`).
  - On the next infrastructure or other failure, `alreadyHeld` (`runtime.ts:1422`) sends the candidate to `restoreGateAttempt`. That charges the attempt and the ledger again and deletes the pending file.
  - Pending files saved by the old code are also caught, because they keep `builder` but their attempt was removed.
  - Each build therefore gets at most one hold and still costs one attempt, so three builds reach needs-Sam (`pass.ts:282`). The new test covers exactly this cycle.
  - `retry` now deletes the pending file and the hold, including holds in the old format (`runtime.ts:2054-2058`). It runs under the flock and refuses while the job is active.
- **Note 1, fixed.** `runProjectTests` (`ops/tiki/gate.ts:71-82`) reruns the whole `projectTests` suite and passes only if that rerun passes. Both gates use it. Faking which file failed in stderr can now only affect the choice of base comparison, and a hold never lands code. I found no way for a candidate whose tests fail on its own tree to land, apart from a test that passes on the full rerun, which the design accepts.
- **Base comparison, fixed.** It now runs the full suite on the pristine base (`gate.ts:242`), the same check the selftest runs, so the two can no longer disagree. A hold needs the exact same set of failing files on the base. When the failing files can't be identified, the result is `[]` and `outsideChangedPaths` returns false.
- **Note 2, fixed.** `gate.ts:99` rejects an `ops/tiki` path segment at any depth, and there is a test for it.
- **Note 3 (time budget), holds.** I added up the worst case and the budgets cover it:
  - **Executed gate:** the suite's three runs are 3 × 5 min, plus regression 2, typecheck 5, bench 5, live 1 and freshness checks of about 2. That is about 30 min, or 35 for a promotion (extra baseline bench), within `GATE_MINUTES = 40`.
  - **Deploy gate:** 3 × 10 = 30 min, within 40.
  - **Pass:** a builder needs 30 + 10 + 40 + 2 = 82 min, within `PASS_LIMIT = 85`.
  - **Overrun:** `waitForJob` returns `pending` at the pass deadline (`mq2.ts:79-80`). Landing checks `inTime()`, the push has a 180 s limit, and deploy needs 70 min left and is cancelled at the deadline. That leaves 10 min of the 95 for landing, the digest and cleanup.
  - I could not make a pass outrun systemd.
- **Note 4, fixed.** The refund now uses the stored `buildReceipt`.

**Whole candidate**

- `AUTO_DEPLOY` still defaults to 0 (`runtime.ts:216`).
- Seats still run only through mq2.
- Landing still checks `reviewedCommit` and rechecks the base.
- The lock and the `--seat`, `retry` and `--force-reviewed` validation in `ops/tiki/repair` are unchanged and correct.
- The gate outcome is still written outside the writable mounts.

**Non-blocking notes**

1. **`retry` can drop an unconfirmed landing** (`runtime.ts:2054`). If Sam runs `retry` after a landing push returned "Landing not visible; will retry", the pending file with `commit` is deleted. `recoverLanding` then never checks the remote against the reviewed tree. A remote mismatch already recorded still blocks deploy through `handoff.remoteCommit`. **Fix:** refuse `retry` while `pending.commit` is set.
2. **A held tree that later passes keeps its refund.** The attempt is never restored, so if the landed repair later fails live verification, the handoff gets one extra build before needs-Sam.
3. **Pending files without a `builder` field** (older state) pick `attempts.at(-1)` (`runtime.ts:1324`), so a hold could refund the wrong attempt. This only affects state written by the old code.
4. **Build start margin.** A new build has to start within about 3 minutes of the pass starting (82 of 85). This is unchanged from before, but on slow passes with six probes, builds will often be deferred as "late".
5. **A gate hold still pauses all repair work** until Sam runs the gate selftest. This is published and documented, and now bounded to one hold per candidate.

**Coverage of this review:** I read the round-15 delta in full, plus `gate.ts`, `mq2.ts`, `ops/tiki/repair`, the build, gate, landing, deploy and retry paths in `runtime.ts`, and the attempt closing in `pass.ts`. Outside those, I relied on round 14 and spot-checks rather than re-reading `candidate.patch` line by line. I couldn't run anything, so this verdict assumes the orchestrator's test, `tsc` and selftest reruns on `7fd199e` pass. I also didn't write the plan file because this session has no write tool.

