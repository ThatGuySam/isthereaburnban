Pushed WP-C fix 16 to `feat/repair-runner`. Each regression test failed before its fix and passed afterward.

- `61af09f`, `ef1f0ce` — Inlined the runner clock and added “runner runtime imports stay in ops/tiki, protected core, or packages.”
- `1a9335d` — Used the minimum cadence hour. Test “daily builds open at the earliest listed hour.”
- `b520ac6` — Retry reads pending state by source ID and preserves unconfirmed commits after fingerprint changes. Test “retry preserves an unconfirmed landing (changed fingerprint).”

Checks passed with 234 runner tests, 910 project tests, and `bunx tsc --noEmit`. The offline source benchmark completed with four CPU-budget flags.