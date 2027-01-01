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
  "va-chesterfield-local-rule": ["at least 50 feet", "300 feet", "500 feet", "8 by 6 by 4 feet", "5 by 5 by 5 feet", "property-maintenance piles 500 feet"],
  "va-james-city-local-rule": ["5 by 5 by 5 feet", "prohibits most yard-waste burning", "zoned A-1", "platted subdivisions"],
  "va-king-george-local-rule": ["demolition debris", "540-775-2049", "at least 50 feet", "between 4 p.m. and midnight", "1,000 feet of a school", "burn ban", "attend every fire"],
  "va-new-kent-local-rule": ["can’t spread", "between 4 p.m. and midnight", "at least 50 feet", "at least 14 days"],
  "va-shenandoah-local-rule": ["land-clearing debris also needs a permit", "Red Flag Warning", "before 4 p.m.", "50 feet"],
  "va-york-local-rule": ["all open burning except leaves", "on their own property"],
  "va-charlottesville-local-rule": ["at least 15 feet", "at least 10 feet", "chimney or screen"],
  "va-chesapeake-local-rule": ["roadside ditches", "All land-clearing and commercial burning needs", "50 feet from structures", "within 100 feet", "high wind, low humidity", "4 p.m.–midnight", "24 hours", "Burn barrels need a covering screen and 15 feet"],
  "va-danville-local-rule": ["fire official must approve", "500 feet", "40 by 40 feet", "15 days", "60% or less", "Notify people nearby"],
  "va-lynchburg-local-rule": ["before burning", "300 feet", "10 feet", "at least 16", "water hose"],
  "va-martinsville-local-rule": ["February 15–April 30", "at least 50 feet", "at least 300 feet", "Attend the fire", "approval first"],
  "va-newport-news-local-rule": ["4 feet across", "prohibited without a permit", "yard debris", "25 feet", "untreated wood"],
  "va-colonial-heights-local-rule": ["open burning is not permitted within the city limits", "completely"],
  "va-harrisonburg-local-rule": ["3 feet across", "2 feet high", "25 feet", "15 feet", "between 4 p.m. and midnight"],
  "va-richmond-local-rule": ["including recreational fires", "written permission", "at least 15 feet", "constantly supervised", "Burn barrels"],
  "va-arlington-local-rule": ["only to the landowner", "bonfires 50 feet", "fires 25 feet", "seasoned dry firewood"],
  "va-isle-of-wight-local-rule": ["no open burning before 4 p.m.", "750 feet", "14 days", "May 1 until October 1", "between 4 p.m. and midnight", "bonfires"],
  "va-buenavista-local-rule": ["Fire Chief and City Manager approve", "12 knots", "no permits during local or regional burn bans"],
  "va-frederick-local-rule": ["between 4 p.m. and midnight March 1–May 15", "February 15", "500 feet", "Never leave", "emergency"],
  "va-galax-local-rule": ["Special incineration devices", "constant attendance", "300 feet"],
  "va-staunton-local-rule": ["1,000 feet", "before 4 p.m.", "February 15–April 30"],
  "va-virginia-beach-local-rule": ["apartment balconies", "beach or street", "Burn barrels are prohibited", "25 feet", "15 feet"],
  "va-powhatan-local-rule": ["10 days", "500 feet", "4 p.m.–midnight", "competent person"],
  "va-fredericksburg-local-rule": ["Bonfires need a permit", "50 feet", "spark screen", "15 feet"],
  "va-poquoson-local-rule": ["clear around it first", "300 feet", "Attend the fire", "4 p.m.–midnight"],
  "va-roanoke-city-local-rule": ["only the landowner", "on-site inspection", "50 feet"],
  "va-winchester-local-rule": ["burn only between 4 p.m. and midnight", "less than 5 acres", "May through September", "50 feet", "540-662-4131", "yard waste"],
  "va-caroline-local-rule": ["Don’t start", "10 days", "500 feet", "20 by 20 by 6 feet", "4 p.m.–midnight", "air pollution"],
  "va-culpeper-town-local-rule": ["wind blows away", "Town Police", "500 feet", "after midnight", "before 4 p.m."],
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
  "va-stafford-local-rule": ["at least 10 days", "4 p.m.–midnight", "18 or older must stay", "50 feet from structures", "300 feet from neighbors’ occupied buildings", "Never burn trash or construction debris", "Urban Services Area", "540-658-4440", "limited to 3 hours"],
  "va-loudoun-local-rule": ["3 feet across", "2 feet high", "at least 50 feet", "wire mesh cover", "clean seasoned wood", "15 feet from structures", "36 inches or less", "42-inch pit counts as open burning", "required except at single-family homes"],
  "va-lexington-local-rule": ["private premises", "an attendant", "75 feet", "designated time"],
  "va-goochland-local-rule": ["8 by 8 by 8 feet", "Only residential piles smaller than", "Call the Sheriff at 804-556-5348 before burning", "4 p.m.–midnight", "300 feet from neighbors’ occupied buildings", "never under 50 feet", "RPUD and MPUD", "carries smoke to others’ buildings or roads", "Attend the fire until it is out", "1,000 feet from structures and 100 feet from woods"],
  "va-emporia-local-rule": ["fire or smoke hazard", "continuously", "completely after use", "Fire Chief and fire official"],
  "va-campbell-local-rule": ["50 feet from structures", "300 feet of flammable material", "before 4 p.m.", "after midnight"],
  "va-blacksburg-local-rule": ["Report planned open burning", "non-emergency line", "before lighting", "even overnight"],
  "nv-named-residential-burning-areas": ["All open burning must be attended and controlled at all times", "concurrence"],
  "nv-ely-open-burning": ["sunrise to noon", "no visible smoke after 1 p.m.", "above 15 mph are forecast", "25 feet", "one weed pile"],
  "ut-wayne-burn-permit-season": ["only when conditions are favorable", "proper clearing index", "prevent escape", "advance notice to Public Safety Dispatch"],
  "ut-salt-lake-city-open-burning": ["3 feet across and 2 feet high", "25 feet", "portable outdoor fireplaces", "15 feet away"],
  "ut-box-elder-burning-permit": ["March 30–May 30", "8 a.m.–6 p.m.", "an hour before sunset", "Sundays", "county fair week"],
  "tx-copperas-cove-open-burning": ["No recreational fires", "objectionable or unsafe", "approved, screened containers", "3 feet across and 2 feet high"],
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
  "va-waynesboro-local-rule": ["10 working days", "5 by 5 by 5 feet", "300 feet", "October 15–December 15", "even with a permit", "must be 15 feet away", "Attend every fire", "Hazardous conditions or a city burn ban bar open burning even with a permit"],
  "va-suffolk-local-rule": ["before 4 p.m.", "including recreational fires", "5 by 5 feet", "more than 25 feet", "Bonfires need a permit"],
  "va-salem-local-rule": ["5 by 5 feet", "3 hours", "25 feet", "between midnight and 4 p.m.", "Attend them constantly", "Smoke complaints also end a fire", "don’t burn between midnight and 4 p.m."],
  "va-rockingham-local-rule": ["10 minutes", "50 feet", "300 feet", "4 p.m.", "after midnight"],
  "va-prince-william-local-rule": ["72 hours", "before and after", "February 15–April 30", "May–September", "1,000 feet from occupied buildings", "300 feet from woodland", "50 feet from structures", "need 25 feet", "Attend every fire", "703-792-6500"],
  "va-hanover-local-rule": ["urban service area", "R-1 through R-6 and RS", "Fire Marshal approval"],
  "va-hampton-local-rule": ["3 feet by 2 feet", "at least 24 hours", "longer if ordered"],
  "va-fairfax-local-rule": ["May through September", "owner’s permission", "3 feet across", "25 feet", "AQI exceeds 150", "even with a permit", "within 300 feet of woods, brush or dry grass is limited to 4 p.m.–midnight", "constant attendance"],
  "va-appomattox-town-local-rule": ["4 p.m.–midnight", "first week of February", "last week of November", "curbside", "prohibits open burning except", "written permission", "750 feet", "Never burn household trash", "spark arrestor", "1,250 feet from schools", "property lines"],
  "ut-stansbury-open-burning": ["in-ground fire pit", "above-ground fireplace", "weeds, leaves"],
  "tx-santa-fe-permit": ["until the Fire Marshal confirms", "posted start and finish times conflict", "15 feet", "property lines"],
  "tn-milan-rule": ["4:30 p.m.", "50 feet", "100 feet", "three days’ notice", "no open burning without a city permit", "not leaves, grass, stumps, trash or off-site branches", "144 cubic feet", "21 or older"],
  "tn-madison-rule": ["75 feet", "woodland", "Stay until the fire is out"],
  "tn-lewisburg-rule": ["one day", "over 10 mph", "12 by 12 feet", "more than 50 feet", "Never leave the fire, stay within 50 feet of it", "when the chief finds the weather adverse", "extinguishing equipment"],
  "tn-davidson-rule": ["under 3 inches", "commercially cut", "days and hours set by the Director", "no rubber or plastics", "Metro Fire Marshal’s jurisdiction"],
  "tn-clarksville-rule": ["one pile at a time", "under 5 feet", "after 7 a.m.", "15 mph March 15–October 14", "10 mph October 15–March 14", "connected hose that reaches", "clear 10 feet", "931-645-7454"],
  "sd-beadle-notification": ["Fire Weather Watch", "no burn barrel fires", "Very High or Extreme", "again once the fire is out", "quarter-inch"],
  "sd-brookings-city-controlled-burn": ["During a burn ban, no burning without a permit from the fire department"],
  "sd-brown-controlled-burn": ["No open fires anywhere in the county", "Very High or Extreme", "not from the fire danger ban", "firebreak", "Fire Danger Emergency", "burning off land", "forecast weather"],
  "sd-brule-burn-plan": ["before a burn can be done", "rubber, tires, tar paper and asphalt shingles"],
  "sd-butte-open-burn-permit": ["Never leave an approved burn unattended", "up to 6 feet across"],
  "sd-hayti-fire-pits": ["natural firewood or commercial logs", "4 feet across", "10 feet", "until the fire is out", "ban fire pits", "when weather or local conditions make it hazardous", "No burning from 2 a.m. to 7 a.m."],
  "sd-hughes-controlled-burn": ["date, time and place", "again when it is complete", "Check with county emergency management"],
  "sd-hutchinson-notification": ["During a county burn ban, no burning is allowed, even in a container", "lid and proper ventilation"],
  "sd-madison-open-burning": ["leaves, yard waste, tree limbs", "ready", "until the fire is out", "10 feet of a structure", "rated at least 4-A"],
  "sd-mccook-controlled-burn": ["No open burning outside municipalities during a Red Flag Warning", "Very High or Extreme", "Fireworks count"],
  "sd-mobridge-controlled-burn": ["any material", "three-mile", "lists no campfire or fire pit exception"],
  "sd-sioux-falls-burning": ["3 feet across and 2 feet high", "15 feet", "firewood or charcoal", "until the fire is out", "manufactured fireplace"],
  "sd-watertown-permit": ["3 feet across and 2 feet high", "10 feet from structures and property lines", "An adult must attend"],
  "tn-alcoa-rule": ["inspects", "Burn only wood products", "Stay until the fire is out", "power lines", "Complaints"],
  "tn-ashland-rule": ["only natural vegetation", "No household trash"],
  "tn-athens-rule": ["No burning after dark unless", "No leaves, paper, cardboard", "10 cubic yards"],
  "tn-baneberry-rule": ["year-round", "October 15 to May 15", "state forestry permit", "half-inch mesh"],
  "tn-baxter-rule": ["10 mph or more", "50 feet", "constant supervision", "out by dusk", "fire chief’s approval", "gasoline, heavy oil, plastic or rubber"],
  "tn-columbia-rule": ["3 feet high and 3 feet at the base", "at least 50 feet", "an hour before sunset", "48 hours", "prohibits most open burning"],
  "tn-dickson-rule": ["No permits during a burn ban", "grown on your property", "nuisance"],
  "tn-fayette-rule": ["all burning in Fayette County needs a permit", "strictly prohibited"],
  "tn-gallatin-rule": ["only yard rakings and brush", "that day only", "Ask the department before any other fire"],
  "tn-hamilton-season-rule": ["No open burning in Hamilton County from May 1 through September 30", "No garbage, plastics, painted wood", "non-manufactured", "Check the bureau’s daily decision", "less than two acres"],
  "tn-kingsport-rule": ["any open burning", "valid only for the date", "three business days"],
  "tn-knox-rule": ["Never burn leaves", "under 3 inches", "144 cubic feet", "9 a.m. to 3 p.m.", "out by 4 p.m.", "No open burning on air pollution action days or in adverse weather, even with a permit", "established home, farm or church", "construction sites", "Inside Knoxville, burning any solid waste, including yard waste, is banned"],
  "tn-lebanon-rule": ["No burning on Sundays or major U.S. holidays", "10 mph", "48 hours", "suspends permits"],
  "tn-lenoir-city-rule": ["Any outdoor burning", "recreational fire ring or small fire pit"],
  "tn-sevierville-rule": ["winds over 5 mph", "An adult must be on site", "accelerants", "need no city permit", "state permits"],
  "tn-shelby-rule": ["Code Orange or worse, or is forecast to be, even with a permit"],
  "tn-tiptonville-rule": ["no more than 24 hours before", "50 feet", "attended at all times", "an hour after sunset", "Never burn garbage"],
  "tn-white-house-rule": ["two days", "winds above 7 mph", "150 cubic feet", "25 feet", "No leaves", "until it is out", "shut-off nozzle", "sole duty"],
  "tn-springfield-rule": ["Any open burning", "Never burn household garbage, cardboard, painted or pressure-treated lumber", "only in daylight"],
  "va-roanoke-county-local-rule": ["No open burning May 1–September 30", "no burn permits", "anyone who wants to burn"],
  "tn-jonesborough-rule": ["Any open burning in town needs a permit", "bans may be enforced", "Never burn treated lumber"],
  "sd-day-controlled-burn": ["During a declared fire danger emergency, no open burning in unincorporated areas", "not from the emergency ban", "fire chief, approved by the county board", "Campfires, small fires in burn barrels"],
  "sd-miner-notification": ["Red Flag Warning", "Very High or Extreme", "No burn barrel fires, and no open fires outside municipalities", "campground", "605-772-4501", "15 feet of clearance", "unless the county board bans fires there too"],
  "sc-beaufort-permit": ["First-time permits require inspection", "one pile", "3 feet across", "50 feet from property lines", "15 feet"],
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
  "mt-rule-mccone-dispatch": ["immediately before", "After dusk", "No burning on Red Flag days", "calm days only"],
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
  "az-desert-hills-burn-validation": ["8 a.m. to 3 p.m.", "May 1", "confirm the end date", "one pile at a time"],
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
  "nh-hanover-snow-rule": ["less than 6 inches", "after 5 p.m.", "Fire Warden", "steady, soaking rain"],
  "nh-sullivan-warden-rule": ["100 feet", "Category 2 and 3", "5 p.m.–9 a.m.", "Class 3", "under 5 inches", "suppression equipment"],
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

// A long summary must not bury the strictest limit below the exceptions.
const openings = {
  "sd-brown-controlled-burn": "No open fires anywhere in the county",
  "sd-hayti-fire-pits": "No burning from 2 a.m.",
  "tn-knox-rule": "No open burning on air pollution action days",
  "va-arlington-local-rule": "No burning leaves or yard waste",
  "va-chesapeake-local-rule": "No burning in high wind, low humidity or a Red Flag Warning",
  "va-harrisonburg-local-rule": "February 15–April 30, fires may burn only between 4 p.m. and midnight",
  "va-richmond-local-rule": "Call the Fire Marshal’s Office at 804-646-6640",
  "va-virginia-beach-local-rule": "Burn barrels are prohibited",
  "va-winchester-local-rule": "Burning yard waste, stumps or trash is prohibited",
  "sd-day-controlled-burn": "During a declared fire danger emergency, no open burning",
  "sd-miner-notification": "No burn barrel fires",
  "va-roanoke-county-local-rule": "No open burning May 1–September 30",
  "va-fairfax-local-rule": "No controlled burning",
};
for (const [id, opening] of Object.entries(openings)) {
  test(`${id} opens with its strictest limit`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response("Forbidden", { status: 403 }));
    try {
      const { rows } = await source.fetch({ now: new Date("2026-12-29T21:00:00Z") });
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.note.startsWith(opening)).toBe(true);
    } finally {
      fetch.mockRestore();
    }
  });
}

// A city can leave its permit headline intact and change the conditions below it.
const editedTerms = {
  "sd-brookings-city-controlled-burn": ["no burning is allowed without a permit", "some burning is allowed without a permit"],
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

// These backups publish their own summary, so the conditions above never reach it.
const backupConditions = {
  "va-james-city-local-rule": ["jcc-code-9-3-2026-12-15.html", ["prohibits most yard-waste burning", "zoned A-1", "5 by 5 by 5 feet", "1,000 or 2,000 feet", "approved pit", "25 feet", "4 p.m.–midnight"]],
  "va-roanoke-city-local-rule": ["roanoke-parks-burning-2026-12-15.pdf", ["at least 25 feet", "never household or yard debris", "a screen", "15 feet"]],
};
for (const [id, [fixture, phrases]] of Object.entries(backupConditions)) {
  test(`${id} gives its conditions when the other official copy answers`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const bytes = readFileSync(new URL(`../va/fixtures/${fixture}`, import.meta.url));
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input?.url ?? input).startsWith(source.sourceUrl) ? new Response("Forbidden", { status: 403 }) : new Response(bytes));
    try {
      const { rows } = await source.fetch({ now: new Date("2026-12-29T21:00:00Z") });
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(row.status).toBe("restricted");
        expect(row.sourceUrl).not.toBe(source.sourceUrl);
        for (const phrase of phrases) expect(row.note).toContain(phrase);
      }
    } finally {
      fetch.mockRestore();
    }
  });
}
