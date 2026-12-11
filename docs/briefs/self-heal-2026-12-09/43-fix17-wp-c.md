# Brief: WP-C fix 17, sandbox triage's live adapter run (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`, HEAD `ef1f0ce` (fix 16). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Opus QA round 17 rejected `ef1f0ce`. Read its review in full: `docs/briefs/self-heal-2026-12-09/42-qa17-wp-c.out.md`.

## Fix

1. **Blocking.** Triage's `bun scripts/run-source.ts <id>` (`ops/tiki/runtime.ts` around line 307) runs builder-editable adapter code unsandboxed in Sam's checkout with his environment. Run it instead on an `exportTree` export of the base commit in the pass folder (no `.dev.vars`, no uncommitted files), inside the existing `gateSandbox` wrapper (cleared environment, throwaway HOME, read-only `node_modules`, network kept because it is a live probe), with `process.execPath`. Keep the existing timeout. Add a test with a fixture adapter whose import writes a marker to `$HOME` and prints an environment canary: the marker must never appear in the real HOME and the canary must not reach the output. Make the `repair selftest` gate check or a new triage check exercise this path for real once (a known-good source id is fine; network must work, `$HOME` must not be the real one).
2. Triage tolerates noisy output: parse only the last non-empty stdout line as JSON, inside `try`; on failure fall back to the existing `transport` result with a reason, so one source can never wedge the pass.
3. Extend the import guard test: it also follows `scripts/run-source.ts`'s path by asserting triage goes through the sandbox wrapper, and asserts that every `SHARED_CORE` file has no relative import outside `SHARED_CORE`.
4. Search `ops/tiki/` for any other place the unsandboxed runner executes repository code from builder-editable paths (other than the intended deploy behind `repair deploy` / `AUTO_DEPLOY`, and the bench or gate that already run in the sandbox). Sandbox each one the same way, or list it in your report with why it is safe.

Each change needs an offline test that fails before and passes after. Change nothing outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test --path-ignore-patterns='ops/tiki/**'`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 200 words: commit IDs, one line per item with its test name, the list for item 4, check summaries.
