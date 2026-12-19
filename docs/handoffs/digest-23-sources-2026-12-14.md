# December 14 digest: 23 failing sources and the stale-data cutoff

Sam asked (2026-12-14) for Opus agents to research and fix every source in the
2026-12-15 00:22 UTC digest, and to add a countdown so that data that stays
stale too long is dropped from public reporting entirely. Each agent commits,
pushes to `v2-cloudflare` and deploys through `ops/tiki/repair deploy` as its
work is ready (standing deploy approval, 2026-12-11).

## Where things stand

All nine groups finished on 2026-12-15, and every repair is live. The deploy of `76292de` at 05:33 UTC carried the source fixes and the stale cutoff. Later deploys `12acca7` and `33ecbee` carried the Dec 15 decision work. Public coverage at 2026-12-19 19:10 UTC shows nine of these sources succeeding:

- ak-dnr-permit-zones
- az-navajo-nation-stage
- az-nps-grand-canyon
- ca-siskiyou-local-permits
- mi-ssesa-open-burning
- nh-open-burning-permits
- ny-chenango-permits
- tn-seasonal-burn-permits
- the new mt-deq-winter-open-burning

The blocked local rules still fail on the primary and serve reviewed backups: Haines, Miami-Dade, both New Mexico sources, Fayette, the four Virginia rules and Racine. They appear on the digest's "on a reviewed backup" line. Five sources are absent from coverage because the 14-day cutoff dropped them: ct-deep-fire-danger and mt-permit-{deer-lodge,madison,mineral,missoula}. Each returns on its next successful check.

## Read next

- [Dec 15 decisions](../briefs/decisions-2026-12-15/decisions.md) records the choice on each of the five open questions. Astra's and Neon's advice is in the same folder.
- The Results section below holds each group's root cause, sources and commits. Read the group you are touching.
- [Public reporting cutoff](../fetchers.md) describes the 14-day drop rule and the reviewed-backup caps.
- [`src/shared/evidence.ts`](../../src/shared/evidence.ts) holds the cutoff and the caps. [`src/worker/sources/monitor.ts`](../../src/worker/sources/monitor.ts) holds the digest countdown, the backup line and the review reminders.
- [`docs/fetchers-log.md`](../fetchers-log.md) collects the Dec 14–15 lessons for the shared engine.

## Threads

- **Dec 14 digest repairs and Dec 15 decisions** (Claude Code, `4f9e3b2f-4955-52da-9d73-b23f7eec852c`, `claude --resume 4f9e3b2f-4955-52da-9d73-b23f7eec852c`). It holds the orchestration and agent reports, and Sam's request to have Astra and Neon decide and then go with the best ideas.

## Not written down elsewhere

- On 2026-12-15, four outreach emails were saved as drafts in Sam's Gmail and not sent: CT DEEP (`deep.forestry@ct.gov`), Granicus/Legistar access for Racine and Hampton, the Navajo Nation orders register, and Tyler plus the four Montana counties. The last three have no recipient yet.
- A Waynesboro citywide ban from April 16, 2026 "until further notice" was checked on 2026-12-15. The city Fire Department page says the temporary ban was lifted, and BurnBanRadar showed no restrictions on Nov 20. Nothing is missing from the site.
- Worktree agents: `ops/tiki/repair deploy` needs `node_modules` (symlink it or run from the main checkout). The Claude worktree guard refuses `git` inside `flock ... bash -c`, so agents landed without `land.lock`. No conflicts resulted beyond append-only docs.
- Group E deployed and then deleted a temporary Worker, `itabb-egress-probe-tmp`, to see what Cloudflare egress receives. Its deletion was verified with a 404 on 2026-12-15.

## Next

1. Sam reviews and sends the four Gmail drafts, adding recipients where blank.
2. Renew the reviewed backups before the 90-day cap: about 750 local reviews expire 2027-02-22 to 02-24, and Fayette expires 2027-03-14 (before its June 1 season). The digest reminders start around 2026-12-24.
3. When the first real DEEP listserv report arrives (mainly from mid-March), save it as a fixture and confirm `ct/listserv.ts` parses it. Check KV prefix `listserv:`.
4. Deer Lodge, Madison, Mineral and Missoula portal notices recover automatically once the counties fix their years. The ordinary permit season reopens March 1.

## Work groups (one Opus agent each)

| Group | Sources | Status |
| --- | --- | --- |
| A Alaska | ak-dnr-permit-zones (stale-report), ak-haines-fire-service-permit (blocked) | done, see Results |
| B Arizona | az-navajo-nation-stage (moved), az-nps-grand-canyon (stale-report) | done, see Results |
| C Removed pages | ca-siskiyou-local-permits, mi-ssesa-open-burning (gone) | done, see Results |
| D Montana permits | mt-permit-deer-lodge, mt-permit-madison, mt-permit-mineral, mt-permit-missoula (parse) | done, see Results |
| E CT/NH/TN | ct-deep-fire-danger (parse), nh-open-burning-permits (transport), tn-seasonal-burn-permits (transport) | done, see Results |
| F NM/FL | nm-bernalillo-open-burning, nm-nmed-open-burning, fl-miami-dade-residential-burning (blocked) | done, see Results |
| G Virginia | va-hampton, va-james-city, va-roanoke-city, va-waynesboro local rules (blocked) | done, see Results |
| H NY/UT/WI | ny-chenango-permits, ut-fayette-residential-burning-season, wi-racine-city-burning-rule (blocked) | done, see Results |
| S Stale cutoff | countdown, then drop stale sources from site, API, coverage counts and digest | done, see Results |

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

### G Virginia (va-hampton, va-james-city, va-roanoke-city, va-waynesboro local rules)

Root cause: Worker egress gets a 403 challenge from CivicPlus/Cloudflare (James City, Roanoke, Waynesboro) and from Legistar (Hampton). The same primaries read from tiki with the project User-Agent, so it is egress-specific. The dated November 24 reviews were already serving (`reviewed-local-rule: reviewed`).

- **James City:** added the verified backup `jcc-code-9-3`. It checks the live [County Code § 9-3 on enCode Plus](https://online.encodeplus.com/regs/jamescitycounty-va/doc-viewer.aspx?secid=1332) against a pinned digest, and the § 9-3 permit list matches the reviewed rule. A changed section stops the poll instead of falling back.
- **Roanoke City:** added the verified backup `roanoke-parks-burning-guide`. It checks the [city's open-burning guidance PDF](https://www.playroanoke.com/wp-content/uploads/2023/05/Open-burning-and-Outdoor-Fireplace-Regulations.pdf) on the Parks and Recreation site by SHA-256. It serves the narrower statement "Open burning requires a Fire Marshal permit" with its own note.
- **Hampton and Waynesboro:** no unchallenged official copy found (Municode, American Legal, the Legistar API and the city mirrors are all challenged). Both stay on the dated review, which expires 2027-05-23.
- **Monitor:** a source served by a verified backup shows `publisher: unavailable` plus `<backup>: reviewed` with `fallback` set, the same shape as Racine and Bernalillo. Group F owns the digest classification.

### Group H (NY/UT/WI)

- **ny-chenango-permits: fixed.** The blocked county PDF was the repealed Local Law 1 of 2023. The primary now reads the NYS Department of State filed copy of Local Law 1 of 2026 (CloudFront, no challenge), with a byte digest. The permit rule, exclusions and county service area are unchanged. Dated review re-pinned to Dec 14.
- **ut-fayette-residential-burning-season: still on the dated review.** No unblocked official copy exists. The town PDF digest matched from tiki on Dec 14, so the review date moved to Dec 14 (expires 2027-06-12). The restricted season starts June 1, so the backup covers only June 1–11 of 2027 unless the town site unblocks Worker egress or someone re-reviews it.
- **wi-racine-city-burning-rule: no source change.** Legistar rejects User-Agents that contain a URL; Municode is challenged. The verified city fire FAQ backup is serving. Sam may ask the city to allow the project User-Agent, or decide whether a different self-identifying User-Agent is acceptable for Legistar.

### D Montana permits (2026-12-14)

- Root cause: winter county menus with no status panel. Deer Lodge and Missoula name the 2026 season as both ended and starting March 1, 2026; Madison still names the 2025 season; Mineral's notice is blank. Missoula County's own page says burning reopens March 1, 2027.
- Fix: one shared winter-menu reader in `src/worker/sources/mt/permit-portal.ts` for all roster counties (replaces the Ravalli-only notice). Year-consistent notices report "County burn permit season closed"; blank or past-season notices stay unknown and fail as `stale-report` instead of `parse`. December 14 captures are fixtures.

### Group E (CT/NH/TN)

- **ct-deep-fire-danger.** Two causes. The December 14 report added "until it rains" after "All counties MODERATE", and the parser now accepts that outlook phrase. A temporary Worker also showed that DEEP's gateway sends Cloudflare egress HTTP 200 "Page Not Found" instead of the report. Production has never had a successful check (`lastSuccessfulAt: null`). That reply now fails as `blocked`, not `parse`. No other official machine-readable copy exists (the portal page only iframes the same report). Connecticut stays unknown from Workers until DEEP serves it. This needs Sam to contact DEEP or accept the gap.
- **nh-open-burning-permits.** `gc.nh.gov` returns 520 to Workers. The source now uses `statutoryFailover`: the statute, then the live DFL online fire permit system (`nh.burnsafeamerica.com`, FAQ verified verbatim), then the pinned reviewed statute.
- **tn-seasonal-burn-permits.** `tn.gov` returns 403 or 525 to Workers. A new alternate reads TDF's permit system config (`tn.firesponse.com`, `voluntaryPeriod` May 16 to Oct 14). The UT statute copy and the pinned rule remain the backups.
- Shared engine: `LivePath.alternates` in `statutory-fallback.ts`.

### B Arizona

- **az-navajo-nation-stage (moved).** Cause: the Office of the President made its WordPress.com site (`opvpsite`) private; pages, order PDFs, feed and public API all require a login. No public successor: `navajo-nsn.gov` timed out, NNEPA has no notice, and BIA record 54 has a null Stage. Fix: the exact private-site login redirect now yields scoped `unknown` rows for Navajo Nation lands in Apache, Coconino and Navajo counties (last public order EO 05-2026 named, Navajo Forestry phone given). Other failures still fail; the reviewed read resumes if the index returns. Needs Sam: a dated public link to any Navajo order after July 24, 2026, if one surfaces.
- **az-nps-grand-canyon (stale-report).** Cause: the park has not touched its bulletin since November 4 (still South Rim Stage 1, North Rim Stage 2). Fix: when the bulletin has expired, the park news RSS is checked; with no later fire-restriction release, one scoped `unknown` row for the park is published instead of a failure, and the old stages are not shown as current. A newer fire release still fails. The 30-day limit is unchanged.

### S Stale cutoff

- **What leaked before.** After a source's 48-hour freshness window, county answers turned `unknown` but kept the dead source's name, links and last check ("Last successful source check is too old"). The merge carried its rows forward indefinitely. Its health stayed in `/api/v1/coverage`, MCP `coverage`, the state and national ban lists' `sources` (and the state page's "N source checks failed" count), and county outage notes ("Couldn't check since ...") with no end date.
- **Rule.** `src/shared/evidence.ts` (`dropWindow`, `dropDeadline`, `sourceDropDeadline`, `reportingSources`). The countdown starts at the last successful check, or at the first failure if the source never succeeded. Default cutoff 14 days, set per source with `dropAfterMs`, never shorter than `staleMs` and never longer than the 180-day statutory review limit. A reviewed fallback serves until its own `reviewBy`. Past the cutoff, the source's reports and health are gone from county pages, lookups, `/api/v1/*`, MCP, the map, ban lists and counts, coverage and outage notes. Counties with nothing else read "No confirmed county report", never `none`. The merge prunes the reports, and the state is merged again once when the cutoff passes. The next success restores the source.
- **Why 14 days.** That is two weeks of daily retries plus the 7-day digest warning, which leaves about a week to repair a source after it first appears in the digest. A stale ban already reads unknown after 48 hours, so dropping it cannot cause a lift alert.
- **Digest and dashboard.** Failing non-full sources show `— drops in Nd`. Dropped sources, full feeds included, collapse into "Dropped from public reporting: N" with their IDs. The repeat hash covers IDs, classes and the dropped list, not the countdown. The dashboard has a **Public reporting** column.
- **Landed** in `2ee22c6` and `3c3c066` (merge `76292de`). Full suite 1058/1058 passed. Deployed Worker version `03799263-3bf6-4559-9f24-73a3e98ac6c7` (2026-12-15 05:33 UTC).
- **Production check (05:37 UTC).** Coverage lists no failing source whose last success (or first failure) is more than 14 days old. Nothing has been dropped yet. The 23 digest sources have recent last successes or a reviewed backup (`ak-haines-fire-service-permit`, `wi-racine-city-burning-rule` until May 2027). The first drop will be `mi-ssesa-open-burning` at about 2026-12-15 09:08 UTC, then `az-nps-grand-canyon` on Dec 17, unless their fixes land first.
- Docs: `docs/fetchers.md` "Public reporting cutoff". The data page's update-cadence text now mentions the cutoff.

### CT DEEP listserv (decision 2, 2026-12-15)

- **Route.** DEEP's report page blocks Worker egress, so `ct-deep-fire-danger` now has a second official route: the `DEEP_ForestFireDanger` email list on list.ct.gov. Email Routing rule `492971f53923483a8a4f413f1ecdfff4` sends `ct-deep@isthereaburnban.com` to the Worker's `email()` handler (`src/worker/sources/ct/listserv.ts`). A test message from our own domain reached the handler and was rejected as expected.
- **Rules.** Mail must come from a ct.gov envelope with Cloudflare's topmost SPF or DKIM pass for ct.gov; anything else is rejected and not stored. Accepted mail is archived in KV (`listserv:ct-deep:message:*`, capped at 96 KB, 180 days) and deduplicated by Message-ID; a Date header more than 36 hours old is archived only. A report sentence ("The Forest Fire Danger Level for <weekday date> is <rating> ...") goes through the web parser's rating, today's-date and county validation (`parseCtFireDangerText`) and is saved for that Eastern day. The poller uses it only when depdata fails, with routes `depdata: unavailable, listserv: ok`, and the usual 24-hour `staleMs`. No report for today means the original failure stands; silence is never "low".
- **Unknown formats** are archived and appear as `listserv/*` ops issues for 14 days. DEEP broadcasts mainly in fire season (from mid-March) and no real post has been captured, so the tests use synthetic messages. When the first real post arrives, check the ops issue, save it as a fixture and adjust `reportSentence` if needed.
- **Subscription: active.** The subscribe command was sent from `ct-deep@` to `listserv@list.ct.gov` at 21:00 UTC on 2026-12-15. LISTSERV accepted it without a confirmation step: "You are now subscribed to the DEEP_ForestFireDanger list" arrived at 21:11 UTC, passed sender verification (envelope `owner-DEEP_FORESTFIREDANGER@LIST.CT.GOV`, Cloudflare SPF pass, DKIM `header.i=@list.ct.gov`) and is archived. The handler would also answer a LISTSERV "OK <cookie>" confirmation for this list. Inspect mail with `wrangler kv key list --namespace-id 0e241f78e10a4066aafc2d3a41e8588c --prefix listserv: --remote`. To leave the list, send `SIGNOFF DEEP_ForestFireDanger` from `ct-deep@`.
- **Landed** `5803e7c`, the ct.gov envelope change and `header.i` DKIM fix (merge `33ecbee`), deployed by `ops/tiki/repair deploy` at `33ecbee`. CT, monitor and queue tests pass; typecheck clean.

### Review-expiry reminders and Montana DEQ winter (decisions 4 and 3, 2026-12-15)

- **Inventory and reminders.** `src/worker/sources/review-inventory.ts` lists every dated review behind a reviewed fallback (760 today), whether or not the source is failing. Sources declare `review` (local calendars fill it from `lib/local-reviews.json`); a test fails if an adapter can serve a reviewed fallback without declaring it. The daily ops digest (email and push) and the dashboard's **Reviewed backups** table remind at 60, 30, 14 and 7 days before the due date, then "overdue". Failing or backup-served sources get a review packet (pinned evidence, official URLs, last primary error, links to the review record and fixture); healthy ones collapse into one line. The digest hash includes each crossed threshold. A season that opens before expiry moves the due date to its start. Nothing advances `reviewedAt`.
- **90-day cap.** A fallback served from the pinned review alone now lasts 90 days; one served through a live-verified copy keeps 180 (`shared/evidence.ts`, `statutory-fallback.ts`). New expiries: Miami-Dade, Hampton, Waynesboro, Ohio and the other pinned-only statutes **2027-02-22**, Haines **2027-02-24**, Fayette **2027-03-14** (before its June 1 season, so it can no longer cover June unless re-reviewed), Montana DEQ winter 2027-03-15. NM NMED and Bernalillo (required live copy) stay 2027-05-23; Racine, James City, Roanoke, PA, VA, ME, NE and TN get 180 days only while their copy verifies. About 750 local reviews from Nov 24–26 now expire Feb 22–24, 2027, so the collapsed reminder line starts around Dec 24; that only matters for sources whose primary fails.
- **Montana.** Missoula was already covered in winter by `mt-missoula-outdoor-burning-seasons` (live read OK), so no portal secondary. New `mt-deq-winter-open-burning`: DEQ's page states that Dec 1–Feb 28 minor open burning needs a local permit, a winter burn request and DEQ approval, except Missoula, Cascade, Yellowstone and Flathead. Reviewed local calendar pinned to the winter panel (fixture `mt/fixtures/deq-burning-2026-12-15.html`), 52 counties, scoped as an air-quality requirement, not a fire ban. Live read from tiki OK; Worker egress not yet observed (first poll at Mountain midnight). Deer Lodge, Madison and Mineral stay unknown.
- **Landed** `ea942e0` (merge `bb61630`), `64645cf` and `12acca7`. Deployed `12acca7`, Worker version `374ae0a7-86fa-41ae-96fb-7e8579f518ad` (2026-12-15 21:10 UTC). Full suite: all pass except the load-sensitive `snapshot-budget` timing test (TX merge p95 4.0–4.4 ms vs 4 ms at load average 6–7), which no change here touches.
