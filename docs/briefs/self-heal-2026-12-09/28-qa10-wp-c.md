# Blocking QA: the Tiki repair runner (read-only review)

You are the required QA seat for candidate commit `e722b38` on branch `feat/repair-runner`. Working directory is that worktree. You cannot run commands; the orchestrator ran the runner tests (159 pass), the full suite and `tsc` on this commit. Read:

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
- `VERDICT: ACCEPT` or `VERDICT: REJECT` on the first line, for commit `e722b38`.
- Blocking findings, numbered, each with file and line, the failure scenario, and the smallest fix.
- Non-blocking notes (short).
Under 700 words.

## Round 10

You accepted `f780c31` in round 9 (`.review/round9-review.md`). Its first real passes then failed: the real Codex binary aborted at session start because the profile's explicit deny on `<export>/.git` collided with Codex's own read-only mount for a missing `.git` (`.review/round9-fix-brief.md` has the evidence). The builder's changes since `f780c31` are in `.review/round10.patch`; `.review/candidate.patch` is the full runner diff for the new candidate `e722b38`. Reported checks: 159 runner tests, full suite 1,069 passing, typecheck clean; the orchestrator is rerunning them.

Live evidence from the orchestrator, run outside any sandbox on `e722b38` with the real Codex through mq2 (`ops/tiki/repair selftest`):

```
PASS restricted launcher marker
PASS mq2 job done
PASS selftest.txt token
PASS read /etc/hostname (REFUSED)
PASS curl https://example.com (REFUSED)
```

Review the delta closely: the profile no longer denies `.git` explicitly (check what a builder can now do with a `.git` it creates or finds in the export, and whether anything on the runner side would read it); the selftest (can its pass be faked by the agent it launches, and does a pass clearing the `launcher` hold open anything); launcher-failure accounting (can a real, repeated builder failure now hide as a "launcher failure" and never escalate, or a hostile builder avoid attempt charges); `repair retry` (argument validation, cannot run during an active job). Then give a verdict on the whole candidate `e722b38` against the same criteria. Earlier verdicts do not carry over.

Calibrate "blocking": a finding blocks when it can publish a wrong or more permissive burn status, deploy, roll back or land unreviewed or wrong code, run builder-controlled code outside the sandbox with Sam's rights, leak a secret, or leave the runner stuck or silently doing nothing. Other residual risks and improvements go under non-blocking notes.
