Pushed `1cc388f` and `6e2dd6c` to `feat/repair-runner`. The scanner is gone. The reviewer prompt requires one JSON object, and the runner reads the final mq2 output file. Malformed replies retain the raw text and a generic rejection reason.

Passing regression tests:

- `bare accept object accepts`
- `one fenced accept object accepts`
- `prose before or after an accept rejects`
- `two verdict objects reject`
- `quoted accept and unmatched brace before a bare reject rejects`
- `unclosed bracket before a bare reject rejects`
- `accept with an extra key rejects`
- `accept with contentChanged true rejects`
- `only the final reviewer output determines the verdict (saved live transcript)`
- `empty output rejects`
- `retry clears attempts, backoff and seat-limit retries on an exhausted handoff`
- `queue hold clears on a clean pass after 24 idle hours`

The builder and reviewer share three free seat-limit retries per handoff. A new submission failure restarts the queue hold’s 24-hour window.

**Checks passed** · `bun test ops/tiki` (206), `bun test` (1,116), and `bunx tsc --noEmit`. `bun run bench:sources` completed.