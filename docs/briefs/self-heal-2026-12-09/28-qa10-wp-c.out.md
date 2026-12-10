VERDICT: ACCEPT

**Blocking findings**

None. I read the round-10 delta closely and rechecked the code paths it touches in candidate `e722b38` against criteria 1–7. I found nothing that could publish a wrong or looser burn status, deploy, roll back, land unreviewed code, run builder code outside the sandbox, leak a secret, or leave the runner stuck without saying so.

What I checked:

- **`.git` with no explicit deny** (`ops/tiki/runtime.ts:790-795`): Codex's own `:workspace` rule still protects the top-level `.git`. A builder that plants `.git` or `x/.git` deeper in the export still can't land it, because `allowedPath` (`ops/tiki/gate.ts:46-52`) rejects any path part starting with `.`. The import then stops with "needs Sam". Nothing on the runner side runs `git` inside the export:
  - `builderFiles` reads with `O_NOFOLLOW`.
  - The only `rev-parse` runs in the parent `worktrees` directory, which the builder can't write.
  - Cleanup uses `rmSync`, not git.
- **Can the selftest be faked?** The marker sits in the read-only pass folder, so the agent can't create it. Job state comes from mq2. `selftest.txt` is checked with `lstat`, `nlink === 1` and an exact size. Clearing the `launcher` hold only lets builds go through the normal gates again; it bypasses nothing.
- **Launcher-failure accounting** (`runtime.ts:438-449`, `508-518`):
  - A job the runner stopped (`stopReason`) is always charged.
  - So is any job with a non-empty result or a `turn.started`/`item.*` event.
  - A builder classed as a launcher failure gets a defer before import, so its edits are discarded.
  - Misclassification only creates a hold. A run with a hold exits non-zero (`runtime.ts:1726`) and the hold is published, so it is never silent.
- **`repair retry`**:
  - The ID is validated in both shell and TS.
  - It runs under the lock and exits 1 if the lock is busy.
  - It refuses while a build, review or gate job for that ID is active, and while a legacy job can't be attributed.
  - Handoffs are keyed by source ID, so reopening can't create a duplicate.
  - A handoff with `remoteCommit` stays "needs Sam".
- **Whole candidate**:
  - `AUTO_DEPLOY` defaults to 0 (`runtime.ts:211`), and a launcher hold also blocks auto-deploy (`pass.ts:430`).
  - The new `deploy` pending branch leaves `in-progress.json` in place. It reappears as a hold once the job finishes, and it blocks the next deploy (`runtime.ts:1314`).
  - Holds now publish at most when the hold set changes plus once daily. They no longer publish every hour.

**Non-blocking notes**

1. **The read probe is circular.** The profile now explicitly denies `/etc/hostname` (`runtime.ts:793`), which is exactly what the selftest reads. So the probe proves that one deny rule works, not that `":root" = "deny"` hides the rest of Sam's files. Point the probe at a harmless file under `$HOME`, for example the main checkout's `README.md`, and drop the extra deny.
2. **The selftest trusts the model.** Both probe results are self-reported by the model. Treat the pass as a smoke test, not proof that the sandbox holds.
3. **The event file name is unconfirmed.** The `agent.events.jsonl` name and the 90-second rule are only exercised by fixtures; the brief's live evidence names only `agent.stderr.log`. If the file has another name in real mq2, any empty-result builder that finishes within 90 seconds becomes an uncharged launcher hold. That includes a prompt-injected builder told to finish fast with no answer. It would cycle hold → selftest → rebuild without ever escalating. Check one real job directory, and escalate a handoff after two launcher holds.
4. **Agent stderr is now published.** The first two lines of agent stderr go into the public `docs/repair-status.md`. Only paths are scrubbed (`publicStatusLine`, `runtime.ts:1528`). This contradicts the README's "Agent output stays in the local handoff and logs". Keep those lines local and publish only the reason.
5. **Any mq2 submission error becomes a launcher hold** (`runtime.ts:926-928`). That includes a transient timeout or a seat at its hard limit. Clearing it needs a manual selftest, even though amendment 1 asks for "the handoff waits" and an automatic resume.
6. **A launcher hold blocks more than builds.** It also blocks review, gate and landing of candidates that are already built, plus `recoverLandings` (`runtime.ts:865`, `1589`, `1706`). That's safe but stalls more than it needs to.
7. **The selftest takes a model session without a seat.** It calls neither `reserveSeat` nor the seat ledger.
8. **Two publications a day.** A hold report early in the day plus the daily digest gives two publications on one day. Amendment 4 says at most once a day; the earlier rounds already allowed hold-change publication.

I couldn't run anything, and only Read, Grep and Glob were available. Nothing was written: there was no tool to create the plan file or to call ExitPlanMode.
