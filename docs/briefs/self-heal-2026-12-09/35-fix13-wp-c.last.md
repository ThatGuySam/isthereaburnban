Pushed five commits to `feat/repair-runner` — `1b29e8f`, `829e993`, `51c6ada`, `e2d323c`, `30d938c`.

Both gates and the builder prompt use `bun test --path-ignore-patterns='ops/tiki/**'`. The full run found 130 test files. The filtered run found exactly the 121 files outside `ops/tiki`, excluding all nine runner test files.

1. `deploy gate runs project tests outside src and excludes ops/tiki` verified suite coverage.
2. `gate reruns only failed files once` verified targeted retry, logging, and rejection after a second failure.
3. `gate selftest runs the executed gate and requires its trusted pass` verified the gate seat. The real mq2 selftest `q6192` passed the suite, typecheck, and benchmark.
4. `executed gate compares only unrelated repeat failures with the pristine base` and `a gate hold refunds the attempt and preserves review until a passing gate check` verified classification and recovery.

`bun test ops/tiki` passed 218 tests. `bun test` passed 1,128 tests. `bunx tsc --noEmit` passed. The filtered run hit one Iowa CPU-budget failure, and the failed file passed on its single retry. I also aligned two existing runner fixtures with their fixed test clocks.