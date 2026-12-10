Pushed four commits to `feat/repair-runner`, all under `ops/tiki/**`. Both blocking regressions failed before the fixes and passed afterward.

- `d6f094f` Verdicts require unanimous acceptance. Tests cover a quoted accept after rejection, the reverse order, two accepts, an accept inside a reject reason, no verdict, and a reported content change.
- `2cf57a4` Seat accounting uses structured errors or pre-turn launcher stderr. “Builder failure is charged when seat evidence is…” covers the 429 quote, post-turn stderr, and “moderate limit.” “Structured seat limits retry free three times then back off and escalate” verifies the cap.
- `4a1bd20` “The next builder gets bounded untrusted feedback” and “Gate commands have read-only dependencies and cannot write the trusted result” verify the 512-character entry cap, 4 KiB feedback cap, and protected gate summary.
- `4a1bd20` “The read-only reviewer gets bounded evidence with a full probe hash” verifies the 128 KiB review copy, truncation marker, and full-body SHA-256.
- `6c6edb7` “Six consecutive mq2 submission errors publish a queue hold until a successful submission” verifies publication and clearing while the new job is still paused.

`bun test ops/tiki` passed 199 tests, `bun test` passed 1,109, and `bunx tsc --noEmit` passed. `bun run bench:sources` exited successfully and flagged two aggregate CPU-budget advisories.