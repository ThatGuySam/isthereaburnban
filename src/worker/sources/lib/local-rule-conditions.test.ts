// @ts-nocheck -- Bun supplies the test module at runtime.
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { SOURCES } from "../registry";
import { liftBlocks } from "./lift-blocks";
import reviews from "./local-reviews.json";

let restoreBlocks;
beforeAll(() => { restoreBlocks = liftBlocks(); });
afterAll(() => restoreBlocks());

// The content hash cannot catch an omission in the text the reader sees.
// Check the conditions in the publisher and reviewed paths at the same time.
const conditions = {
  "wi-princeton-burning-rule": ["wind under 10 mph", "water available", "4 feet across", "age 16 or older"],
  "wi-madison-burn-permit": ["outdoor burning requires a permit", "Confirm any exception", "before burning"],
  "wi-lake-geneva-burning-rule": ["Confirm an exception with the city", "before lighting a cooking fire"],
  "wi-janesville-town-burn-permit": ["trained and insured", "conduct, control and supervise", "more than 25 square feet"],
  "wi-hayward-outdoor-burning-rule": ["30 inches", "clean, dry wood", "extreme fire danger", "Bonfires need written approval"],
  "wi-fond-du-lac-city-burning": ["11 a.m.", "11 p.m. Sunday–Thursday", "night before a federal holiday", "6 feet", "25 feet", "10 feet"],
  "wi-dodgeville-town-burn-notice": ["even when no town permit is needed", "separate state permits", "completely out before leaving"],
  "wi-darlington-burning-rule": ["3 feet across", "25 feet from property lines and structures", "age 18 or older", "completely out"],
  "wi-centuria-burning-rule": ["4 feet across", "25 feet", "clean wood only", "out by 11 p.m.", "age 16 or older"],
  "wi-beaver-dam-town-burn-permit": ["notify the fire department", "200 feet", "Daylight only", "out and cold"],
  "wi-bayfield-city-ordinance": ["designed for cooking", "prior written approval", "prohibit any fire"],
  "wi-appleton-fireplace-permit": ["inspection of both the appliance and the site", "approval", "Nuisance complaints"],
  "ny-newark-burning": ["Planned Unit Development", "3 feet across", "150 feet", "outside the development", "supervision"],
  "wa-yakima-residential-burning": ["any stage of burn ban", "within 50 feet", "urban growth areas", "Daylight only"],
  "wa-spokane-land-clearing": ["residential project", "forest fire hazard", "confirm that classification", "Parcel size alone"],
  "wa-lincoln-residential-notice": ["burned there by the owner or a designee", "4 by 4 by 3 feet", "air pollution episodes"],
  "wa-asotin-controlled-burning": ["all embers by 4 p.m.", "50 feet", "4 by 4 by 3 feet", "air-quality"],
  "va-william-and-mary-local-rule": ["in writing", "7 business days", "more than 25 feet", "fire extinguisher training"],
  "va-stafford-local-rule": ["at least 10 days", "4 p.m.–midnight", "adult must stay"],
  "va-loudoun-local-rule": ["3 feet across", "2 feet high", "at least 50 feet", "wire mesh cover", "clean seasoned wood"],
  "va-lexington-local-rule": ["private premises", "an attendant", "75 feet", "designated time"],
  "va-goochland-local-rule": ["8 by 8 by 8 feet", "less than that size", "Notify the Sheriff’s Office", "4 p.m. to midnight"],
  "va-emporia-local-rule": ["fire or smoke hazard", "continuously", "completely after use", "Fire Chief and fire official"],
  "va-campbell-local-rule": ["50 feet from structures", "300 feet of flammable material", "before 4 p.m.", "after midnight"],
  "va-blacksburg-local-rule": ["Report planned open burning", "non-emergency line", "before lighting", "even overnight"],
  "nv-named-residential-burning-areas": ["All open burning must be attended and controlled at all times", "concurrence"],
  "nv-ely-open-burning": ["sunrise to noon", "no visible smoke after 1 p.m.", "above 15 mph are forecast", "25 feet", "one weed pile", "under 1 inch thick", "water and a tool ready"],
  "ut-wayne-burn-permit-season": ["only when conditions are favorable", "proper clearing index", "prevent escape", "advance notice to Public Safety Dispatch"],
  "ut-salt-lake-city-open-burning": ["3 feet across and 2 feet high", "25 feet", "portable outdoor fireplaces", "15 feet away"],
  "ut-box-elder-burning-permit": ["March 30–May 30", "8 a.m.–6 p.m.", "an hour before sunset", "Sundays", "county fair week"],
  "tx-copperas-cove-open-burning": ["No recreational fires", "objectionable or unsafe", "approved, screened containers", "3 feet across and 2 feet high", "15 feet from structures and anything that can burn", "Attend until out", "recognized forestry, range or wildlife management and for disease or pest control"],
  "nd-lisbon-fire-warden": ["approved screened metal receptacles", "time and weather", "daylight and constant adult attendance"],
  "mo-stockton-local-rule": ["at least one adult over 18", "6 a.m.–9 p.m."],
  "mo-new-london-local-rule": ["completely out by 6 p.m.", "15 feet", "24 feet across and 6 feet high", "age 16 or older"],
  "mo-lockwood-local-rule": ["Do not burn in windy or extremely dry conditions", "Paper, garbage, tires", "burn barrels are prohibited"],
  "mo-battlefield-local-rule": ["Outside Battlefield city limits", "200-yard", "each burn day", "completely out by 4 p.m."],
  "mn-pennington-thief-river-falls-local-rule": ["fully out by 8 p.m.", "5 feet", "public property or riverbanks", "City Council extension"],
  "mi-thomas-township-burning": ["inside a barbecue pit", "small recreational fire inside a pit or approved burning container"],
  "ia-rule-clinton": ["name and phone", "exact location, date and time", "adult must attend", "nuisance fires"],
  "az-superstition-open-burn-permits": ["Area A prohibition", "throughout the district", "May 1–September 30", "Do not burn household trash"],
  "wi-township-fire-burn-permit": ["where the material was generated", "completely out by midnight", "Confirm any cooking or recreational exception"],
  "wi-tomahawk-open-burning-approval": ["wind exceeds 9 mph", "4 feet by 3 feet high", "age 16 or older", "until out"],
  "wi-spring-brook-dispatch-notice": ["permit agent first", "one fire on its issue date", "conflicting end times", "Confirm notice requirements separately"],
  "wi-sheboygan-town-burning": ["250 feet", "another property", "4–9 p.m.", "until cold", "Fire Chief or DNR bans"],
  "wi-racine-city-burning-rule": ["3–11 p.m.", "3 feet across", "10 feet", "gusts over 15 mph", "ozone alerts"],
  "wi-prairie-du-chien-burn-permit": ["36 inches", "4 feet", "15 feet", "adult supervision", "voids existing permits"],
  "wi-park-falls-burning-rule": ["must be attended and contained", "Fire Chief prohibition", "street, curb, gutter or sidewalk"],
  "wi-oshkosh-outdoor-burning": ["screens and covers", "15 feet", "lot lines", "responsible adult", "completely out"],
  "wi-monroe-city-burn-permit": ["clean wood", "halt open burning for weather", "suspend permits already issued"],
  "wi-menominee-nation-burn-permit": ["solely for personal warmth", "out before leaving"],
  "wi-grantsburg-burning-rule": ["adult within 50 feet", "clean wood only", "4 feet across", "at least 25 feet", "out by midnight"],
  "wi-door-county-burn-permit": ["100 feet", "on another property", "suspend existing permits", "town ordinance controls"],
  "wi-colby-burn-permit": ["one-time permit", "compliant campfires are permit-exempt", "suspend existing permits"],
  "wi-baraboo-burning-rule": ["City Clerk", "at least 7 calendar days", "5.09(2)"],
  "wa-wahkiakum-burn-notice": ["call the Wahkiakum County Sheriff’s Office", "give your address", "daily burn site list"],
  "wa-snohomish-residential-permits": ["requires a permit", "inside a fire protection district", "outside both urban growth areas"],
  "wa-skamania-burn-permits": ["grown and cut on the property", "permanent no-burn areas", "banned July through September", "Dates can vary by county"],
  "wa-lewis-open-burning-permits": ["garbage, paper or other refuse", "year-round, even with a permit"],
  "wa-cowlitz-outdoor-permits": ["completed general permit on site", "10 feet in diameter", "Larger piles require a Department of Natural Resources permit"],
  "wa-clark-outdoor-permits": ["does not permit outdoor burning during the summer", "Confirm the exact dates"],
  "va-wintergreen-local-rule": ["without exception", "campfires", "almost all in-ground pits", "A screen alone"],
  "va-waynesboro-local-rule": ["10 working days", "5 by 5 by 5 feet", "300 feet", "October 15–December 15", "even with a permit"],
  "va-suffolk-local-rule": ["before 4 p.m.", "including recreational fires", "5 by 5 feet", "more than 25 feet", "Bonfires need a permit"],
  "va-salem-local-rule": ["5 by 5 feet", "3 hours", "25 feet", "before 4 p.m."],
  "va-rockingham-local-rule": ["10 minutes", "50 feet", "300 feet", "4 p.m.", "after midnight"],
  "va-prince-william-local-rule": ["72 hours", "before and after", "February 15–April 30", "May–September"],
  "va-hanover-local-rule": ["urban service area", "R-1 through R-6 and RS", "Fire Marshal approval"],
  "va-hampton-local-rule": ["3 feet by 2 feet", "at least 24 hours", "longer if ordered"],
  "va-fairfax-local-rule": ["May through September", "owner permission", "3 feet across", "25 feet", "AQI exceeds 150", "even with a permit"],
  "va-appomattox-town-local-rule": ["4 p.m.–midnight", "first week of February", "last week of November", "curbside"],
  "ut-stansbury-open-burning": ["in-ground fire pit", "above-ground fireplace", "weeds, leaves"],
  "tx-santa-fe-permit": ["until the Fire Marshal confirms", "posted start and finish times conflict", "15 feet", "property lines"],
  "tn-milan-rule": ["4:30 p.m.", "50 feet", "100 feet", "three days’ notice"],
  "tn-madison-rule": ["75 feet", "woodland", "Stay until the fire is out"],
  "tn-lewisburg-rule": ["one day", "over 10 mph", "12 by 12 feet", "more than 50 feet"],
  "tn-davidson-rule": ["under 3 inches", "commercially cut", "designated times"],
  "tn-clarksville-rule": ["one leaf pile", "under 5 feet", "after 7 a.m.", "15 mph March 15–October 14", "10 mph October 15–March 14"],
  "sd-miner-notification": ["Red Flag Warning", "Very High or Extreme", "burn barrels", "campground"],
  "sc-beaufort-permit": ["First-time permits require inspection", "one pile", "3 feet across", "50 feet from property lines", "15 feet", "notarized permission", "Attend it constantly", "No flammable liquids", "each burn day to make sure burning is allowed"],
  "pa-tamaqua-burning": ["dawn to dusk", "50 feet", "moratorium", "until the fire is cold"],
  "pa-port-royal-burning": ["8 a.m. through midnight", "subject to burn bans", "10 feet", "30 days"],
  "pa-loyalsock-burning": ["20 feet", "paper not required to be recycled", "weekdays from sunrise to sunset"],
  "or-roseburg-open-burning": ["at most two weeks", "before dark", "unless the permit expressly allows longer"],
  "ny-north-hempstead-open-fires": ["25 feet", "10 feet", "metal container", "adult"],
  "ny-geneseo-burning": ["6 a.m. to 11 p.m.", "gas, charcoal or burnable wood", "responsible adult"],
  "ny-canandaigua-burning": ["recreational bonfires", "50 feet", "above 10 mph", "yard cleanup waste"],
  "nv-tahoe-douglas-burning-permits": ["excess natural vegetation deemed a fire hazard", "safe pile location", "green waste only"],
  "nj-ocean-stafford-burning": ["written request and fee", "at least 10 days", "special permit"],
  "nd-devils-lake-fire-permits": ["at most 3 feet across", "2 feet high", "other uses require"],
  "mt-rule-mccone-dispatch": ["immediately before", "After dusk", "No burning on Red Flag days", "calm days only", "485-3405", "tires, waste oil, roofing", "notice, not permission to burn"],
  "mo-tipton-local-rule": ["25 feet", "property lines", "if a neighbor"],
  "mo-rock-port-local-rule": ["50 feet", "public rights-of-way", "connected hose", "weather bans"],
  "mo-lexington-local-rule": ["5 feet", "hose and rake", "site inspection"],
  "mo-joplin-local-rule": ["three-day permit", "by sunset", "under 3 feet", "50 feet", "15 feet"],
  "mo-independence-local-rule": ["permit and inspection", "Ceremonial open fires", "manufactured residential"],
  "mo-gallatin-local-rule": ["8 a.m.", "before 8 p.m.", "no fuel after 8 p.m.", "no visible smoke", "20 feet"],
  "mo-bloomfield-local-rule": ["20 feet from buildings, structures and property lines", "capable adult", "temporary mayoral ban"],
  "mn-mcleod-local-rule": ["county restrictions", "50 feet", "occupant’s verbal or written permission"],
  "mn-le-sueur-new-prague-local-rule": ["3 feet across", "25 feet", "cooking, warming or ceremonies"],
  "mn-kanabec-mora-local-rule": ["50 feet", "air pollution alert", "other outdoor burning"],
  "mn-itasca-grand-rapids-local-rule": ["at most 3 feet", "attendance", "extinguishment before leaving"],
  "mn-crow-wing-baxter-local-rule": ["cooking, warming or ceremonies", "3 feet across", "5 feet"],
  "mn-cottonwood-windom-local-rule": ["Call police on the burn day", "during a burn ban", "Pollution Control Agency"],
  "mn-clay-moorhead-local-rule": ["at most two months", "September 15 through December 1", "prohibited during"],
  "mn-carver-chaska-local-rule": ["high winds", "DNR, state or city bans", "25 feet", "17 or older"],
  "mn-beltrami-bemidji-local-rule": ["windy days", "36 inches", "under 24 inches", "25 feet", "10 feet"],
  "mi-owosso-open-fires": ["Tuesdays and Thursdays", "7 a.m. to 7 p.m.", "noon", "10 p.m.", "midnight"],
  "mi-norton-shores-backyard-burning": ["more than 25 feet", "more than 15 feet", "no higher than 2 feet"],
  "mi-newberry-open-burning": ["natural wood or charcoal", "15 feet", "25 feet", "50 feet"],
  "mi-mt-pleasant-outdoor-burning": ["20 feet", "at least 10 days", "high fire risk"],
  "mi-georgetown-yard-waste": ["homeowners", "before burning", "weekday office hours"],
  "mi-flushing-township-debris": ["sunrise to 30 minutes after sunset", "50 feet", "Attend the fire"],
  "mi-eureka-open-burning": ["each four-day period", "8 a.m. to 8 p.m.", "100 feet", "1,400 feet"],
  "mi-eaton-rapids-township-burning": ["Unless the permit says otherwise", "sunrise to sunset", "Air Quality Action Day"],
  "mi-crystal-falls-open-burning": ["advance written approval", "fire department permit", "time, place and conditions"],
  "mi-chesterfield-debris-seasons": ["only in daylight", "completely before sunset"],
  "id-wendell-open-burning": ["10 consecutive days", "sunrise to sunset", "50 feet", "adult"],
  "id-twin-falls-city-permits": ["11:59 p.m. December 31", "8 a.m. to 7 p.m.", "No open fires in wind"],
  "id-jerome-city-permits": ["sunrise to sunset", "10 mph", "3 feet", "2 feet"],
  "id-idaho-city-open-burning": ["early morning or late afternoon", "Boise County Sheriff", "Don’t burn in wind"],
  "ia-rule-marshalltown": ["single-family backyards", "50 feet", "15 feet", "supervise constantly"],
  "co-mesa-residential-season": ["March 1–May 31", "September 1–October 30", "under one acre", "one hour before sunset", "invalidate permits"],
  "co-gilpin-slash": ["4 inches of snow", "10 mph at ignition", "before sunset", "Notify dispatch"],
  "az-douglas-open-burn-permits": ["site evaluation", "50 feet", "15 feet", "high fire danger"],
  "az-desert-hills-burn-validation": ["8 a.m. to 3 p.m.", "May 1", "confirm the end date", "one pile at a time", "Never burn trash or oleander", "928-764-3333"],
  "co-custer-open-fire": ["High, Very High or Extreme", "Red Flag Warning", "including agricultural", "separate state permit", "50 feet", "before ignition", "by sunset"],
  "co-ouray-city-permit": ["state permit", "each burn", "out by 7 p.m.", "20 feet"],
  "id-ammon-permits": ["seven days", "daylight", "50 feet", "over 10 mph", "before and after", "recreational"],
  "id-boise-city": ["60 or higher", "even with a permit", "25 feet", "15 feet", "IR1"],
  "id-lewiston-open-burning": ["25 feet", "15 feet", "3 feet", "2 feet", "adult", "until out"],
  "id-moscow-yard-waste": ["no burning after dark", "25 feet", "leaves", "grass trimmings", "clean dry wood", "spark"],
  "id-rupert-open-burning": ["50 feet", "inversions", "heavy cloud cover", "high humidity", "daylight", "adult"],
  "mi-bear-creek-outdoor-burning": ["prohibits open burning", "forest land", "Michigan DNR permit"],
  "mi-benzonia-open-burning": ["DNR ban", "25 feet", "50 feet", "18 or older", "until cold"],
  "mi-brighton-township-burning": ["50 feet", "sunrise to sunset", "5 feet", "25 feet", "3 feet", "2 feet", "permit"],
  "mi-cheboygan-city-permits": ["before any open burning", "small piles", "barrels"],
  "mi-clark-open-burning": ["calendar year", "on or after May 1", "out by 8 p.m.", "30 feet", "4 by 4", "DNR"],
  "mi-constantine-leaf-burning": ["prohibits burning leaves", "public or private", "October 15 and November 25", "noon through 6 p.m."],
  "mi-dewitt-summer-open-burning": ["14 days", "two acres", "midnight to 6 a.m.", "10 mph", "4 feet across"],
  "mi-east-lansing-fire-permits": ["R-1 and R-2", "over 15 mph", "state fire ban", "25 feet", "15 feet"],
  "mi-evart-open-burning": ["30 feet", "10 feet", "fire ring"],
  "mi-frenchtown-outdoor-burning": ["two business days", "wet leaves", "more than 30 feet", "adult"],
  "mi-galien-township-open-burning": ["before any burn", "Confirm any exception", "Village of Galien"],
  "mi-gladwin-city-open-fires": ["private property", "Ordinance 276", "15 feet", "property lines", "ashes are cold"],
  "mi-ishpeming-open-burning": ["designated campground receptacles", "small enclosed", "solely for food", "local or state bans"],
  "mi-lapeer-city-fire-code": ["portable outdoor fireplaces", "May 1 through October 31", "outside local bans", "by appointment"],
  "mi-leland-open-burning": ["snow covered", "burn bans", "25 feet", "18 or older", "until cold"],
  "mi-macomb-open-burning": ["100 feet", "15 feet", "5 by 5 feet", "No leaves or grass", "daylight"],
  "mi-manistee-debris-burning": ["City Manager", "Public Safety Director", "solid waste", "prohibited"],
  "mi-port-huron-township-burning": ["expire March 1", "before sunset", "1,400 feet", "1,000 feet", "school in session"],
  "mi-sherman-huron-permits": ["day you call", "midnight on day three", "building materials", "high winds"],
  "mi-vassar-daily-burn-permit": ["forecast", "11 mph", "by dusk", "water at hand", "brush and leaves"],
  "mi-warren-burning-ordinance": ["1 a.m. to 11 a.m.", "seasoned firewood", "spark arrestor", "over 18", "Bonfires require a permit"],
  "mn-anoka-nowthen-local-rule": ["3 by 3 feet", "3 inches", "10 mph", "one pile", "3 days", "both DNR"],
  "mn-big-stone-ortonville-local-rule": ["air quality alert", "25 feet", "3 feet high", "one recreational fire", "adult"],
  "mn-brown-local-rule": ["carryovers", "50 feet", "written permission", "Wind must blow away", "smoldering"],
  "mn-dakota-burnsville-local-rule": ["20 mph", "50 feet", "DNR variance", "each day"],
  "mn-fillmore-rushford-village-local-rule": ["Fire Warden", "150 feet", "18 or older", "Burn barrels are prohibited"],
  "mn-leech-lake-local-rule": ["10 mph", "embers", "ceremonial fires", "6 p.m.–8 a.m.", "current restrictions"],
  "mn-mille-lacs-milaca-local-rule": ["2 feet across", "10 feet", "20 feet", "18 or older", "boundary map"],
  "mn-morrison-little-falls-local-rule": ["windy days", "shorter than 2 feet", "3 feet across", "25 feet", "construction activity"],
  "mn-pope-local-rule": ["after 5 p.m.", "earlier start", "out by 8 a.m. the next day", "50 feet", "each day"],
  "mn-ramsey-gem-lake-local-rule": ["below 10 mph", "over 10 mph", "25 feet", "15 feet", "10 a.m. to 11 p.m.", "during a ban"],
  "mn-red-lake-local-rule": ["No open or recreational fires", "MPCA air quality alerts", "sheriff daily", "after 3 p.m.", "by 7 a.m.", "10 mph or less", "50 feet"],
  "mn-redwood-falls-local-rule": ["at least 25 feet", "adult must be present", "extinguisher nearby", "No garbage"],
  "mn-renville-local-rule": ["complete county burning ban", "MPCA air quality alert", "including carryovers", "50 feet", "at least 25 feet"],
  "mn-todd-long-prairie-local-rule": ["carry a written city permit", "times and conditions", "extinguish it completely", "written permission"],
  "mn-washington-stillwater-township-local-rule": ["3 days", "7-day window", "6 p.m.–8 a.m.", "at least 3 inches", "and a permit"],
  "mn-white-earth-local-rule": ["written permission", "time and place in advance", "air pollution alerts", "50 feet", "200 feet", "campfire and ceremonial"],
  "mo-aurora-local-rule": ["sunrise to sunset", "at least 25 feet", "5 × 5 × 5", "55 gallons", "adult must attend", "Missouri DNR and city permits"],
  "mo-bolivar-local-rule": ["no-burn days", "over 10 mph", "10 × 10 × 5", "2 feet tall", "written permit", "adult must attend", "untreated wood"],
  "mo-canton-local-rule": ["R-V Fire Protection District", "Mayor or City Clerk", "Missouri Air Conservation Commission", "Executive Secretary"],
  "mo-cape-girardeau-local-rule": ["on no-burn days", "9 a.m.–5 p.m.", "10 × 10 × 5", "Missouri DNR permit", "only for the day"],
  "mo-carrollton-local-rule": ["daylight through dusk", "written permit", "25 feet", "5 × 5 × 5", "adult must attend", "Missouri DNR and town"],
  "mo-fredericktown-local-rule": ["1 inch in diameter", "Trees and stumps", "Commercial lots", "Missouri DNR permit", "March 1–April 30", "October 15–December 15"],
  "mo-kennett-local-rule": ["outside October–December", "extremely dry", "exceeds 7 mph", "sundown", "over 18", "temporary bans"],
  "mo-nevada-local-rule": ["for permission", "7 a.m. to midnight", "15 mph", "25 feet", "6 × 6 × 4", "complaints revoke permission"],
  "mo-ozark-district-local-rule": ["Fremont Hills", "6 a.m.–4 p.m.", "red flag warnings", "drought alerts", "road visibility", "adult must attend"],
  "mo-palmyra-local-rule": ["does not apply in blocks 13, 20, 28, 29, 36, 37, 43 or 67", "8 a.m. and 5 p.m.", "constant attendance"],
  "mo-platte-city-local-rule": ["25 feet from combustible structures", "untreated wood, tree branches and logs", "No garbage"],
  "mo-raymore-local-rule": ["at least 200 yards", "you do not own", "air-incinerator", "waivers and district approval", "sunrise to sunset"],
  "mo-rogersville-local-rule": ["City Clerk permit", "fire control authority permission", "Supervise the fire throughout", "Missouri DNR permit filed"],
  "mo-st-joseph-local-rule": ["Fully extinguish by 6 p.m.", "one upright cylindrical metal container", "55 gallons", "at least 15 feet", "dry yard waste grown on site"],
  "mo-sunrise-local-rule": ["above 10 mph", "below 30% humidity", "by dark", "need a permit, even after sundown", "Never leave it unattended", "25 feet"],
  "mo-warrenton-local-rule": ["excludes stumps, roots", "before sunrise", "after sunset", "easements", "hazardous or objectionable", "immediate extinguishment"],
  "mt-deq-winter-open-burning": ["on Friday before 3 p.m.", "by 4 p.m. the day before", "DEQ approval"],
  "mt-rule-blaine-permit": ["renew it each calendar year", "January 1 through December 31", "after sunset"],
  "mt-rule-fergus-permit": ["Activate each burn day", "less than 48 inches", "nonflammable surround", "no county restrictions", "exactly 48 inches"],
  "mt-rule-northern-cheyenne-permit": ["under 4 feet", "under 3 feet", "two working days", "at least one hour", "regular business hours"],
  "nd-forman-fire-permits": ["25 feet", "written Fire Chief permit", "approved metal receptacle", "time and weather", "extinguish all embers", "wet down hot ashes"],
  "nd-mandan-open-burning": ["manufacturer instructions", "15 feet", "conflicting metric value", "one- and two-family", "Confirm the required distance"],
  "nh-gorham-permit-rule": ["No burning on red flag days", "no snow cover", "beginning of each year"],
  "nh-hanover-snow-rule": ["less than 6 inches", "after 5 p.m.", "Fire Warden", "steady, soaking rain", "asks you to call Dispatch before burning"],
  "nh-sullivan-warden-rule": ["100 feet", "Fires over 2 feet across", "5 p.m.–9 a.m.", "Class 3", "under 5 inches", "suppression equipment", "needs a permit, even in rain", "Stay until completely out", "issued only on the burn day or just before"],
  "nj-camden-pennsauken-burning": ["15 feet from off-property", "5 feet from combustible", "No decks", "within 10 feet", "multifamily areas require a separate exemption"],
  "nj-middlesex-woodbridge-burning": ["3 feet in diameter", "2 feet high", "at least 10 feet", "branches under 3 inches", "Attend continuously", "by 1 a.m."],
  "nj-salem-city-burning": ["rear yard", "at least 25 feet", "3 feet in diameter", "2 feet in height", "by midnight", "approved firefighting equipment"],
  "nv-pahrump-residential-burning": ["8 a.m.–4 p.m. weekdays", "8 a.m.–noon weekends", "legal holidays", "over 5 mph", "conflicting setbacks", "call before burning each day"],
  "ny-attica-burning": ["grills used for cooking", "permanent masonry fireplace with a chimney", "nonprofit barbecues and roasts"],
  "ny-canajoharie-burning": ["weather moratorium", "suspend permits already issued", "Violations void the permit", "outdoor campfire"],
  "ny-canastota-burning": ["12 months", "state bans", "written owner permission", "3 feet wide and high", "25 feet", "2 feet from property lines", "15 feet"],
  "ny-corning-burning": ["7 a.m.–11 p.m.", "10 feet clear", "posted prohibitions", "bonfires", "spark arrestor", "attend until out"],
  "ny-fulton-burning": ["one- or two-family dwellings", "11 p.m. and 7 a.m.", "at least 25 feet", "3 feet across", "1 foot high", "adult must attend"],
  "ny-huntington-burning": ["at least 50 feet", "25 feet", "property lines and structures", "attend until fully extinguished"],
  "ny-jamestown-burning": ["prior written permission", "New York State DEC permit", "additional permission", "designated burning area"],
  "ny-lockport-open-fires": ["prohibits open burning and open fires", "open-flame cooking devices", "LP-gas", "New York State Fire Code"],
  "ny-medina-burning": ["wood only", "15 feet", "barbecue pit", "adult must supervise", "extinguisher or garden hose"],
  "ny-monroe-sanitary-code": ["leaves or lawn and garden debris", "does not qualify as recreation", "excludes Rochester", "local restrictions still apply"],
  "ny-niskayuna-burning": ["No burn barrels", "25 feet", "1 foot above", "seasoned firewood", "Extinguish immediately", "nuisance smoke complaint"],
  "ny-olean-recreational": ["15 feet", "3 feet in diameter", "2 feet high", "over 18", "Add nothing after 10 p.m."],
  "ny-penn-yan-burning": ["pit built to prevent spread", "3 feet above the fuel", "4 feet across", "DEC regulations"],
  "ny-rensselaer-burning": ["50 feet", "15 feet for approved containers", "25 feet for piles", "barbecue pit", "Attend until extinguished"],
  "ny-seneca-falls-burning": ["36 inches", "2 feet high", "15 feet", "No excessive smoke", "written Fire Chief approval"],
  "ny-watkins-glen-fire-pits": ["No open fires during bans", "Schuyler County", "4–11 p.m.", "25 feet", "3 feet across", "2 feet high"],
  "or-bend-open-burning": ["always closed", "Do not burn yard debris at any time"],
  "or-columbia-river-fire-permits": ["will not issue permits", "businesses, churches", "building contractors", "multi-dwelling sites", "daily decision"],
  "or-hines-burn-permit": ["before burning", "8 a.m.–5 p.m.", "wind and inversion", "No grass clippings, leaves", "Never leave the fire unattended", "a rake and a shovel"],
  "pa-bedford-borough-burning": ["ban overrides", "15 feet", "50 feet", "No street burning"],
  "pa-clarion-burning": ["1/2 inch", "noncombustible screen", "Borough Council", "small dried branches"],
  "pa-duncannon-burning": ["all fires during drought", "government burn ban", "sunset-to-sunrise", "Notify borough police", "two families"],
  "pa-east-stroudsburg-burning": ["charcoal or wood", "masonry grill", "Ceremonial bonfires", "advance approval", "Acme Hose"],
  "pa-honesdale-burning": ["strong winds", "put all fires out", "30 feet", "2-foot height", "screen", "15-foot clearance"],
  "pa-kelly-township-burning": ["sunrise–1 p.m.", "last Saturday", "1/2 inch", "16 or older", "25 feet", "10 feet"],
  "pa-lewistown-burning": ["15 feet", "inspection", "prohibit use in hazardous weather", "fire department supervision"],
  "pa-mahoning-montour-burning": ["public grounds", "excluding holidays", "cooking only", "wood or charcoal", "adult supervision"],
  "pa-punxsutawney-burning": ["solely for cooking", "regional air quality approval", "borough open-burning permit", "public officer"],
  "pa-selinsgrove-burning": ["ceramic, brick or steel chiminea", "wood chips or charcoal", "no general recreational exception"],
  "pa-tunkhannock-burning": ["fire safety advisories", "screen or other device", "18 or older", "Extinguish completely by 5 p.m."],
  "pa-wellsboro-burning": ["bonfire permit", "72 hours", "owner or agent", "18 or older", "No accelerants"],
  "ar-fayetteville-permit": ["must be requested online", "not allowed on City construction projects", "ask the fire department"],
  "ar-harrison-permit": ["approve all outdoor burning", "dawn to dusk", "no accelerants", "at least 10 feet", "3 feet across and 2 feet high", "even without a county or state ban", "no thicker than 6 inches", "inspected in person and approved first"],
  "ar-paragould-rule": ["city or county burn ban", "over 13 mph", "7 a.m. to sunset", "50 feet", "25 feet for piles up to 3 feet across and 2 feet high", "from anything that can burn", "Stay until the fire is out"],
  "ar-pine-bluff-permit": ["inside city limits must have a permit", "wire mesh cover", "only yard waste on the ground", "prohibits burning anything other than yard waste"],
  "ar-russellville-permit": ["All residents must register", "before burning", "No permit calls are taken on weekends"],
  "az-central-arizona-pile-permits": ["burn day before registering each burn", "completely out", "fire restrictions can apply", "25 feet", "15 feet", "bonfires 50 feet", "water and an extinguisher nearby"],
  "az-pima-rural-permits": ["property owners and residents", "follow all ADEQ rules"],
  "az-eagar-open-burn-permits": ["Everyone needs", "928-537-4365 before starting", "again when it is finished", "between 6 a.m. and 6 p.m.", "requested by the property owner or a legal representative"],
  "ct-mansfield-open-burning": ["No open fires without a permit", "only on the property where they live", "property owner’s permission", "three feet in any dimension"],
  "ct-putnam-open-burning": ["The property owner must get a permit", "10 a.m. to 5 p.m.", "under 15 mph", "no rain or snow falling or forecast", "at least 16", "Commercial properties and lot clearing get no permits there", "residential burning is banned and permits are refused unless"],
  "ms-madison-permit": ["State law prohibits burning builder's debris"],
  "mt-rule-bighorn-permit": ["665-9860 just before starting", "665-9780", "Put the fire out completely", "extreme fire danger or fire activity", "state burning prohibition", "not valid there"],
  "mt-rule-pondera-permit": ["406-271-4060 one hour before", "adult must attend", "From March through August", "From September through February", "follow its restrictions: 1-800-225-6779", "can cancel permits"],
  "mt-rule-stillwater-permit": ["slash, land-clearing and debris fires, and for any other open fire more than 48 inches"],
  "mt-rule-teton-permit": ["Anyone burning in Teton County must get a permit", "over 25 square feet must also be activated"],
  "mt-rule-valley-permit": ["any material"],
  "nh-claremont-burn-zone-rule": ["written permit is required unless snow completely covers the ground", "Even then, call the fire department", "542-5156"],
  "nh-concord-setback-rule": ["at least 50 feet", "not permission to burn"],
  "nh-laconia-permit-rule": ["only to property owners age 18 or older and approved renters"],
  "nh-madison-permit-rule": ["all outdoor burning", "notify Carroll County Dispatch before starting", "603-539-2263"],
  "nh-manchester-recreational-fire-rule": ["to arrange an annual site inspection", "603-669-2256"],
  "nh-somersworth-burn-rule": ["5 p.m. to 9 a.m.", "at least 50 feet", "written permission", "camp or cooking fires need a fire department permit, even in steady rain or snow", "at least 25 feet", "treated wood", "Land-clearing burns need a state permit", "high fire danger"],
  "nv-east-fork-burning-permits": ["all open-flame burns", "renewed every year", "in person"],
  "nv-elko-district-burning-permits": ["only natural vegetation", "calm wind", "Attend the fire at all times", "suspend burning", "Burning is seasonal", "confirm the season is open"],
  "nv-lincoln-burning-permits": ["any type of burning", "State and federal rules also apply"],
  "nv-mineral-burning-permits": ["without a valid permit is prohibited", "valid only after the fire department receives and signs it"],
  "nv-storey-burning-permits": ["775-847-0950", "6 a.m. to noon", "after 1 p.m.", "under 10 mph", "at least 30 feet", "No burn barrels", "two more hours"],
  "ok-idabel-permit": ["6 by 6 by 6 feet", "away from structures", "under 10 mph", "gusts under 15 mph", "No burning during a state, county or city burn ban"],
  "ok-norman-open-burning": ["1 hour before sunset", "after 2 p.m.", "Red Flag Alert or Ozone Alert Day", "over 13 mph", "below 40%", "150 feet", "land zoned agricultural", "only on the property where it grew", "Confirm your address qualifies", "20 by 20 by 6 feet", "air curtain", "one week ahead"],
  "ar-bella-vista-permit": ["put it out if the wind picks up", "demolition waste and treated lumber"],
  "ar-monticello-permit": ["1 hour before sunrise, fully out by 2 hours after sunset", "unsigned and undated", "at least one acre", "ditches, alleys or streets", "charged hose", "24 hours' notice", "state, county or city burn ban"],
  "az-flagstaff-outdoor-fire-permits": ["No outdoor fire of any kind without a written Fire Department permit", "at least 15 feet", "Red Flag Warnings can ban those too", "only at Stage 0"],
  "az-la-paz-unified-permits": ["A responsible adult must stay", "10-foot cleared firebreak", "No burn barrels, plastics, tires, treated lumber or household garbage"],
  "az-maricopa-open-burn-permits": ["Always prohibited: burning garbage or lawn debris", "any fire during a restricted-burn period", "not allowed on a declared No Burn Day", "For other months and exceptions, check Rule 314"],
  "az-navajo-dispatch-notification": ["928-524-4050", "Each time before burning"],
  "az-pine-strawberry-open-burn-permits": ["Call the fire station before lighting any outdoor fire", "only when no fire restrictions apply", "may burn only wood", "you must still call first"],
  "az-rio-rico-burn-approval": ["520-281-8687", "air stagnation advisory", "Stay until the fire is completely out"],
  "ct-milford-open-burning": ["over three feet in any dimension", "within 15 feet", "written permission", "may not contain prohibited materials"],
  "ct-newington-residential-brush": ["before sunrise, after sunset and during extreme fire danger", "unprocessed wood", "written permission first"],
  "ct-north-stonington-brush-permits": ["3 inches in diameter", "10 a.m. to 5 p.m.", "between 5 and 15 mph", "75 or higher", "within 100 feet of woods or grass"],
  "ct-old-saybrook-open-burning": ["at least 50 to 100 feet from structures, woodlands and grasslands", "practical alternative to burning", "when fire danger is high or extreme"],
  "ct-ridgefield-open-burning": ["within seven days", "between 10 a.m. and 5 p.m.", "between 5 and 15 mph", "high or extreme fire danger", "within 100 feet of woodland", "needs a permit, for brush only and signed by the landowner", "threatening weather", "Contained campfires and barbecues are exempt"],
  "ct-trumbull-open-burning": ["Forest Fire Danger Index is High or greater", "Air Quality Index is Unhealthy or worse", "Grass, leaves, construction material and trash are prohibited"],
  "ct-winchester-brush-certificates": ["10 a.m. to 5 p.m.", "no embers, flame or smoke after 5 p.m.", "between 5 and 15 mph"],
  "mt-rule-flathead-permit": ["Any outdoor fire that burns natural vegetation or woody debris needs a permit", "under 48 inches across and high"],
  "mt-rule-golden-valley-permit": ["406-568-2321 every time", "to get permission"],
};

for (const [id, phrases] of Object.entries(conditions)) {
  test(`${id} retains the permit limits on both paths`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const [reviewedAt, , path] = reviews[id];
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    const body = path.endsWith(".gz") ? gunzipSync(bytes) : bytes;
    const now = new Date("2026-12-29T21:00:00Z");
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(body));
    try {
      const original = await source.fetch({ now });
      expect(original.fallback).toBeUndefined();
      fetch.mockImplementation(async () => new Response("Forbidden", { status: 403 }));
      const held = await source.fetch({ now });
      expect(held.fallback.reviewedAt).toBe(reviewedAt);
      for (const { rows } of [original, held]) {
        expect(rows.length).toBeGreaterThan(0);
        for (const row of rows) {
          expect(row.status).toBe("restricted");
          if (id === "va-hanover-local-rule") expect(row.scopeNote).toBe("Hanover County urban service area, listed residential zones and the Town of Ashland");
          for (const phrase of phrases) expect(row.note).toContain(phrase);
        }
      }
      await expect(source.fetch({ now: new Date(held.fallback.reviewBy) })).rejects.toThrow();
      for (const text of ["", "<p>Permit requirements replaced</p>"]) {
        fetch.mockImplementation(async () => new Response(text));
        await expect(source.fetch({ now })).rejects.toThrow();
      }
    } finally {
      fetch.mockRestore();
    }
  });
}

// These headlines once named only part of what needs a permit, so other fires looked exempt.
const headlines = {
  "ar-pine-bluff-permit": "Pine Bluff requires a permit to burn inside city limits",
  "nh-somersworth-burn-rule": "Somersworth requires a permit for brush fires and campfires",
};
for (const [id, label] of Object.entries(headlines)) {
  test(`${id} headline covers every fire that needs the permit`, async () => {
    const body = readFileSync(new URL("../" + reviews[id][2], import.meta.url));
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(body));
    try {
      const { rows } = await SOURCES.find(source => source.id === id).fetch({ now: new Date("2026-12-29T21:00:00Z") });
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.label).toBe(label);
    } finally {
      fetch.mockRestore();
    }
  });
}

// The rule that decides whether someone may burn has to come before its details.
const leads = {
  "az-central-arizona-pile-permits": "A CAFMA permit is required",
  "ms-madison-permit": "State law prohibits burning builder's debris",
  "mt-rule-bighorn-permit": "No open fires on covered land without a written fire marshal permit",
  "nh-somersworth-burn-rule": "Brush fires and camp or cooking fires need a fire department permit",
  "nv-elko-district-burning-permits": "No open burning without a valid fire district permit",
  "nv-storey-burning-permits": "Permits are only for Mark Twain Estates and Painted Rock",
  "ok-idabel-permit": "No burning during a state, county or city burn ban",
  "tx-copperas-cove-open-burning": "No recreational fires during a county-wide burn ban",
  "ar-bella-vista-permit": "A Benton County or city burn ban stops all outdoor fires",
  "az-maricopa-open-burn-permits": "Always prohibited",
  "nh-sullivan-warden-rule": "Every open fire except a gas or charcoal grill needs a permit",
};
for (const [id, lead] of Object.entries(leads)) {
  test(`${id} opens with the controlling rule`, async () => {
    const path = reviews[id][2];
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(path.endsWith(".gz") ? gunzipSync(bytes) : bytes));
    try {
      const { rows } = await SOURCES.find(source => source.id === id).fetch({ now: new Date("2026-12-29T21:00:00Z") });
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.note.startsWith(lead)).toBe(true);
    } finally {
      fetch.mockRestore();
    }
  });
}

// Long notes bury the rule. These two were cut without dropping a limit checked above.
for (const [id, limit] of Object.entries({ "ct-putnam-open-burning": 600, "ok-norman-open-burning": 700 })) {
  test(`${id} stays short enough to read quickly`, async () => {
    const body = readFileSync(new URL("../" + reviews[id][2], import.meta.url));
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(body));
    try {
      const { rows } = await SOURCES.find(source => source.id === id).fetch({ now: new Date("2026-12-29T21:00:00Z") });
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.note.length).toBeLessThanOrEqual(limit);
    } finally {
      fetch.mockRestore();
    }
  });
}

// A city can leave its permit headline intact and change the conditions below it.
const editedTerms = {
  "az-superstition-open-burn-permits": ["May 1 through September 30", "April 1 through September 30"],
  "id-moscow-yard-waste": ["no burning after dark", "no burning after noon"],
  "id-ammon-permits": ["ten (10) mph", "five (5) mph"],
  "mn-cottonwood-windom-local-rule": ["an air pollution alert", "any smoke advisory or an air pollution alert"],
  "mn-carver-chaska-local-rule": ["when high winds are blowing", "when any winds are blowing"],
  "id-twin-falls-city-permits": ["later than 7:00", "later than 5:00"],
  "id-jerome-city-permits": ["sunrise and sunset", "noon and sunset"],
  "mn-redwood-falls-local-rule": ["At least 25′ away", "At least 50′ away"],
};
for (const [id, [before, after]] of Object.entries(editedTerms)) {
  test(`${id} rejects an edit outside the permit headline`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const path = reviews[id][2];
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    const html = (path.endsWith(".gz") ? gunzipSync(bytes) : bytes).toString();
    expect(html.split(before)).toHaveLength(2);
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(html.replace(before, after)));
    try {
      await expect(source.fetch({ now: new Date("2026-12-29T21:00:00Z") })).rejects.toThrow(/rule changed/);
    } finally {
      fetch.mockRestore();
    }
  });
}

// These summer rules are inactive during the current review window.
// A matching response next summer can restrict burning. An expired copy cannot.
const summerConditions = {
  "wa-chelan-summer": ["residential recreational campfires", "charcoal briquettes beginning July 1", "approved pit or device"],
  "wa-okanogan-county-season": ["June 15 through October 15", "start earlier or extend later", "recreational fires", "do not establish an exception"],
  "wa-clallam-summer": ["can start early", "recreational cooking fire", "do not confirm an exemption"],
  "wa-adams-summer": ["25 feet", "charged water line", "constant attendance", "written exemption", "Outside fire districts"],
};
for (const [id, phrases] of Object.entries(summerConditions)) {
  test(`${id} retains the summer limits and rejects expired or changed evidence`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const [reviewedAt, , path] = reviews[id];
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    const body = path.endsWith(".gz") ? gunzipSync(bytes) : bytes;
    const now = new Date("2027-07-15T21:00:00Z");
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(body));
    try {
      const result = await source.fetch({ now });
      expect(result.fallback).toBeUndefined();
      expect(result.rows.length).toBeGreaterThan(0);
      for (const row of result.rows) {
        expect(row.status).toBe("restricted");
        for (const phrase of phrases) expect(row.note).toContain(phrase);
      }
      fetch.mockImplementation(async () => new Response("Forbidden", { status: 403 }));
      await expect(source.fetch({ now })).rejects.toThrow();
      const winter = await source.fetch({ now: new Date("2026-12-29T21:00:00Z") });
      expect(winter.fallback.reviewedAt).toBe(reviewedAt);
      expect(winter.rows).toEqual([]);
      for (const text of ["", "<p>New summer restrictions</p>"]) {
        fetch.mockImplementation(async () => new Response(text));
        await expect(source.fetch({ now })).rejects.toThrow();
      }
    } finally {
      fetch.mockRestore();
    }
  });
}
