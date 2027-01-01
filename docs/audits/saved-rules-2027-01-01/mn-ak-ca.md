# Saved local rules: Minnesota, Alaska and California

Compared on January 1, 2027. This covers the 36 rules in these states whose entry in `astra-data-pass-2026-12-29.json` has a `review` but no `review.archive`: 13 in Minnesota, 12 in Alaska and 11 in California.

Each saved document was read in full and compared with the summary on the site.

| Result | Rules |
| --- | ---: |
| Corrected | 26 |
| Partly supported | 4 |
| Matches | 6 |
| Unresolved | 0 |

27 notes changed: the 26 corrected rules and Skagway.

## Limits of this check

- A match means the summary agrees with the saved copy. It does not mean the rule is current. No live publisher page was checked.
- Review dates and expiry dates are unchanged. Only a person may renew a rule.
- Most Alaska and California copies are one or two paragraphs, so text elsewhere on the page could not be checked.
- Labels and scopes are unchanged, because changing them sends followers an alert. Labels that look wrong are listed as questions.
- The page checks for Nicollet, Fergus Falls and Northfield now cover more of the page. They were tested against the saved copies only. If the live layout differs, the site uses the reviewed copy until it expires, as it does for any failed check.

## Questions for a person

1. **Label narrower than the ban (Juneau winter, Placer cities).** The copies ban all open burning in Juneau’s two areas, and all burning in Roseville, Rocklin and Lincoln. Both labels say “residential”. Should they change, given the alert that sends?
2. **Shasta label.** It names only the county permit. Should it lead with the CAL FIRE permit?
3. **Skagway.** Does the permit cover all open burning or only ground fires, and where are the grill, suspension and Red Flag rules published?
4. **Tuolumne.** What is the full list after “You need an APCD burn permit if you are:”? Save a complete copy.
5. **Ketchikan and Mower.** Is a permit required, and for which burns? The copies describe how to get one but do not say it is required.
6. **Chitina.** Does “Chitina lands” mean Chitina Native Corporation land? If so, should the scope and label name it?
7. **Homer.** Do small camping, cooking and warming fires need the year-round permit?
8. **Fergus Falls.** Does “three feet around” mean the distance across or the distance around the edge? The note repeats the city’s wording.
9. **Glenn.** The district also has drying times and an October 1–November 15 limit on some harvested fields (Secs. 11.2 and 14). Should the note list these specialist farm rules?
10. **Spring Lake Township.** The form is headed Scott County and returned to Prior Lake. It does not name the township. What supports the scope?

## Every rule

The saved copy path is relative to `src/worker/sources/`.

| Rule | Result | Saved text and place | Finding | Next action |
| --- | --- | --- | --- | --- |
| `ak-chitina-campfire-rings` | Corrected | “Campfires are not allowed on Ahtna and Chitina lands outside established campground rings.” (only paragraph; `ak/fixtures/county-pass/chitina-campfire-rings.html`) | The note covered only Ahtna land. | Question 6. |
| `ak-homer-burn-permit` | Corrected | “burn permits are required year round” … “3 feet or less in diameter, is built on soil, sand, or gravel, and has a minimum of 10 feet of clearance” (both paragraphs; `ak/fixtures/county-pass/homer-burn-permit.html`) | The note left out the fire-pit limits and water. | Question 7. The page check reads only the first paragraph, so widen it at the next review. |
| `ak-juneau-burn-permit` | Corrected | “Residential open burning is prohibited in the City & Borough of Juneau unless all the conditions of the permit are met.” (only paragraph; `ak/fixtures/county-pass/juneau-burn-permit.html`) | The note said eligible natural vegetation could burn. The copy does not say that. | Check the live page at the next review. |
| `ak-juneau-residential-winter` | Corrected | “October 1 – April 30: All open burning is prohibited in the Mendenhall Valley and Lemon Creek areas.” (only paragraph; `ak/fixtures/county-pass/juneau-residential-winter.html`) | The note limited the ban to residential burning. | Question 1. The zone map is not in the saved copy. |
| `ak-kenai-burn-permit` | Matches | “Burning is allowed with a permit issued by the Kenai Fire Department. Call (907) 283-7666.” (only paragraph; `ak/fixtures/county-pass/kenai-burn-permit.html`) | Issuer and phone match. “Check its application” is advice, not a quotation. | Check the live page at the next review. |
| `ak-ketchikan-burn-permit` | Partly supported | “Residents living inside the city limits may request burn permits to conduct a controlled burn of natural vegetation” (only paragraph; `ak/fixtures/county-pass/ketchikan-burn-permit.html`) | Phone and area match. The site says a permit is required; the copy says residents “may request” one. Left as is because it is the stricter reading. | Question 5. |
| `ak-kodiak-road-burn-permit` | Matches | “requires that anyone on the road system conducting open burning must have a burn permit” (only paragraph; `ak/fixtures/county-pass/kodiak-road-burn-permit.html`) | Area, permit and separate issuers match. | Check the live page at the next review. |
| `ak-pelican-outdoor-waste` | Matches | “Outside burning of rubbish or other combustible materials shall be restricted to authorization or by special permit of the fire chief.” (§ 8.04.090(B); `ak/fixtures/county-pass/pelican-outdoor-waste.html`) | Matches. | Check the live page at the next review. |
| `ak-sitka-burn-permit` | Corrected | “also requires that the burn be kept attended with a water source kept nearby” (only paragraph; `ak/fixtures/county-pass/sitka-burn-permit.html`) | The note left out attendance, water and the state burn policies. | Check the live page at the next review. |
| `ak-skagway-burn-permit` | Partly supported | “The Municipality of Skagway requires burn permits before open burning occurs.” (only paragraph; `ak/fixtures/county-pass/skagway-burn-permit.html`) | Note corrected: it narrowed the permit to burning on the ground and stated exemptions the copy does not contain. The label and scope still say “open ground fires”. Permit suspensions and Red Flag bans are not in the copy. | Question 3. |
| `ak-utqiagvik-bonfires` | Corrected | “Under no circumstances shall bonfires be permitted in residential areas or within fifty feet of any structure.” … “Bonfires are not permitted if prevailing wind is blowing toward residential areas, even if a permit allowing the bonfire has been issued.” (§§ 8.18.010–8.18.040; `ak/fixtures/county-pass/utqiagvik-bonfires.html`) | **Safety.** The note left out distance, wind, notice, age and the general rule against unapproved open burning. | Check the live page at the next review. |
| `ak-wrangell-open-burning` | Matches | “by deleting all required permits except the following:” … “0.1. Opening burning.” (§ 18.16.060; `ak/fixtures/county-pass/wrangell-open-burning.html`) | Matches. “Opening” is the code’s own typing error. | Check the live page at the next review. |
| `ca-el-dorado-pile-permits` | Corrected | “outdoor burning is limited to the burning of dry vegetation, originating from the property on which it is burned. It is illegal to burn lumber and garbage.” (only paragraph; `ca/fixtures/county/eldor-rule.html`) | The note left out the limits on material. | Check the live page at the next review. |
| `ca-glenn-agricultural-permits` | Corrected | “shall not be valid on any quota or restricted burn day, unless approval for the proposed burn is received by the permittee prior to burning” … “Material to be burned shall be free of extraneous materials including, but not limited to, tires, rubbish, tar paper and construction debris.” (Secs. 10–14, 18 and 19; `ca/fixtures/county/glenn-rule-rule.html`) | The note left out hours, no-burn days, quota days, reporting, fire agency bans and clean material, and mentioned a telephone line that the copy does not. | Question 9. |
| `ca-great-basin-burn-permits` | Corrected | “This does not mean that your local fire agency has determined it is safe to burn” … “You must also check with your local fire agency” (only paragraph; `ca/fixtures/county/greatbasin-rule.html`) | The note left out the required check with the fire agency. | Check the live page at the next review. |
| `ca-lake-south-district-permits` | Corrected | “Permit valid with proof of payment. Burning allowed on days approved by Lake County Air Quality Management District” (only paragraph; `ca/fixtures/county/lake-fire-rule.html`) | The note left out proof of payment and the approved-day limit. | Check the live page at the next review. |
| `ca-northern-sierra-city-burning` | Matches | “Open Residential burning is NOT ALLOWED in the city limits of Grass Valley, Nevada City and the City of Portola” (only paragraph; `ca/fixtures/county/sierra-rule.html`) | Matches. | Check the live page at the next review. |
| `ca-northern-sierra-open-burning` | Corrected | “An Air Pollution Permit is required for any non-residential burn (such as for a timber harvest, construction project, or an agricultural operation).” (only paragraph; `ca/fixtures/county/sierra-faq-rule.html`) | The note said “covered” burns. The copy says any. | Check the live page at the next review. |
| `ca-placer-city-open-burning` | Corrected | “Burning is prohibited within the city limits of Roseville, Rocklin, and Lincoln.” (only paragraph; `ca/fixtures/county/placer-rule.html`) | The note limited the ban to residential burning. That a burn day elsewhere does not lift it is my reading of the unconditional sentence. | Question 1. |
| `ca-san-diego-city-recreational-fires` | Corrected | “maximum of 3 feet in diameter and 2 feet in height” … “minimum of 25 feet from a structure” (only paragraph; `ca/fixtures/county/sd-city-rule.html`) | The note left out limits on size, distance and fire spread. | Check the live page at the next review. |
| `ca-shasta-vegetation-permits` | Corrected | “Most open burning in Shasta County requires a permit. If you live in a State Responsibility Area (rural, unincorporated land), you need a” (only paragraph; `ca/fixtures/county/shasta-rule.html`) | **Safety.** The note named only the county permit and left out the CAL FIRE permit. The advice to check burn bans is not a quotation. | Question 2. |
| `ca-south-coast-open-burning` | Corrected | “Number request by 4:00 p.m. on the day prior to the burn.” … “Later than two hours before sunset, with no new ignition, or fuels added to an existing fire” (Rule 444(d)(1)–(5), pp. 444-7 to 444-10; `ca/fixtures/county/south-rule.pdf`) | The note left out the permit, allowed day, daily authorization number and hours for other burns. | Check the live page at the next review. The copy is the July 12, 2013 amendment. |
| `ca-tuolumne-covered-burn-permits` | Partly supported | “You need an APCD burn permit if you are:” (only paragraph; `ca/fixtures/county/tuol-wuk-rule.html`) | The saved copy stops before the list. The two-acre, commercial, development and public agency claims cannot be checked. Note unchanged. | Question 4. |
| `mn-faribault-local-rule` | Corrected | “You must call the Sheriff's Office at 507-526-5148 each day that you burn.” … “Permits are valid for 1 year.” (“Burning Permit”; `mn/fixtures/rule-faribault-2026-11-24.html.gz`) | The note left out the details to give and the permit’s length. | Check the live page at the next review. |
| `mn-goodhue-red-wing-local-rule` | Corrected | “Open burning is prohibited when burning restrictions or bans are in place.” … “The permit is valid for six weeks starting from the date of application.” (“Open Burning”; `mn/fixtures/rule-goodhue-red-wing-2026-11-24.html.gz`) | **Safety.** The note left out that bans stop permitted burns. | Check the live page at the next review. |
| `mn-hennepin-minneapolis-local-rule` | Corrected | “Be less than 3 feet wide and 2 feet high.” … “Be kept at least 25 feet from buildings and flammable material.” (“Recreational fire rules”, “When you can burn a fire”; `mn/fixtures/rule-hennepin-minneapolis-2026-11-24.html.gz`) | The note left out limits on size, distance, barrier, wood and supervision. | Check the live page at the next review. |
| `mn-jackson-local-rule` | Corrected | “To attend this fire until completely extinguished.” … “Not to burn paper or cardboard except as provided under Minnesota Statutes 17.135.” (“Burning Permits”; phone from “Staff / Location”; `mn/fixtures/rule-jackson-2026-11-24.html.gz`) | The note left out attendance, smoldering, the permit on site and prohibited materials. | Check the live page at the next review. The phone number sits outside the part the page check reads. |
| `mn-mower-local-rule` | Partly supported | “If you live in the City of Austin, please contact the Austin Fire Department for a Burning Permit. For other incorporated areas, contact your local officials.” (“Online Services” paragraph; `mn/fixtures/rule-mower-2026-11-24.html.gz`) | Area matches. The copy offers a Burn Permit but never says when one is required. Unchanged. | Question 5. |
| `mn-nicollet-local-rule` | Corrected | “It is illegal to burn garbage or painted lumber even if you have been issued a burning permit.” … “the structure must be inspected before you're allowed to burn or bury it” (“Burning Permits” and its guidelines; `mn/fixtures/rule-nicollet-2026-11-24.html.gz`) | The note left out the illegal materials and structure inspection. The page check now reads this whole section. | Check the live page at the next review. |
| `mn-otter-tail-fergus-falls-local-rule` | Corrected | “Open Burning Permits are not issued inside the City limits unless special permission is given by the Chief.” … “Only firewood is allowed to be burned inside the city limits.” (“Open Burning Permits”, “Safe Burning Tips”; `mn/fixtures/rule-otter-tail-fergus-falls-2026-11-24.html.gz`) | **Safety.** The note did not say that brush burning is generally closed in the city. The page check now reads all three sections. | Question 8. |
| `mn-rice-northfield-local-rule` | Corrected | “The Fire Chief must sign the permit in order for it to be effective.” … “so long as it is less than 3' in height and less than 3' in diameter, does not require a burn permit” (“Request a burn permit” steps; city-limits section; `mn/fixtures/rule-rice-northfield-2026-11-24.html.gz`) | The note left out activation, the DNR check and the size limit. The page check now reads the whole section. | Check the live page at the next review. The recreational fire diagrams are not in the saved copy. |
| `mn-scott-spring-lake-local-rule` | Corrected | “Not to conduct burning during any air quality alert.” … “Grass clippings, leaves, hay/straw, oils, rubber, plastics, tires and chemically treated materials” (PDF p. 1; `mn/fixtures/rule-scott-spring-lake-2026-11-24.pdf`) | The note left out air quality alerts, wind, attendance, landowner permission and materials. | Question 10. |
| `mn-st-cloud-local-rule` | Corrected | “OWNER PERMISSION REQUIRED” … “revoke this permit at any time. When action is taken to revoke this permit, such revocation shall take effect immediately.” (PDF p. 1; `mn/fixtures/rule-st-cloud-2026-11-24.pdf`) | The note left out owner permission, agricultural zoning and revocation. | Check the live page at the next review. |
| `mn-waseca-local-rule` | Corrected | “Not to conduct burning during any air quality alert or burning restrictions.” (PDF p. 1 (scan, read by eye); `mn/fixtures/rule-waseca-2026-11-24.pdf`) | The note left out alerts and restrictions, attendance, wind, materials and city limits. | Check the live page at the next review. |
| `mn-winona-city-local-rule` | Corrected | “They shall be located at least 100 feet from all structures and no more than 150 feet from a street or alley with a minimum width of 20 feet” … “They must be located at least 20 feet from an occupied structure and 10 feet from an unoccupied structure.” (“FAQ”; notice above the application; `mn/fixtures/rule-winona-city-2026-11-24.html.gz`) | **Safety.** The note left out the distances, spark screen, fire ring and material limits. | Check the live page at the next review. |
| `mn-yellow-medicine-local-rule` | Matches | “Please print, sign and keep the Burning Permit on hand.” … “Be sure to call prior to starting your burning project.” (“Burning Permit Request”; `mn/fixtures/rule-yellow-medicine-2026-11-24.html.gz`) | Matches. The page lists 320-564-5902 for questions, not expressly for this call. | Check the live page at the next review. |

## Second check

Separate agents, given only the summaries and saved documents, rechecked all 36 rules. They found no unsafe summary. They did find eight notes with a missing or unclear condition: Utqiaġvik, Glenn, South Coast, Jackson, Nicollet, Northfield, Spring Lake and Winona. Those were fixed and checked again by a fresh agent.

The last check asked for three wording fixes, in Glenn, South Coast and Spring Lake. Those were made from the saved text and are covered by the tests, but no further agent has reread them.

## Tests

`src/worker/sources/lib/local-rule-conditions-mn-ak-ca.test.ts` checks the conditions in each changed note, both when the page loads and when the site uses the reviewed copy. It also checks that the rule still expires and that a changed page is rejected.

On January 1, 2027, the full suite gave 1,904 passes and 125 failures. Main (`091a8a5`) gave 1,872 passes and the same 125 failures in this environment. The 32 extra passes are the new tests. Typecheck passes on both.
