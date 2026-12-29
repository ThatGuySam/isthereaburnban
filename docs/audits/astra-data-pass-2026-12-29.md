# Burn ban data checks, December 29, 2026

The environment proxy refused the [coverage API](https://isthereaburnban.com/api/v1/coverage), Siskiyou County, Roanoke and Bonneville County with HTTP 403 before any publisher response. The public site's current answers remain unverified. Keep unknown results Unsure. A successful empty result gives no permission to burn.

## Counts

| Check | Checked | Confirmed against publisher | Fixed | Blocked | Still to compare |
| --- | ---: | ---: | ---: | ---: | ---: |
| Automated sources | 1,145 | 2 | 0 | 1,139 | 1,143 |
| Production comparisons | 0 | 0 | 0 | 1,145 | 1,145 |
| Local reviews, included in automated sources | 1 of 765 read | 1 | 0 | 764 | 764 |
| Manual sources | 0 | 0 | 0 | — | 62 |

The [per-source file](astra-data-pass-2026-12-29.json) records one run of `bun scripts/run-source.ts <id>` per automated ID between 01:13 and 01:17 UTC, at most six at once and one job per declared host. The scan began on `37cba28` and ended on `e78b40b` as v2-cloudflare advanced. The set of IDs was unchanged. The dates on ten local reviews changed upstream during the scan. This pass renewed none.

- Read `ok` from the JSON. All 1,139 failures were proxy tunnel refusals (1,135 HTTP 403 and four HTTP 503). The runner called them `parse`. They tell us nothing about publisher health. Every `live` is null because coverage was inaccessible. `dec13Failure` is historical, from the [December 13 audit](source-gaps-2026-12-13.md).
- Four checks returned zero rows before requesting a page. Alaska's permit season, Georgia's summer rule, Montana's fall rule and Gallatin's permit season were out of season.
- Two registered law library exports were reachable. [Turtle Mountain §26.20.100](https://raw.githubusercontent.com/tmchippewa/law-html/HEAD/us/nsn/tmchippewa/council/code/26.20.100/index.html) supports one restriction under tribal jurisdiction in Rolette County. [Maryland COMAR 26.11.07.03C](https://raw.githubusercontent.com/maryland-dsd/law-html/HEAD/us/md/exec/comar/26.11.07.03/index.html) supports no December row. Replaying that text for 2027 gave the named 11 counties and Baltimore City on June 1 and August 31 and no active rows on May 31 or September 1.

## Fixes for review

| Source | Previous answer | Official wording | Address | Evidence read UTC | Commit |
| --- | --- | --- | --- | --- | --- |
| No fixes in the initial inventory | — | — | — | — | — |

## Human checks

- Run the inventory on a network that can reach the publishers and production. Compare the same edition and jurisdiction before changing any source based on a failure.
- Reopen each official rule before renewing a review. The 732 November 24–26 pins remaining at `e78b40b` reach their 90-day limit on February 22–24, 2027 without independent verification.

## Checks and next item

Frozen install and typecheck passed. The full suite excluding `ops/tiki/**` passed 1,366 tests on `37cba28` and 1,372 on `e78b40b`.

Next, compare decisions that can yield an all-clear with the saved official responses. Record current site checks separately when available.
