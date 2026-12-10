# Brief: WP-C fix 14, gate hold loop and rerun trust (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`, HEAD `30d938c` (fix 13). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Opus QA round 14 rejected `30d938c`. Its review is `docs/briefs/self-heal-2026-12-09/36-qa14-wp-c.out.md`; read it in full. The live selftest of all three seats passed, and `bun test ops/tiki` (218) and the filtered suite (910) pass.

## Fix

1. **Blocking: the gate hold can loop forever.** Allow at most one gate hold per saved candidate tree. Record the tree hash with the hold (in `pending` or `gate-hold.json`). If the same tree gets an infrastructure result again after its hold was cleared, take the normal failed path: charge the attempt and remove the pending candidate, so three such failures escalate to needs-Sam as usual. `repair retry ID` must also remove that handoff's pending candidate and any gate hold tied to it.
2. **Make the two checks agree.** Run the base comparison the same way the gate selftest does, as the full filtered project suite on the pristine base, not file by file. Only when that full base run fails on the same files counts as infrastructure.
3. **Rerun the full suite, not the parsed files** (review note 1). When the candidate's suite fails, rerun the whole filtered project suite once. The gate passes only if the full rerun passes. The parsed file list is used only for the log and for picking what to compare against the base. Apply the same to the deploy gate.
4. **`ops/tiki` exclusion anchoring** (note 2). Make `allowedPath` reject any path containing an `ops` segment followed by `tiki` (for example `src/worker/sources/ops/tiki/x.test.ts`), or prove with a test that bun anchors the pattern at the repo root. Rejecting is simpler; do that.
5. **Time budget** (note 3). Raise `GATE_MINUTES` to cover the suite, the full rerun, the base comparison, typecheck and bench, with margin, and check that the systemd unit's timeout still covers a full pass with one build, one review and one gate. Adjust the timeout in `itabb-repair.service` if needed, and say what it is.
6. **Refund receipt** (note 4). Store the build ledger receipt name in the attempt and refund by that name.

Each change needs an offline test that fails before and passes after. Change nothing outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test --path-ignore-patterns='ops/tiki/**'`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 250 words: commit IDs, one line per item with its test name, check summaries, the new gate minutes and systemd timeout, anything not done and why.
