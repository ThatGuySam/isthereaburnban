Built the Tiki repair runner and pushed four commits to `feat/repair-runner`. The remote tip is `ae67976`, and the worktree is clean.

The pass reads coverage, updates handoffs, probes due sources, and runs the Worker normalizer locally. Candidates that still need repair go through the mq2 builder, static checks, read-only reviewer, and queued tests in that order. The first landing requires approval of the reviewed tree. The runner also writes daily digests and verifies accepted repairs against post-deploy coverage. [Runner and operator docs](/home/tiki/Code/.itabb-wp-c/ops/tiki/README.md) · [Source CLI](/home/tiki/Code/.itabb-wp-c/scripts/run-source.ts)

**Verification**  
All 28 runner tests and `bunx tsc --noEmit` passed. No `tsconfig.json` change was needed. The benchmark passed, and the full suite passed 912 tests on retry after an Iowa fixture timing failure.

**Trimmed live output**

```text
$ bun scripts/run-source.ts tx
{"ok":true,"rows":[{"fips":"48001","county":"Anderson County","status":"none"}, …]}
```

Texas returned 254 rows.

```text
$ ops/tiki/repair status
Lock: free
Handoffs: none
Last pass: none
Awaiting deploy: none
Builds left today: 6 of 6

$ ops/tiki/repair run --dry-run --source ia-cedar-ema
ia-cedar-ema: probe HTTP 200, local ok
ia-cedar-ema: local run passed, waiting for another slot
```

`AUTO_DEPLOY` defaults to `0`. A deploy regression records a hold for operator rollback because direct Wrangler calls are excluded. Timer attachment and the first live repair remain in WP-D.