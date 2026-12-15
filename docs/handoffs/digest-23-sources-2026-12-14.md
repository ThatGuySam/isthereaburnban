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

### Group H (NY/UT/WI)

- **ny-chenango-permits: fixed.** The blocked county PDF was the repealed Local Law 1 of 2023. The primary now reads the NYS Department of State filed copy of Local Law 1 of 2026 (CloudFront, no challenge), with a byte digest. The permit rule, exclusions and county service area are unchanged. Dated review re-pinned to Dec 14.
- **ut-fayette-residential-burning-season: still on the dated review.** No unblocked official copy exists. The town PDF digest matched from tiki on Dec 14, so the review date moved to Dec 14 (expires 2027-06-12). The restricted season starts June 1, so the backup covers only June 1–11 of 2027 unless the town site unblocks Worker egress or someone re-reviews it.
- **wi-racine-city-burning-rule: no source change.** Legistar rejects User-Agents that contain a URL; Municode is challenged. The verified city fire FAQ backup is serving. Sam may ask the city to allow the project User-Agent, or decide whether a different self-identifying User-Agent is acceptable for Legistar.
