# Automated source failure triage

Production snapshot at 2026-12-10 02:09 UTC. I checked 95 sources across 89 configured URLs using the project User-Agent, at least two seconds between requests per host, and offline adapter replay. Hinesville shared a capture, and Montana shared a portal with six county selections. I used `stale-publisher-data` for expired content and `tls-error` for a certificate failure. `gone` identifies 404s without a verified equivalent replacement.

| Class | Sources |
| --- | ---: |
| `blocked` | 11 |
| `code-bug` | 10 |
| `content-review` | 12 |
| `gone` | 2 |
| `layout-drift` | 12 |
| `seasonal-or-empty` | 9 |
| `slow-host` | 1 |
| `stale-headers` | 5 |
| `stale-publisher-data` | 6 |
| `tls-error` | 1 |
| `transient` | 26 |
| **Total** | **95** |

## Alerts

- **TX, December 10 00:22 UTC.** The monitor found no last-good check at or after December 9 23:07 UTC, the older of the two due slots. At audit time, the Texas A&M Forest Service ArcGIS metadata and feature requests timed out on connection. The agency TXT download worked and replay gave all 254 counties and 80 bans, stamped December 9 18:01 UTC. That edition would have been within the 36-hour fallback window at the alert if served then. The primary outage is reproducible now. The alert could reflect an accompanying fallback failure or a delayed poll, since the queue defers reads during an active publication. Recovery was reported by 02:07 UTC. [ArcGIS service](https://gis.tfs.tamu.edu/arcgis/rest/services/EOC/BurnBan/FeatureServer/0) · [Agency TXT](https://tfsfrp.tamu.edu/WILDFIRES/BURNBAN.txt)
- **IN, December 1 13:22, 15:22 and 16:22 UTC.** The strongest explanation for 91/92 is a state export missing one required county. The adapter rejects a partial edition, and `state.ts` records the mapped count from its missing-county error while retaining the previous revision. The monitor can also derive 91 from the published roster, so the alert alone cannot prove which count was short. At 16:22 the last-good check was older than 15:07 UTC, the older due slot. The live export included 92 counties plus Pokagon Band. Replay mapped all 92, and removing a county in the offline test recreated the exact partial-edition error shape. The historical county is unknown. [Indiana DHS burn-ban map](https://www.in.gov/dhs/burn-ban-map/)
- **SD Yankton, November 29 20:22 UTC and November 30 06:22 UTC.** The first alert means no successful check at or after 16:07 UTC on November 29, the older of the two due slots. Its fetch, validation or queue cause is unknown. The fixture’s dated November 23 decision expires seven days later, November 30 at 06:00 UTC (midnight Central). The merge drops expired rows, which explains the 0/1 timing if that was the retained edition. Today the live header omits the date while separate prose still cites November 23. Replay returned one `unknown` row. That leaves the earlier missed checks unexplained. [Yankton County EMA](https://yanktonoem.com/)

Alert interpretation follows [slot calculation](../../src/worker/sources/schedule.ts#L32), [monitor thresholds](../../src/worker/sources/monitor.ts#L65), [source head updates](../../src/worker/sources/state.ts#L151), [queue processing](../../src/worker/sources/queue.ts), and [row expiry](../../src/worker/sources/merge.ts#L70).

## General rules supported by this sample

Counts estimate how many distinct sources each rule could have recovered or kept from failing, based on current evidence. Empty and pending markers require initial review and configuration and confer no burn permission.

| Worker rule | Sources |
| --- | ---: |
| Set a full adapter’s expected roster from the same explicit county configuration that builds its rows. | 4 |
| Use manual redirect handling and reject 3xx when the adapter requires redirects to fail. | 4 |
| Retry a timeout or 5xx once at the next eligible slot before escalating, with the same validation. | 17 |
| Recheck a stale timestamp once and accept only a newly published edition that passes the same freshness guard. | 1 |
| Revalidate a stale or undated mutable response once without conditional validators and reapply the same freshness guard. | 3 |
| Revalidate the current index and require the linked signed document’s pinned identity or decoded digest. | 2 |
| Recognize an exact, reviewed issuer empty-state or permit-season closure marker on a positive-only source. | 4 |
| Defer on an exact, reviewed publisher pending marker until its normal publication slot and keep status unknown. | 1 |
| **Total with a proposed automatic rule** | **36** |

## Sources requiring follow-up

A separate change in the checkout addresses the four Iowa roster failures, four redirect failures, and San Bernardino’s size cap. All nine captured responses passed replay with those changes. The counts above describe the production snapshot.

- **Rule or scope review** — `tx-bexar-county-issuer`, `ca-feather-river-burn-day`, `wi-adams-recycling-rule`, `co-grand-slash`, `ak-denali-park-winter-fires`, `ar-faulkner-county-orders`, `ar-little-river-county-burn-status`, `ar-union-county-burn-status`, `ar-paragould-rule`, `nd-bowman-county-notices`, `mo-ozark-district-local-rule`, `hi-cab-no-burn-periods`.
- **Parser or bounded fetch change** — `ca-portola-wood-curtailment`, `ca-monterey-bay-backyard-permits`, `mi-battle-creek-burning`, `nj-union-county-parks`, `ga-hinesville-permit-status`, `ga-hinesville-local-rule`, `wa-benton-daily-burn-decision`, `or-multnomah-wood-smoke`, `or-umatilla-burn-day`, `id-coeur-dalene-fire-status`, `nv-tmfpd-pile-burning`, `tn-hamilton-apcb-daily`, `nh-portsmouth-streets-rule`.
- **Publisher access, replacement or current evidence** — `fl-miami-dade-residential-burning`, `ca-colusa-burn-day`, `ca-siskiyou-local-permits`, `mi-ssesa-open-burning`, `wi-racine-city-burning-rule`, `mn-dnr-burning-restrictions`, `az-nps-grand-canyon`, `az-navajo-nation-stage`, `co-cdphe-denver-air`, `ak-dnr-permit-zones`, `ak-hoonah-outdoor-waste`, `ar-faulkner-county-conway-daily-permits`, `ar-lonoke-county-burn-status`, `mt-permit-ravalli`, `mt-permit-madison`, `mt-permit-deer-lodge`, `mt-permit-mineral`, `tn-seasonal-burn-permits`, `ny-chenango-permits`, `va-james-city-local-rule`, `va-roanoke-city-local-rule`, `va-waynesboro-local-rule`, `va-hampton-local-rule`, `nm-nmed-open-burning`, `nm-bernalillo-open-burning`.
- **Monitor normal polling** — `mi-lawton-open-burning`, `mi-irving-daily-permits`, `mn-rice-northfield-local-rule`, `ak-haines-fire-service-permit`, `ut-washington-municipal-permits`, `ut-morgan-highlands-open-burning`, `ut-fayette-residential-burning-season`, `ct-deep-fire-danger`. The current replay passes. Recurrent 403s warrant an accessible official endpoint or manual coverage.

Production D1, historical response bodies and queue outcomes were unavailable. Live bodies from blocked endpoints, the timed-out Hoonah page, the Conway permit host and the original 404 URLs were unreadable. The Bernalillo probe stopped after a block on the shared register host. The NJ and Denali fixtures only preserve headers, leaving a byte comparison unavailable.

The checkout passed all 885 tests, the TypeScript check, and the source benchmark.
