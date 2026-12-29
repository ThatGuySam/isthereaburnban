# Burn ban data checks, December 29, 2026

The environment proxy refused the [coverage API](https://isthereaburnban.com/api/v1/coverage), Siskiyou County, Roanoke and Bonneville County with HTTP 403 before any publisher response. The public site's current answers remain unverified. Keep unknown results Unsure. A successful empty result gives no permission to burn.

## Counts

| Check | Checked | Confirmed against publisher | Fixed | Blocked | Still to compare |
| --- | ---: | ---: | ---: | ---: | ---: |
| Automated sources | 1,145 | 2 | 12 | 1,139 | 1,143 |
| Production comparisons | 0 | 0 | 0 | 1,145 | 1,145 |
| Local reviews, included in automated sources | 1 of 765 read | 1 | 1 | 764 | 764 |
| Manual sources | 0 | 0 | 0 | — | 62 |

The [per-source file](astra-data-pass-2026-12-29.json) records one run of `bun scripts/run-source.ts <id>` per automated ID between 01:13 and 01:17 UTC, at most six at once and one job per declared host. The scan began on `37cba28` and ended on `e78b40b` as v2-cloudflare advanced. The set of IDs was unchanged. The dates on ten local reviews changed upstream during the scan. The review branch updates only the Turtle Mountain date with a new reading and a corrected summary. A reviewer should decide whether to accept it.

- Read `ok` from the JSON. All 1,139 failures were proxy tunnel refusals (1,135 HTTP 403 and four HTTP 503). The runner called them `parse`. They tell us nothing about publisher health. Every `live` is null because coverage was inaccessible. `dec13Failure` is historical, from the [December 13 audit](source-gaps-2026-12-13.md).
- Four checks returned zero rows before requesting a page. Alaska's permit season, Georgia's summer rule, Montana's fall rule and Gallatin's permit season were out of season.
- Two registered law library exports were reachable. [Turtle Mountain §26.20.100](https://raw.githubusercontent.com/tmchippewa/law-html/HEAD/us/nsn/tmchippewa/council/code/26.20.100/index.html) supports one restriction under tribal jurisdiction in Rolette County. [Maryland COMAR 26.11.07.03C](https://raw.githubusercontent.com/maryland-dsd/law-html/HEAD/us/md/exec/comar/26.11.07.03/index.html) supports no December row. Replaying that text for 2027 gave the named 11 counties and Baltimore City on June 1 and August 31 and no active rows on May 31 or September 1.

## Offline checks

A second pass at `e78b40b` exercised all 1,145 automated IDs without contacting any publisher. The JSON keeps those results under `replays`, separate from the original `automated` scan. In all, 1,103 IDs have a saved local document or a benchmark example. None of these checks establishes a current right to burn.

- `offline` records the JSON from `bun scripts/run-source.ts <id>` with a scratch preload, six workers and one job per declared host. For the 765 `saved` inputs the preload served the original local fixture at the source URL. All 765 passed. A simulated 403 for other requests produced 373 blocked, two moved and one parse failure. Four sources made no request.
- `parser: "benchmark"` means the separate fixture parser ran once at its example date. The scratch run pointed the Iowa benchmark to the pinned December PDF after the November edition failed. An empty result gives no clearance.
- `review` contains the original review date and fixture path under `src/worker/sources/`. The URL is the public reference. When it differs, `document` is the checked URL. A matching fixture verifies neither the summary nor the current rule. The `dec13Since` fields give the start of each failure in the historical audit.

All 765 saved rules were also replayed at 17:00 UTC on December 29, January 1, February 1 and March 1. The first three dates gave 892 restricted rows from 749 rules. March 1 gave 835 from 746. Inactive seasons returned no rows. An unrelated HTML page produced 765 rejections on December 29. These are simulated dates and responses.

## Fixes for review

| Source | Previous answer | Official wording | Address | Evidence read UTC | Commit |
| --- | --- | --- | --- | --- | --- |
| Texas text backup | No ban for every omission, including all 254 counties on a zero-count header. Could lift a newer ban. | “82 Texas Burn Bans - 11/23/2026 10:52:12 AM” followed only by names of counties with bans. Keep the other 172 Unsure. Reject empty or replayed backups. | [TAMFS](https://tfsfrp.tamu.edu/WILDFIRES/BURNBAN.txt) | 2026-12-29, [saved Nov 23 edition](../../src/worker/adapters/fixtures/tx.txt) | [7380cf6](https://github.com/ThatGuySam/isthereaburnban/commit/7380cf605641644bfe766a16994e1a8f2e73447d) |
| Tehama, Red Bluff | The outside-city opening showed hours but the city answer missed the prohibition. | “Residential burning is banned within the city limits of Red Bluff.” Only within city limits through local midnight. | [Tehama APCD](https://www.tehcoapcd.net/todays-burn-day-decision/) | 2026-12-29, [Nov 25 capture](../../src/worker/sources/ca/fixtures/county/tehama-now-2026-11-25.html) | [13c28af](https://github.com/ThatGuySam/isthereaburnban/commit/13c28afff87d6b9b3117ea310f848df70809ea40) |
| CARB PFIRS | An earlier “CARB burn day” remained in visible orders after a failed recheck. | “Lake County” → “Burn” for “Tue Nov 24”. Withdraw it on failure. | [CARB](https://ssl.arb.ca.gov/pfirs/cb3/cb3.php) | 2026-12-29, [Nov 24 capture](../../src/worker/sources/ca/fixtures/README.md) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Butte | A failed recheck kept the earlier opening on screen. | “Permissive burn day where burning is allowed.” | [Publisher](https://www.bcaqmd.org/open-burning) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Mendocino | A failed recheck kept the earlier opening on screen. | “Permissive Burn” and “Burn permits are required for ALL open burning.” | [Publisher](https://mcaqmd.org/mendocino-county-burn-day-status/) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Feather River | A failed recheck kept the earlier opening on screen. | “YES” with “9:00AM to 4:00PM” in Sutter zone 1. | [Publisher](https://www.fraqmdca.gov/burn-day-status) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Placer | A failed recheck kept the earlier opening on screen. | “4-8to6” means “Burn Day from 8am to 6pm”. | [Publisher](https://www.placerair.org/1671/Burn-Days) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Tehama | A failed recheck kept the earlier opening on screen. | “Today is a permissive residential burn day in all other areas of Tehama County.” The separate Red Bluff ban stays. | [Publisher](https://www.tehcoapcd.net/todays-burn-day-decision/) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| San Bernardino County Fire | A failed recheck kept the earlier opening on screen. | “Burning Allowed” with an open fire permit. | [Publisher](https://sbcfire.org/openburningstatus/) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Imperial | A failed recheck kept the earlier opening on screen. | “Today is a No Burn Day”. Tested an opening by changing the decision in memory. | [Publisher](https://apcd.imperialcounty.org/) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Ventura | A failed recheck kept the earlier opening on screen. | “Early Morning (7 am - 10 am)” → “No”. Tested one synthetic Yes among the closures. | [Publisher](https://www.vcapcd.org/forecast-report/) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Valley Air | A failed recheck kept the earlier opening on screen. | “Above 1,000 feet only” and “No Burning Unless Registered” stay. Tested a synthetic Yes for pile burning. | [Forecast data](https://valleyair.org/aqinfo/WebPageForecast01.json) | 2026-12-29, [Nov 25 captures](../../src/worker/sources/ca/fixtures/county/README.md#decision-publishers) | [d7a0100](https://github.com/ThatGuySam/isthereaburnban/commit/d7a01009d641f2beb3ddbeb5990ad985326003e0) |
| Turtle Mountain, ND | Mentioned possible permit suspension without explaining when even a permit holder must stop. | §26.20.100(e)(5)–(7) forbids “Ignite the fire on days when a Burn Ban is in place” and “Ignite any fire or conduct any burning when the National Weather Service has declared a Red Flag Warning.” Unsafe fire ratings and forecasts also preclude burning. | [Tribal Code](https://law.tmchippewa.com/us/nsn/tmchippewa/council/code/26.20.100) | 2026-12-29 01:26 UTC, [dated article](https://github.com/ThatGuySam/isthereaburnban/blob/a8d7e54e9e0936fa449f622c391ef645d501de2f/src/worker/sources/nd/fixtures/county-pass/turtle-mountain-permits-2026-12-29.html) | [a8d7e54](https://github.com/ThatGuySam/isthereaburnban/commit/a8d7e54e9e0936fa449f622c391ef645d501de2f) |

Fixed counts overlap with blocked checks. They describe local evidence and code on review branches. The live release is unchanged by this pass. Count each source once even where it needed two changes. The daily permission tests simulate a later unreadable poll. They do not claim those November permissions apply today.

## Human checks

- Run the inventory on a network that can reach the publishers and production. Compare the same edition and jurisdiction before changing any source based on a failure.
- Reopen each official rule before renewing a review. The 732 November 24–26 pins remaining at `e78b40b` reach their 90-day limit on February 22–24, 2027 without independent verification.

## Checks and next item

Frozen install and typecheck passed. The full suite excluding `ops/tiki/**` passed 1,366 tests on `37cba28` and 1,372 on `e78b40b`.

On `astra/wrong-answers`, three new Texas tests failed on the original code. Typecheck and 1,375 tests passed after the change at `7380cf6`, including a simulated newer Travis County ban with no false lift.

The California regressions failed before the changes. At `d143f7c`, typecheck and 1,383 tests passed with the Montana update from `eb7819d`. Typecheck and 1,376 tests passed on the data branch. The update kept all 1,145 IDs. Missoula’s [new page](https://missoulapublichealth.org/environment/air/outdoor-burning/) supersedes the URL in the earlier scan.

The Turtle Mountain test failed before the wording change. The 19 focused tests passed, including the unrecognizable page and changed rule. Typecheck and 1,384 tests passed at `a8d7e54` with all California changes. The Tribal Code article was byte-identical to the November capture. The original summary understated subsection (e). In the JSON, `changed` for this source means a wording correction.

Next, check other statewide feeds including CARB table qualifiers and archived ordinance wording. Continue the failed-check tests for Nevada and Oregon, then verify the Iowa links and benchmark. Reopen current pages when accessible.
