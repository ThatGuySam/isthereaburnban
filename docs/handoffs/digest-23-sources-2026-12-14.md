# December 14 digest: 23 failing sources and the stale-data cutoff

Sam asked (2026-12-14) for Opus agents to research and fix every source in the
2026-12-15 00:22 UTC digest, and to add a countdown so that data that stays
stale too long is dropped from public reporting entirely. Each agent commits,
pushes to `v2-cloudflare` and deploys through `ops/tiki/repair deploy` as its
work is ready (standing deploy approval, 2026-12-11).

## Work groups (one Opus agent each)

| Group | Sources | Status |
| --- | --- | --- |
| A Alaska | ak-dnr-permit-zones (stale-report), ak-haines-fire-service-permit (blocked) | started |
| B Arizona | az-navajo-nation-stage (moved), az-nps-grand-canyon (stale-report) | started |
| C Removed pages | ca-siskiyou-local-permits, mi-ssesa-open-burning (gone) | started |
| D Montana permits | mt-permit-deer-lodge, mt-permit-madison, mt-permit-mineral, mt-permit-missoula (parse) | started |
| E CT/NH/TN | ct-deep-fire-danger (parse), nh-open-burning-permits (transport), tn-seasonal-burn-permits (transport) | started |
| F NM/FL | nm-bernalillo-open-burning, nm-nmed-open-burning, fl-miami-dade-residential-burning (blocked) | started |
| G Virginia | va-hampton, va-james-city, va-roanoke-city, va-waynesboro local rules (blocked) | started |
| H NY/UT/WI | ny-chenango-permits, ut-fayette-residential-burning-season, wi-racine-city-burning-rule (blocked) | started |
| S Stale cutoff | countdown, then drop stale sources from site, API, coverage counts and digest | started |

Landing protocol: merge `origin/v2-cloudflare` under `flock ~/.cache/itabb-jobs/land.lock`,
run targeted tests, push, then `flock ~/.cache/itabb-jobs/deploy.lock ops/tiki/repair deploy`.
Each agent appends its result below.

## Results

### B Arizona

- **az-navajo-nation-stage (moved).** Cause: the Office of the President made its WordPress.com site (`opvpsite`) private; pages, order PDFs, feed and public API all require a login. No public successor: `navajo-nsn.gov` timed out, NNEPA has no notice, and BIA record 54 has a null Stage. Fix: the exact private-site login redirect now yields scoped `unknown` rows for Navajo Nation lands in Apache, Coconino and Navajo counties (last public order EO 05-2026 named, Navajo Forestry phone given). Other failures still fail; the reviewed read resumes if the index returns. Needs Sam: a dated public link to any Navajo order after July 24, 2026, if one surfaces.
- **az-nps-grand-canyon (stale-report).** Cause: the park has not touched its bulletin since November 4 (still South Rim Stage 1, North Rim Stage 2). Fix: when the bulletin has expired, the park news RSS is checked; with no later fire-restriction release, one scoped `unknown` row for the park is published instead of a failure, and the old stages are not shown as current. A newer fire release still fails. The 30-day limit is unchanged.
