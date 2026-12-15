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

### G Virginia (va-hampton, va-james-city, va-roanoke-city, va-waynesboro local rules)

Root cause: Worker egress gets a 403 challenge from CivicPlus/Cloudflare (James City, Roanoke, Waynesboro) and from Legistar (Hampton). The same primaries read from tiki with the project User-Agent, so it is egress-specific. The dated November 24 reviews were already serving (`reviewed-local-rule: reviewed`).

- **James City:** added the verified backup `jcc-code-9-3`. It checks the live [County Code § 9-3 on enCode Plus](https://online.encodeplus.com/regs/jamescitycounty-va/doc-viewer.aspx?secid=1332) against a pinned digest, and the § 9-3 permit list matches the reviewed rule. A changed section stops the poll instead of falling back.
- **Roanoke City:** added the verified backup `roanoke-parks-burning-guide`. It checks the [city's open-burning guidance PDF](https://www.playroanoke.com/wp-content/uploads/2023/05/Open-burning-and-Outdoor-Fireplace-Regulations.pdf) on the Parks and Recreation site by SHA-256. It serves the narrower statement "Open burning requires a Fire Marshal permit" with its own note.
- **Hampton and Waynesboro:** no unchallenged official copy found (Municode, American Legal, the Legistar API and the city mirrors are all challenged). Both stay on the dated review, which expires 2027-05-23.
- **Monitor:** a source served by a verified backup shows `publisher: unavailable` plus `<backup>: reviewed` with `fallback` set, the same shape as Racine and Bernalillo. Group F owns the digest classification.
