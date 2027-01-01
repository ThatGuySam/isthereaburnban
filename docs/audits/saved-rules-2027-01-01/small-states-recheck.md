# Second reading: Arizona, Arkansas, Connecticut, Mississippi, Montana, Nevada, New Hampshire, Oklahoma, South Carolina and Texas

Read January 1, 2027. Part A covers the 32 rules in [small-states.md](small-states.md). Part B covers the 60 rules compared on December 29 and not compared again since. Each summary was checked against its whole saved document.

| Result | Part A | Part B |
| --- | ---: | ---: |
| Corrected | 10 | 24 |
| Matches | 16 | 24 |
| Partly supported | 6 | 11 |
| Unresolved | 0 | 1 |
| Total | 32 | 60 |

“Partly supported” means nothing contradicts the saved copy, but it does not show at least one claim. Those notes did not change.

Publisher sites were not checked, so nothing here shows that a rule is current. Review dates, expiry limits and headlines did not change, so these corrections send no alerts.

## Corrections that matter most for safety

The earlier notes could have led someone to burn when or how they should not:

- **Permit missing:** Flagstaff, Sullivan and Ridgefield did not say that open burning needs a permit.
- **Ban missing or weak:** Maricopa left out what is always prohibited. Trumbull and Newington left out high-danger days. La Paz left out the burn barrel ban. Idabel said only that no permits are issued during a ban. Putnam's district ban read as an extra condition.
- **Hours or weather missing:** North Stonington, Winchester, Ridgefield and Monticello.
- **Distance missing:** Old Saybrook, Copperas Cove and Flagstaff.
- **Call missing:** Pine-Strawberry requires a call before every outdoor fire. McCone's call is notice, not permission.
- **Dangerous material missing:** Desert Hills bans oleander and trash.
- **Unsupported exception:** Golden Valley named exceptions that its saved copy does not contain.

## Questions for a person

1. Should these headlines change? Each change sends an alert, so none was made.
   - Eagar, Pima's rural permits, Teton and Valley describe narrower rules than the saved text.
   - Paragould names only commercial clearing, and Laconia names only renters.
   - Rio Rico says “residential”, which the saved text does not.
   - Monticello's headline rests on unsigned text.
2. Elko: is the 2026–27 burn season open, and when does it close?
3. Norman: where may residents burn brush? One passage names agricultural zones and site development. Another says “only in rural areas for land clearing.”
4. Can someone confirm these claims, which are missing from the saved copies?
   - East Fork's burn line, 775-783-6497
   - Mineral's line, 775-945-2497, and the hours for Mina and Luning
   - Madison, Mississippi's number, 601-856-8894, its yard waste rule and its hauler
   - Monticello's fire department number, 870-367-5433. This one matters most, because the rule requires a call before each burn.
   - Copperas Cove's number, 254-547-2514
   - Flathead's activation before each burn
5. Desert Hills: what is the season's end date? The form says “September 31st.”
6. Monticello: was the posted ordinance adopted? It is unsigned and undated.
7. Ridgefield § 141-2I: does the 100-foot woodland limit always apply, or only on high-danger days? The note uses the stricter reading.
8. Montana DEQ: who approves winter burns in Lincoln County? The page lists it as running its own program but does not exclude it from the state's winter process.
9. Tahlequah: does the city still issue open burning permits?
10. White Pine: was Ordinance 531 adopted? The saved copy is an unsigned proposal.
11. Big Horn: what does the line struck through page 2 of the notice remove?
12. Santa Fe, Texas: when must burning end? The page says one hour before sunrise, which looks like a typo.

## Checks

- **Independent readers:** Two readers who had not seen the reasoning compared the 34 corrected rules with their saved documents. Neither found a contradiction. They found missing conditions or loose wording in 13, which were fixed. A third reader checked those 13 and again found no contradiction. Two wording fixes followed, for Copperas Cove and Ridgefield, and no separate reader has checked those two.
- **New tests:** each corrected rule has a test that failed on its earlier note.
- **Typecheck:** passes.
- **Test suite:** 1,933 tests pass and 125 fail. The same 125 `ops` tests fail on main.
- **Quotations:** a script found each one in its saved file, except three read by eye from scans: Sullivan, White Pine and Copperas Cove.

## Rules

The saved copy's path is the third value for each ID in [local-reviews.json](../../../src/worker/sources/lib/local-reviews.json).

| ID | Part | Result | Quotation | Where | Change and next action |
| --- | --- | --- | --- | --- | --- |
| `ar-beebe-open-burning` | B | partly supported | “while discouraged, is permitted.” | PDF page 14, § 7.32.01 | The February 2026 ban and the nuisance sentence are not in this copy. Check the current county status. |
| `ar-bella-vista-permit` | B | corrected | “Put the fire out if the wind picks up.” | Burning Rules | Added wind, materials and the lot-clearing permit. Ban moved first. Ordinance 2021-22 is not saved. Read it. |
| `ar-bryant-yard-waste` | B | partly supported | “Open burning is allowed provided that the guidelines are followed in Ordinance 2022-29.” | only saved answer | No date, size or holiday limit is in this copy. Save the ordinance. |
| `ar-fayetteville-permit` | A | matches | “Open burning is not allowed on City construction projects.” | last paragraph | Read the full city rule. |
| `ar-harrison-permit` | A | matches | “Permits for non-recreational fires are valid for the day it was issued and allowed to burn between dawn to dusk.” | § 11.03.04(b)(i) | Long at 588 characters, but it opens with the approval rule. Unchanged. |
| `ar-jacksonville-open-burning` | B | partly supported | “Open burning of leaves, trash, or any other debris is not authorized at any time” | PDF page 1, first paragraph | The pickup number is not in this copy. Confirm it. |
| `ar-little-rock-permit` | A | partly supported | “Phone: (501) 918-3700” | Burn Permits heading | Yard waste pickup and the North Little Rock sentence are not in this copy. Find the full rule. |
| `ar-monticello-permit` | B | corrected | “beginning at one (1)hour before sunrise and ending at two (2) hours after sunset.” | § 2(A)(1) | Added hours, water, banned materials and the site-clearing limits. The note now says the posted text is unsigned. Confirm it was adopted (question 6). |
| `ar-paragould-rule` | A | matches | “Burning is prohibited on days when wind speeds exceed 13 mph” | Weather & Burn Bans | Long at 607 characters, but it opens with the ban. Unchanged. See question 1 on the headline. |
| `ar-pine-bluff-permit` | A | matches | “If you live inside the city limits, you MUST have a burn permit to burn.” | first sentence | Read the live page before renewal. |
| `ar-russellville-permit` | A | matches | “No calls for permits will be accepted on the weekends.” | second sentence | Read the live page before renewal. |
| `ar-searcy-open-burning` | B | partly supported | “burning within the city limits is prohibited.” | only saved paragraph | The fire pit exception and its distance are not in this copy. Save Ordinance 2023-30. |
| `ar-texarkana-permit` | B | partly supported | “Issued by Fire Marshal” | PDF page 2, Fire Department table | The 2022 date is not in this copy. Ask which fires qualify. |
| `ar-van-buren-city-permit` | B | matches | “All residential open burning is prohibited without the issuance of an approved "Burning Permit."” | Burn Permits | Read the live page before renewal. |
| `ar-ward-permission` | B | partly supported | “City Burn Code (O-2020-11)” | only the link is saved | None of the limits is in this copy. Save O-2020-11. |
| `az-central-arizona-pile-permits` | A | corrected | “Verify that it is a burn day before registering a burn.” | To obtain a burn permit, third step | Opens with the permit. Shortened from 578 to 532 characters. |
| `az-desert-hills-burn-validation` | B | corrected | “any type of Oleander is strictly prohibited.” | PDF page 1, second requirement | Added the trash and oleander ban, the call number and full extinguishment. Confirm the end date (question 5). |
| `az-douglas-open-burn-permits` | B | matches | “The Fire Department must be contacted to come and evaluate the burn site before burning begins.” | Conditions, sixth item | Read the live page before renewal. |
| `az-duncan-valley-permits` | B | matches | “NO OPEN BURN PERMITS WILL BE ISSUED OR VALID IN JUNE, JULY, OR AUGUST, UNLESS EXPRESSLY AUTHORIZED BY THE FIRE CHIEF.” | first line | Read the live page before renewal. |
| `az-eagar-open-burn-permits` | A | corrected | “Requests must be made by the property owner or legal representative.” | section 88900, last sentence | Added who may apply. See question 1 on the headline. |
| `az-flagstaff-outdoor-fire-permits` | B | corrected | “No person shall build, ignite, or maintain any outdoor fire of any kind for any purpose within the City of Flagstaff, except by the authority of a written permit from the Fire Department.” | notes below the stage table | The old note never said all fires need a permit, and gave no clearance. It also left out that permits stop at Stage 1. |
| `az-la-paz-unified-permits` | B | corrected | “Burn barrels are not allowed in Arizona for open burning.” | PDF page 2, last paragraph | Added the barrel ban, banned materials, adult attendance, water and firebreak. |
| `az-maricopa-open-burn-permits` | B | corrected | “Burning lawn clippings/debris” | always prohibited list, first item | The old note listed what needs a permit and left out what is always prohibited. |
| `az-maricopa-regional-parks-season` | B | partly supported | “the fire ban for the regional parks may be extended.” | last sentence of the first paragraph | Separate park restrictions and exceptions are not in this copy. |
| `az-navajo-dispatch-notification` | B | corrected | “You must call each time you are going to burn.” | last sentence | Added the dispatch number and what to tell them. |
| `az-pima-open-burn-permits` | B | matches | “If all of the previous apply then an Open Burning permit is required from PDEQ.” | first list | Read the live page before renewal. |
| `az-pima-rural-permits` | A | matches | “Make sure to follow all AZDEQ guidelines and rules.” | last sentence | See question 1 on the headline. |
| `az-pine-strawberry-open-burn-permits` | B | corrected | “it is required that you call before lighting any outdoor fires.” | second paragraph | The old note said nothing about the call required before every outdoor fire. |
| `az-rio-rico-burn-approval` | B | corrected | “Burning cannot be conducted when an air stagnation advisory has been issued by the National Weather Service for the area.” | item 7 | Added the number, advisory ban and attendance. |
| `az-superstition-open-burn-permits` | B | matches | “From May 1 through September 30 each year, it is unlawful for any person to ignite” | A.R.S. 49-501.A paragraph | Confirm current state exceptions. |
| `az-yuma-rural-open-burn-permits` | B | matches | “A burn permit is required for all open burning except warming fires, cooking fires, fire for the branding of animals and fires for training Firefighters.” | first paragraph | Read the live page before renewal. |
| `ct-harwinton-open-burning` | B | matches | “Open burning will not be allowed to take place between 12:01 a.m. on June 1 and 11:59 p.m. on September 30.” | § 178-6B | Read the live page before renewal. |
| `ct-mansfield-open-burning` | A | matches | “Furthermore, all such fires must have the permission of the property owner.” | § 114-4A(2) | Read the unsaved sections. |
| `ct-milford-open-burning` | B | corrected | “provided that the size of such fires does not exceed three feet in any dimension” | § 7-80(a)(2) | Added the three-foot limit, banned materials, owner permission, attendance and tools. |
| `ct-newington-residential-brush` | B | corrected | “In the open air before sunrise or after sunset.” | § 188-2D | Added the night and extreme-danger bans and the recreational fire conditions. |
| `ct-north-stonington-brush-permits` | B | corrected | “Burning may only be conducted between the hours of 10 am and 5 pm on a sunny or partly sunny day with the wind speed between five and fifteen miles per hour.” | Also be aware list | The old note omitted every burn-day limit. |
| `ct-old-saybrook-open-burning` | B | corrected | “no less than 50 to 100 feet from any structure, woodlands and grasslands” | § 99-2B | Added the distance and when no certificate is issued. |
| `ct-putnam-open-burning` | A | corrected | “residential open burning is prohibited, and permits shall not be issued except under the following conditions” | § 178-8A | The district limit read as an extra condition, not a ban. Shortened from 655 characters. |
| `ct-ridgefield-open-burning` | B | corrected | “Permits are valid for seven days from the date of issue, for a single burning only.” | § 141-2D | Opens with the permit, brush-only and landowner rules. Added expiry, weather, fire danger and woodland limits (question 7). |
| `ct-trumbull-open-burning` | B | corrected | “Open burning will not be allowed when the Air Quality Index is rated Unhealthy or Very Unhealthy or when the Forest Fire Danger Index is rated High or greater.” | second paragraph | Added the danger-day ban and prohibited materials. |
| `ct-winchester-brush-certificates` | B | corrected | “No visible embers, flame or smoke may be present after 5:00 p.m.” | § 203-3C(1) | Added hours, wind and sun limits. |
| `ms-madison-permit` | A | corrected | “Burning of builder’s debris is prohibited by Mississippi state law.” | second sentence | Opens with the ban. The phone number, yard waste rule and hauler are not in this copy. Confirm them (question 4). |
| `mt-deq-winter-open-burning` | B | matches | “For weekend burns, submit requests on Friday, prior to 3 p.m” | Winter Open Burning, Step 2 | The page also lists Lincoln County as running its own program (question 8). |
| `mt-rule-bighorn-permit` | A | corrected | “Permission to burn will not be granted during periods of extreme fire danger” | PDF page 2, last paragraph | Ban conditions moved ahead of the phone steps. |
| `mt-rule-blaine-permit` | B | matches | “There is no burning allowed after sunset.” | fourth paragraph | Read the live page before renewal. |
| `mt-rule-cascade-great-falls` | B | matches | “Open burning is allowed to take place in select areas of the community.” | second sentence | Read the live page before renewal. |
| `mt-rule-custer-activation` | B | matches | “Before burning, your permit must be activated each time.” | first sentence | Save the two ways to activate. |
| `mt-rule-fallon-baker` | B | matches | “All fires greater than 3 ft in length must have a burn permit.” | first sentence | Read the live page before renewal. |
| `mt-rule-fallon-plevna` | B | matches | “All fires greater than 3 ft in length must have a burn permit.” | first sentence | Read the live page before renewal. |
| `mt-rule-fergus-permit` | B | matches | “Your permit must be activated for EACH day of burning.” | PDF page 1, How do I activate | Confirm the rule at exactly 48 inches. |
| `mt-rule-flathead-permit` | B | corrected | “A burn permit is required whenever lighting an outdoor fire to consume natural vegetation and woody debris.” | only saved paragraph | Replaced “covered” with the actual rule and its campfire exception. The activation step is not in this copy. Confirm it. |
| `mt-rule-flathead-reservation-debris` | B | matches | “July 1st to September 30th” | schedule | Read the live page before renewal. |
| `mt-rule-flathead-summer` | B | matches | “Following the annual summer fire closure during July, August, and September” | only saved sentence | Confirm exceptions with the county. |
| `mt-rule-glacier-park-fires` | B | partly supported | “Not all of Glacier's backcountry campgrounds allow fires.” | last line | River-corridor conditions are not in this copy. Save the compendium. |
| `mt-rule-golden-valley-permit` | B | corrected | “You must call in each and every time that you plan on burning to get permission” | only saved paragraph | Replaced unsupported exceptions with the call for permission. Resolution 2014-4, the season and any exception are not in this copy. Save the resolution. |
| `mt-rule-mccone-dispatch` | B | corrected | “Permit holder will NOT burn ANY tires, waste oil, roofing” | PDF page 1, instruction D | Added materials, the dispatch number and that the call is not permission. Instruction E is readable: the font shifts each letter by 29, and it decodes to “No burning will be allowed on Red Flag days”. |
| `mt-rule-northern-cheyenne-permit` | B | matches | “Open burning without a permit is generally prohibited on the Northern Cheyenne Indian Reservation.” | first sentence | Read the live page before renewal. |
| `mt-rule-phillips-dispatch` | B | matches | “MUST be notified when you are finished burning.” | last sentence | Save the dispatch number. |
| `mt-rule-pondera-permit` | A | matches | “Permit holders are REQUIRED to call the Sheriff’s office (406-271-4060) one hour prior to ignition.” | PDF page 1, item 4 | The policy is dated January 5, 2022. Confirm it is current. |
| `mt-rule-stillwater-permit` | A | partly supported | “or any other type of open fire greater than 48 inches in diameter.” | only saved sentence | The activation step is not in this copy. Confirm it. |
| `mt-rule-teton-permit` | A | matches | “requires anyone burning in Teton County to obtain a burning permit online for a fee of $10.” | only saved paragraph | See question 1 on the headline. |
| `mt-rule-valley-permit` | A | partly supported | “No person shall cause, allow, or permit the open burning of any material” | only saved paragraph | The tribal land advice is not in this copy. See question 1 on the headline. |
| `mt-rule-yellowstone-permit` | B | partly supported | “residents are allowed to burn year round with a valid burn permit and upon activation.” | only saved sentence | Same-day activation, daylight hours and excluded cities are not in this copy. Save the full FAQ. |
| `nh-claremont-burn-zone-rule` | A | matches | “You may only kindle an open fire in City approved burn zones.” | second sentence | Read the live page before renewal. |
| `nh-concord-setback-rule` | A | matches | “All fires must be a minimum of 50 feet from any structure or property line.” | only saved item | Save the page's other permit rules. |
| `nh-gorham-permit-rule` | B | matches | “days when burning is not allowed due to increased fire danger.” | third sentence | Read the live page before renewal. |
| `nh-hanover-snow-rule` | B | corrected | “we still ask that you call Dispatch to notify us” | first paragraph | Added the call when snow removes the permit requirement. |
| `nh-laconia-permit-rule` | A | matches | “Permits are only issued to property owners 18 years and older, and approved renters in person” | second sentence | The headline names only renters (question 1). |
| `nh-madison-permit-rule` | A | matches | “Fire Permits are required for all outdoor burning, including brush fires, campfires, chiminea fire pits, etc.” | first paragraph | Read the live page before renewal. |
| `nh-manchester-recreational-fire-rule` | A | matches | “Please call the Fire Prevention Bureau at 603-669-2256 to arrange for an annual site inspection.” | only saved paragraph | Read the linked checklist. |
| `nh-nashua-permit-rule` | B | matches | “Burning is allowed between the hours of 5pm and Midnight, weather permitting.” | second sentence | Read the linked ordinance and checklist. |
| `nh-portsmouth-streets-rule` | A | matches | “If you apply for a permit at this address it is not valid and it will be immediately voided from the system” | above the street list | Confirm the permit rule for other streets. |
| `nh-somersworth-burn-rule` | A | corrected | “(during high fire danger the state will NOT” | PDF page 6, Open Burning, second bullet | Permit and state stop moved first. Shortened from 533 characters. The PDF dates from January 2020. Confirm it is current. |
| `nh-sullivan-warden-rule` | B | corrected | “Yes, a permit is required for all open burning, even in the rain.” | first answer (scan, read by eye) | The old note never said a permit is required. Added that, when brush pile permits are issued, attendance and full extinguishment. |
| `nv-clark-open-burning` | B | matches | “DAQ can only approve applications under the circumstances described in the open burning rule.” | third paragraph | Read Section 42 before renewal. |
| `nv-east-fork-burning-permits` | A | partly supported | “A permit is required for all open-flame burns.” | first sentence | The burn line is not in this copy. Confirm it (question 4). |
| `nv-elko-district-burning-permits` | A | corrected | “A valid burn permit is required before conducting any open burning.” | PDF page 1, first requirement | The number is for questions. The old note promised daily conditions there. Confirm the season (question 2). |
| `nv-ely-open-burning` | B | corrected | “Burn only weeds, brush, branches less than 1” (inch) diameter.” | PDF page 1, rule 7 | Added the branch size, water and tool. |
| `nv-lincoln-burning-permits` | A | partly supported | “There is a requirement to obtain a burning permit for any type of burning within Lincoln County.” | first sentence | District contacts and schedules are not in this copy. Confirm them. |
| `nv-mineral-burning-permits` | A | partly supported | “Burning without a valid burn permit is prohibited.” | last line | The code section, daily line and town hours are not in this copy. Confirm them (question 4). |
| `nv-named-residential-burning-areas` | B | matches | “Not specifically prohibited by local ordinances or regulations.” | NAC 445B.22067(2)(e)(3) | Check local restrictions. |
| `nv-north-lake-tahoe-burning-permits` | A | matches | “any commercial outdoor cooking requires a NLTFPD Operational Permit” | Overview | The advice to check burn status is not in this copy. |
| `nv-pahrump-residential-burning` | B | matches | “No burning is allowed when the winds exceed 5 mph or on legal holidays.” | DON’Ts, third item | Confirm the 20- and 25-foot setbacks. |
| `nv-storey-burning-permits` | A | corrected | “Open burning shall only be allowed on properties located in Mark Twain Estates and Painted Rock (Storey County)” | permit form, eighth condition | Where permits apply now comes first. Shortened from 587 characters. The saved form expires March 31, 2027. |
| `nv-tahoe-douglas-burning-permits` | B | matches | “Tahoe Douglas Fire offers open burning in the Spring and Fall” | last paragraph | Read the live page before renewal. |
| `nv-white-pine-burning-permits` | B | unresolved | “PROPOSED ORDINANCE 531” | PDF page 1 (scan, read by eye) | The saved copy is an unsigned proposal with two end dates. The site publishes no rule from it. Obtain the adopted ordinance. |
| `ok-idabel-permit` | A | corrected | “There is NO ban on burning issued by state, county, or municiple officials.” | notice dated April 2, 2020 | The old note said only that no permits are issued during a ban. Brush pickup and 580-286-3438 are not in this copy. Confirm the 2020 notice. |
| `ok-norman-open-burning` | A | corrected | “Burning brush in town is prohibited.” | Requirements & Guidelines | Shortened from 840 characters. Dropped the unsupported compost sentence and the claim that permits are issued only on declared Burn Days. See question 3. |
| `ok-tahlequah-permit` | B | partly supported | “an application for open burning shall be submitted in writing no less than five days” | first sentence | Kept the warning. A test deliberately withholds how to apply until the city confirms it issues permits. The City Hall and pickup numbers are not in this copy. |
| `sc-beaufort-permit` | B | corrected | “have a notarized letter from the property owner granting permission” | Requirements, first paragraph | Added ownership, constant attendance, the flammable liquid ban and why to call each burn day. |
| `tx-copperas-cove-open-burning` | B | corrected | “shall not be operated within 15 feet (4572 mm) of a structure or combustible material.” | PDF page 6, item 10 (scan, read by eye) | Added what permits are for, the 15-foot distance, attendance and water. Ban moved first. Dropped yard waste pickup, which is not in this copy. Neither is the phone number. Confirm it. |
| `tx-santa-fe-permit` | B | partly supported | “Burning shall be completed on the same day, not later than one (1) hour before sunrise” | first requirement | The sentence on county orders is not in this copy. Confirm the hours. |
