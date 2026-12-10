# Brief: WP-C fix 9, the real Codex launcher fails to start (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner` (fast-forwarded to `v2-cloudflare`, which has the accepted runner `f780c31`). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

## What happened live (2026-12-10 12:40 and 13:40 UTC, timer now detached)

Both real builder jobs (mq2 q5770 for `ms`, q5802 for `ak-dnr-permit-zones`) failed at session start, before any model turn. From `~/.local/state/machine-queue-v2/jobs/q5802/agent.stderr.log`:

```
ERROR codex_core::session: Failed to create session: failed to load AGENTS.md instructions for environment `local`: fs sandbox helper failed with status exit status: 1: bwrap: Destination is not a file /home/tiki/Code/.itabb-repair/ak-dnr-permit-zones-1796910007322-builder/.git
Error: thread/start: thread/start failed: error creating thread: ... (code -32603)
```

The export has no `.git` entry. The permissions profile built in `builderOptions` (`ops/tiki/runtime.ts`) contains `"<workspace>/.git" = "deny"`. The orchestrator's guess: Codex's own protection of `.git` in a writable root and this explicit deny conflict, or a deny on a path that does not exist cannot be mounted. Removing that line makes the offline test "an interrupted builder uses an attempt only after launch" fail, so the test encodes it. The offline tests never ran the real Codex binary, so this was not caught. Each failed start also created the `.started` marker, so it was charged as an attempt and a daily build.

## Fix

1. Find the real cause. Read the Codex permissions documentation (https://learn.chatgpt.com/docs/permissions and the installed CLI's `codex exec --help`; do not list or use any model other than the `gpt-6.2-sol` id already in the runner) and decide the correct way to keep the builder from creating or using a git directory in its export: for example create an empty regular file or directory placeholder at `.git` in the export before launch so the deny has a target (and make the import ignore exactly that placeholder), or drop the explicit rule if Codex already protects it. Keep the builder without network access and without reads outside the allowed paths.
2. Add `ops/tiki/repair selftest`: it builds a tiny throwaway export, submits the real restricted launcher through `mq2 agent codex --edit --model gpt-6.2-sol` exactly as a repair does, with a fixed prompt that asks the agent to (a) write a given token into `selftest.txt` in the workspace, (b) try to read `/etc/hostname` outside the allowed paths and report whether it could, (c) try `curl -sS -m 5 https://example.com` and report whether it could. The runner then checks the marker, that the job ended `done`, that `selftest.txt` has the token, and prints the agent's answers for (b) and (c) with PASS or FAIL (both must be refused). It must not use a secret file as the canary. You cannot run this from inside your own sandbox; the orchestrator will run it. Make its output short and unambiguous, and make it exit non-zero on any failure.
3. A builder job that fails before its first model turn (session start error, launcher error, exit within about 90 seconds with empty output) is a launcher failure, not a repair attempt: it is not charged as an attempt or a daily build, the runner records a `launcher` hold that stops further builds (monitoring continues), and the digest and `repair status` show the first lines of the job's stderr. The hold clears when `repair selftest` passes.
4. Add `ops/tiki/repair retry <id>`: clears a handoff's attempts and `nextAttemptAt` after an operator fixes an infrastructure problem (validates the id against the handoff files; refuses while a job for it is active).
5. Fix non-blocking notes from the round 9 review (`docs/briefs/self-heal-2026-12-09/26-qa9-wp-c.out.md`): keep the hold set and the daily digest date in separate records; never publish a local filesystem path to `docs/repair-status.md`; a queued automatic deploy with an active mq2 job is not shown as a hold; a notify hook error does not hide the publish error.

Each change needs an offline test (the selftest's checking logic with an injected mq2). Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 300 words: commit ids, the cause with its source, one line per item with the test name, check summaries, anything not done and why.
