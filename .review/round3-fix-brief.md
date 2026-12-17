# Brief: WP-C fix round 3 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`. Candidate `d1c775a` was rejected. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/13-qa3-wp-c.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder and never commit it.

Three review rounds have each found another way for a builder to influence git or files the runner later trusts. Stop patching cases one by one and remove the shared surface. Orchestrator decisions:

**A. The builder never shares a git directory with the runner.**
- The builder works in a throwaway copy: a plain directory populated from the base commit with `git archive <base> | tar -x` (or an equivalent export), plus its own fresh `git init` only if the Codex harness needs a repository to run. It has no link to the main repository's `.git`, no worktree entry, and nothing it writes there is ever executed or parsed by git on the runner's side.
- The builder does not commit and does not push. The builder prompt changes accordingly.
- After the builder exits, the runner never runs `git` (or any other tool that reads configuration) with the builder's directory as its working directory or git directory. It reads plain files only: walk the builder directory without following symlinks, take regular files under the allowlisted paths (`src/worker/sources/**`, `src/data/states.json`, `docs/fetchers-log.md`), reject symlinks, special files and anything oversized, and copy those files into a fresh runner-owned worktree created from the same base. Deletions are computed by comparing against the base's file list for the allowlisted paths. Any change outside the allowlist is detected by comparing content hashes of the remaining files with the base export and fails the static gate.
- The diff, the static gate, the reviewer, the executed gate and the landing all operate on that runner-owned candidate worktree. The git metadata snapshot stays as a second check, but the design no longer depends on it.
- The same rule for the reviewer and for the executed gate: after either has run with write access to a directory, the runner does not execute anything from that directory outside the sandbox.

**B. Deploy runs from a tree no sandboxed process could write.** After the deploy gate passes, remove that worktree, create a fresh one at the same commit, verify `node_modules` is the expected link, and run `bun run deploy` there. The gate result still comes from the trusted result file.

**C. Deploy problems are reported, never fatal to the pass.** `runPass` catches deploy errors, records `deploy: blocked (<reason>)` in the digest, lists any hold under `deploy/` in every digest and in `repair status`, and continues to the digest step. Add `OnFailure=` nothing; instead make a crashed pass visible in `docs/repair-status.md` on the next pass.

Also:
- An attempt is counted once the builder launcher started, including when it timed out or crashed, so a failing builder reaches `needs-sam`. A deferral for lack of time after the builder finished keeps the builder's candidate (saved as a patch in the pass directory) and resumes at review on the next pass without a new build or a new attempt.
- Time windows: a builder is queued only when builder + reviewer + gate limits fit in the time left with margin; deploy starts only when gate + deploy fit (about 55 minutes).
- "Manual" is derived from the registry diff (the source's entry became `mode: "manual"`), not from output of candidate code.
- A hand-run `ops/tiki/repair deploy` can proceed past a recorded landing mismatch with an explicit `--force-reviewed` style flag that names the commit; the automatic path cannot.
- When the base moved but no file the candidate touches changed, land without rerunning review (the reviewed diff is unchanged); rerun only the executed gate. Record this in the README.
- Hash files referenced by `include.path` is unnecessary once A is in place; say so in the README's threat notes, with the residual risks the reviewer listed (gate sandbox has no network namespace; live `ok` comes from candidate code after review).
- One test failed in the orchestrator's unsandboxed full-suite run of `d1c775a` (945 pass, 1 fail; the name was not captured). Run the full suite three times, identify any test that fails intermittently, and fix the cause in tests you own or report it if it is outside `ops/tiki/**`.

Each change needs an offline test that fails before and passes after. Do not change anything outside `ops/tiki/**` and `scripts/run-source.ts`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 350 words: commit ids, how the builder directory is created and how its output is imported, one line per item with the test name, the flaky test answer, check summaries, anything not done and why.
