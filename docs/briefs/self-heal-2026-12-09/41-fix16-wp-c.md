# Brief: WP-C fix 16, keep the runner free of builder-editable imports (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`, HEAD `a131d66` (fix 15). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Opus QA round 16 rejected `a131d66`. Read its review in full: `docs/briefs/self-heal-2026-12-09/40-qa16-wp-c.out.md`.

## Fix

1. **Blocking.** `ops/tiki/pass.ts` must not import runtime code from `src/worker/sources/lib/dates.ts` (builders may edit it, and the runner runs unsandboxed). Inline a small `Intl.DateTimeFormat` helper in `ops/tiki/` and drop the import. Add a test that parses every `ops/tiki/*.ts` (not tests) and asserts that each non-type import resolving outside `ops/tiki/` is a path in the gate's protected `SHARED_CORE` (or a package), so this cannot regress.
2. Use the earliest hour (`Math.min(...cadence.hours)`) for the window opening.
3. `repair retry ID` loads that source's pending file directly by path and refuses whenever it has `commit`, regardless of key or fingerprint.

Each change needs an offline test that fails before and passes after. Change nothing outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test --path-ignore-patterns='ops/tiki/**'`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 150 words: commit IDs, one line per item with its test name, check summaries.
