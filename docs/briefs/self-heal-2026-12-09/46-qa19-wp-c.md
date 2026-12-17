# Blocking QA: the Tiki repair runner (read-only review)

You are the required QA seat for candidate commit `a150bae` on branch `feat/repair-runner`. Working directory is that worktree. You cannot run commands; the orchestrator ran the runner tests, the full suite and `tsc` on this commit. Read:

- `.review/common.md` (safety rules, they outrank everything)
- `docs/self-heal-spec.md` (sections "Handoff feed and contract", "Runner on Tiki", "So it doesn't break again", and the amendments at the end, which override the body)
- `.review/candidate.patch` (the full runner diff) and the files under `ops/tiki/` and `scripts/run-source.ts`.

This runner will run unattended every hour on Sam's desktop. It starts model agents that read untrusted publisher web pages and then edit code that tells the public whether they may burn. Review it as the last line of defence.

Acceptance criteria:
1. Fidelity to the spec and amendments: handoff thresholds, dedupe, attempts and backoff, terminal states, gate order (static checks, then reviewer, then executed tests), seats exactly as amended and only through `mq2`, budgets, digest without a secret, post-deploy verification.
2. Nothing in a default pass can touch production: `AUTO_DEPLOY` defaults to 0, and deploy is reachable only by hand or that switch.
3. The static gate cannot be bypassed: path allowlist is computed against the right base and covers renames, deletions, symlinks and files outside the worktree; validation-removal and `staleMs` checks do what they claim; a builder cannot edit the gate, prompts, tests' runner config, `package.json` or git hooks and still land.
4. Landing is safe: only a reviewed tree lands (the tree the reviewer saw is the tree that is committed), the base is rechecked, nothing is force-pushed, other sessions' files in the main checkout are never swept in, worktrees and branches are cleaned up, and a crash mid-pass leaves a state the next pass recovers from.
5. Untrusted input: coverage JSON fields, source ids, probe bodies and agent output are never interpolated into a shell command or a path without validation; prompts mark page content as data; no secret or `.dev.vars` reaches an agent.
6. Failure handling: a seat at a hard limit or a failed mq2 job leaves the handoff open with a reason and never substitutes a model; the lock prevents overlapping passes; the pass finishes within the systemd timeout.
7. Shell script quality in `ops/tiki/repair` (quoting, `set -euo pipefail`, argument validation).

Hunt for real defects and name the scenario. Do not report style preferences.

Output exactly:
- `VERDICT: ACCEPT` or `VERDICT: REJECT` on the first line, for commit `a150bae`.
- Blocking findings, numbered, each with file and line, the failure scenario, and the smallest fix.
- Non-blocking notes (short).
Under 700 words.

## Round 19

Your round 18 review of `d422430` is `.review/round18-review.md` (REJECT: a builder could add `lib/http.tsx`, which Bun resolves before `lib/http.ts`, so the unsandboxed runner would run it; the orchestrator confirmed both halves on Tiki). The fix brief is `docs/briefs/self-heal-2026-12-09/45-fix18-wp-c.md` (it widens your fix to an extension allowlist and stem shadowing), the builder's report `docs/briefs/self-heal-2026-12-09/45-fix18-wp-c.last.md`, the delta `.review/round19.patch`; `.review/candidate.patch` is the full runner source at `a150bae`.

Verify the blocking finding and the brief's items are fixed and tested. Try other ways a candidate could make the unsandboxed runner or the Worker build load a file other than the reviewed protected one: other extensions, `index` files, directories, `package.json` `exports`/`imports`, `tsconfig` paths, bunfig, case-only name differences, Unicode look-alikes. Check the new code for new defects, then give a verdict on the whole candidate `a150bae` against the same criteria. Earlier verdicts do not carry over.

Calibrate "blocking": a finding blocks when it can publish a wrong or more permissive burn status, deploy, roll back or land unreviewed or wrong code, run builder-controlled code outside the sandbox with Sam's rights, leak a secret, or leave the runner stuck or silently doing nothing. Other residual risks and improvements go under non-blocking notes.
