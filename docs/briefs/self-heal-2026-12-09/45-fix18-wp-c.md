# Brief: WP-C fix 18, close module shadowing (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`, HEAD `d422430` (fix 17). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Opus QA round 18 rejected `d422430`. Read its review in full: `docs/briefs/self-heal-2026-12-09/44-qa18-wp-c.out.md`. The orchestrator confirmed both halves on Tiki: with `x.ts` and `x.tsx` side by side, `import "./x"` loads `x.tsx` under Bun; and `allowedPath` returns true for `src/worker/sources/lib/http.tsx`, `src/worker/sources/lib/http/index.ts` and `src/worker/sources/state.tsx`.

## Fix

1. **Blocking: code extensions.** In `allowedPath`, a builder may only add or change code files ending in `.ts` (tests are `.test.ts`). Reject `.tsx .jsx .js .mjs .cjs .mts .cts .json5 .node .wasm` and any other executable or module extension anywhere in a candidate, except data fixtures under a `fixtures/` directory, which keep their current allowed data extensions (check what they are today and keep exactly those; state them in your report). Also reject any candidate path whose extension-stripped path equals the stem of an existing module or protected file in the base, or that sits under such a stem as a directory (for example `lib/http/index.ts`, `state/index.ts`), unless it is that exact existing file.
2. **Explicit extensions in the runner.** Every runtime import in `ops/tiki/*.ts` that points into `src/` uses an explicit `.ts` extension. Extend the import guard test to assert this.
3. **Tests:** `allowedPath` rejects `lib/http.tsx`, `lib/http.jsx`, `lib/http.js`, `state.tsx`, `lib/http/index.ts`, a new `ct/fire-danger.mjs`, and accepts an ordinary new adapter `xx/new-source.ts`, its `.test.ts`, and a fixture `xx/fixtures/page.html`.
4. **Triage infrastructure failures** (round 18 note 1): if the triage sandbox or export itself fails (not the adapter), record an `infrastructure` result that holds and publishes, instead of `transport`.

Each change needs an offline test that fails before and passes after. Change nothing outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test --path-ignore-patterns='ops/tiki/**'`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 200 words: commit IDs, one line per item with its test name, the fixture extensions kept, check summaries.
