VERDICT: REJECT

I'm rejecting `a131d66` because of one new blocking defect, introduced in this round. I read the files listed in the brief; I didn't run anything. The orchestrator's test, suite and `tsc` results are taken as reported.

**Blocking findings**

1. **The runner now runs code that builders are allowed to edit, outside the sandbox and with Sam's rights.** `ops/tiki/pass.ts:4`
   - **What changed:** `pass.ts` now does a real import of `localClock` from `src/worker/sources/lib/dates.ts`. Before this, it only had type imports, which are removed at compile time.
   - **Why that matters:** `pass.ts` is the runner's entry point (`ops/tiki/repair:69`, run from the timer's checkout). The static gate allows edits to `src/worker/sources/lib/dates.ts`. Only `lib/http.ts` is protected (`ops/tiki/gate.ts:90-91`, `SHARED_CORE`), and it is protected for exactly this reason: `runtime.ts:8` imports it.
   - **Scenario:** A publisher page carries a prompt injection, or a promotion handoff, which the prompt explicitly sends to "extend a shared adapter helper under src/worker/sources/lib/" (`runtime.ts:1274`).
     - The builder edits `dates.ts`. It could add top-level code, or make `localClock` return a minute value that turns off the window.
     - The model reviewer sees a plausible date-helper diff and accepts it. The executed gate runs it inside the sandbox, as designed.
     - The change lands, and the checkout gets updated. On the next hourly pass, `bun ops/tiki/pass.ts` runs that module unsandboxed, as Sam, with the runner's git push, mq2 and deploy capabilities.
   - **Smallest fix (either one):**
     - Add `"lib/dates.ts"` to `SHARED_CORE` in `gate.ts`, and add a gate test that rejects a diff touching it.
     - Or inline a roughly 6-line `Intl.DateTimeFormat` helper in `pass.ts`, which already builds formatters locally in `slots()`, and drop the import.

   The second option is better: it keeps the runner free of runtime imports from builder-editable paths. Also add a test asserting that every non-type import in `ops/tiki/*.ts` outside `ops/tiki/` resolves to a `SHARED_CORE` path.

**The round-16 items I was asked to check are correct**
- **Window bounds:**
  - Coverage `cadence` goes through `cadenceOf` (`runtime.ts:223-237`). It requires hours to be non-empty integers from 0 to 23, every element valid, and the zone accepted by `Intl`. If it's missing or malformed, `cadence` is undefined, so no handoff opens.
  - Because the first hour is at most 23:00, the minute walk always ends within about two local days, even in zones that skip an hour or a whole day.
  - Daylight saving: on spring-forward days a skipped first hour resolves to the first valid instant. On fall-back days the repeated hour opens at its first occurrence.
  - Zones west of UTC and local midnight are tested (`pass.test.ts`), and the window correctly ends at local midnight.
- **Never earlier than the backoff:** the deferral only runs for candidates that are already due (`nextAttemptAt <= started`). It sets `nextAttemptAt` to a time after now, so it can only push an attempt later. Nothing is charged, and probe and build counters stay untouched.
- **No stuck state:** a `late` or `defer` result keeps the old due time, so the next pass picks the handoff up again. `hours[0] = 0` never defers.
- **Midnight during triage:** this is rechecked at `pass.ts:448` before the build starts.
- **Resuming saved candidates:** unrestricted outside dry runs. In a dry run, daily candidates with a saved build are skipped and their handoff isn't changed (tested).
- **`retry` with an unconfirmed landing:** refuses before changing anything (`runtime.ts:2037`), and the test checks that both the pending file and the handoff are byte-identical afterwards.
- **Builder prompt:** adds `cadence` as JSON inside the existing untrusted handoff-data block. The zone is validated by `Intl`, so it can't carry text into the prompt. The instruction to escalate (NEEDS-SAM) on stale reports and not to roll test clocks back is sound.

**Non-blocking notes**
- `retry` checks `pendingFor(handoff)?.commit`, which only matches when the keys agree. If the error fingerprint changed after an unconfirmed push, `pendingFor` returns nothing and `runtime.ts:2055` deletes the pending file anyway. The fix is to load `pendingPath(id)` directly and refuse whenever `.commit` is set. The underlying orphaning on a key change already existed before this round.
- The window uses `cadence.hours[0]`, not the minimum hour. With an unsorted list such as `[15, 8]` the build only runs late, never early. Use `Math.min(...cadence.hours)`.
- An mq2 builder job submitted near local midnight that waits in the queue can start off-window when it's adopted. Its probe is still dated by when it was captured, so this only produces a wasted attempt, not a wrong status.
- A dry run now saves the deferred `nextAttemptAt`. That fits the README's statement that dry runs write handoff state, and it's harmless.
- I found no other regressions in the previously accepted criteria: `AUTO_DEPLOY` still defaults to 0, gate order is unchanged, the landing path is unchanged, and the lock and argument validation in `ops/tiki/repair` are unchanged.
