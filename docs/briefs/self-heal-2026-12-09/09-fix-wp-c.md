# Brief: WP-C fix round 1 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`, candidate `ae67976` was rejected by QA. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/07-qa-wp-c.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder and never commit it.

Fix all seven blocking findings, each with an offline test that fails before and passes after. Use the reviewer's smallest fix unless you have a strictly safer one, and say so. Specifics:

1. Git hooks and config: `-c core.hooksPath=/dev/null -c core.fsmonitor=false` on every runner git call, and a before/after hash of `.git/config`, worktree configs and `.git/hooks` around the builder; a change sends the handoff to `needs-sam`.
2. `fixtures/` accepts data extensions only.
3. Freshness: after review, load `SOURCES` from base and candidate and fail if any source's `staleMs` grew, or any registered source that had a `staleMs` lost it. For `maxResponseAgeMs`, which is not on the source object, fail the static gate when any changed line touching `maxResponseAgeMs`, or any constant that a `maxResponseAgeMs` or `staleMs` expression in a changed file references, changes value; if that cannot be done reliably in a few lines, route any diff that touches such a line or constant to `needs-sam` instead of landing. Say which you chose.
4. Landing: fetch into `refs/remotes/origin/v2-cloudflare` and read that ref, never `FETCH_HEAD`. After landing, fetch again and require the remote tip's tree to equal the reviewed tree and its parent to equal the base; otherwise `needs-sam` with the remote SHA recorded. Fix crash recovery accordingly.
5. One pass deadline of 70 minutes checked in the candidate loop and before landing, digest and deploy; a bounded wait after `mq2 cancel`; a per-pass cap on triage probes (oldest first) so builds are never starved.
6. The executed test gate runs with `env -i`, a throwaway `HOME`, a minimal `PATH`, `TMPDIR`, no `CLOUDFLARE_*` or other inherited variables, and a `node_modules` it cannot modify in the main checkout (a copy or a read-only arrangement that needs no sudo; measure the cost and pick the cheapest that works).
7. The attempt counter resets at most once per source.

Also fix these non-blocking notes: close the lock file descriptor in child processes (`9>&-`) so an mq2 daemon cannot hold the lock; sweep leftover `repair/*` worktrees and branches from a crashed pass at the start of the next pass; a crash during a build must not consume an attempt unless the builder actually ran; ignore comment lines when counting validation removals; `docs/repair-status.md` must not include free text from agent output (ids, classes, states and counts only).

One investigation, report the answer: the builder seat (`mq2 agent codex --edit`) reads untrusted pages. Can it read files outside its worktree, such as `/home/tiki/Code/isthereaburnban/.dev.vars` or `~/.config/.wrangler`, and does it have network access? Check `mq2 agent --help`, the mq2 README at `/home/tiki/Code/notes-search/scripts/machine-queue-v2/README.md` and the Codex config documentation; do not read those secret files to test. If mq2 or Codex offers a supported way to run the builder without network access or with a narrower read scope, use it (the runner already supplies the probe body and performs the live `run-source` check itself, so the builder does not need the network). If not, document the residual risk plainly in `ops/tiki/README.md`.

Do not change anything outside `ops/tiki/**` and `scripts/run-source.ts`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 350 words: commit ids, one line per finding with the test name, the investigation answer, check summaries, anything not done and why.
