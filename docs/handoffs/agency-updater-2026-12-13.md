# Agency updater, December 13, 2026

The first production poll of all nine additions succeeded at 03:07 UTC on December 14, 2026. The [public coverage snapshot](https://isthereaburnban.com/api/v1/coverage) generated at 03:14:15 UTC listed 1,187 sources, up from 1,178. All nine reported `ok: true`. This confirms collection. The five forest monitors still require human review before any local restriction can be published.

## Read next

- [Source registry](../../src/worker/sources/registry.ts) groups the nine checks under `agencySources` in deployed commit `2c2b80f`.
- [Updater resilience](updater-resilience-2026-12-13.md) explains earlier recovery work and monitoring.
- [Release runner](../../ops/tiki/README.md) explains deployment receipts and regression checks.

The [ten candidate URLs](../research/coverage/agency-candidates-2026-12-13.csv) now feed nine scheduled checks. The Oregon page and RSS describe the same district. The worker reads public agency sources directly. It does not need a Facebook session or a model at runtime.

## What can change a status

- Brunswick County monitors the Fire Marshal widget for unincorporated areas near occupied structures. County News can supply a recent positive notice during an outage. Same-day decisions that need an exact time stay under review.
- Hays County compares its status image with its sentence for unincorporated areas. An hourly request key addresses a Wix cache that served a 49-hour-old copy even after revalidation.
- The Southwest Oregon District compares its restrictions page with full RSS posts. The alternate requires explicit district evidence within ten days and expires. It covers ODF-protected land in Jackson and Josephine counties.
- Pueblo of Isleta checks the reviewed index and the digest of signed order 2026-03. It reports the permit and daily authorization requirement on Pueblo lands only. A changed order requires review. The index has missed an earlier order.
- Five Forest Service indexes are discovery only. No county decisions come from these monitors. [Review inventory](../research/coverage/forest-alert-review-2026-12-13.csv) records 77 distinct links in the December 14 UTC capture. Six titles or summaries explicitly match fire-use or campfire terms. Other hits include camping and access orders. Alert dates alone do not establish effective dates.

## Recovery and next steps

A first eligible transient failure schedules an extra check after two hours. Persistent failures return to normal cadence. Publisher blocks, rate limits and changed rules get no accelerated retry. Each fetch starts with the primary again. Drift and conflicting decisions fail closed. No empty result issues permission. Unmapped forest orders appear in pipeline issues keyed to their evidence. Repeated identical sets do not generate fresh notifications. Prior issues survive transport failure.

Review signed terms, amendments, rescissions and mapped boundaries before enabling any forest status. Start with the first six rows. A forest alert list can change independently of the linked documents. Linked document changes alone may go undetected.

## Verification

Claude Code ran three separate Opus 5.5 builders through mq2 (q10765, q10766, q10767). Integration and the Isleta adapter were handled separately. Local database replay and public live reads succeeded for all nine sources (q10805). The reads produced four Isleta permit rows, zero other status rows and four forest review sets. These results describe the test run only. The final schedule shares existing queue messages to stay within budget.

TypeScript and 1,046 tests across 142 files passed in q10818. The test command excluded ops/tiki. All five order PDFs and four separate maps linked in the review CSV returned HTTP 200 with expected content types. Review their actual terms before mapping.

Independent read-only Claude Code Opus 5.5 review q10817 accepted code manifest e849be6511690c174809d41b1d02b28c01a5cbd21dab0c420e42ffce90557050. The reviewer saw source and reduced fixtures. Integration verified the raw captures and live reads separately.

Follow up on edits limited to the summary or end date of an already reviewed forest card. The reviewed identity uses the path, level, title, start and order number. A Hays statement without a date has no age cutoff beyond HTTP freshness. A prior season lift in Oregon RSS may hold a newly active page for review. Brunswick may wait until the following day for timed decisions. The existing New Mexico State Parks parser can drop changed notices without an error. Only its scheduling group changed here.

## Production release

Sam requested deployment through Opus for commit 2c2b80f1a6e61506bbf891ec4d8e53a0176e8919 on v2-cloudflare.

Opus 5.5 q10881 approved the exact release after preflight. Its unattended shell denied execution before starting anything. The parent ran the normal deploy command once, without overrides. The gate q10888 passed 1,046 tests and TypeScript. Build q10894 deployed 2c2b80f. Cloudflare history and the successful runner receipt agree on deployment 6af1dd1d-ccbe-4523-b572-1c8fa0e51bc4 at 02:37:11 UTC December 14, 100% on 0a0a38f3-25cc-4967-9b5c-6f8467674656. Previous version 48b0a4de-98a5-44cd-986d-6c47427e0f9b. The repair timer is enabled and the lock is free.

Homepage and coverage returned HTTP 200. Do not redeploy to refresh coverage.

## Next

Check the first six rows of the [forest review inventory](../research/coverage/forest-alert-review-2026-12-13.csv) against the orders and boundary maps, then look for later amendments or rescissions. Keep unmapped notices in review. When the second 500-page research round arrives, deduplicate its links against the registry and the first inventory.
