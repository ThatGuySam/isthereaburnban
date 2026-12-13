# December 13 updater resilience

The previous [source review](source-review-2026-12-13.md) had 66 automated failures. The latest pre-release coverage available at 15:53 UTC showed 65 among 1,178 sources, with attempts through 15:12 UTC. A local replay is separate from Worker verification.

## Rollout plan

Run the existing production gate after review, then check the active version and scheduled coverage. Preserve the rollback watch. The shared runner reads its code on the next scheduled start. No schema migration, bulk source promotion or manual poll is required.

- Scheduled statutory checks now record ordered routes. Tennessee checks a university copy and has a pinned third path. New Mexico requires its matching state PDF and excludes Bernalillo. Vermont has a bounded review only. A backup cannot supply a statewide clearance or refresh its own review date. A successful primary can expose an unhealthy backup without surrendering its current answer.
- The shared HTML reader accepts equivalent typography on unique literal headings and recognized WebForms prefixes on an otherwise exact status table. It rejects competing copies. Keep archive and changed-column tests when extending these rules.
- A successful observed poll establishes a structural baseline in the existing source health record. Shared HTML, JSON and ArcGIS readers hash sampled tag sets, table widths or field names. Two days of operator visibility follow a change. A changed value alone should not warn. This is a coarse indicator and custom readers may have no baseline.
- State merges compare fresh, opposite explicit decisions by county and jurisdiction before choosing a result. Inspect conflictsWith in coverage and the operator issues. Partial scopes and fallback guidance are excluded. Social and news reports remain discovery leads and cannot override an issuer.
- The runner groups prior outcomes over 90 days and shows bounded metadata to future builders. A recovery without a recorded builder attempt can include external repairs. No publisher text is learned as instructions. Verify suggested examples against the current issuer before editing a shared helper.

## Checks

The local network replay returned 92 Tennessee and 32 New Mexico rows via reviewed copies with the primary failures visible. Vermont returned 14 primary rows, South Dakota five and Mississippi 82. A read-only scan of 47 closed handoffs found 21 groups, including recurring daily HTML parser failures across three sources.

The runner passed 260 tests. The application passed 989 tests before review. The final focused pass ran 132 tests and typecheck, including the new sequence with a changed backup, an intervening outage and eventual revalidation. Standby checks have a four-second abort signal. A copy that cannot be verified is distinct from a changed document. Next run the full gate and record its receipt.

## Production

The 990-test production suite and typecheck passed. The runner deployed ab4ce14 at 16:04:39 UTC. Wrangler confirmed 100% of traffic on 4593890e-5218-4858-a072-75b621fdf886. Verify the 16:07 UTC publication and later daily polls. The first successful observation establishes the baseline, so structural changes require a later observation.
