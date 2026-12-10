Pushed nine commits to `feat/repair-runner`: `ae7bab2`, `68d8f27`, `48f9770`, `b29feb1`, `c57be21`, `b31c069`, `9a2cf53`, `5568d3b`, `d1c775a`.

- **Handoff budget** — `a failure more than 14 days after repair gets a fresh three-attempt budget` and `a source gets only one reset across changing fingerprints`.
- **Git protection** — `builder changes to %s stop runner Git before landing` covers both worktree pointers, the builder’s `.git` file, and protected refs. The runner reads the commit and diff from the main repository.
- **Launcher receipt** — `a completed builder without the restricted launcher marker cannot land`.
- **Gate result** — `a MANUAL line in the executed gate log cannot demote a live repair` and `gate commands have read-only dependencies and cannot write the trusted result`.
- **Auto-deploy** — `landing escalates changed candidate files and blocks automatic deploy` and `automatic deploy permits unrelated branch updates`.
- **Landing retries** — `a failed push retries on the next pass without another builder` covers both unchanged and advanced tips.
- **Deadlines** — `a late builder leaves the pass build slot available to a pending repair` and `deploy rechecks the 30-minute window after its gate`.
- **Ordering** — `sorts candidates by full coverage, oldest failure, then least recent probe`. Documented in the README.
- **Cleanup** — `an interrupted builder uses an attempt only after launch` also verifies cleanup preserves unowned worktrees and branches.
- **Metadata hold** — `runner git disables hooks and fsmonitor and escalates builder metadata edits`. The README explains inspection, clearing, and concurrent `.git/config` writes.
- **Digest** — `the digest includes the command when a repair awaits manual deploy`.

mq2 reserves `--env PATH` at `src/config.rs:34`. It captures submitter PATH at `src/main.rs:240`, restores it at line 972, and resolves Codex via `shutil.which` at `src/agent_runner.py:132`. The offline daemon check confirmed wrapper selection, profile arguments, and the marker.

Final checks passed: runner **61**, full suite **946**, TypeScript clean. The executed gate passed with nested Bubblewrap, source benchmarks, and a stubbed publisher probe. Earlier CPU-budget failures cleared on rerun.