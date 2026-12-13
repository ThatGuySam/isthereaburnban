# Backup coverage, December 13

The release adds first backups for 718 sources and moves 35 existing local backups onto monitored routes. The 753 sources in this change span 29 states. These are scoped standing restrictions. Temporary orders, daily decisions and clearances still require live evidence.

## Evidence

- Of 785 shared local calendars, 747 qualified across 25 states. They include Haines and 34 previously unbounded rules in Tennessee and California. Exclusions cover 16 validator-only PDFs, three date-limited rules, ten Montana form sessions and nine sources with changed, missing or unparseable publications in the 16:09 UTC inventory.
- The local review manifest records a UTC review anchor, a SHA-256 fingerprint of the publisher, geography, rules, evidence, zone and standing flag, and a fixture path. We retain Haines' timestamp and the Tennessee and California review dates. Other dates use midnight UTC on the first commit day of the matching capture as a conservative repository review anchor. They do not represent a new publisher check. Each fixture must match the existing parser and yield the same restriction rows on a simulated 403, apart from the warning.
- Kentucky, Ohio, Maine, Nebraska, Pennsylvania and Virginia use the documented capture times of their statutes or regulations. The [Maine](https://www.legislature.maine.gov/statutes/12/title12sec9325.html), [Nebraska](https://www.nebraskalegislature.gov/laws/statutes.php?statute=81-520.01), [Pennsylvania](https://pacodeandbulletin.gov/secure/pacode/data/017/chapter21/s21.118.html) and [Virginia](https://law.lis.virginia.gov/vacode/10.1-1142/) alternate URLs each returned HTTP 200 and passed the primary parser on December 13. They share their publisher with the primary. A differing copy disables the backup. The NPS Rock Creek alternate exceeded 48 hours of HTTP age and was excluded.

## Checks and next steps

44 focused tests and typecheck passed. A minified bundle replay simulating 403s at 16:09 UTC produced 735 nonempty source results touching 973 county equivalents, often only part of a county. Of 62 failing automated sources, 11 have routes in this change. Haines already had one. Nine newly protected sources produced a restriction in the simulation and Fayette, Utah was out of season. A successful backup keeps the failed check visible.

Run the standard production gate and record its receipt. Check daily routes at their next scheduled slots. Reviews expire after 180 days, starting May 23, 2027. To renew, inspect the current publisher text and scope, capture it, verify the parser and update the corresponding entry after review. Never advance the date just because a poll succeeded. Any change to the fingerprint inputs requires review. A removed or invalid primary disables the held rule until a matching publication returns.

## Release receipt

The first run passed 1,007 tests and exceeded the Minnesota CGI timing budget. The automatic full retry passed all 1,008 tests and typecheck without edits. The release gate deployed 0cc973a at 16:41:55 UTC. Cloudflare confirmed version 4e27b120-285f-4d2c-9001-263a243cfbff at 100%. The timer is enabled and nothing is awaiting deployment. The public inventory still showed 16:09:47 UTC and 62 failures. Check scheduled route results after the daily runs. Five newly backed sources had no previous successful production check in that snapshot and rely on their repository captures during outages.
