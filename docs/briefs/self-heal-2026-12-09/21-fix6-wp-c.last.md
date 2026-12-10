Pushed `a41394c`, `411efea`, `2d19a63`, and `fc8d8e1` to `feat/repair-runner`. All changes are under `ops/tiki/`.

1. Builder, reviewer, and gate runtime limits start at dispatch. Test `a job queued beyond its %s-minute runtime can start and finish`.
2. Jobs resume from saved receipts, daily builds count at dispatch, and 24-hour queue expirations reach the next published digest. Tests `a queued %s is adopted without rerunning completed jobs` and `a builder queued over 24 hours is cancelled and reported without an attempt`.
3. The builder keeps its export across passes and avoids duplicate triage. Test `a queued builder survives two passes without retriage or a budget charge and lands on adoption`.
4. `MQ2_PRIORITY` defaults to 100 and is configurable. Test `builder, reviewer and gate submit with mq2 priority %s`.
5. `repair status` shows queue age and elapsed runtime. Test `repair status reports queue age and elapsed runtime from mq2`.

**Checks passed** — `bun test ops/tiki` (127 tests), `bun test` (1,037 tests), `bunx tsc --noEmit`, and `bun run bench:sources`. Three full-suite runs each missed a different existing source timing threshold. The final rerun passed with more CPU headroom.