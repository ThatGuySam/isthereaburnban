# Brief: WP-C fix round 8 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`. Candidate `a3091d0` was rejected with one blocking finding. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/24-qa8-wp-c.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Fix it with offline tests that fail before and pass after:

1. **The git-metadata check compares only what can execute code.** For each config file it covers, read keys with `git config --file <path> --get-regexp` (hooks and fsmonitor disabled on that call as on every runner git call) and compare only: `core.hooksPath`, `core.fsmonitor`, `core.sshCommand`, `core.pager`, `core.editor`, `core.gitProxy`, `core.askPass`, `include.*`, `includeIf.*`, `filter.*`, `diff.*.textconv`, `diff.*.command`, `diff.external`, `merge.*.driver`, `gpg.*`, `credential.*`, `remote.*.uploadpack`, `remote.*.receivepack`, `remote.*.vcs`, `url.*`, `alias.*`, `sequence.editor`, `protocol.*`, `submodule.*.update`. Keep hashing `hooks/` and `info/`. Ordinary writes (branch tracking, remotes' fetch specs, user identity) must not create a hold. Tests: `git config branch.x.remote origin` and `git push -u` style tracking while a builder is queued lands with no hold; adding `core.fsmonitor`, a `filter.x.clean`, an `alias.x` or a file under `hooks/` still creates the hold.
2. **A hold is never silent.** With any hold present (git metadata, deploy, regression), the digest still publishes `docs/repair-status.md` (once per day and whenever the set of holds changes) with the hold's kind and the date it started, the notify hook still runs, and `repair run` exits non-zero at the end of the pass after monitoring and the digest have completed, so `systemctl --user status itabb-repair.service` shows the failure. `repair status` exits zero but prints holds first. Test: a hold is published and the pass exits non-zero after monitoring ran.
3. A hold file written by an older runner version that can no longer match is reported as stale with the exact command to remove it, and does not block monitoring.

Also check non-blocking note 1 against the real mq2 source: does `mq2 commit` queue behind other jobs or run immediately? State the answer with file and line. If it can wait, give the digest commit a longer timeout and treat a timeout as "digest publish deferred" (retried next pass), not an interrupted pass.

Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 250 words: commit ids, one line per item with the test name, the mq2 commit answer, check summaries, anything not done and why.
