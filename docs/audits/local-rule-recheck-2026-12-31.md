# Local rule recheck, December 31, 2026

All 764 dated local rules were checked against their official pages with `scripts/renew-reviews.ts`. The [results](local-rule-recheck-2026-12-31.json) are the script's own output. 710 reviews were renewed to December 31. The other 54 keep their earlier dates. A match proves the document is the one we reviewed. It is no new reading of our summary.

The results describe the rules as they stood at the check. A separate release then added `ga-jesup-local-rule` and updated `ia-rule-davenport` and `mn-dakota-burnsville-local-rule`. Those three keep the dates that release gave them.

## Renewed by the script: 705

The document reproduced its reviewed digest. A PDF with a separate official page was also linked there at the same path.

## Renewed by hand: 5

Claude renewed these from a separate comparison on December 31. For the first four, the official page links to a file at another address whose bytes are identical to the reviewed PDF. Hayti's page links to the reviewed PDF itself with a relative link. It resolves from `https://haytisd.com/ordinances`, but not from `https://haytisd.com/ordinances/`, the address we store, so the script missed it.

- `co-saguache-town-fire`: [linked file](https://www.townofsaguache.org/uploads/ordinance_2025_2_open_fires_clean_tg_1.pdf)
- `wi-medford-burn-permit`: [linked file](https://storage.googleapis.com/juniper-media-library/557/2026/04/Fire-Permit-Application-%E2%80%93-Open-Burning.pdf)
- `ia-rule-franklin`: [linked file](https://www.franklincountyia.gov/Document_Center/Code%20of%20Ordinances/Chapter%2054%20-%202024%20Code.pdf?t=202405171414010)
- `sd-hutchinson-notification`: [linked file](https://www.hutchinsoncountysd.gov/ORDINANCE%20NO%202025-001.pdf?t=202510060945290)
- `sd-hayti-fire-pits`: [linked file](https://haytisd.com/pdf/ordinances/ORDINANCE-306-Fire-Pit-Regulations.pdf)

## Not renewed

- **On a site that blocks us (7):** `ia-rule-coralville`, `mi-saginaw-recreational-fire`, `mn-sibley-local-rule`, `co-routt-open-fire`, `ak-valdez-open-fires`, `va-chesapeake-local-rule`, `ut-fayette-residential-burning-season`. The results file has a match for each, read from another network before these sites were listed in `src/worker/sources/lib/blocked-hosts.ts`. We don't get around a block that way, so their dates stay.
- **Changed (4):** `ak-denali-park-winter-fires`, `mi-gaylord-open-burning`, `mn-dakota-burnsville-local-rule`, `tn-columbia-rule`. The Denali and Gaylord files are gone (404). The Burnsville and Columbia pages load, but the reviewed section wasn't found.
- **Unlinked (24):** `ca-mariposa-hazard-reduction-permits`, `co-alamosa-city`, `co-custer-open-fire`, `co-gilpin-slash`, `co-huerfano-open-fire`, `co-las-animas-open-fire`, `co-mesa-residential-season`, `ia-rule-decatur`, `ia-rule-jasper`, `mi-eureka-open-burning`, `mi-garfield-open-burning`, `mi-leland-open-burning`, `mi-macomb-open-burning`, `mn-beltrami-bemidji-local-rule`, `mn-fillmore-rushford-village-local-rule`, `mn-leech-lake-local-rule`, `mn-renville-local-rule`, `mn-scott-spring-lake-local-rule`, `nv-elko-district-burning-permits`, `pa-philadelphia-open-fires`, `pa-port-royal-burning`, `sd-brown-controlled-burn`, `tn-davidson-rule`, `tn-lewisburg-rule`. The PDF is unchanged, but the official page has no link to it that the script can see. It may have been replaced, may never have been linked there, or may be linked by JavaScript or another address. Philadelphia lists a [2022 edition](https://www.phila.gov/media/20220801153221/AMS-Regulation-I-II-III-Combined_2022-07-26.pdf). On December 31 its open fire section showed the same prohibition and exceptions as our summary.
- **Unread (19):** `ak-haines-fire-service-permit`, `ak-hoonah-outdoor-waste`, `az-navajo-dispatch-notification`, `ca-sacramento-rural-yard-burning`, `ia-rule-air-permits`, `ia-rule-davenport`, `mi-big-island-lake-campfires`, `mi-huron-manistee-campfires`, `mi-midland-debris-burning`, `mt-deq-winter-open-burning`, `nd-valley-city-open-burning`, `ut-salt-lake-city-open-burning`, `va-hampton-local-rule`, `va-james-city-local-rule`, `va-lynchburg-local-rule`, `va-roanoke-city-local-rule`, `va-waynesboro-local-rule`, `wi-appleton-fireplace-permit`, `wi-racine-city-burning-rule`. The site refused us, timed out or had a certificate problem.
