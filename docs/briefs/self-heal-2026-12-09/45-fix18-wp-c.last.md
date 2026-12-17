Pushed four commits to `origin/feat/repair-runner`. All changes are under `ops/tiki/`.

- `a9724b8` restricted builder code to `.ts` and reserved base module stems. Tests: `allowlist accepts only TypeScript source and the existing fixture data extensions` and `static gate reserves module stems from the base tree`.
- `ed9c8cc` pinned runner imports into `src/` to `.ts`. Test: `runner imports stay in approved locations, use explicit .ts under src, and keep shared core closed`.
- `3ca5b06` made triage export and sandbox startup failures publish a per-handoff infrastructure hold and retry after one hour. Test: `triage infrastructure failures hold and publish`.
- `a150bae` kept existing same-stem fixtures editable. Test: `allowlist preserves existing fixtures that share a module stem`.

Fixture extensions retained: `.html`, `.json`, `.txt`, `.xml`, `.csv`, `.pdf`, `.md`.

Checks passed: `bun test ops/tiki` (243), `bun test --path-ignore-patterns='ops/tiki/**'` (910), and `bunx tsc --noEmit`.