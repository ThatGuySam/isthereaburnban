I've finished reading. As in round 19, this session gave me no file-writing or ExitPlanMode tool, so this review is my only output.

VERDICT: ACCEPT

I only read files; I ran nothing. Test, suite and `tsc` results are as the orchestrator reported them.

**Blocking findings**

None.

**The grammar matches the brief** (`ops/tiki/gate.ts:95-145`)
- **Banned everywhere:** any path with a `node_modules` segment (`:123`). Agent-instruction and `ops/tiki` paths are rejected first.
- **Editing in place:** a path must exist in the base, pass the extension rule, not be protected, and not sit under a base stem or file (`:131-135`). Existing data files outside `fixtures/` stay non-editable, as before.
- **New code:** the name must match `^[a-z0-9][a-z0-9-]*(\.test)?\.ts$`, which also rules out `.d.ts`, `_test`, `.spec` and uppercase. `index` is refused, the stem must not be reserved, and the directory must already exist in the base (`:136`, `:143-144`). Code never gets a new directory, and `.ts` inside `fixtures/` fails the data-extension rule.
- **New fixtures:** they go under `<existing top-level dir>/fixtures/`, every part must match `FIXTURE_PART` with no `..`, the four config names are refused, and the data extension is required (`:139-141`).
- **One decider, one base:**
  - The static gate builds its base from `ls-tree <base>` (`:182`, `:191`).
  - Import builds it from a `git archive` export of the same `base` (`workspace.ts:92`, `:101`). The only nested `.gitattributes` holds `*.pdf binary`, not `export-ignore`, so both views agree.
  - Landing commits `pending.paths`, which come from the static gate (`runtime.ts:1500`).
  - A saved patch is re-applied and goes through `staticGate` again (`:1366-1370`).
- **`-f` is gone:** `git add --literal-pathspecs -- <paths>` (`runtime.ts:1362`). Since git 2.0 a plain `git add <path>` also stages deletions. An ignored path now fails and the handoff stays open with the reason.
- **Tree recheck:** `write-tree` equals `pending.tree` before commit (`:1498`), and `reviewedCommit` still compares tree and parent afterwards (`:1502`).

**Ways to load something other than the reviewed file: all closed**
- **Bare imports:** the `node_modules` ban stops them. `tsconfig.json` has `paths` only for react/preact, mapped into root `node_modules`, and no `baseUrl`. Root `package.json`, `bunfig.toml` and tsconfig can't be written.
- **Shadowing a file or directory:** base stems are reserved, a file can't replace a directory or the other way round, and no `index.*`, `package.json` or `.d.ts` exists under `src/worker/sources`.
- **Config files the resolvers read:** dotfiles, which covers `.env`, `.npmrc` and `.gitattributes`, are refused. So are the four config names. No other nested file affects Bun, tsc, esbuild or wrangler, since wrangler finds its config from the working directory.
- **Agent instructions:** new names must be lowercase, and Linux is case-sensitive. That rules out new `AGENTS.md`, `CLAUDE.md` and `CLAUDE.local.md`; the lowercase spellings are caught as well.
- **Auto-discovery:** `src` and `scripts` have no glob imports or `readdirSync` over sources. Bun only collects `*.test|spec` and `_test|_spec` files, and of those a builder can only add `.test.ts`, under the grammar above.
- **Unsandboxed runner:** it imports only `lib/http.ts`, which is protected and imports nothing. The `staleMs` check (`checkFreshness`), triage, the regression run and the live run all go through `gateSandbox`.

**Rest of the candidate**
- The delta is limited to `allowedPath` and `baseSourcePaths`, the add line, the `write-tree` check, the builder prompt and tests.
- Unchanged and rechecked where it touches the delta: gate order (static, review, executed), `AUTO_DEPLOY` defaulting to 0 with deploy only via `repair deploy` or the switch, the lock, `--no-renames`, the mode check, disabled hooks and fsmonitor, and the `repair` script's argument checks and quoting.
- A `git add` error lands in the generic `wait` path. The handoff stays open with the reason, and the 3-attempt limit still applies, so it can't loop forever.

**Non-blocking notes**
1. **Fixture paths that `.gitignore` drops:** `.gitignore` ignores any path segment named `dist`, but `FIXTURE_PART` allows one, e.g. `ct/fixtures/dist/x.html`. `git add` then fails and burns a builder attempt. Fix: reject a `dist` segment in `allowedPath`, or mention it in the prompt.
2. **New file named like a base directory:** a new `.ts` whose stem matches a base directory is allowed, e.g. `src/worker/sources/lib.ts` or `ct/nested.ts`. It's harmless today because there is no `index.*`, but adding one later would make it a shadow. One clause fixes it: `base.directories.has(stem(relative))`.
3. **Type-only loosening:** a new non-test `.ts` can still carry `declare global` or `declare module` and loosen `tsc`. This affects types only, not runtime.
4. **Top-level code files:** `parts.length === 1` allows new code directly in `src/worker/sources/`. That's a fair reading of an empty `<dir...>` in the brief, but say so in the prompt if it's intended.
5. **Prompt wording:** the prompt says "Edit the existing README or create `readme.md`". If a base `README.md` exists, a builder that creates `readme.md` instead gets two notes in one folder. It's harmless, but the prompt could prefer the existing file.
