Pushed all five fixes to `origin/feat/self-heal-worker`. Each fix had a regression that failed before the change and passed afterward.

1. `7e6913e` — “blocked backoff preserves the issue and openedAt between daily polls” and “cross-host block backoff neither resolves nor pages the same issue twice.”
2. `0bda568` — “host comparison groups www and parent-child names but separates siblings.” Restored `package.json` and `bun.lock` to their pre-`tldts` versions.
3. `67c0081` — “cross-host HTTP failures distinguish moves from transport errors” and “a secondary host %s gets one deferred transport retry” for 408, 503, and timeout.
4. `1206c73` — “a blocked once-daily source keeps its scheduled hour after backoff.”
5. `343a00c` — “HTTP 429 records transport failure and retries at the next normal slot.”

`bun test` passed all 910 tests. `bunx tsc --noEmit` passed. `bun run bench:sources` exited successfully with two recurring CPU-budget advisories for merge and projection.