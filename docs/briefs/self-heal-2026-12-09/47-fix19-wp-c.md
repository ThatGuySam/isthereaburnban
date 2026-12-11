# Brief: WP-C fix 19, a positive path grammar for candidates (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`, HEAD `a150bae` (fix 18). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Opus QA round 19 rejected `a150bae`: read `docs/briefs/self-heal-2026-12-09/46-qa19-wp-c.out.md`. The orchestrator confirmed on Tiki that `allowedPath` returns true for `src/worker/sources/node_modules/zod/index.ts`, `src/worker/sources/ct/fixtures/package.json` and `src/worker/sources/x.d.ts`. Rounds 16–19 each found a new way to make code load a file other than the reviewed one. Patching one name at a time is not converging. Replace the denylist style with a positive grammar: anything not described below is rejected.

## Fix

1. **Positive grammar in `allowedPath` (and wherever the static gate and `importBuilderFiles` decide what a candidate may write).** A candidate path is allowed only if it is one of:
   - an existing file in the base tree that is allowed today (editing in place), or
   - a new code file `src/worker/sources/<dir...>/<name>.ts` or `<name>.test.ts`, where every directory in `<dir...>` already exists in the base tree, `<name>` matches `^[a-z0-9][a-z0-9-]*$`, it is not `index`, it does not end in `.d.ts`, and its stem is not reserved (fix 18 rule), or
   - a new fixture file `<existing adapter dir>/fixtures/<sub...>/<name>.<ext>` with `<ext>` in the existing fixture set (`html json txt xml csv pdf md`), every `<sub>` and `<name>` matching `^[a-z0-9][a-z0-9._-]*$` without `..`, and the base name not one of `package.json tsconfig.json jsconfig.json bunfig.toml`. A new `fixtures/` directory may be created only directly under an existing adapter directory.
   - Additionally, reject any path with a segment `node_modules` anywhere, regardless of the rules above.
   - The existing docs entries the builder may append to (for example `docs/fetchers-log.md`) stay allowed exactly as today.
2. **No forced add.** Replace `git add -A -f` (`runtime.ts` around line 1362) with adding exactly the checked candidate file list, without `-f`, and assert afterwards that the staged tree equals the reviewed tree (it already checks the tree; keep that).
3. Builder prompt: state the grammar in two or three lines so builders don't waste attempts.
4. **Tests:** reject `node_modules/zod/index.ts`, `node_modules/zod.ts`, `ct/node_modules/x/index.ts`, `xx/fixtures/package.json`, `x.d.ts`, `ct/index.ts`, `newdir/a.ts` (directory not in base), `ct/Fire.ts`; accept editing `ct/fire-danger.ts`, a new `ct/fire-danger-split.ts` with its `.test.ts`, `ct/fixtures/fire-danger-2026-12-11.html`, and a new `fixtures/` directly under an existing adapter dir.

Each change needs an offline test that fails before and passes after. Change nothing outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test --path-ignore-patterns='ops/tiki/**'`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 200 words: commit IDs, one line per item with its test name, check summaries, anything not done and why.
