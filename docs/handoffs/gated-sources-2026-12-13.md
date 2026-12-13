# Blocked source release, December 13

The 17:14 UTC coverage snapshot had 12 blocked automatic publishers and one login redirect in the [52-source audit](../audits/source-gaps-2026-12-13.md). Challenge detection now recognizes verification titles paired with widget or Cloudflare error markup. A widget on its own does not qualify.

| Blocked primary | Backup during an outage |
| --- | --- |
| Bernalillo County | Require four live [Cornell LII sections](https://www.law.cornell.edu/regulations/new-mexico/20-11-21-12-NMAC). Each code number and complete section body must match. Sections 2, 12, 13 and 14 matched the SRCA fixture of Nov 24 after removing headings, whitespace and typographic differences. The JSON fixture holds normalized regulatory text. Preserve the local board's jurisdiction. |
| Racine | Check the [city fire FAQ](https://cityofracinewi.gov/faqs/?departments=fire). The matching answer covers leaves and rubbish inside city limits only. If unreachable, use the prior dated ordinance review. A changed answer stops fallback. |
| Miami-Dade | Residential yard debris only, using the [county permit sample](../research/coverage/sources.json) and the start of the documented Nov 24 review day UTC. No commercial permit inference. |
| Tennessee and New Mexico statewide | Existing reviewed university and agency PDFs. Tennessee also has a dated review. New Mexico excludes Bernalillo. |
| Haines, Fayette, Chenango, James City, Roanoke City, Waynesboro and Hampton | Existing [dated local reviews](../../src/worker/sources/lib/local-reviews.json). Other document links were gated, removed or did not independently establish the rule. Preserve seasonal and local limits. |

All reviewed fallbacks warn readers, keep the primary failure visible and expire 180 days from review. No clearance can be inferred. On Dec 13, read-only polling returned five primary results (including out-of-season Fayette) and seven backup results before adding the Racine FAQ. A separate replay of the live FAQ confirmed its city-only row. The challenge test covers all 12 plus the login case.

The [Navajo Nation order index](https://opvp.navajo-nsn.gov/executive-orders/) redirected to login. [BIA record 54](https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/SW_BIA_Fire_Restrictions_Public/FeatureServer/0/54) had a null Stage field and a note citing Order 05-2026. Keep status unknown pending a current public index covering replacements and rescissions. A human can check for signed orders since July 24 and share dated public links.

## Release

Deploy the checked revision through ops/tiki/repair deploy. Verify the active Worker version and coverage endpoint. Compare route health after normal scheduled polls. No forced refresh or credentialed access.

Deployed b6c3939 at 17:44:59 UTC after 1,013 tests and TypeScript passed. Cloudflare reported 100% of traffic on version 48b0a4de-98a5-44cd-986d-6c47427e0f9b. The public coverage endpoint returned 1,178 entries from the 17:14 UTC snapshot. All 13 last attempts predated deployment. Check the next daily results for backup route status separately from the primary failure.
