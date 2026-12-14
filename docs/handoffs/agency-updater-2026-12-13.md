# Agency updater, December 13, 2026

The [ten candidate URLs](../research/coverage/agency-candidates-2026-12-13.csv) now feed nine scheduled checks. The Oregon page and RSS describe the same district. The worker reads public agency sources directly. It does not need a Facebook session or a model at runtime.

## What can change a status

- Brunswick County monitors the Fire Marshal widget for unincorporated areas near occupied structures. County News can supply a recent positive notice during an outage. Same-day decisions that need an exact time stay under review.
- Hays County compares its status image with its sentence for unincorporated areas. An hourly request key addresses a Wix cache that served a 49-hour-old copy even after revalidation.
- The Southwest Oregon District compares its restrictions page with full RSS posts. The alternate requires explicit district evidence within ten days and expires. It covers ODF-protected land in Jackson and Josephine counties.
- Pueblo of Isleta checks the reviewed index and the digest of signed order 2026-03. It reports the permit and daily authorization requirement on Pueblo lands only. A changed order requires review. The index has missed an earlier order.
- Five Forest Service indexes are discovery only. No county decisions come from these monitors. [Review inventory](../research/coverage/forest-alert-review-2026-12-13.csv) records 77 distinct links in the December 14 UTC capture. Six titles or summaries explicitly match fire-use or campfire terms. Other hits include camping and access orders. Alert dates alone do not establish effective dates.

## Recovery and next steps

A first eligible transient failure schedules an extra check after two hours. Persistent failures return to normal cadence. Publisher blocks, rate limits and changed rules get no accelerated retry. Each fetch starts with the primary again. Drift and conflicting decisions fail closed. No empty result issues permission. Unmapped forest orders appear in pipeline issues keyed to their evidence. Repeated identical sets do not generate fresh notifications. Prior issues survive transport failure.

Review signed terms, amendments, rescissions and mapped boundaries before enabling any forest status. Start with the first six rows. A forest alert list can change independently of the linked documents. Linked document changes alone may go undetected. No production deployment was requested in this step.

## Verification

Claude Code ran three separate Opus 5.5 builders through mq2 (q10765, q10766, q10767). Integration and the Isleta adapter were handled separately. Local database replay and public live reads succeeded for all nine sources (q10805). The reads produced four Isleta permit rows, zero other status rows and four forest review sets. These results describe the test run only. The final schedule shares existing queue messages to stay within budget.

TypeScript and 1,046 tests across 142 files passed in q10818. The test command excluded ops/tiki. All five order PDFs and four separate maps linked in the review CSV returned HTTP 200 with expected content types. Review their actual terms before mapping.

Independent Opus review pending. No deployment performed.
