# Local rule recheck, January 1, 2027

All 765 dated local rules went through `scripts/renew-reviews.ts`. The [results](local-rule-recheck-2027-01-01.json) are the script's own output. 712 reviews were renewed to January 1. The other 53 keep their earlier dates. A match proves the document is the one we reviewed. It is no new reading of our summary.

## Renewed by the script: 707

The document reproduced its reviewed digest. A PDF with a separate official page was also linked there at the same path.

## Renewed by hand: 5

Claude renewed these from a separate comparison on January 1. For the first four, the official page links to a file at another address whose bytes are identical to the reviewed PDF. Hayti's page links to the reviewed PDF itself with a relative link. It resolves from `https://haytisd.com/ordinances`, but not from `https://haytisd.com/ordinances/`, the address we store, so the script missed it.

- `co-saguache-town-fire`: [linked file](https://www.townofsaguache.org/uploads/ordinance_2025_2_open_fires_clean_tg_1.pdf)
- `wi-medford-burn-permit`: [linked file](https://storage.googleapis.com/juniper-media-library/557/2026/04/Fire-Permit-Application-%E2%80%93-Open-Burning.pdf)
- `ia-rule-franklin`: [linked file](https://www.franklincountyia.gov/Document_Center/Code%20of%20Ordinances/Chapter%2054%20-%202024%20Code.pdf?t=202405171414010)
- `sd-hutchinson-notification`: [linked file](https://www.hutchinsoncountysd.gov/ORDINANCE%20NO%202025-001.pdf?t=202510060945290)
- `sd-hayti-fire-pits`: [linked file](https://haytisd.com/pdf/ordinances/ORDINANCE-306-Fire-Pit-Regulations.pdf)

## Not renewed

- **Changed (3):** `ak-denali-park-winter-fires`, `mi-gaylord-open-burning`, `tn-columbia-rule`. The Denali and Gaylord files are gone (404). The Columbia page loads, but the reviewed section wasn't found.
- **Unlinked (24):** `ca-mariposa-hazard-reduction-permits`, `co-alamosa-city`, `co-custer-open-fire`, `co-gilpin-slash`, `co-huerfano-open-fire`, `co-las-animas-open-fire`, `co-mesa-residential-season`, `ia-rule-decatur`, `ia-rule-jasper`, `mi-eureka-open-burning`, `mi-garfield-open-burning`, `mi-leland-open-burning`, `mi-macomb-open-burning`, `mn-beltrami-bemidji-local-rule`, `mn-fillmore-rushford-village-local-rule`, `mn-leech-lake-local-rule`, `mn-renville-local-rule`, `mn-scott-spring-lake-local-rule`, `nv-elko-district-burning-permits`, `pa-philadelphia-open-fires`, `pa-port-royal-burning`, `sd-brown-controlled-burn`, `tn-davidson-rule`, `tn-lewisburg-rule`. The PDF is unchanged, but the official page has no link to it that the script can see. It may have been replaced, may never have been linked there, or may be linked by JavaScript or another address. Philadelphia lists a [2022 edition](https://www.phila.gov/media/20220801153221/AMS-Regulation-I-II-III-Combined_2022-07-26.pdf). On December 31 its open fire section showed the same prohibition and exceptions as our summary.
- **On a site that refuses our checks (18):** `ak-haines-fire-service-permit`, `ak-valdez-open-fires`, `co-routt-open-fire`, `ga-jesup-local-rule`, `ia-rule-coralville`, `mi-big-island-lake-campfires`, `mi-huron-manistee-campfires`, `mi-midland-debris-burning`, `mi-saginaw-recreational-fire`, `mn-sibley-local-rule`, `ut-fayette-residential-burning-season`, `ut-salt-lake-city-open-burning`, `va-chesapeake-local-rule`, `va-hampton-local-rule`, `va-james-city-local-rule`, `va-roanoke-city-local-rule`, `va-waynesboro-local-rule`, `wi-racine-city-burning-rule`. The script doesn't contact the sites in `src/worker/sources/lib/blocked-hosts.ts`.
- **Unread (8):** `ia-rule-air-permits` and `va-lynchburg-local-rule` showed a browser check. `ak-hoonah-outdoor-waste`, `az-navajo-dispatch-notification`, `mo-columbia-local-rule` and `wi-appleton-fireplace-permit` timed out twice. `ca-sacramento-rural-yard-burning` dropped the connection twice. The certificate for `mt-deq-winter-open-burning` couldn't be verified.

## Later on January 1: eight unlinked rules resolved

Each rule now uses the document or page its publisher links to. `scripts/renew-reviews.ts` matched all eight, and their reviews are dated January 1. The results file above keeps the earlier outcomes.

- `ia-rule-decatur`, `mn-renville-local-rule`: the page links to the reviewed file at another address. The bytes are identical.
- `sd-brown-controlled-burn`, `pa-port-royal-burning`: the PDF is linked from a different official page.
- `pa-philadelphia-open-fires`: moved to the 2022 edition. Its open fire sections match the 2019 text.
- `co-mesa-residential-season`: moved to the April 2026 edition, which has the same text. The county's page also gives shorter seasons inside Grand Junction, now in our note.
- `tn-davidson-rule`: the page sends Regulation 1 to Metro Code §10.56.250. It requires a Fire Marshal permit for recreational fires and has no household leaf-burning exception. Our summary of the 1971 regulation was looser.
- `nv-elko-district-burning-permits`: the district closed open burning on June 10, 2026 until it reopens it. Our note cited the October 2025 reopening. The county's news list and press releases show no later notice.

`ak-hoonah-outdoor-waste`, `az-navajo-dispatch-notification`, `mo-columbia-local-rule` and `wi-appleton-fireplace-permit` still didn't answer. Elko's permit site, `elkocountynv.firepermits.com`, shows a browser check, so we don't read it.
