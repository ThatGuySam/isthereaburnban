# Partly read pages must say Unsure, January 1, 2027

Branch `claude/parser-gaps-2027-01-01`, built on `claude/city-rules-unsure-2027-01-01`. Nothing is merged or deployed.

## The four gaps

| Gap | Before | After |
| --- | --- | --- |
| San Bernardino County Fire: one division suspended, another division's notice changed | 1 row. Hesperia and San Bernardino could read Nope | 5 rows. Both read Unsure, and the suspension still shows |
| Nashville, Arkansas: ban post over 30 days old, or reworded as "remains in effect" | 0 rows, Nope | Unsure |
| A season that opens after checks stop | Nope for up to two days | The opening is published two days ahead |
| A linked source missing from the snapshot | Nope | Unsure. The same goes for an area source that covers the city |

## How it works

A row can now carry `withheld: true`. It means the publisher has a notice for this place and we can't confirm it. Beside a "no burn ban" report it makes the county and the city Unsure. It never replaces Yes or Limited, and it sends no alert. The helpers are in `src/worker/sources/lib/withheld.ts`. `docs/fetchers.md` says when to use each.

Two tests run across the parsers:

- `silent-clear.test.ts` replays every recorded page 3, 15, 46, 91 and 181 days later, and with ten changes of wording. A ban that disappears without a word fails it. Its two exception lists name the seven sources allowed to do so.
- `withheld-alerts.test.ts` runs the real queue, database and alert code. No alert goes out when a ban becomes unreadable and comes back, when a withheld notice appears, ages or goes, when a ban passes its age limit, or when the new version is first published.

## Answers that change on the recorded pages

1,108 recorded replays were run on both versions. Six differ.

| Source | Change today | Change later |
| --- | --- | --- |
| New Mexico State Parks | Santa Rosa Lake is withheld, because its notice lists Stage I and Stage II at once | |
| Crawford County, Illinois | None | Unsure from day 7 to day 120 if nobody lifts the order |
| Carroll Valley, Pennsylvania | None | Unsure after day 14, for a year |
| Nashville, Arkansas | None | Unsure after day 30, for a year |
| Gatlinburg, Tennessee | None | Unsure for 30 days after the hold's last known day |
| Olmsted County, Minnesota | None. The recorded order was lifted, and still reads as lifted | |

A newer recording of Tehama County, California, from December 31, also changes: its sentence about Red Bluff is gone, so Red Bluff is withheld. Red Bluff already read Unsure on that page, so its answer is the same.

On the day each page was recorded, the word shown to visitors is the same on both versions. Santa Rosa Lake would matter only beside a "no burn ban" report, and no New Mexico source makes one. No recorded page that reads normally turned Unsure.

## What the reviews found

A fresh reviewer read the whole change. These were fixed afterwards, each with a test:

- A county page could still read Nope between 2 and 14 days after a local ban's source stopped answering. This was so before this work. It now reads Unsure.
- A withheld notice in one district could hold back the alert for a new ban in another district of the same county. Alerts now look at the district.
- A New Mexico park's standing rule, listed beside its Stage II notice, hid the ban.
- Plain lifts in other words ("the burn ban is no longer in effect") kept a place Unsure for up to a year.
- The check for ban wording missed some bans that mention a lift, and took standing rules ("no burning after dark") for bans.
- Olmsted read a lift announced ahead as already in effect. A blank Wisconsin field was withheld. A Mohave order announced ahead wasn't published until it began.

A second fresh reviewer read those fixes and found that they went too far. These were fixed too, each with a test:

- The new check for lifts accepted "burn ban lifted for recreational fires only" and "state burn ban lifted". It now accepts only a text that is one plain lift and nothing more, about the reader's own place. Anything else leaves the place Unsure. Nashville's older pattern had the same fault.
- The check for standing rules skipped some real bans, such as "no open burning at any time until further notice".
- Michigan DNR and northern Oconto County, Wisconsin, could have sent a second alert after an unreadable day.
- Crawford County, New Mexico parks and Gatlinburg each dropped a notice in some wordings.

The fixes to this second list were checked with that reviewer's own scripts and the full tests, not by a third reviewer.

The first reviewer also noted that few sources can say "no burn ban" for a county today: six states, and single counties in Iowa, Arkansas, South Dakota and Texas. As far as the source list shows, Nashville and Hesperia have none beside them, so the Nope in the table above needs such a report to appear.

## Decisions taken

- A notice with no lift stays in doubt for a year. Exceptions: 60 days for Solon and Laketown, 120 for Crawford, 30 to 60 for Gatlinburg.
- Ban wording that a reader doesn't recognize makes the source fail, so the hourly repair job sees it.
- A withheld notice for part of a county also turns the county page from Nope to Unsure.
- "Not decided yet today" still gives no row. In California these places already read Unsure, because the daily agricultural report never counts as Nope.
- After 14 days without a good check a source leaves public reporting, as `docs/fetchers.md` says. A county agency's "no burn ban" then answers for the county again, even if the lost source last reported a ban. Pages of cities linked to the lost source stay Unsure. This cutoff was not changed.
- On county pages, a source that is absent from the snapshot is not handled. The merge always passes every registered source.

## Every parser

202 files: 39 fixed, 25 helped by the season change, 40 left alone, 98 safe. "Left alone" means a gap or an oddity exists and the reason for leaving it is given. Most are in states where no source reports "none", so the worst result there is "No confirmed rule", which reads Unsure. Verdicts come from reading the code, plus the replay test where a recording exists.

Two reviewed North Dakota orders, Rolette and Morton, ended on December 31, 2026. From January 1 their readers return nothing without opening the page. They need a person to read the 2027 orders.

| Parser | Verdict | Why |
| --- | --- | --- |
| `adapters/common` | Fixed | Positive-only state lists fail on a ban for an unknown county, or on rows that disagree. Used by Iowa. |
| `adapters/fl` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `adapters/ia` | Fixed | Through `adapters/common`. |
| `adapters/in` | Left alone | Skips the Pokagon tribal row on purpose. |
| `adapters/index` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `adapters/la` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `adapters/ms` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `adapters/ok` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `adapters/tx` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ak/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ak/local-status` | Left alone | A missing Goldstream line is skipped. |
| `ak/nixle-notices` | Left alone | Haines and Skagway notices stop after 24 hours. |
| `ak/permits` | Left alone | Outside the season the map is dormant. |
| `ak/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `al/air-rules` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `al/cahaba` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ar/county-alerts` | Fixed | Nashville. Unlifted or reworded notices are withheld. Garland and Hot Springs fail on any other ban wording. |
| `ar/county-status` | Fixed | Lonoke's own "unknown" is withheld. Miller, Van Buren, Little River and Salem fail on other ban wording. |
| `ar/faulkner` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ar/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `az/area-a` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `az/grand-canyon` | Left alone | An unrecognized rim heading is skipped. |
| `az/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `az/local-stages` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `az/maricopa-air-quality` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `az/mohave-orders` | Fixed | A partial lift announced ahead is withheld until it takes effect. |
| `az/navajo-nation` | Fixed | A newer fire order is withheld until it is reviewed. |
| `az/pima` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `az/saint-david` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ca/county-sources` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ca/daily` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ca/district-html` | Fixed | Tehama withholds Red Bluff when its sentence is missing. Butte withholds an unreadable opening. |
| `ca/district-json` | Left alone | A code outside winter gives no row. No clear report exists beside it. |
| `ca/district-maps` | Fixed | Fixed in the shared `lib/daily-status.ts`. Placer and Auburn. An opening that fails its checks is withheld beside the closures. |
| `ca/fire-district` | Fixed | San Bernardino County Fire. A changed notice now keeps the closures and withholds the other divisions. |
| `ca/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ca/pfirs` | Left alone | Skips unknown decisions on purpose. Its rows cover agricultural burning only and never make a place read "Nope". |
| `ca/portola` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `co/county-status` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `co/denver-air` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `co/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `co/local-status` | Left alone | Cheyenne, Huerfano and Clear Creek wording filters. |
| `ct/fire-danger` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ct/listserv` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ct/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `dc/open-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `dc/rock-creek` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `de/air-quality` | Left alone | Fails on a new category. |
| `de/open-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `fl/miami-dade-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ga/epd` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ga/gwinnett` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ga/hinesville` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ga/local-rules` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ga/permit-calendar` | Left alone | An empty calendar means no closure. |
| `hi/no-burn-periods` | Fixed | Now also fails on ban wording outside its panel. |
| `hi/open-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ia/county-status` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ia/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `id/bonneville-orders` | Left alone | Only reads this year's resolutions, so a ban from last year stops on January 1. |
| `id/county-status` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `id/idl-stages` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `id/kootenai-air` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `id/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `id/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `il/crawford` | Fixed | Withheld after 7 days, up to 120 days. |
| `il/guidance` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `in/residential-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ks/dickinson` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ks/open-burning` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ky/county-bans` | Left alone | Skips entries on purpose. |
| `ky/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ma/air-advisories` | Left alone | Low. Advisories are for a single day. |
| `ma/open-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `md/summer-air` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `md/woodland` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `me/open-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `me/town-permits` | Left alone | Each town's class is a number from the state feed. |
| `mi/chesterfield` | Left alone | A weather feed marked unavailable gives no row. |
| `mi/civicplus-notices` | Fixed | Battle Creek and Grand Ledge. Withheld after 14 days without a lift. |
| `mi/east-lansing-news` | Fixed | Fails on other ban headlines. |
| `mi/live-permits` | Fixed | St. Joseph's own "unknown" is withheld. |
| `mi/local-notices` | Fixed | Solon and Laketown. Withheld after 7 days, up to 60 days. |
| `mi/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mi/permits` | Fixed | A new map code is withheld. |
| `mi/scoped-burn-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mi/township-bulletins` | Fixed | Spencer and Vernon. Fails on other ban wording. |
| `mn/daily-map` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mn/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mn/olmsted` | Fixed | Withheld after 30 days without a lift, for a year. |
| `mn/restrictions` | Left alone | A new map code is skipped. |
| `mo/cape-girardeau` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mo/lake-ozark` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mo/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mo/mountain-view` | Fixed | Fails on other ban titles. |
| `mo/show-me-fire` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mo/yard-waste` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ms/clinton` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ms/madison` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mt/deq-fall` | Fixed | A code we can't read is withheld for the day. |
| `mt/deq-winter` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mt/dnrc` | Left alone | Same: 120-day limit and blank fields. |
| `mt/gallatin` | Fixed | An unrecognized district status is withheld. |
| `mt/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `mt/missoula` | Left alone | Publishes today's closure only, and its page names the reopening date. A stopped check leaves no row after one day, but no Montana source reports "none". |
| `mt/permit-portal` | Left alone | Lincoln and Sanders state rules outside the months we show. |
| `nc/air-hours` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `nc/brunswick` | Left alone | Low risk wording filter. |
| `nc/forest-orders` | Left alone | Reads 60 days of news. An order never lifted in that time drops out. Longer needs twice the page reads. |
| `nc/permits` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `nd/county-bulletins` | Fixed | Bowman fails on other ban wording. See also "Left alone". |
| `nd/declarations` | Left alone | Skips entries with unreadable dates. |
| `nd/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nd/restrictions` | Left alone | Until the morning danger rating is posted, limits that depend on it give no row. |
| `ne/lincoln-air` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ne/open-burning` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `nh/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nh/municipal-status` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nh/open-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nh/town-hall-road` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nj/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nj/restrictions` | Left alone | A region with an old edit date is skipped. |
| `nm/angel-fire` | Left alone | Low. |
| `nm/isleta` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nm/open-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nm/state-parks` | Fixed | Contradictory or unrecognized park notices are withheld. |
| `nv/central-lyon` | Fixed | "Call Local Agency" is withheld for the day. |
| `nv/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nv/tmfpd` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nv/usfs` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `nws/alerts` | Left alone | If the North Dakota declaration lookup fails, the weather alert is still shown without the order. |
| `nws/rules` | Left alone | A renamed declaration file is skipped. |
| `ny/dec-brush-burning` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ny/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ny/nyc-barbecuing` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `oh/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ok/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `or/county-status` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `or/deq-county-rules` | Left alone | Three prohibited-area features are not modeled, including Klamath. |
| `or/district-status` | Fixed | Depoe Bay "Call Local Agency" is withheld for the day. |
| `or/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `or/lrapa` | Fixed | Lane Regional outdoor. A contradictory opening is withheld. |
| `or/odf` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `or/southwest` | Left alone | Low. |
| `or/willamette` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `pa/air-basins` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `pa/carbon` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `pa/carroll-valley` | Fixed | Withheld after 14 days without a lift, for a year. |
| `pa/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `pa/municipal-codes` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `pa/pike-webcad` | Left alone | Low risk wording filter. |
| `pa/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ri/dem-rules` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `ri/town-rules` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `sc/air-quality` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `sc/beaufort` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `sc/debris` | Left alone | A "yes" left from an earlier day gives no row. |
| `sd/blm` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `sd/county-status` | Fixed | Sully withholds a missing or changed banner. |
| `sd/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `sd/pile-burning` | Fixed | An unrecognized county condition is withheld. |
| `tn/air-quality` | Left alone | A forecast not posted yet gives no row. |
| `tn/gatlinburg` | Fixed | "Through at least" a day, and other holds, are withheld for 30 to 60 days. |
| `tn/hamilton` | Left alone | The widget shows yesterday until staff post. That is normal, so it gives no row. |
| `tn/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `tn/permit-holds` | Left alone | Holds with other reasons are skipped. |
| `tn/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `tn/tullahoma` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `tn/zones` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `tx/county-issuers` | Fixed | Bexar. Any newer sign of a ban now stops the lift from reading as "none". |
| `tx/hays` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `tx/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `tx/outdoor-burning` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ut/air-status` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ut/county-bulletins` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ut/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `ut/orders` | Left alone | Skips unmapped areas on purpose. Each order is a coded row with its own dates. |
| `ut/permit-status` | Left alone | An undecided day gives no row. |
| `ut/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `va/brunswick` | Fixed | Fails when a ban is posted under another title. |
| `va/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `va/nottoway` | Fixed | Fails on other ban headlines. |
| `va/rapidan` | Fixed | Fails on other fire wording. |
| `va/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `va/shenandoah` | Fixed | Fails on other fire titles. |
| `vt/fpr` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `vt/franklin` | Fixed | Fails on other ban wording. |
| `vt/permits` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `wa/benton-daily` | Left alone | An undecided day gives no row. |
| `wa/county-status` | Fixed | Island County fails on other ban titles. See also "Left alone". |
| `wa/ecology-air` | Left alone | An area we haven't mapped is skipped. |
| `wa/king-fire-safety` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `wa/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `wa/puget-sound` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `wa/regional-status` | Left alone | Yakima. The season ends with its reviewed dates. |
| `wi/local-notices` | Fixed | Vernon (30 days) and Menomonee Falls (14 days), then withheld for a year. |
| `wi/local-rules` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `wi/local-status` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
| `wi/permits` | Fixed | An unrecognized county sentence is withheld. |
| `wv/seasonal` | Season fix | Season rows. Openings in the next two days are now published ahead. |
| `wy/county-orders` | Left alone | Blank stages and edits over 90 days old are skipped. Withholding them would leave many quiet counties Unsure. |
| `wy/state-lands` | Safe | Every place on the page gives a row, a dated end, or a failed read. |
