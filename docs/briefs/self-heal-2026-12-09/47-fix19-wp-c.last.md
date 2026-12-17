Pushed `f5fc75c` and `3a6cba9` to `feat/repair-runner`. All changes are under `ops/tiki/`.

- **Path grammar.** `allowlist enforces the base-tree path grammar for new files`, `static gate rejects additions outside the base-tree path grammar`, and `static import rejects builder output containing a new source directory` cover the shared policy. Fix 18 accepted `ct/Fire.ts`.
- **Staging.** `an ignored candidate file stops before review` and `landing stops before committing if the staged tree changed after review` both failed before the patch and passed after it.
- **Builder prompt.** `the builder prompt describes the candidate path grammar` verifies the new rules. New fixture notes use `readme.md`.
- **Checks.** `bun test ops/tiki` passed 249 tests. The project suite passed all 910 tests after two timing-only failures on earlier runs. `bunx tsc --noEmit` passed. `bun run bench:sources` completed with CPU-budget advisories.