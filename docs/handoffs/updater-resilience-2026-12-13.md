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

## First scheduled verification and Benton follow-up

The 16:09:47 UTC publication included 133 recent attempts. Mississippi, Ventura, Little River and Union (Arkansas) recovered. Mississippi published all 82 rows. A sample lookup in Hinds County reflected that check. Both Arkansas issuer adapters contributed zero active orders and the county API left the answer unknown. Benton County, Washington was newly failing, bringing automated failures to 62.

The unchanged pre-release parser and deployed parser both rejected the December 13 Benton markup with the same nested-cell error. The agency wraps explanatory paragraphs in an empty paragraph. Gate an opt-in wrapper reader for this feed, preserving the distinct decisions, dates and duplicate checks. Include the presence of wrappers in grid change monitoring. Verify the release version and compare the next scheduled Benton check at 17:07 UTC.

The Benton network replay succeeded and 129 focused tests passed. The release gate passed 991 tests and typecheck. The runner deployed a68ef90 at 16:15:47 UTC. Cloudflare confirmed 100% of traffic on 7c60b653-c2fb-47c4-8153-60d9aefa1e89. The timer is enabled, with no deploy pending. Coverage still reflected 16:09:47 UTC and 62 automated failures. Benton and the three daily statutory routes await their next publisher slots. Compare future production results with the local results above.
