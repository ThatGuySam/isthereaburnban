# Burn-ban sources

The [coverage audit](research/coverage/burn-ban-coverage-sources-2026-11-23.md) and its [445-source inventory](research/coverage/sources.json) describe candidate publishers and observed access. The [registry](../src/worker/sources/registry.ts) tracks the publishers implemented in the Worker and known manual sources. California's [CARB PFIRS adapter](../src/worker/sources/ca/pfirs.ts) is the reference for HTML and sub-county decisions.

## Add a state

1. Pick the strongest official source from the inventory. Check the stack, data shape, extraction hint, and fetch outcome. Confirm who can issue or lift an order, its activity and geographic boundaries, its dates, and whether an empty response establishes anything. For an HTML-only area, have one Sol subagent investigate the publisher and its available public inputs before moving to the next area.
2. Choose a helper from the table below. Try the official public GET, endpoint, or embed. Record a reproducible access block and keep that source manual. A stable scoped fallback can still cover part of the state.
3. Capture a dated fixture in `src/worker/sources/<st>/fixtures/`. Keep the publisher's table, headings, codes, encoding and dates intact. Trim unrelated navigation or scripts if needed. Record the exact request URL and the capture time in the fixture directory. Keep transient cookies and account data out of fixtures.
4. Write a small parser that validates required rows, fields, scope, and freshness before returning `CountyStatus[]`. Test the real fixture, a stale or changed page, an unknown value, and any mapped partial geography. Add the parser and representative fixture to `scripts/bench-sources.ts`.
5. Register the parser in `src/worker/sources/registry.ts` with its own stable ID, stack, strongest scope, mode, coverage, source and official URLs, and cadence. Use local daily hours such as `{ kind: "daily", zone: US_ZONES.Eastern, hours: [9] }` for daily publications. A fetch can return validators after successful parsing and return `notModified` on HTTP 304. Time-dependent parsers should also evaluate effective dates and local schedules when response bytes stay the same.
6. Match `src/data/states.json` to the registered coverage. Use `live` for operational countywide reports and `restrictions` for scoped or activity-specific reports. Use `positive-only` when omissions leave status unconfirmed. Add the official public link and a short description of who issues orders.
7. Run the checks below. For a terminal check, dispatch the hourly cron locally and verify both the coverage response and a representative county result after the merge delay.

```sh
state=mi
fixture_url='https://www2.dnr.state.mi.us/burnpermits/'
mkdir -p "src/worker/sources/$state/fixtures"
curl --fail --location --max-time 20 \
  --user-agent 'isthereaburnban.com status checker (+https://isthereaburnban.com/developers/)' \
  -o "src/worker/sources/$state/fixtures/status.html" "$fixture_url"
bun test
bunx tsc --noEmit
bun run bench:sources
bun run check-links
```

Set `state` and `fixture_url` for the publisher you are adding. The link checker deduplicates state and registry URLs and external anchors and iframes in `dist/` HTML when present. It reports access blocks separately and exits nonzero for other HTTP failures, DNS, and TLS failures.

### Confirming empty reports

An empty list or a configured empty-table message cannot establish that a ban ended. Check an explicit decision from the publishing authority for every expected jurisdiction. Match the data response to its edition metadata and expire the evidence from the publisher timestamp. A freshly served older edition can still predate a known order. Both queued and local checks pass the prior successful check time as `lastSuccessfulAt`. Use it when a backup must be newer than the last verified report. Test that replaying older evidence preserves the prior report and sends no lift notification.

For [Mississippi](../src/worker/adapters/ms.ts), the primary table and permit layer must agree before treating an empty edition as a complete listing. The [December 13 source map](handoffs/secondary-sources-2026-12-13.md) also shows how to keep Tennessee's statutory fallback distinct from current guidance and how a verified Arkansas rescission retires only the named local order.

### When a page is only partly readable

Never return fewer rows because something couldn't be read. A missing row says the publisher has nothing there, and a county's "no burn ban" then answers for the place. Use [`lib/withheld.ts`](../src/worker/sources/lib/withheld.ts):

- **You know the place, but not what its notice says now.** Publish `withheld(row, now)` with the same `scopeNote` the ban would have, because alerts match on it. The place shows Unsure and the other rows on the page stand. A withheld row never hides a ban or a limit, and it never sends an alert.
- **A notice has no end date.** Publish `untilDoubtful(row, posted, now, maxAgeMs)`. It counts for `maxAgeMs`, then the place is Unsure until the publisher lifts it, for up to a year. Age is no lift.
- **The page says something about a ban that the reader doesn't recognize.** Throw when `soundsLikeBan(text)` is true. The source then fails where the repair job can see it.
- **The page says in other words that a ban is over.** `soundsLikeLift(text, now)` is true only for a plain, complete lift. A partial, future or conditional lift isn't one. When the title is a lift, check the rest with `limitsLift(text, now, place, posted)`, and withhold or throw when it is true. If it doubts ordinary advice, add that phrase to `HARMLESS`. Don't narrow the limits. `limitsLift` lists wordings that limit a lift, so it misses ones nobody has listed. When a notice has no title, or its title doesn't prove the lift, use `liftsInText`. It accepts only whole lifts and known courtesies, and leaves everything else in doubt.
- **A season opens soon.** `calendarStatusRows` already lists openings two days ahead. Do the same in a reader with its own dates.

`silent-clear.test.ts` replays every recorded page 3 to 181 days later, and with its ban wording changed. It fails when a ban disappears without a word. Add the reader's job to `scripts/bench-sources.ts` and it is covered.

### Scope and dates

Give each town, city, fire or air district, tribal authority, or land manager a `scope: "part"` row with a precise `scopeNote`. Multiple part rows can share a county FIPS. The merge preserves those rows in `orders` and references them in `note`. A county or statewide answer supplies the main status. With local evidence alone, a ban or active restriction produces a scoped `restricted` summary. A local permissive day leaves countywide status `unknown`. A statewide or countywide source can also report `restricted` for limits on specific activities.

`checked` records the last successful check. Use `sourceUpdated` for a publisher timestamp, `since` for an effective date supplied by the publisher, and `expires` for a stated end. The merge records its own observations in `firstSeenAt` and `statusChangedAt`. Optional `validFrom` and `validUntil` UTC instants guard short-lived decisions. Dated upcoming local reports can appear in notes before activation. A failure keeps the last verified rows through the freshness window. Stale data become unknown and missing evidence gives no permission to burn.

Use `reportingFips` for a positive-only source with a verified county footprint so an outage can appear on those county results, including before a first successful poll. A reviewed statutory fallback keeps its own review dates and local validity window. The last live check remains separate, and a confirmed change in the publisher's rule suspends the fallback pending verification.

**Rewording can send an alert.** The alert tracker compares a source's `label` and `scopeNote` between checks, and it cannot tell our edit from the publisher's. Changing either one sends one alert to followers of each county where that limit is active. Dates and clock times in a label are ignored. Reword only when the text is wrong or unclear, and take extra care with statewide sources.

### City pages

A city page never borrows a county row, because that row can be headed by another town's order. `src/worker/city-answer.ts` picks from the city's own rule and the reports that cover it. The stricter one leads and the other is listed beside it. Every active report that could reach the city is shown.

- **One city's rule.** Add its exact `scopeNote` and Census place GEOID to `src/data/order-places.json`. Use an empty list for an area you have checked is no city's own rule, such as a civil town or a park. A civil town or township is not a Census place, even when a city shares the name. A ban linked this way shows the city as Yes. When it covers one kind of burning or part of the city, write `{"places": [...], "limited": true}` so the city shows Limited.
- **A city rule that holds until the city changes it.** Add `"standing": true` to its link, as in `{"places": [...], "standing": true}`. If the source's text changes, its page disappears or its review expires, the city's report ends. The city then shows Unsure and "We can't confirm X's rule right now", never the county's all-clear. When a county or state limit or ban still answers, the city page lists that sentence beside it. The cities added December 27, 2026 use it. Older city links show the same Unsure without the mark, in any of these cases: the source's last check failed and no dated review covers it, no check has succeeded for two days, the rule's last report ended before anyone read the publisher again (`endedRules` in the snapshot), or the source's calendar says the rule is running but no report is stored and no check has succeeded in the last day. A source read on time with no row, such as a season that is closed, lets the county answer. Make `review` cover all the rule text on the page, not only headings and lists. For a `html` review, `skipScripts` leaves out inline scripts and `links` adds link addresses, so a replaced ordinance file counts as a change.
- **A rule for several places, a district or a town with villages in it.** Add it to `src/data/order-coverage.json`. `covers` lists the places inside. `maybe` lists places partly inside, or villages in a town the rule names. `complete` means every other place is outside. `prohibits` means the rule bars that burning, so it leads over a permit rule. `limited` works the same as for one city. Use the agency's own list, law or map. When nobody can vouch for the area's rule, for the same reasons as an older city link, a county all-clear becomes Unsure in the `covers` and `maybe` places. County pages don't change.
- **New local sources need an entry.** `src/worker/city-answer.test.ts` fails when a source names a municipality that has none, and says what to add. If a publisher changes its scope text, the city shows Unsure with the report until the new text is linked.
- **A city's open-ended ban posted on its own site.** [Clinton, Mississippi](../src/worker/sources/ms/clinton.ts) pins the reviewed post. Code never clears it. If the post changes or disappears, or the city posts anything newer about burning, return an `unknown` row and a `pendingReview` until a person updates the source. Set `dropAfterMs` to the maximum so a long outage leaves the city Unsure for 180 days. The county shows Limited while the ban is confirmed. When it is unconfirmed the county goes back to its own report.
- **Anything else** is shown as "might apply". `src/worker/city-reach.ts` hides a report only when it is linked to other places, names another incorporated place in the same county (`src/data/county-places.json`), leaves this city out by name, or covers only unincorporated land.
- **A statewide rule that supports city answers.** Give the source `product: "city-rule"`. The merge keeps its rows in `cityRules`, away from the county rows, so county and state pages, the map, ban counts and `/api/v1/bans` never see it. City pages list it last as "State rule", and it never decides the answer. A changed text on the main route or the backup withholds it until someone reads the rule again. Texas ([TCEQ outdoor burning](../src/worker/sources/tx/outdoor-burning.ts)) is the example. If a rule bars common home burning in every city, it should lead as Limited instead, which this path doesn't do.

The reviewed areas come from these pages, opened December 26, 2026.

| Rule | Where the places come from |
| --- | --- |
| California air districts | [CARB air district boundaries](https://services6.arcgis.com/x7ftScCDR8g2kVFB/arcgis/rest/services/Air_District_WFL1/FeatureServer) laid over Census place boundaries. A place with at least 95% of its land inside is covered. |
| Sacramento yard burning | [Rule 407, section 303](https://www.airquality.org/ProgramCoordination/Documents/rule407.pdf) names Galt and Isleton and bars this burning north of a line it draws along named roads. Sacramento, Citrus Heights, Folsom and Rancho Cordova are north of it on the district's [zone map](https://www.airquality.org/StationarySources/Documents/Burning%20Zone%20Map.pdf). The line runs through Elk Grove, so that city stays "might apply". Read December 29, 2026. |
| Oregon DEQ zones | [DEQ's domestic burning map](https://services.arcgis.com/uUvqNMGPm7axC2dD/arcgis/rest/services/Domestic_v5/FeatureServer/0), laid over Census place boundaries the same way. |
| Washington urban growth areas | [WAC 173-425-040](https://app.leg.wa.gov/wac/default.aspx?cite=173-425-040) bars this burning in urban growth areas, and [RCW 36.70A.110](https://app.leg.wa.gov/rcw/default.aspx?cite=36.70A.110) puts every city in a planning county inside one. NWCAA, ORCAA, Benton Clean Air, Grant County and Ecology publish their own lists. |
| Yakima Regional Clean Air | The agency covers Yakima County outside Yakama Nation land. Harrah, Toppenish and Wapato stay "might apply". |
| Pennsylvania air basins | [25 Pa. Code § 121.1](https://www.pacodeandbulletin.gov/Display/pacode?file=/secure/pacode/data/025/chapter121/s121.1.html). Lower Beaver Valley is all of Beaver County except a list. Several names on the lists are townships, not the borough of the same name. |
| St. Louis metro yard waste | 10 CSR 10-6.045 limits this burning to areas outside incorporated municipalities. |
| Unified Fire Authority | Its list of communities, which leaves out Sandy, Murray and West Jordan. |
| New York, Michigan and Connecticut towns | Census town and village boundaries, to find villages inside a named town. |

Texas county burn bans normally apply only outside city limits. The state's list gives a yes or no for each county and doesn't say which orders are disaster declarations, so the city page says "normally" and never answers Yes or No from one.

Mississippi county boards can restrict burning only in unincorporated parts of the county ([Miss. Code 49-19-351(3)](https://codes.findlaw.com/ms/title-49-conservation-and-ecology/ms-code-sect-49-19-351/)). A Mississippi city shows Unsure when no county ban is listed, with the county's status in the sentence. A county ban still shows as Yes there, because leaving it out could make a city look freer to burn than it is.

### Stack groups

| Inventory stack or shape | Shared helper | Sources and use |
| --- | --- | --- |
| Every HTTP publisher | `http.ts` | User agent, deadlines, bounded bodies, validators, retry backoff, and typed access blocks |
| FeatureServer and MapServer | `arcgis.ts` | OK, TX, FL, IN, LA, IA, NJDEP divisions, ODF regulated-use areas, AK permit zones, ND declarations, WY county layers and Dickinson County, KS fire districts. Read coded domains or subtypes, edit stamps, and all pages. |
| Dashboard, Experience, WebMap | `arcgis.ts` | Southwest interagency Experience, Florida and Montana dashboards. Follow item data to operational layers and select the layers that establish status. |
| Google My Maps KML | `kml.ts` | Eagle County's unincorporated areas. Verify the publisher's legend and named placemarks before interpreting outline colors. |
| CivicPlus/CivicEngage, Granicus and municipal portals | `civicplus.ts`, `html.ts`, `county-bulletin.ts` | Pima, Angel Fire, Placer and Greenwich notices, Puget Sound status table, Boulder GovDelivery, and Washington county banners and alert cards. Pair issue and lift notices by authority and effective date. |
| Everbridge Nixle certified agency Wire | `nixle.ts`, `dates.ts` | Haines and Skagway. Verify the agency and detail headline, require a dated decision, and treat web-message expiry as a freshness limit. The list can omit orders. |
| eCode360 municipal codes | `ecode360.ts`, `local-calendar.ts` | New York local ordinances. Verify the numbered sections in the published code and link directly to the ordinance. |
| Apptegy news listings | `apptegy.ts`, `dates.ts` | Gatlinburg permit notices. Check the archive dates and article body for the issuing authority and explicitly covered days. |
| WordPress | `wordpress.ts`, `html.ts` | Faulkner homepage and REST search, Mississippi Ninja Tables, WV Forestry and SC Forestry. Check that the REST content type actually carries status. |
| Drupal, Sitecore, Liferay and other HTML | `html.ts`, `dates.ts` | CAL FIRE, CARB PFIRS, Vermont FPR, NC Forest Service. Stream tables and heading blocks with HTMLRewriter in Workers. The fallback runs in Bun. |
| ASP.NET WebForms, MVC and DNN | `aspnet.ts`, `html.ts` | Michigan township lookup, Alabama Forestry and LRAPA's Syncfusion advisory grids. Prefer a direct GET. Read literal grid JSON without executing scripts. |
| Public HTML forms with first-party sessions | `form-session.ts`, `html.ts` | Montana county permit status and county FAQs. Submit the public county selector, check the exact redirect, and read the matching county page. Keep session cookies in memory for that fetch. |
| SharePoint | `sharepoint.ts`, `html.ts` | Kentucky current list, Maryland DNR, Oregon DEQ and Sacramento Metro AQMD. Use the rendered list or the public `_api/web/lists` endpoint where available. |
| JSON, GeoJSON, CSV, RSS and Atom | `feeds.ts`, `dates.ts` | Wisconsin DNR, Texas UTF-16 RSS, Maine class days, Minnesota CGI, Idaho DEQ, Tennessee fiResponse. Verify the schema, date and explicit codes. |
| County or district status roster | `county-bulletin.ts`, `html.ts` | Olympic Region Clean Air Agency, Kittitas fire districts, and dated status panels such as Juneau’s advisory icon. Require distinct status fields and keep restrictions scoped to the issuing jurisdiction. |
| Before You Burn zone cards | `before-you-burn.ts`, `html.ts` | Oregon district status cards. Verify that the local agency publishes there, identify the named zone, and read the statement alongside its status badge. |
| Fluent BurnPermits.com | `fluent-burn-permits.ts`, `http.ts` | Nashua and Hudson public permit decisions. Verify the tenant's title and use the ban banner or explicit decision beside the gauge. A danger class or permit application alone gives no burn decision. |
| Public Firestore document and calendar query | `firestore.ts`, `dates.ts` | Georgia Burn Permits. Confirm the local fire authority uses the program, request only status fields and query the local day. An empty calendar leaves the countywide status unknown. |
| EPA AirNow reporting area file | `airnow.ts`, `dates.ts` | Delaware Action Days. Use the issuing agency's dated forecast and explicit Action Day flag. Map reporting areas to their verified scope. |
| PDF, signed order, map or workbook | `pdf.ts` for PDFs | Pennsylvania DCNR, Faulkner orders, Missouri SEMA. The manual PDF helper records Last-Modified and SHA-256. Use publisher HTML or a structured export for automated status. XLSX needs its own implementation and timing. |
| Statute or standing seasonal rule | `calendar.ts`, `dates.ts` | NY brush, GA EPD's 54 counties, OH unincorporated areas, VA 4 p.m., WV fire seasons, MD woodland limits and KS April limits. The presets are available for future state registrations. |
| Forecast or hazard tied to an explicit rule | `feeds.ts` or `arcgis.ts` plus the issuer's rule | ND declaration triggers, Maine town permits. Forecast alone is context. Federal and tribal supplements use their own scope. |

### National fire weather

The `nws-fire-weather` source runs in the hourly queue. It requests the NWS active CAP GeoJSON feed with a comma-separated event filter and the developer contact in its User-Agent. Fire-danger Special Weather Statements are identified from their fire-specific headlines. The queue stores these reports separately from burn status, and the Worker projects current `alerts` onto county rows for the API and MCP. Verified weather-triggered rules appear as scoped restrictions with their own citation. The status history and notification queue use the underlying burn-status records.

The crosswalk is a checked-in build input. Regenerate it after an NWS boundaries release using `uv run --no-project scripts/build-nws-zone-counties.py`. The script verifies the pinned inputs, intersects fire-weather zones with county geometry, and uses the NWS correlation file for public forecast zones. It also joins the Census boundary for Kalawao County, which the NWS groups with Maui. The Worker uses SAME county codes where available and UGC county or zone codes for the remaining mapping. [NWS API](https://www.weather.gov/documentation/services-web-api), [NWS fire zones](https://www.weather.gov/gis/firezones), [NWS zone-county correlation](https://www.weather.gov/gis/ZoneCounty), [Census boundary files](https://www.census.gov/geographies/mapping-files/2025/geo/carto-boundary-file.html).

## Snapshot architecture

The hourly cron posts jobs for due publishers and a merge coordinator delayed by two minutes. Small Montana publishers with a shared cadence use bounded group messages to fit the daily queue budget. The queue consumer runs one job at a time and checkpoints each publisher's normalized hash, health, validators and changed payload in D1. A retry skips any publisher already checked for the slot. NWS has a national health record and state-level payload hashes, so a change in one alert area can leave other states alone. The coordinator compares each state's source hashes, health and effective-date boundaries with the last published signatures. It schedules one invocation per dirty state, including during a 51-area rebuild.

Each state job reuses the existing merge rules and journals its shard, transition rows and pending notices together in D1. National active-list jobs join prepared state fragments. The final catalog points at the published revisions and carries the national generation time, source health, scoped-order check times and sitemap lastmod dates. Retries resume the same cursor and reuse the same notification run ID. Email grouping and the existing Web Push claim before transport also apply to these runs.

| Binding | Published data and readers |
| --- | --- |
| `KV` | `snapshot:v2:<ST>` holds a state shard. County and city pages, status API and MCP lookups, and state sitemaps use the relevant shard. Border ZIPs can use more than one. |
| `KV` | `snapshot:v2:index` is the small catalog for coverage, the sitemap index, and revision checks for all shards. `snapshot:v2:active` serves the paged national bans API, MCP, and the fire-weather API. The map endpoint reads revision-pinned state shards in batches and returns only per-FIPS statuses and a short expiry. Date, health and weather changes are checked at read time. |
| `DB` | Stores source heads and normalized payloads, the resumable publication cursor, and the last three revisions of each state. A reader can fetch the exact revision from D1 when KV is unavailable or returns another revision. If a cached catalog predates the retained revisions, the request retries using the committed D1 catalog. State staging records the combined UTF-8 byte count in `snapshot_state.encoded_bytes` and splits rows starting at 1.75 MB. |
| `SOURCE_QUEUE` | Carries source polls, the merge coordinator and publication continuations. Keep the consumer at one concurrent invocation. |

`CountyStatus`, `SourceHealth`, and `LookupResult` define the public contract in `src/shared/types.ts`. `Snapshot` is the v1 working shape and rollout fallback. `StateSnapshot`, `SnapshotIndex`, and `ActiveProjection` describe the internal v2 formats in `src/worker/snapshot-v2.ts`. The Worker caches completed reads for up to 60 seconds in each isolate. [KV consistency](https://developers.cloudflare.com/kv/concepts/how-kv-works/)

## Refresh and deploy

On a fresh queue-backed deployment, coverage is available while the first refresh is pending. Without a queue binding, `refresh(env)` runs the registered sources sequentially for local development and tests. For example, apply the local migration and run Wrangler in a separate process.

```sh
bunx wrangler d1 migrations apply isthereaburnban --local
bunx wrangler dev --local
```

In the Wrangler Local Explorer, use the scheduled request for the hourly cron, then allow the queue to process the delayed merge.

```sh
curl -fsS -X POST -H 'Content-Type: application/json' \
  -d '{"cron":"7 * * * *"}' \
  'http://localhost:8787/cdn-cgi/local/explorer/api/local/scheduled?worker=isthereaburnban-preview'
curl -fsS 'http://localhost:8787/api/v1/coverage'
```

For an existing environment, apply migration `0004_state_snapshots.sql` before deploying the Worker. The configured queue is reused. The first hourly run reads legacy source revisions as needed, drains any pending v1 notification run and rebuilds all 51 shards. Until v2 is published, readers can serve `snapshot:v1`. Verify the first v2 catalog and check CPU time for the source, publication and read invocations in Cloudflare before adding more sources.

```sh
bunx wrangler d1 migrations apply isthereaburnban --remote
bun run deploy
```

For a new environment, create the configured queue first with `bunx wrangler queues create isthereaburnban-sources`.

A full 51-area rebuild uses 53 KV writes in the queue tests, one per state plus the national projection and catalog. A single dirty state uses three writes. Unchanged hours use zero snapshot writes. At 53 writes each hour for 30 days, the publication baseline would be 38,160 writes before retries and operational writes, against 1 million writes included monthly on Workers Paid across the account. [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/)

`bun run bench:sources` reports fixture parsing, legacy aggregate CPU, the highest state merge and cold-read p95, and a full rebuild summed across individual jobs. Every timing test shares one hard limit, `SPEED_LIMIT_MS` in `scripts/speed-limit.ts`, set to 100 ms p95. It catches code that became much slower and ignores small differences between machines. Use the benchmark report to compare commits. The timings exclude Cloudflare binding and runtime overhead. National API and MCP pages default to 50 reports with a maximum of 100. Benchmarks report cold page reads and the largest combined encoded state row. The D1 row limit is 2 MB. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [KV limits](https://developers.cloudflare.com/kv/platform/limits/) · [Queues limits](https://developers.cloudflare.com/queues/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

The v1 compatibility data reflect the cutover point. Rolling back to a v1-only Worker after new source heads have been written requires reconciling those D1 heads with their older KV payloads and preserving notification claims.

## Pipeline operations

The authenticated ops dashboard shows source check times, scheduled due times, roster counts, pending slots, dead letters, and automatic delivery backlog. Provision the `isthereaburnban-sources-dlq` Cloudflare queue before deploying the consumer configuration. The consumer stores exhausted messages in D1. Use **Replay** on the dashboard after correcting the underlying failure. Replays use the original source slot or publication ID.

Failed checks record a failure class in public coverage. A transport error gets one queue retry after four minutes. A stale HTTP response gets one immediate cache revalidation. After at least three failures and 72 hours of failure, a blocked source is polled at most daily.

The monitor groups missing queue jobs into one stalled issue and lists publisher failures after two missed checks. It also tracks incomplete full rosters. Each notice combines new issues with any issues resolved since the last notice. Blocked and changed-rule sources stay visible on the dashboard without paging. Once per UTC day, a notice lists the count and up to 15 IDs and classes for non-full automated sources failing for more than seven days, when that list has changed. Ops notices go to registered canary devices and `OPS_ALERT_EMAIL` when configured. They respect the alert pause.

### Public reporting cutoff

Each source has a countdown that starts at its last successful check (or at its first failure if it never succeeded). The rule lives in `src/shared/evidence.ts` (`dropWindow`, `dropDeadline`, `sourceDropDeadline`, `reportingSources`).

- **Fresh.** Inside `staleMs` (default 48 hours) reports are published as current.
- **Stale.** After `staleMs`, a county answer from that source shows as unconfirmed, still attributed to the source with its last successful check.
- **Open today.** A daily report that says burning is allowed today can set `openToday`. It holds only while the latest check succeeds, because the publisher may have closed since. A closure from the same source keeps its own dates.
- **Lost local rule.** `reviewedLocalCalendar` tells the merge which counties its rule covers (`localRuleFips`). If its check fails, no dated review covers it and its last rows run out, a county's "no burn ban" there reads Unsure. A county limit or ban still stands, and other towns in the county keep their own answer.
- **Dropped.** After the cutoff, the source is dropped from public reporting. The default cutoff is 14 days. A source can set `dropAfterMs`. The cutoff is never shorter than the source's `staleMs` and never longer than the 180-day statutory review limit. A reviewed statutory fallback serves until its own `reviewBy`.

A dropped source's reports, "last known" status, dates and links leave county pages, lookups, `/api/v1/*`, MCP tools, the map, state and national ban lists and their counts. Its health also leaves coverage and the "source checks failed" count, and outage notes stop naming it. A county with no other current report reads "No confirmed county report", never `none`. The merge stops carrying the dropped reports forward, and materialRevisions marks the source as dropped, so its state is merged again when the cutoff passes. Alerts follow the county decision. Because a stale ban already reads unknown before the cutoff, dropping a source cannot send a lift alert. The next successful check restores the source with fresh reports.

The daily digest shows each failing non-full source with its countdown (for example `ak-haines-fire-service-permit (blocked) — drops in 3d`). Sources already past the cutoff, full feeds included, collapse into one "Dropped from public reporting" list. The repeat check hashes the IDs, failure classes and dropped list, not the countdown, so an unchanged list is not sent again each day. The dashboard's **Public reporting** column shows `Drops in Nd` or `Dropped` for each failing source.

### Sites that refuse us

When a publisher's site blocks our checks, we stop asking. `src/worker/sources/lib/blocked-hosts.ts` lists each exact host, the date the block began and what we know about how the site might like to be reached. `fetchSource` refuses a listed host before any request and records a normal `blocked` failure that says the check was not made. Never get around a block with other headers, another network, a mirror hostname or a cached copy.

The source stays registered, so everything after the request works as before. A verified copy on another official host is still read. A dated review serves until it expires, and then the answer is "Unsure". If another official source states the same rule, use that. Without a new source or review, a source that has no backup leaves public reporting 14 days after its last good check.

List a host only after it has refused every check for at least three days, the same 72 hours the schedule uses before it slows a blocked source to daily. No source on that host may be succeeding. An outage or error page stays off the list, so `www.srca.nm.gov` is still checked. To resume checks, delete the line. Do that when the publisher says how it wants to be read or lets us in.

On December 31, 2026 we looked for another official source for each blocked or watched one. What we found, so nobody repeats the search:

- **In use.** Davenport reads its code on eCode360. Midland County, MI has a verified copy of the state rule. Gunnison County, CO reads the county emergency office's own site.
- **Code hosts that also refuse us.** `library.municode.com` and `codelibrary.amlegal.com` answer 403. That rules out the city codes for Chesapeake, Waynesboro, Hampton, Douglas GA, Jesup, Miami-Dade, Saginaw, Salt Lake City and Coralville.
- **Valdez, AK.** The code is on [eCode360](https://ecode360.com/VA4680) and adopts the International Fire Code. Its Title 8 and 9 section lists show no rule to notify the fire department before each burn.
- **Haines, AK.** The [state page](https://dnr.alaska.gov/burn/fireareas/haines) covers state permits from April 1 to August 31, not the borough's annual permit.
- **Forest Service.** The orders we looked for are only on `www.fs.usda.gov`. Idaho's stage map covers the Nez Perce-Clearwater area but not the forest's own closure orders. Nevada's interagency map has no Spring Mountains row.
- **Fabius and Park Townships, MI.** [Park Township's page](https://park-township.org/2018/08/burn-permit/) dates from 2018 and covers only that township.
- **Nothing found.** Routt County CO, Sibley County MN, Fayette UT and Ely NV.

The daily digest and dashboard show these sources once, under "Blocked, not being checked", with the backup's expiry. Review reminders are still sent. The Tiki repair job doesn't try to repair them and lists them as `blocked, not retried`. A changed rule on another route is still reported as a live failure.

### Reviewed backups: expiry caps and reminders

A reviewed backup lets a source keep publishing its standing rule while the publisher is unreachable. It rests on a dated human review (`reviewedAt`), and it stops covering the rule at a cap set in `src/shared/evidence.ts` (`reviewExpiry`):

- **180 days** when an independent copy is verified live against its digest on that poll (for example the Cornell LII copy for Bernalillo, the NMED PDF, the Michigan rule for Midland County, Racine's fire FAQ, James City's code, Roanoke's PDF).
- **90 days** when the rule is served from the pinned review alone, with no live-verified copy (for example Miami-Dade, Haines, Hampton, Waynesboro, Fayette, the two Forest Service orders in New Hampshire and Nevada, and the statute adapters when their alternate copy is also down). Nothing confirms the rule between reviews, so the shorter cap applies.

`statutoryFailover` records the cap its serving path earned in `fallback.reviewBy`. After that instant the fallback stops serving and the source fails normally.

Every review is inventoried in `src/worker/sources/review-inventory.ts`. Each source that can serve a reviewed fallback declares `review` (`reviewedAt`, what was pinned, official URLs, the file that holds `reviewedAt`, the fixture, any seasons, and its `copy` route). Local calendars fill this in from `lib/local-reviews.json`. A test fails if an adapter can serve a reviewed fallback without declaring it. A review seen only in a poll result is listed too.

- **Due date.** The effective expiry: 180 days only once the copy has verified on a poll (or is required), otherwise 90. If a restricted season begins inside the review window and runs past its end, the review is due at that season start instead.
- **Reminders.** At 60, 30, 14 and 7 days before the due date, and "overdue" after it. The inventory ignores the 7-day failure filter: healthy, newly failing and long-failing sources are all included.
- **Daily digest.** A failing or backup-served source gets a full review packet: source ID, due date and cap, current primary error, what the review pinned, official URLs, and links to the review record and fixture. Reviews whose primaries are healthy collapse into one line (up to 15 IDs). The push summary gives the count and the next due date. The repeat hash includes each source's crossed threshold (and whether it is at risk), so a new threshold is sent once and an unchanged one is not resent.
- **Dashboard.** The **Reviewed backups** table lists the whole inventory by due date, with the packet in each row.

Local calendars whose official document hasn't changed are renewed with a script (Sam's decision, December 31, 2026):

```sh
bun scripts/renew-reviews.ts check results.json   # read every publisher, save the outcomes
bun scripts/renew-reviews.ts apply results.json   # move reviewedAt for exact matches only
```

A match means the run read the publisher's own document and it reproduced the reviewed digest. A PDF with a separate official page must also be linked there at the same path, because an old PDF can stay online after its replacement. A match proves the document is the same one we reviewed. It is no new reading of our summary, and a PDF without a separate official page, or an HTML rule with one, could still have been replaced elsewhere. A changed, missing, unlinked or unreadable document keeps its old date, and so does a rule edited since the check. An unlinked PDF can be renewed by hand when the official page links to an identical file at another address. A person decides the rest: re-read the official pages, confirm the rule still stands, then move `reviewedAt` in `lib/local-reviews.json`, re-pinning the digest and fingerprint if anything changed. The script never contacts a site on the blocked list, so those rules and reviews stored outside that file are always renewed by a person. The commit still needs an independent review before release. Nothing in the Worker advances `reviewedAt`.

### California verification

On November 23 Pacific time, the local cron and delayed merge loaded all seven existing sources and mapped CARB's November 24 decisions to 31 California counties. The Lake County page displayed the upcoming agricultural and prescribed burn day and left countywide status unconfirmed. CAL FIRE returned an Akamai 403 and its listing remains manual. PFIRS polls after Pacific midnight and again after the deadline for deferred morning decisions. [CARB PFIRS](https://ssl.arb.ca.gov/pfirs/cb3/cb3.php), [CARB decision rules](https://ww2.arb.ca.gov/our-work/programs/agricultural-prescribed-burning/about).

The fixture benchmark measured 1.20 ms p95 for CARB, 3.25 ms for merging and encoding the current inputs, and 10.27 ms for parsing, merging and encoding a synthetic snapshot for all 51 state and district areas. These are Bun wall timings without network or production Worker overhead. The nationwide projection needs profiling before rollout.

## State order after California

1. Michigan — `aspnet.ts` and `arcgis.ts` for township permits and county summaries.
2. New Jersey — `arcgis.ts` for NJDEP division-level recreational and agricultural flags.
3. Wisconsin — `feeds.ts` for DNR JSON and CSV with permit scope.
4. Minnesota — `feeds.ts` and `html.ts` for CGI codes, dates, and legend.
5. Ohio — `calendar.ts` for the unincorporated-area daytime rule.
6. Georgia — `html.ts` and `dates.ts` for Gwinnett, then `calendar.ts` for the EPD counties.
7. Arizona — `civicplus.ts` and `html.ts` for Pima, then `arcgis.ts` for interagency orders.
8. Washington — `civicplus.ts` and `html.ts` for Puget Sound and King County, then `arcgis.ts` for DNR.
9. Colorado — `wordpress.ts` and `html.ts` for Douglas County and Boulder notices.
10. Oregon — `arcgis.ts` for ODF's public regulated-use view, `aspnet.ts` for LRAPA's Lane County grids and `html.ts` for the Willamette Valley bulletin.
11. Kentucky — `sharepoint.ts` for the positive-only current list.
12. Pennsylvania — `html.ts` and `pdf.ts` for DCNR's linked map and freshness check.
13. Idaho — `feeds.ts` and `arcgis.ts` for DEQ GeoJSON and land stages.
14. Alaska — `arcgis.ts` for DNR permit zones.
15. Utah — `arcgis.ts` for dated FFSL order polygons.
16. Montana — `html.ts` for Gallatin's district table, then `arcgis.ts` for DNRC.
17. Wyoming — `arcgis.ts` for county and state-land layers.
18. North Dakota — `arcgis.ts` and `feeds.ts` for effective declarations and rule inputs.
19. Nevada — `html.ts` for Truckee Meadows pile burning, then `arcgis.ts` for land-manager stages.
20. Arkansas — `wordpress.ts`, `html.ts` and `pdf.ts` for Faulkner orders and lifts.
21. South Carolina — `wordpress.ts` and `pdf.ts` for SCFC event notices.
22. North Carolina — `html.ts` and `dates.ts` for dated NCFS issue and lift notices.
23. Missouri — `pdf.ts` for SEMA change detection and a separate XLSX parser for DFS.
24. Tennessee — `html.ts` and `dates.ts` for county notices while verifying a current statewide feed.
25. New York — `calendar.ts` for DEC's brush-burning rule, `html.ts` for temporary orders.
26. Virginia — `calendar.ts` for the 4 p.m. rule, `wordpress.ts` for DOF notices.
27. West Virginia — `calendar.ts` for spring and fall, `wordpress.ts` for notices.
28. Maryland — `calendar.ts` and `sharepoint.ts` for forestry limits and local orders.
29. Vermont — `html.ts` for FPR's state-issued restrictions.
30. New Mexico — `civicplus.ts` and `html.ts` for Angel Fire, then `arcgis.ts` for verified orders.
31. Delaware — `calendar.ts` and `wordpress.ts` for the DNREC season and notices.
32. Massachusetts — `calendar.ts` and `html.ts` for the state season and town list.
33. Maine — `feeds.ts` and `html.ts` for class days paired with verified town triggers.
34. Connecticut — `html.ts` and `civicplus.ts` for permits and town notices.
35. Illinois — `civicplus.ts` and `html.ts` for county and district rules.
36. Kansas — `calendar.ts` and `html.ts` for the Sedgwick April rule and district guidance.
37. Alabama — `aspnet.ts`, `html.ts` and `calendar.ts` for Forestry orders and Jefferson County.
38. New Hampshire — `civicplus.ts` and `html.ts` for town permits and orders.
39. Nebraska — `html.ts` and `pdf.ts` for Governor orders and local permit rules.
40. Rhode Island — `html.ts` and `civicplus.ts` for DEM notices and town rules.
41. South Dakota — `html.ts` and `dates.ts` for county commission notices.
42. Hawaiʻi — `wordpress.ts`, `html.ts` and `pdf.ts` for county notices and DOH rules.
43. District of Columbia — `html.ts` and `pdf.ts` for activity and permit rules.
