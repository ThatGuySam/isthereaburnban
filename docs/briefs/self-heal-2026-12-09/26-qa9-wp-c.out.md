VERDICT: ACCEPT

I reviewed commit `f780c31` by reading the code only. I ran nothing and made no changes, and no write tool was available, so there is no plan file. Earlier verdicts were not carried over. For code that round 9 did not touch, I checked only that `.review/round9.patch` leaves it unchanged; I did not re-read it.

**Round 8 blocking finding: fixed and tested**
- **Only config keys that can execute code are compared.**
  - `gitMetadata` now reads only execution-related keys from `config`, `config.worktree` and each linked worktree's `config*` files. It uses `git config --file … --no-includes --null --get-regexp` with the `executionConfig` pattern (`ops/tiki/runtime.ts:79`, `:93-112`). `hooks/` and `info/` are still hashed, and `.lock` files are skipped.
  - Git applies this pattern as an extended regular expression to lowercased key names, so `includeif.*` and keys with a subsection both match.
  - An exit code of 1 with empty stderr means no key matched and is accepted. Any other error throws.
  - The snapshot version moved to 3, so a builder queued under an older version must retry.
  - Tests:
    - "ordinary Git config writes…" covers `branch.x.remote`, `push -u`, `user.name` and an extra `remote.origin.fetch` while a builder is queued. It checks that the change lands and no hold is written.
    - `test.each` checks that changes to `core.fsmonitor`, `filter.*` and `alias.*` each create a hold.
- **A hold is published, and the pass exits non-zero after monitoring.**
  - `main` throws `Repair holds active` after `runPass` and the digest, and after `pass-in-progress.json` is cleared (`:1509-1512`). An explicit `return` (deploy) skips this throw, so the next pass is not marked as interrupted.
  - A digest is published whenever the set of holds changes and once a day while a hold is active. The notification hook also runs (`:1336-1353`).
  - During a Git metadata hold, publication uses a fresh `--template=` clone of the literal origin, so the repo's hooks are never run (`:1280-1293`).
  - The test checks the coverage snapshot, the published `docs/repair-status.md`, the notification, that `unexpected-hook` does not exist, and that the hold appears first in `status`.
  - `recordRegression` keeps the original `at` for the same commit, so a hold that has not changed does not publish again every hour. This is tested.

**Blocking findings**

None. I found nothing in the new code that could publish a wrong or more permissive burn status, deploy, roll back, land unreviewed code, run builder code with Sam's rights, leak a secret, or leave the runner silently stuck.
- Deploys are still triggered only by accepted handoffs that are newer than the last deploy (`pass.ts:430`). Digest commits therefore cannot cause repeated deploys.
- `AUTO_DEPLOY` still defaults to 0.
- The `repair` script still uses `set -euo pipefail`, validates its arguments and quotes correctly. Running `pass.ts status` without `exec` is fine.

**Non-blocking notes**

1. **A hold report can delay the daily digest by a day.** `last-sent` gets today's date after any publication, including one triggered only by a hold change (`:1351`). If a hold starts or clears before `DIGEST_HOUR`, that day's daily digest is skipped, and anything actionable that appears later that day waits until tomorrow. Fix: keep the hold set and the daily date in separate records, and write the date only when the daily condition was met.
2. **A local path reaches the public digest.** A stale metadata hold publishes `rm -- '/home/…/git-metadata-hold.json'` to `docs/repair-status.md`. That exposes the home directory and username in the public repo. Keep the removal command in the local `status.md` and in `status` only.
3. **Isolated publication is untested against real mq2.** Tests use a fake mq2, so it is unconfirmed that real `mq2 commit` works in a standalone shallow clone (`--depth=1`). The clone also uses the default 60-second timeout, which may be short over the network. If either fails, the pass exits non-zero and the notification hook still runs, so it is not silent. It should still be checked once by hand.
4. **Normal queued deploys show as holds.** `deploy/in-progress.json` counts as a hold, so a normal queued auto-deploy turns the unit red and publishes two extra status commits. Consider excluding it while its mq2 job is still active.
5. **Missed execution keys.** The key pattern does not cover `pager.*`, `trailer.*.command`, `core.alternateRefsCommand`, `difftool/mergetool.*.cmd`, `interactive.diffFilter` or `remote.*.url`/`pushurl`. Exploiting any of these still needs a sandbox escape, and landing verifies the remote separately. Add them cheaply if mq2 commit uses trailers.
6. **Time after the deadline.** With a hold active, a daily or hold-change publication can now run after the 70-minute deadline: about 60 s clone, 180 s commit and 60 s hook. That still fits within `TimeoutStartSec=80min`, but the margin is about 5 minutes.
7. **A notification hook error hides the publish error.** `notifyDigest` runs in a `finally` block, so if the hook throws, its error replaces the original publish error.
8. **Status output can be cut short.** In the `status` action, if `pass.ts status` throws, `set -e` stops the script before it prints the timer and lock lines.
