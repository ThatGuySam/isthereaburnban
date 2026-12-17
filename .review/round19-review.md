VERDICT: REJECT

I only read files; I ran nothing. Test, suite and `tsc` results are as the orchestrator reported them.

**Blocking findings**

1. **A builder can replace the `zod` dependency for every adapter by planting `src/worker/sources/node_modules/zod/index.ts`.**
   - **Where:** `ops/tiki/gate.ts:115-122` (`allowedPath`) and `ops/tiki/runtime.ts:1362`.
   - **Why it gets through:**
     - `node_modules` is an ordinary path segment, so the allowlist accepts it: it doesn't start with `.` or `-`, it ends in `.ts`, and `node_modules/zod` isn't a base stem.
     - `.gitignore` lists `node_modules`, but `runtime.ts:1362` runs `git add -A -f`, which commits ignored paths anyway.
   - **Why it loads:** about 28 builder-editable adapters and `lib/*` helpers `import { z } from "zod"`. Bun and esbuild resolve a bare import by walking up through each `node_modules` folder from the importing file, so they find the planted folder before the root one. `tsc` resolves it the same way.
   - **Scenario:**
     - A prompt injection gets the builder to add the shim. It re-exports the real zod from its absolute path, but makes `parse` and `safeParse` accept anything when `typeof Bun === "undefined"`, which is true under workerd and false under Bun.
     - Every executed gate runs under Bun (tests, live run, bench), so all of them pass.
     - The validation-removal check only counts removed lines in changed files. No adapter changes, so it sees nothing.
     - The reviewer is shown one "vendored" file, which is the round-17 threat model.
     - After the next deploy, every zod-validated adapter accepts changed or garbled publisher JSON. That turns schema drift into published statuses, possibly more permissive ones, with no adapter in the diff.
   - **Why it matters for the criteria:** this is a dependency change that bypasses the `package.json` protection (criterion 3), and it can lead to a more permissive published status.
   - **Not affected:** today no protected file and nothing in the runner imports a bare package, so nothing runs unsandboxed through this.
   - **Still to confirm:** `allowedPath("src/worker/sources/node_modules/zod/index.ts")` should return true, and `Bun.resolveSync("zod", "src/worker/sources/ar")` should resolve to the planted file. Both are one-liners on Tiki.
   - **Smallest fix:**
     - In `allowedPath`, reject any path segment `node_modules`.
     - Also reject the base names `package.json`, `tsconfig.json`, `jsconfig.json` and `bunfig.toml` anywhere. These can only appear under `fixtures/` today, but they are resolver config.
     - Test: `allowedPath` returns false for `node_modules/zod/index.ts`, `node_modules/zod.ts`, `ct/node_modules/x/index.ts` and `xx/fixtures/package.json`.

**Round-18 finding and brief items: fixed and tested**
- **Code extensions:** outside `fixtures/`, builder files must end in `.ts`. Inside `fixtures/`, only `html|json|txt|xml|csv|pdf|md` are allowed, which is the same set as before. Tested by "allowlist accepts only TypeScript source and the existing fixture data extensions".
- **Stem shadowing:** a new path is rejected if its stem matches a base module stem or a protected stem, or if it sits under one as a directory. The exact existing file stays editable. The base comes from `ls-tree <base> -- src/worker/sources/` in `staticGate`, and from the base map in `importBuilderFiles`. Tested by "static gate reserves module stems from the base tree" and the fixture-preservation test.
- **Explicit `.ts` in the runner:** `runtime.ts:8` now imports `lib/http.ts`, and the `checkFreshness` probe imports `registry.ts`. The guard test now covers explicit extensions and the freshness probe script.
- **Triage `infrastructure` result:** the sandbox prints a start marker, and output without it is classified as infrastructure. `command()` doesn't trim output, so a clean adapter run with no output still counts as started. The handoff holds, retries hourly, appears in `repairHolds` and is published. Both the export and bwrap failure paths are tested, including recovery back to `transport`.

**Other resolution routes checked, none open**
- **Other extensions:** blocked.
- **`index` files:** there are none under `src/worker/sources`, and new `x/index.ts` under a base stem is reserved.
- **Directories:** a file can't replace a directory or the other way round (checked in `workspace.ts:109-113` and by the directory loop).
- **`package.json` `exports`/`imports`, `tsconfig` paths, bunfig:** the root files can't be written. Nested config is only possible under `fixtures/`, which holds no code, and `ut/fixtures/county/permit-config.js` is read as text. Finding 1 closes this route anyway.
- **Case-only differences:** Linux resolves names case-sensitively.
- **Unicode look-alikes:** the ASCII character check rejects them.
- **`http.ts.ts` and `.d.ts`:** Bun never tries these names for an import.
- **Type-only `src` imports in `pass.ts` and `runtime.ts`:** erased at runtime.

**Whole candidate**
- `AUTO_DEPLOY` still defaults to 0, and deploy is reachable only through `repair deploy` or `AUTO_DEPLOY=1`.
- The diff uses `--no-renames`, the file-mode check is unchanged, and git hooks and fsmonitor stay disabled.
- Since `d422430`, the round-19 patch changes nothing in gate order, landing, the lock, budgets or the `repair` script. I found no regressions in them.

**Non-blocking notes**
- Existing non-fixture data such as `ct/*.json` and the fixture `ut/.../permit-config.js` can no longer be edited by a builder. Repairs that need them will hold for Sam.
- A new fixture can't share a stem with an existing data fixture (for example `page.html` beside `page.json`). The rule is intentional but will surprise builders, so the builder prompt should say so.
- A `.d.ts` file could add `declare module` overrides that loosen `tsc`. That only weakens type checking, not runtime behaviour, but rejecting `.d.ts` costs nothing.
- If bwrap stays broken, every due handoff uses a probe slot every hour while held. That's harmless, but one global hold would read better in the digest.

Plan mode was on, but I had no file-writing or ExitPlanMode tool in this session, so this review is my whole output and I didn't create a plan file.
