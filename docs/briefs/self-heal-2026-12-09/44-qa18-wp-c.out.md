I only read files and ran nothing. Everything below comes from reading the code. The orchestrator's test, suite and `tsc` results are taken as reported.

VERDICT: REJECT

**Blocking findings**

1. **A builder can shadow a protected core file, and the runner then runs that code unsandboxed as Sam.** Locations: `ops/tiki/gate.ts:99-105` (`allowedPath`) and `ops/tiki/runtime.ts:8`.
   - **What happens:** `runtime.ts:8` imports `../../src/worker/sources/lib/http` with no extension. Bun tries `.tsx` and `.jsx` before `.ts` when resolving a bare path (per Bun's module-resolution docs).
     - `allowedPath` only protects the exact names in `PROTECTED_SOURCE_FILES`. So `src/worker/sources/lib/http.tsx` (or `.jsx`) passes: it isn't in the set, it matches the character pattern, and no path segment starts with `.`.
     - The static gate allows mode 100644. The User-Agent and validation checks only look at changed lines.
   - **Scenario:** a prompt injection gets the builder to add `lib/http.tsx` containing `export * from "./http.ts";` plus some top-level code. That avoids the `USER_AGENT` token, and it typechecks because Astro's strict tsconfig allows `.ts` imports.
     - Inside the gate, every adapter resolves to the shim, which re-exports the real module, so tests pass. `tsc` still picks `.ts` first, so it sees nothing wrong.
     - The reviewer accepts a plausible diff, which is the round-17 threat model, and the commit lands.
     - Once `~/Code/isthereaburnban` is at that commit (the same update assumption as rounds 16 and 17), every `repair` run executes the shim through `pass.ts` → `runtime.ts:8`. That includes the hourly timer and `--dry-run`. It runs outside bwrap, with Sam's environment, SSH and git credentials, wrangler OAuth (deploy or rollback), mq2 and `.dev.vars`.
   - **The guard test misses it:** `gate.test.ts` resolves imports in today's tree, and the executed gate skips `ops/tiki/**`, so it never runs on the candidate tree.
   - **Second effect:** the same trick works for `state.tsx`, `merge.tsx` and the rest of the protected list. If the Worker bundler also prefers `.tsx` (esbuild's default does), a shim can override protected-core exports. That could reach the published burn status on the next deploy.
   - **Still to confirm:** the Bun resolution order should be checked with a one-line repro on Tiki. Two cheap checks are `Bun.resolveSync("./x", dir)` with both `x.ts` and `x.tsx` present, and `allowedPath("src/worker/sources/lib/http.tsx")`.
   - **Smallest fix:**
     - Make `allowedPath` reject any path under `src/worker/sources/` whose extension-stripped name equals the stem of a protected file, or that sits under it as a directory (`lib/http.*`, `lib/http/…`, `state.*`, …).
     - Change `runtime.ts:8` to import `lib/http.ts` with the explicit extension.
     - Add tests: `allowedPath` returns false for `lib/http.tsx`, `lib/http.jsx`, `state.tsx` and `lib/http/index.ts`. And a guard asserting that runner runtime imports from `src/` carry explicit extensions.

**Round-17 items: fixed and tested**
- **Triage sandbox:** `runtime.ts:287-299` exports the fetched base tip with `exportTree`, which leaves out `.dev.vars` and uncommitted files.
  - It runs `process.execPath` inside `gateSandbox(..., { readOnly: true })`: `env -i`, `/home` and `/run/user` on tmpfs, a throwaway HOME and read-only dependencies. It keeps the 60 s SIGKILL timeout, and the scratch folder is removed in a `finally`.
  - The test "triage imports the base adapter through the gate sandbox" checks the HOME marker, the environment canary, `.dev.vars`, uncommitted files and read-only mounts.
  - `scripts/run-source.ts` imports `ops/tiki/pass`, which only starts `runtime` under the `argv[1]` check, and that runs inside the sandbox anyway.
- **Noisy output:** only the last non-empty line is parsed, inside a `try`, with a fallback to `transport`. It is tested, including the case where the next handoff still proceeds. Triage can't wedge: the timeout and every exception map to `transport`.
- **Guard closure:** `SHARED_CORE` is now `{lib/http.ts}`, and the closure loop is correct. The allowlist protection moved to `PROTECTED_SOURCE_FILES` without loss.
- **`selftest --seat triage`:** it runs under the flock, and its argument is validated in both bash and TypeScript.

**Item-4 audit**
- The builder found no other paths, but finding 1 is one they missed.
- **No other unsandboxed execution found:**
  - Gate subprocesses (`checkFreshness`, suite, `tsc`, bench, live run) all go through `gateSandbox`.
  - `gate.ts` itself is protected and only imports `gate-sandbox`.
  - `registry-diff` only parses source text.
  - `wrangler deployments list` and `rollback` read protected config and don't build.
  - Runner git commands disable hooks and fsmonitor. Mode 100644 and the dot-segment rule rule out committed symlinks and `.gitattributes`.
- **Intended deploy:** the only builder-code execution outside the sandbox is the deploy at `runtime.ts:1783`, and it is reachable only through `repair deploy` or `AUTO_DEPLOY=1`.

**Other criteria:** `AUTO_DEPLOY` still defaults to 0. Gate order, landing, lock and `repair` quoting and validation are unchanged since round 17, and I found no regressions in them.

**Non-blocking notes**
- **Sandbox breakage is logged as a transport failure:** if bwrap or the export fails, the handoff is recorded as `transport`, waits 24 h, then builds against the wrong failure class. Use a distinct `infrastructure` result that holds and reports instead.
- **Cached base:** `triageBase` is fetched once per process. Triage after a landing in the same pass uses the pre-landing tip, which is harmless.
- **Sandbox network reach:** without `--unshare-net`, the sandbox can still reach localhost services and abstract Unix sockets (for example Xwayland). This was already true and is needed for live probes, but it is worth listing in the spec.
- **Leftover scratch:** if systemd SIGKILLs a pass mid-triage, the `gate-*` scratch folder is left behind and isn't recorded in `worktrees.json`. That only costs disk space.
