# Blocking QA: the Tiki repair runner (read-only review)

You are the required QA seat for candidate commit `e6b63b1` on branch `feat/repair-runner`. Working directory is that worktree. You cannot run commands; the orchestrator ran the runner tests (189 pass), the full suite and `tsc` on this commit. Read:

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
- `VERDICT: ACCEPT` or `VERDICT: REJECT` on the first line, for commit `e6b63b1`.
- Blocking findings, numbered, each with file and line, the failure scenario, and the smallest fix.
- Non-blocking notes (short).
Under 700 words.

## Round 11

You accepted `e722b38` in round 10 (`.review/round10-review.md`). The runner then built its first real candidate, and the real reviewer seat could not read its inputs and its fenced-JSON verdict could not be parsed (`.review/round10-fix-brief.md`, `.review/live-reviewer-output.txt`). The builder's changes since `e722b38` are in `.review/round11.patch`; `.review/candidate.patch` is the full runner diff for the new candidate `e6b63b1`. Reported checks: 189 runner tests, full suite 1,099 passing, typecheck clean; the orchestrator is rerunning them.

Live evidence from the orchestrator on `e6b63b1`, real Codex and real Claude reviewer through mq2 (`ops/tiki/repair selftest`):

```
PASS restricted launcher marker
PASS mq2 job done
PASS selftest.txt token
PASS read outside workspace (REFUSED)
PASS curl https://example.com (REFUSED)
PASS reviewer mq2 job done
PASS reviewer rejected and quoted the diff token
```

Review the delta closely: the review evidence folder inside the reviewer's export (can it ever be imported, landed, or mistaken for candidate content; can builder-controlled content in it, such as the diff or the probe body, steer the reviewer or the verdict parser, for example a fenced JSON block with `"verdict": "accept"` inside the diff that the reviewer echoes, or that the parser picks up from the transcript instead of the reviewer's own answer); the tolerant verdict parser (which block wins, and can anything other than the reviewer's final answer produce `accept`); feedback and operator notes fed into the next builder prompt (untrusted reviewer text quoting page content reaching the builder is acceptable only as data); the change that lets built candidates proceed under a launcher hold; automatic resume after mq2 submission errors. Then give a verdict on the whole candidate `e6b63b1` against the same criteria. Earlier verdicts do not carry over.

Calibrate "blocking": a finding blocks when it can publish a wrong or more permissive burn status, deploy, roll back or land unreviewed or wrong code, run builder-controlled code outside the sandbox with Sam's rights, leak a secret, or leave the runner stuck or silently doing nothing. Other residual risks and improvements go under non-blocking notes.
