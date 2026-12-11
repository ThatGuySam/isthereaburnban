Pushed `8dcfe79`, `4004a6b`, `9665fa1`, and `d422430` to `feat/repair-runner`.

1. **Sandbox** — `triage imports the base adapter through the gate sandbox` verified the committed export, isolated HOME, cleared environment, and read-only mounts. `triage selftest runs the source with a throwaway HOME` passed offline, and the live NWS selftest passed.
2. **Output** — `triage parses only the last non-empty line and continues` verified that noisy stdout parses and malformed output becomes a transport failure while the next handoff proceeds.
3. **Import guard** — `runner runtime imports stay in ops/tiki, shared core, or packages and shared core stays closed` verifies relative import closure. The sandbox test covers the `scripts/run-source.ts` entry point.
4. **Execution audit** — Found no additional unsandboxed builder-code execution. Git, mq2, tar, and registry inspection handle data. Curl fetches HTTP. Wrangler history and rollback use existing remote versions. Launcher, config, and notification code are protected or operator-controlled.

**Checks** — 238 runner tests passed. All 910 project tests passed on retry after an Iowa CPU-budget failure. TypeScript and the source benchmark passed.