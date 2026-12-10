Pushed seven commits to `feat/repair-runner`: `47caa38`, `c6a6cd9`, `022e945`, `1bfe5c7`, `650d50a`, `089671f`, `3b90f60`. All changes are under `ops/tiki/`.

The builder receives a disposable `git archive` export with no Git directory. After it exits, the runner hashes plain files, rejects unsafe entries and out-of-scope changes, and imports allowlisted edits and deletions into a fresh runner-owned worktree. Review and gate jobs use separate disposable exports. Deploy uses a fresh checkout of the gated commit and verifies its dependency link.

**Offline regression tests**

- Builder isolation — `static import rejects builder output containing %s`
- Import and landing — `imports edits and deletions while reviewer and gate writes stay out of landing`
- Fresh deploy — `deploy uses a fresh worktree after the gate, including on unrelated tips`
- Deploy errors — `deploy errors reach the digest even when the deploy spent the pass budget`
- Hold visibility — `deploy holds appear in status and in each pass digest`
- Crash visibility — `an interrupted pass is published before the next pass can exhaust its budget`
- Attempt counting — `three launched builders that hit %s escalate`
- Deferral — `a time deferral saves the build and resumes at review with no new builder`
- Time windows — `the builder needs margin beyond the builder, review and gate limits` and `automatic deploy waits when the gate and deploy cannot both fit`
- Manual demotion — `the trusted gate result must agree with the registry diff (%s)`
- Reviewed override — `landing mismatch requires a manual override naming the reviewed deploy tip`
- Review reuse — `a failed push retries on the next pass without another builder (remote advanced=%s)`

**Checks.** `bun test ops/tiki` passed 74 tests. TypeScript and the source benchmark exited successfully. The three full suites had 959, 959, and 958 passes.

The third run’s sole failure was `reviewed Iowa rule fixtures fit the source CPU budget`. Butler measured 6.38 ms p95 against 5 ms. The test is outside scope, and the earlier unnamed failure remains unconfirmed. [Iowa test](/home/tiki/Code/.itabb-wp-c/src/worker/sources/ia/local-rules.test.ts:91)