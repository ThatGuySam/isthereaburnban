Pushed `6fd8287`, `647bb47`, and `7fd199e` to `feat/repair-runner`. All changes are under `ops/tiki/`.

1. **Gate holds and retry** — `repeated infrastructure failures charge each held tree and escalate after three attempts` and `retry drops its saved candidate and gate hold`. The hold follows the saved candidate across rebases.
2. **Full pristine-base comparison** — `executed gate compares only unrelated repeat failures with the pristine base`.
3. **Full-suite reruns** — `deploy gate reruns the full suite once`. The pristine-base test also verifies the candidate rerun.
4. **Path exclusion** — `allowlist rejects nested ops/tiki segments`.
5. **Time budgets** — `gate and service budgets cover all checks with margin`. Gate **40 minutes**, pass **85 minutes**, systemd **95 minutes**. Each deploy gate command has a 10-minute limit.
6. **Receipt refunds** — `gate refunds the recorded build receipt after the builder log moves`. Legacy attempts without a stored receipt retain any existing ledger charge.

The regressions failed before their fixes and passed afterward. Final checks passed: `bun test ops/tiki` (223), the filtered project suite (910), `bunx tsc --noEmit`, `bun run bench:sources`, and systemd unit verification.