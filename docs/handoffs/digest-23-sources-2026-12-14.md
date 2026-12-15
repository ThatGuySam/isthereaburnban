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

### Group E (CT/NH/TN)

- **ct-deep-fire-danger.** Two causes. The December 14 report added "until it rains" after "All counties MODERATE", and the parser now accepts that outlook phrase. A temporary Worker also showed that DEEP's gateway sends Cloudflare egress HTTP 200 "Page Not Found" instead of the report. Production has never had a successful check (`lastSuccessfulAt: null`). That reply now fails as `blocked`, not `parse`. No other official machine-readable copy exists (the portal page only iframes the same report). Connecticut stays unknown from Workers until DEEP serves it. This needs Sam to contact DEEP or accept the gap.
- **nh-open-burning-permits.** `gc.nh.gov` returns 520 to Workers. The source now uses `statutoryFailover`: the statute, then the live DFL online fire permit system (`nh.burnsafeamerica.com`, FAQ verified verbatim), then the pinned reviewed statute.
- **tn-seasonal-burn-permits.** `tn.gov` returns 403 or 525 to Workers. A new alternate reads TDF's permit system config (`tn.firesponse.com`, `voluntaryPeriod` May 16 to Oct 14). The UT statute copy and the pinned rule remain the backups.
- Shared engine: `LivePath.alternates` in `statutory-fallback.ts`.
