# December 11 source digest

Start here for the December 11 source alerts and the Minnesota recovery. As of December 12, 2026, both releases are live. The release holds and deployment steps below are historical. See the December 12 verification in `cb2154e` before considering another deploy.

## Read next

- [Live coverage](https://isthereaburnban.com/api/v1/coverage) shows the latest attempt and last success for each ID in the table below.
- [Digest monitor](../../src/worker/sources/monitor.ts) and [repair runner](../../ops/tiki/pass.ts) contain the shared changes from `2bf681f` for complete digests and expired reports.
- [Minnesota adapter](../../src/worker/sources/mn/restrictions.ts) and [map checks](../../src/worker/sources/mn/daily-map.ts) show when `33b2c4c` accepts a separately dated map.

## Thread

**Burn-ban digest and Minnesota recovery** (Codex, `01a267c9-b3e1-7371-b8cb-f8c055c53626`) records Sam’s standing approval to deploy reviewed source corrections through the existing production gate and his request to apply lessons across the updater.

## Next

1. Check `nd-bowman-county-notices` for a fresh fire index and compare the remaining digest IDs with their last successful polls. Keep missing evidence unknown.
2. Check the December 13 Minnesota poll against the [DNR map](https://maps.dnr.state.mn.us/for/fire_maps/maps/burning_restrictions_large.png). The printed 3 is the first digit outside the original capture.

## Original incident

The two recent digests reported 35 and 38 affected non-full sources. The intervening alert reported 36. The emails showed only 15 names each. Public coverage captured at 01:07 UTC on December 12 had 38 active failures older than seven days. Yankton EMA, Mills EMA and San Bernardino had recovered. No alert receipt or source health was reset.

## Verification

Run `bun scripts/run-source.ts ID` for each ID below. These are live publisher reads from Tiki. They do not write production state. A successful response with zero rows from a positive-only adapter cannot confirm unrestricted burning. Confirm recovery only when [coverage](https://isthereaburnban.com/api/v1/coverage) shows a new successful attempt after deployment.

| Captured failure or change | Source IDs | Local result and next check |
| --- | --- | --- |
| Unstable HEAD validator | ak-denali-park-winter-fires | Verified the season and geography on page 5 of the NPS compendium. GET and hash the reviewed bytes. |
| Revised local rules | ar-paragould-rule, mo-ozark-district-local-rule | Re-read commercial clearing requirements and the Ozark authorization and Fremont Hills clauses. Pinned both December 11 regions. |
| Signed rescission | ar-faulkner-county-orders | Order 26-214 supersedes 26-204. Verify banner, date, URL and PDF. Reject old issuance. |
| Heading or widget changed | ca-monterey-bay-backyard-permits, ga-hinesville-local-rule, mi-battle-creek-burning, nh-portsmouth-streets-rule | Existing rule text verified. Retain unique-region checks. Battle Creek now normalizes block spacing before hashing. |
| Form, list or geography changed | ga-hinesville-permit-status, ky-forestry-county-bans, ct-deep-fire-danger | Verified application instructions, explicit empty list and named counties with an explicit remainder. |
| Winter menus | mt-permit-ravalli, mt-permit-silver-bow | Verify county identity, exact winter notice, local date and menu options. Limit result to seasonal permits. |
| Replacement order | nd-bowman-county-notices | [County notice](https://bowmannd.com/county/notices/) now includes cities and depends on current fire danger or warning. Reject replay of the September total ban. |
| Inline decisions | or-umatilla-burn-day, or-multnomah-wood-smoke | Parse the new date and status layouts alongside prior layouts. Keep local expiration. |
| Origin differs by request | fl-miami-dade-residential-burning, nh-open-burning-permits, ny-chenango-permits, ut-fayette-residential-burning-season, va-james-city-local-rule, va-roanoke-city-local-rule, va-waynesboro-local-rule | Unmodified adapters passed the final local replay. Some were intermittent. Wait for Worker evidence. |
| Expired publication | ak-dnr-permit-zones, az-nps-grand-canyon, mn-dnr-burning-restrictions | September 15 layer edit, November 4 bulletin and November 24 latest area stamp. Require a newer publication. |
| Missing or inconsistent winter notices | mt-permit-mineral, mt-permit-deer-lodge, mt-permit-madison, mt-permit-missoula | Mineral warning blank. Other three have contradictory or prior season dates. Keep unknown until corrected. |
| Scope missing | ca-portola-wood-curtailment | New table gives dates but omits the reviewed Zone 1 outdoor boundary. Require explicit scope. |
| Access or TLS | ak-haines-fire-service-permit, tn-seasonal-burn-permits, ar-faulkner-county-conway-daily-permits | Challenge, rejected connection and invalid issuer respectively. Keep certificate validation and normal backoff. |
| Removed pages | ca-siskiyou-local-permits, mi-ssesa-open-burning | HTTP 404. Search still pointed to the removed pages. Verify successor text before changing URLs. |
| Edition unavailable | nj-union-county-parks, wi-adams-recycling-rule | Union PDF GET returned 404. Adams returned a challenge. Neither had verifiable updated text. |

The unrelated full Mississippi source remains unknown on an unconfirmed empty table. See the [earlier handoff](pipeline-self-heal-2026-12-09.md). Do not publish 82 all-clears from an empty array.

## Shared fixes

The Worker reports all overdue IDs in the private digest and still hashes the sorted set to suppress repeats. An expired, parseable publisher date can now yield `stale-report`. Missing, invalid and future dates do not qualify. When both the Worker and local check agree on that failure for a positive-only source, the runner retries tomorrow without using a builder. Scheduled polls and expiry remain unchanged.

## Release

Sol builders through mq2 jobs q8199 and q8200, with integration by Codex. The first read-only review could not access Git. The second received the staged diff and captures in its own directory. Next verify the reviewer verdict, run the production deploy gate and record the Worker receipt. No change to the repair runner's first automatic landing approval.

Read-only Claude Sonnet 5.5 accepted staged code SHA-256 `5421270576587dd968175e070b3f5327fdeac41fbaae1ecf0c33c0b8b8630948` in q8214. Codex verified 61 runner tests, the final affected-state checks (92 passed), TypeScript, the live replay and the source benchmark. Replay showed 16 changed sources and 7 unchanged sources passing, 15 still failing. Next run the full Worker suite and typecheck in the gated deployment from this remote tip. Check the deployment history before repeating this action.

### Final checks and release hold

Pushed `2bf681f` to `v2-cloudflare`. The committed code and fixture diff against `5fb30d2` matched the accepted SHA-256 above. Job q8215 passed 927 Worker tests, typecheck and 61 repair-runner tests. In q8217 an offline render of the captured 38 IDs included every ID in HTML and plain text. The push body contained only the count and age summary. No email or push was sent.

Sam specified orchestration and left model selection open. Codex coordinated and integrated, two Sol builders used Codex CLI and Claude Sonnet 5.5 used Claude Code for the read-only gate. Recheck usage before resuming.

Automatic approval review stopped the production deploy before execution because changing live reporting needs explicit approval. No deployment or live recovery verified in this run. After approval, check the remote tip and deployment history, run the existing gated release, record its receipt, then compare fresh Worker attempts against this list. Keep the 15 unresolved cases and Mississippi under review.

### Approved deployment

Sam explicitly approved the gated production release. Starting from remote tip 9fcda9d, which differs from 2bf681f only in this handoff. Check the runner receipt and Cloudflare history before retrying.

Cloudflare confirmed release of commit `9fcda9d` at 2026-12-12 04:02:48 UTC. The previous Worker was `6c028c0a-7c1f-4341-a7e3-2b77d2f0c6da`. The new Worker is `7a6d2188-e21c-417e-9409-c7268fdfa2f6`, deployment `a8888fac-54a6-4af3-9113-159ca73f0593`. Gate q8263 passed all 927 tests on automatic retry after one Iowa CPU timing failure, then passed typecheck. Build and deploy q8264 completed. Homepage returned 200 and the public coverage endpoint showed 1,116 automated sources, 1,040 healthy and 76 failing, unchanged before the first poll. All 38 tracked IDs were present. Do not repeat the deploy.

At 04:10 UTC the first hourly poll showed 81 fresh attempts and zero newly failing sources relative to the deployment baseline. Of the 38 tracked IDs, `ar-faulkner-county-orders` and `nd-bowman-county-notices` passed in production. `mn-dnr-burning-restrictions` still failed. The other 35 had no new attempt yet. Check their normal scheduled attempts before counting further recoveries.

### Minnesota follow-up

The last successful DNR check was November 26 at 16:08 UTC. The December 12 05:08 UTC poll still rejected all 92 edits as stale. The DNR's [page](https://www.dnr.state.mn.us/forestry/fire/firerating_restrictions.html) displays the browser date above the table. Its [downloadable map](https://maps.dnr.state.mn.us/for/fire_maps/maps/burning_restrictions_large.png) separately prints the Central publication date. Two live exports five minutes apart had identical bytes and new Last-Modified timestamps. Require both publication evidence and exact reviewed content. See the [fixture record](../../src/worker/sources/mn/fixtures/README.md).

The first independent review blocked on timing during a fetch and unverified digits. The updated candidate checks receipt time without crossing midnight and tests all digits at two additional raster offsets. q8376 passed 12 Minnesota tests and TypeScript. A captured workerd replay and live publisher replay each produced 92 partial permit records across all 87 counties. Only digits 0, 1, 2 and 6 appeared in the December 11 reference. Other digit checks use FreeType samples. Watch the first poll after midnight and subsequent date changes. A changed legend, map or roster needs review, and a newly edited area takes precedence over this fallback.

Sonnet 5.5 accepted the revised patch in q8377. Verified SHA-256 `ff8626a77b1a83027343112cf117406a69df23c7d013f96896b40c8069b50b62`. Next run the approved production gate after pushing, confirm the previous version and receipt, and recheck coverage and county responses.

Cloudflare confirmed `33b2c4c` at 05:42:23 UTC on December 12, from Worker `7a6d2188-e21c-417e-9409-c7268fdfa2f6` to `1f4fb955-4457-482a-bad0-9876fea2aaba`, deployment `7075aefd-c916-4ca1-9526-8aff0e417ec7`. Gate q8378 passed 934 tests and typecheck, q8379 deployed. Before the first scheduled poll the Aitkin and St. Louis lookups correctly reported a failed DNR check with unknown status. Do not redeploy. Verify the 06:07 UTC poll and subsequent merge.

**Minnesota live verification complete.** The December 12 map rolled over at 06:00:02 UTC. q8405 replayed all 92 areas. Production marked the DNR source successful at 06:08:07 UTC. The 06:09:38 UTC snapshot reported 87 counties. [Aitkin](https://isthereaburnban.com/api/v1/status?fips=27001) and [St. Louis](https://isthereaburnban.com/api/v1/status?fips=27137) returned scoped restrictions, including distinct northern and southern St. Louis reports. Both cited the 06:05:01 UTC map and expired at 06:00 UTC December 13. December 13 is the first date using a digit absent from the original DNR sample. Normal hourly checks continue.

Separate observation at 06:08:37 UTC: Bowman County, ND lacked a current fire index after midnight. The existing adapter rejects missing evidence and the prior day's report expired. No ND code changed in this release.
