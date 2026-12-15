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

### C Removed pages (2026-12-15)

- `ca-siskiyou-local-permits`: the county moved the APCD page to [/914/Burn-Day-Information](https://www.siskiyoucounty.gov/914/Burn-Day-Information) on CivicPlus. The same "Before you burn…" paragraph (year-round permit cities) is there and the existing digest matches live, so only the URL and fixture changed. Seasonal CAL FIRE notices are in sibling paragraphs and stay outside the pin. The Lake Shastina and Tulelake prohibition is in the next paragraph and, as before, is described in the note but not pinned.
- `mi-ssesa-open-burning`: the alliance's redesign removed `/burning-regulations/`. The rule now lives under "Burn Permits" on [/services/](https://perryareafirerescue.com/services/), with the same publisher and the same member municipalities. It now pins "Recreational fire (no permit needed): … Open burning (permit required): …" (`spaceBlocks`) with a new digest, a refreshed fixture, and a scope note naming Perry Township and the parts of Antrim and Bennington.
- Both live `run-source` reads return a scoped `restricted` row. Neither source was retired.

### F NM/FL (nm-bernalillo-open-burning, nm-nmed-open-burning, fl-miami-dade-residential-burning)

Root cause: the primaries are bot-blocked (SRCA returns 403 everywhere, including tiki; Miami-Dade's Cloudflare challenge hits Worker egress only). All three reviewed backups were serving (LII sections, NMED PDF, pinned county review), but the digest counted any `head.error` older than 7 days as failing. No better official unblocked source exists (details in `docs/fetchers-log.md`, Dec 14 entry). Fix: the monitor digest now splits sources whose last poll served a `reviewed` route inside the review window into `digest.onBackup` ("primaries failing for more than 7 days while a reviewed backup serves", with review expiry). Coverage still shows the primary failure. Review windows expire 2027-05-23; renew the reviews before then.

### Group A Alaska

- **ak-dnr-permit-zones (stale-report).** Seasonal. DNR's map still uses the same FeatureServer layer, last edited September 15 after the April 1–August 31 permit season, with no closure or suspension codes. Between seasons the adapter now returns no rows (positive-only, never a clearance) when the layer was edited since the latest season start and shows no restriction. A dormant restriction code, an abandoned or undated layer, or any stale layer in season still fails. The 48-hour limit is unchanged. New shared helper `offSeasonSince` in `lib/calendar.ts`. Live read: `{"ok":true,"rows":[]}`.
- **ak-haines-fire-service-permit (blocked).** No code change. borough.codes challenges non-browser TLS clients (Bun and Workers) regardless of user agent. The borough's new Munibit website dropped the old permit page and ordinance PDFs (404), and no other official copy of HBC 15.08.080 exists. A December 14 copy still matched the reviewed digest. The dated review (due May 25, 2027) keeps the standing rule published with a warning and the primary failure visible, as designed. Needs Sam only if he wants the digest to stop listing reviewed-fallback sources; that is a shared policy choice.
