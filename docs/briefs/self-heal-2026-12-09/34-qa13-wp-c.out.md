I'm finishing a read-only review of the round 13 delta, mainly the new strict verdict parser and the idle queue-hold clearing. Here is the verdict.

VERDICT: ACCEPT

This is for commit `6e2dd6c`. It is a read-only review: I ran nothing myself and have not seen the orchestrator's test, suite or `tsc` results. The accept assumes those checks pass, as the orchestrator requires before landing.

**Round 12 finding #1 (an injected or quoted accept can hide a reject) is fixed and tested.**
- The object scanner is gone. `parseReview` (`ops/tiki/reviewer.ts:21-31`) trims the reply. It then removes at most one fence, and only if that fence covers the whole reply (the regex has no `m` flag, so `^` and `$` match the start and end of the reply). Whatever is left must pass `JSON.parse`, which only accepts one JSON value with nothing else around it.
- I tried to build a reviewer reply that is not a clean accept but still accepts. Every attempt rejects:
  - **Two fences:** the greedy match runs from the first opening fence to the last closing one, so the captured text contains fence markers or prose and fails `JSON.parse`.
  - **Prose with an unmatched `{` or `[`, or two objects:** fails `JSON.parse`.
  - **`js`, `JSON` or other fence tags:** the regex doesn't match, and the fence characters then fail `JSON.parse`.
  - **Leading BOM:** `trim()` removes it, which is harmless.
  - **A `__proto__` key:** `JSON.parse` makes it an own key, so the extra-key check rejects it.
  - **An accept with `contentChanged: true`:** rejects (line 34).
  - **An accept with a wrong type for `reasons` or `contentChanged`:** rejects.
- The verdict comes only from the mq2 `--output` file (`runtime.ts:1019`, `:1024`). The runtime test has the reviewer stub print a clean accept on stdout while the output file holds a reject or garbage, and the result is still a reject. `review-verdict.json` stores the raw reply.
- All the cases the brief asked for are tested (`reviewer.test.ts`), including round 12's exact injection scenario and an unclosed `[` before a bare reject.
- Old results also fail safe. `legacyRejection` (`:842-847`) and reused `completedReview` reports go through the strict parser again, so an old reply in prose form now rejects. It can never newly accept.

**New code checks out.**
- **`retry <id>`** now also clears `seatLimitRetries` (`:1926`), and that is tested.
- **Idle queue-hold clearing** (`:350-356`, called from the `digest` wrapper at `:1993`):
  - It only runs in a tracked `run`, within the time budget.
  - It needs no unresolved queue job and no coverage failures.
  - It needs 24 hours since the last submission error. While a hold is active, `recordSubmissionError` keeps updating `lastFailureAt`, so a failure in the current pass blocks the clear.
  - An invalid coverage response throws before the clear (tested).
  - Clearing only removes a published notice. It changes no burn status, starts nothing and lands nothing.
- **Prompts** (`prompts/reviewer.md`, `selftest.ts:42`) now say an accept wrapped in other text counts as a rejection. If a model wraps its selftest reply in prose, the token check fails and selftest prints FAIL, so the failure is visible.

**Whole candidate.** The delta only touches `reviewer.ts`, the queue-hold and retry code in `runtime.ts`, prompts, the README and tests. Criteria 2-7 hold as verified in round 12:
- `AUTO_DEPLOY` defaults to 0 (`runtime.ts:213`).
- The static gate, landing, worktree and lock code, and `ops/tiki/repair`, are unchanged.

Criterion 1 now holds as well: static checks run first, then the strict reviewer, then the executed gate, and seats go only through `mq2`.

**Blocking findings**

None.

**Non-blocking notes**

1. **A content-change flag is lost when the reviewer adds prose** (`reviewer.ts:33-41`). The saved live transcript shows reviewers do add prose. If a reply like that contains `"contentChanged": true`, the result is a plain `failed` rather than `needs-sam`. The candidate is still rejected, but Sam isn't alerted until the attempt budget runs out. Smallest fix: if the raw text matches `/"contentChanged"\s*:\s*true/`, set `contentChanged: true` on the rejection.
2. **Duplicate keys:** `JSON.parse` keeps the last value, so `{"verdict":"reject",…,"verdict":"accept"}` accepts. This only happens if the reviewer itself writes that reply, and a compromised reviewer could just as well write a clean accept, so it isn't a new hole. Rejecting raw text with more than one `"verdict"` key would close it for free.
3. **Best-effort reasons are thin:** for a non-strict reject, the next builder prompt only gets the fixed reason "reviewer output was not a single JSON verdict", even though the raw reply is saved. Repeated prose-wrapped rejects therefore give the builder no useful feedback.
4. **One path skips the idle clear:** the fallback `digest([])` at `runtime.ts:1997` calls `digest` directly, not the wrapper. It only matters for passes that never reach the effects digest, and the next pass clears the hold.
5. **Known issues still open from round 12:**
   - Seat-limit retries aren't counted when there is no handoff (`retrySeatLimit`). Each case is bounded by a hold or by the handoff disappearing.
   - A hold can linger while a failing source is in backoff. Each pass exits non-zero, so it is visible.
