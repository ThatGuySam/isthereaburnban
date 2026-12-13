# Backup source checks, December 13

Little River County's [judge](https://lrcounty.org/) reported a December 7 lift. I read the [signed order CO-2026-65R](https://lrcounty.org/wp-content/uploads/2026/12/20261207-Court-Order-CO-2026-65R-Order-Lifting-Little-River-County-Burn-Ban.pdf) linked from [county news](https://lrcounty.org/news/). It repeals the November 16 order. The December 13 fixtures preserve the homepage section and original PDF. Require both, reject replay of the older ban, and contribute no positive order. This does not grant permission. All 10 county tests passed in q9434.

Next verify Mississippi's two public systems, Tennessee's statutory backup, the combined release gate and the next scheduled checks. No release yet.

## Mississippi

The [Forestry Commission table](https://www.mfc.ms.gov/burning-info/burn-bans/) and its WordPress JSON have a shared failure mode. An empty table alone cannot establish that bans ended. The [state permit application](https://www.mfc.ms.gov/burning-info/permit/) uses a [separate public county layer](https://services5.arcgis.com/hE6urTTXj32LRUqx/arcgis/rest/services/MFC_Burn_Permits_County_Boundaries/FeatureServer/0). At 07:42 UTC all 82 named counties and their permit lookup keys matched. Both hasCountyBan and hasMFCBan were numeric zero everywhere. The layer edit was 07:05:31.621 UTC and the query Last-Modified was 07:05:31 UTC.

The empty path requires an intact empty table, empty JSON, both negative flags, full roster, fresh responses and a matching edit second. Its results expire two hours after the layer edit. The first review (q9449) found that a cached result could precede the metadata update. Added a version match and a regression showing older flags cannot clear an existing Covington ban. The December 13 HTML fixture keeps the selected configuration and table identity, omitting the request nonce. The flags fixture contains the public attribute query. The populated parser remains authoritative for orders.

The [Survey123 CSV description](https://www.arcgis.com/sharing/rest/content/items/e909364200594201a846c2f46326313a?f=json) ties the permit data to the same publisher and documents hourly weather refresh. Layer edits do not indicate independent human review. Do not count this CSV as a third vote. [WLBT on December 8](https://www.wlbt.com/2026/12/08/multiple-burn-bans-across-metro-area-mississippi-lifted/) listed three counties. Seek dated orders for Covington and Humphreys through [county emergency management](https://www.msema.org/get-assistance/county-emergency-management-contacts) or the [Muse research brief](https://github.com/ThatGuySam/muse/blob/main/research/burn-ban-sources-2026-12/README.md). Social posts are review evidence only. No permission to burn is inferred.

## Tennessee

The [Forestry guidance](https://www.tn.gov/tnwildlandfire/prevention/safe-debris-burning/permits.html) returned a plain 403, then succeeded locally with 92 scoped records. The homebuilding mirror reset the connection. The state rule PDF returned 403. No interactive challenge was observed. During failure, verify the [UT Municipal Technical Advisory Service copy of section 39-14-306](https://www.mtas.tennessee.edu/system/files/mrln/mknowledge/reference/TCA%2039%2014%20306%20Forestry%20Burn%20Permits.pdf) against the December 13 PDF fixture. If unavailable, retain the existing reviewed reference. A changed PDF suspends that fallback. The primary stays visibly degraded when unreachable. The university copy cannot establish a temporary season change. Keep the November 24 review deadline calculation, two time zones and Davidson, Knox and Shelby exceptions.

The [public fiResponse map](https://tn.firesponse.com/burn-permit/public-restrictions/) supplies daily holds separately. Empty holds do not imply no seasonal requirement. Its JSON worked in q9440. No alternate seasonal ArcGIS dataset was verified.

## Checks

q9450 passed 101 affected tests and typecheck. q9458 passed all three revised Mississippi tests, typecheck and a live 82-county replay. q9446 ran the benchmark with six CPU review flags outside the three adapters. q9440 confirmed the current Arkansas repeal with no positive order. Next check the final review, gated release receipt and normal scheduled attempts.

q9449 and q9459 accepted Tennessee and Little River. Shipping the Tennessee code to the branch now. Mississippi remains under review because matching cache editions could still predate a previously confirmed ban. Require a strictly newer edit before accepting the empty path. No production deployment yet.

q9470 accepted all three adapters after the prior success timestamp change. q9468 passed 61 tests plus typecheck. q9473 also verified the D1 path and exact equality, retaining the populated edition. q9471 replayed with production last-success times, returning 82 Mississippi records, zero positive Little River orders and 92 Tennessee fallback rows linked to UT. The seasonal guidance check remains degraded when using the backup.

Next run the approved production gate once from this tip. Check the runner receipt and Cloudflare history before retrying. Last recorded version 1f4fb955-4457-482a-bad0-9876fea2aaba. Verify the next normal attempts separately from release health.

## Live release

Cloudflare deployed 1ef7b3f at 07:53:58 UTC December 13. Deployment 4765be07-1cff-4ae3-9ecd-68204babdb1f moved from 1f4fb955-4457-482a-bad0-9876fea2aaba to c4b70880-7b4f-4403-861f-fe1fc4a42cea. Gate q9477 passed all 940 tests and typecheck. Build q9480 completed. Homepage returned 200 and coverage still reflected pre-release attempts, including unknown status in Covington. Do not repeat the deploy. Check Mississippi after 08:07 UTC, Little River after 10:07 UTC, and the Tennessee season after 05:07 UTC December 14.

## First production check and rollback risk

Mississippi passed at 08:07:35 UTC. The 08:09:38 publication reports 82 counties and zero listed bans. Covington, Humphreys and Chickasaw each returned “No county burn ban listed” with a permit edit at 08:06:35.537 UTC and expiry at 10:06:35.537 UTC. This is a listing result, not permission. Arkansas and Tennessee seasonal have not had their scheduled polls yet.

The 08:07 run also recorded seven fresh parse errors relative to the release baseline. The old release (33b2c4c, q9544) independently reproduced every one against live publishers. Feather River, Imperial, Mendocino, South Coast and Yolo-Solano had no current dated decisions. Tehama lacked a unique dated decision. Kootenai reported a stale or unexpected Coeur d’Alene forecast. No California or Idaho parser changed. All six California sources were also down at 08:40 UTC December 11, though two errors then had different wording.

The runner counts more than five new failures as a regression. If these persist the 08:40 UTC pass may automatically revert the deployment. Sam was asked about changing this rule. No rollback configuration or guard was altered. Check the deployment receipt, active version and coverage again before any further release. Prefer comparing the same live input on the old version to attributing errors from counts alone.

## Rollback diagnosis

Cloudflare confirmed the old release resumed at 08:40 UTC. The runner could not verify recovery within three hours because the next scheduled polls were later. Replay q9544 reproduced all seven failures on the old release. In q9686, the original baseline and 08:40 coverage triggered the count rule without history. With December 12 history only Imperial and South Coast matched the exact recovered midnight gap, leaving five counted failures. All seven stay visible. Runner tests passed (252 in q9685) and project typecheck passed. Next archive the diagnosed hold and run the production gate for the reviewed repairs, then verify Worker identity and coverage.

## Second release candidate

The [66-source review](source-review-2026-12-13.md) covers every failed automated source at 14:40 UTC. Six regional investigations were repeated with captured public responses when agent web access failed. The next production gate will restore the three earlier repairs and ship changes for 16 additional sources including Connecticut diagnostics. The diagnosed rollback receipt will be archived under the runner lock before deployment. Verify the new release and watch the next scheduled attempts.

- q9696, q9698, q9701, q9712 and q9713 exercised the affected feeds with local network access. Colusa's suspension is understood, but the December 12 decision expired. Connecticut's report was readable locally and the Worker response remains unknown. Local success does not establish production recovery.
- Rule checks on December 13 verified [Grand County's changed size threshold](https://www.co.grand.co.us/142/Open-Burning), [Adams County's unchanged burning subsection](https://ecode360.com/36178521#36178582) and [Union County NJ section 115-7](https://ucnj.org/commissioners/wp-content/uploads/sites/29/2026/04/Laws-of-Union-County-2026.pdf#page=227). The 1,551,605-byte NJ document fits the two-million-byte limit. The December 9 [Iowa edition](https://www.legis.iowa.gov/docs/iac/chapter/567.23.pdf#page=20) moves the city exclusions to page 20. The seven scoped notices describe limits shared by both editions. Do not apply the January 13 amendment early.
- [Portola](https://www.nsaqmdca.gov/greater-portola-area-hub) needs the shortened notice, its matching date table and the reviewed [Rule 231](https://www.nsaqmdca.gov/files/4f1c6bbc5/Rule%2B231%2B-%2BWood%2BBurning%2Band%2BOpen%2BBurning.pdf) for this fallback. Sections 1.2.2, 3.1 and 3.7 limit mandatory curtailment to Zone 1. City open burning has a separate standing rule. December 13 captures preserve the relevant notice and the adopted PDF.
- q9697 passed 959 project tests before final edits. q9700 passed 67 rule and gateway tests. Review q9702 prompted stricter conflict checks for Union AR and Coeur d’Alene, the Sunday guard in Gwinnett and the first expired Ventura day test. Keep the 30-day limit on the Union lift even if unchanged. q9712 passed 111 focused tests and reproduced the Portola restriction. q9714 passed 42 Washington tests after separating Yakima's seasonal permit closure from its air pollution status.

## First release and follow-up

The gate passed 960 tests and typecheck. At 15:23:26 UTC the runner deployed f3c2656 as 163f08ed-f8f7-4532-819c-ed52774120e6. Wrangler confirmed the release. The repair timer is enabled. The prior receipt and regression record are archived together. The next scheduled attempts will show which upstream responses work from production.

The 47 other local checks in q9719 succeeded for seven sources. Umatilla and Mendocino had newer decisions when rechecked. Across the original 66, 25 local fetches succeeded, including results with zero matching rows. Production recovery still requires a fresh successful Worker attempt.

Next, gate a New Mexico state backup and a Vermont statute-change safeguard. Keep the original review deadlines. A changed statute must prevent later outages from restoring superseded guidance. The two Albuquerque documents reviewed differ from the captured Bernalillo rule, so leave that source unresolved.

## Follow-up release

q9729 passed 20 focused tests and typecheck. q9739 returned 32 marked fallback rows after the New Mexico primary returned HTTP 403. Bernalillo was absent. The review expires May 23, 2027 at 13:56:17 UTC. q9741 passed 961 tests and typecheck. q9763 deployed b73414b at 15:30:04 UTC. Wrangler confirmed 100% of traffic on 36bbe1c7-b530-470e-8145-4503e15fea2c.

Public coverage after deployment still reflected attempts through 15:12:55 UTC, with 65 automated failures among 1,178 sources. Compare the 16:07 and 17:07 UTC runs and the next scheduled daily attempts. Verify published county rows separately from source health. The local breakdown was 25 passes, one verified backup with a blocked primary and 40 unresolved. Five Cloudflare challenges have specific document requests in the review.
