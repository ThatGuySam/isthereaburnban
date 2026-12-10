Fixed all seven QA blockers and pushed `feat/repair-runner` to `6c03298`. Each blocker has an offline regression that failed before the fix and passed after it.

Commits in order: `c5e66f4`, `8fb4fa5`, `3fd427c`, `a0c348a`, `1daabd2`, `6abe44a`, `a0261cc`, `7c12ffc`, `f4941c1`, `6c03298`.

1. **Git safety:** Disabled hooks and fsmonitor and added a metadata-change hold. Test `runner git disables hooks and fsmonitor and escalates builder metadata edits`.
2. **Fixtures:** Restricted fixtures to data extensions. Test `rejects executable source under fixtures`.
3. **Freshness:** Compared registered `staleMs` values after review and chose the conservative `needs-sam` route for edits touching freshness fields or their referenced constants. Tests `executed gate measures every registered staleMs before and after review` and `static gate escalates changes to HTTP age and referenced constants`.
4. **Landing:** Used the remote-tracking ref and verified the pushed tree and parent. Tests `landing escalates a remote tip that differs from the reviewed tree or parent` and `crash recovery verifies the reviewed child of base after the remote advances`.
5. **Pass limits:** Added a 70-minute deadline, six oldest-first probes per pass, and a 30-second cancellation wait. Test `oldest probes have a cap and an elapsed pass skips build, digest and deploy`.
6. **Test isolation:** Cleared the inherited environment and mounted dependencies read-only. Mount setup took 4 ms versus 1.8 s for a reflink copy. Test `executed gate clears inherited secrets and mounts main dependencies read-only`.
7. **Retries:** Allowed one reset per source and preserved retry history and probe order. Test `a source gets only one reset across changing fingerprints`.

Also closed FD 9 in children, swept abandoned worktrees and branches, counted interrupted attempts only after launch, excluded comment lines from validation counts, and removed agent text from public status.

Plain mq2 Codex edit mode permits out-of-worktree reads and network access. The new profile blocked both in canaries. Codex still contacts its model service. [Runner README](/home/tiki/Code/.itabb-wp-c/ops/tiki/README.md)

**Checks:** 42 targeted tests, 927 full-suite tests, and TypeScript passed. Verification used offline canaries without reading secrets, running a live builder, or deploying.