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

/** December 31, 2026, or an hour after the rule's review once that is renewed past it. */
const winterAfter = (reviewedAt) => new Date(Math.max(Date.parse("2026-12-31T21:00:00Z"), Date.parse(reviewedAt) + 3_600_000));

// The content hash cannot catch an omission in the text the reader sees.
// Check the conditions in the publisher and reviewed paths at the same time.
const conditions = {
  "wi-trempealeau-caledonia-burn-permit": ["apply for a permit", "715-538-4351", "before lighting it and again when it is finished"],
  "wi-tomah-town-dispatch-notice": ["608-269-8712", "whenever you burn", "daily burning restrictions", "does not say whether a permit is needed"],
  "wi-potawatomi-camping-fire-rule": ["within 30 miles", "tribally provided fire ring", "Never leave a fire or grill unattended", "remote site"],
  "wi-pierce-yard-waste-notice": ["Department of Solid Waste", "unpainted and untreated", "safe wind and weather", "Unlicensed burning barrels", "Local prohibitions and permit rules"],
  "wi-oconto-recycling-burning-rule": ["except by households", "clean untreated wood", "DNR or municipal burning ban", "garbage or recyclables is prohibited", "local and state fire rules"],
  "wi-kewaunee-outdoor-burning-rule": ["outside incorporated municipalities", "safe wind and weather", "local and state fire rules", "recyclable paper", "written DNR approval", "burn barrel or campfire"],
  "wi-medford-burn-permit": ["campfires and small bonfires", "sketch of the burn plan", "void during a DNR burning ban", "windy or dry weather", "on hand at all times"],
  "wi-fountain-city-burn-permit": ["one business day", "wait until you receive the permit", "100 square feet", "608-685-4433", "even with a permit", "painted or treated wood"],
  "wi-shawano-city-burning": ["30 feet of clearance", "15 feet from lot lines", "3 feet across", "hose or extinguisher", "Fire Chief may prohibit any open fire"],
  "wi-montello-burning-rule": ["other than campgrounds", "public street", "25 feet from buildings", "covered wire burner, basket or metal enclosure", "Attend the fire constantly", "Mayor may declare a burning ban"],
  "wi-marinette-recreational-permit": ["Marinette requires a city recreational-fire permit", "Before every fire", "untreated wood", "up to 3 feet across", "15 feet", "age 18 or older", "wind would carry smoke or embers", "within 10 feet", "under park rules", "one- and two-family residences", "owner’s written permission", "obey it and any DNR ban"],
  "wi-manitowoc-city-burning": ["30 feet of clearance", "up to 3 feet across", "25 feet from structures", "portable pits 10 feet", "10 feet from fences or overhangs", "6 feet from lot lines", "Fire Chief may prohibit any open fire", "2 feet above the pit"],
  "wi-green-bay-open-fire-rule": ["Green Bay prohibits burning leaves, yard waste and brush. No fires in wind over 10 mph or during a Fire Chief ban", "one- and two-family homes", "clean, dry wood", "3 feet across", "25 feet", "15 feet if none are given", "age 18 or older", "with water, a hose or an extinguisher"],
  "wi-west-allis-burning-rule": ["metal hood and screen", "never 11 p.m.–8 a.m.", "porch or deck", "within 10 feet", "direct view at all times", "Fire Chief burning ban"],
  "wi-menomonee-falls-burning-rule": ["10 a.m.–6:30 p.m. on Tuesdays, Thursdays and Saturdays", "50 feet from structures", "5 feet across", "noon–11 p.m.", "No outdoor fires in high winds, drought", "18 inches high", "ring up to 3 feet across", "fireplace 20 feet away"],
  "wi-park-ridge-burn-permit": ["requires a Stevens Point Fire Department permit", "only for the day of the burn", "4–9 p.m. only", "30 feet from structures", "4 by 4 by 3 feet", "36 inches", "20 feet from structures and 15 feet from lot lines", "over 9 mph", "DNR burning ban", "never in a street right-of-way", "nonflammable ring"],
  "wi-somerset-village-burning": ["bans burn barrels and burning construction debris", "Open burning needs a Fire Chief permit", "4 by 4 by 3 feet", "50 feet from structures", "age 16 or older", "clean wood only", "25 feet from structures", "No burning is allowed during a Fire Chief ban", "prior written approval and a permit", "Never burn trash, recyclable paper"],
  "wi-somers-village-burn-permit": ["Somers requires an annual burning permit for open burning and bans burn barrels", "every day before burning", "April 15–May 15 and October 15–November 30", "Stay 25 feet from buildings", "age 18 or older", "village and DNR bans and ozone action days", "daylight only", "4 by 4 by 4 feet and fields need an inspection first", "Bonfires need the chief’s approval", "from the same property", "never start a fire with flammable liquids"],
  "wi-vilas-lincoln-commercial-burning": ["construction debris, industrial waste", "Confirm any exception", "Residential burning must follow town and state rules"],
  "wi-onalaska-burning-rule": ["prohibits open burning and controlled burns", "training burns are excepted", "before lighting one"],
  "wi-marshfield-town-burn-permit": ["in person", "only a sample", "before lighting", "Ask the department whether a fire pit needs a permit"],
  "wi-fort-atkinson-burning-review": ["only with Fire Department approval", "before lighting", "Ask the department"],
  "wi-chetek-yard-waste-permit": ["715-924-4598", "give the Barron County Sheriff your address and burn times", "age 18 or older", "approved ring and no more than 3 feet wide and high", "15 feet", "permit for brush, leaves and small bonfires", "Keep fires 15 feet from anything combustible"],
  "wi-black-river-falls-burn-permission": ["Fire Chief permission", "In city parks", "designated fireplaces or personal grills", "unattended"],
  "wi-weyauwega-burning-rule": ["bans burn barrels and outdoor wood furnaces", "only 5–10 p.m.", "constant adult supervision", "5 p.m.–2 a.m.", "25 feet from structures and lot lines", "prior written approval"],
  "wi-richland-center-burning-rule": ["prohibits burning leaves, weeds, brush", "untreated wood up to 24 inches long", "36 inches", "15 feet", "4 feet", "connected garden hose", "DNR emergency burning restrictions"],
  "wi-platteville-burn-permit": ["without a Fire Chief permit", "Burn barrels", "inside a fire pit or freestanding fireplace", "flames up to 4 feet", "clean wood or charcoal", "3 feet across", "15 feet from structures", "10 feet from lot lines", "age 18 or older", "declared fire emergency bans all open flames"],
  "wi-ashland-city-burn-permit": ["bans burn barrels", "only for farming in agricultural zones or new construction in industrial zones", "Get the chief’s approval before burning brush", "3 feet wide", "10 feet from property lines", "25 feet", "age 18 or older", "Burning bans override", "Bonfires need the chief’s approval", "Keep every fire 10 feet from property lines", "Never burn trash or painted or treated wood"],
  "wi-burlington-town-burning-rule": ["prohibits open burning except from noon to 7 p.m.", "at all times", "30 feet from any structure", "current ban panel"],
  "wi-waushara-outdoor-burning-rule": ["January through May", "Waushara County requires a DNR or fire-warden permit", "must be confined", "bonfires need fire chief approval", "age 18 or older", "air quality watch or advisory days", "Other DNR permit rules", "Never burn garbage"],
  "wi-vernon-outdoor-burning-rule": ["250 feet from buildings on other properties", "25 feet", "start in daylight", "must also be confined", "age 18 or older", "weeds or brush on farmland must be reported first", "Emergency restrictions", "Never burn garbage"],
  "wi-germantown-burn-barrel-permit": ["DNR burning permit", "completely snow-covered", "annual fire-warden permit", "250 feet", "cannot serve a business", "Never burn garbage, plastic or treated wood", "must be confined"],
  "wi-pacific-burn-notice": ["annual DNR burning permit", "only 6 p.m.–midnight", "608-742-2172", "608-742-4166", "1-888-947-2876", "not allowed during emergency burn restrictions"],
  "wi-princeton-burning-rule": ["only 5–9 p.m.", "wind under 10 mph", "water available", "4 feet across", "25 feet from structures", "age 16 or older", "32 inches across", "15 feet from structures and lot lines", "out by midnight", "Bonfires need the Fire Chief’s prior written approval"],
  "va-chesterfield-local-rule": ["at least 50 feet", "300 feet", "500 feet", "8 by 6 by 4 feet", "5 by 5 by 5 feet", "property-maintenance piles 500 feet"],
  "va-james-city-local-rule": ["5 by 5 by 5 feet", "prohibits most yard-waste burning", "zoned A-1", "platted subdivisions"],
  "va-king-george-local-rule": ["demolition debris", "540-775-2049", "at least 50 feet", "between 4 p.m. and midnight", "1,000 feet of a school", "burn ban", "attend every fire", "water or an extinguisher ready", "no flammable liquids"],
  "va-new-kent-local-rule": ["can’t spread", "between 4 p.m. and midnight", "at least 50 feet", "at least 14 days"],
  "va-shenandoah-local-rule": ["land-clearing debris also needs a permit", "Red Flag Warning", "before 4 p.m.", "50 feet"],
  "va-york-local-rule": ["all open burning except leaves", "on their own property"],
  "va-charlottesville-local-rule": ["at least 15 feet", "at least 10 feet", "chimney or screen"],
  "va-chesapeake-local-rule": ["roadside ditches", "All land-clearing and commercial burning needs", "50 feet from structures", "within 100 feet", "high wind, low humidity", "4 p.m.–midnight", "24 hours", "Burn barrels need a covering screen and 15 feet", "Without a Fire Marshal permit, homeowners can burn only leaves"],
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
  "wa-grant-urban-debris": ["Moses Lake, Coulee City, Coulee Dam", "Warden and Wilson Creek"],
  "or-boardman-open-burning": ["closes burning every year from June 15 through October 1", "541-676-5317 before you light"],
  "or-union-burning-permit": ["all open burning outside city limits", "must still follow the county’s safety restrictions"],
  "or-yachats-open-burning": ["bans agricultural, commercial, construction, demolition, domestic and industrial", "permitted by the rural fire district", "never a burn barrel"],
  "id-nez-perce-reservation-permits": ["During a burn ban, no burning is allowed, including camp and recreational fires", "Only cultural or traditional fires are exempt", "must also get any fire safety permit"],
  "wa-adams-district-5-permit": ["required to burn on property inside", "509-488-2951", "before lighting any fire, including a recreational one"],
  "wa-columbia-garfield-urban": ["Dayton, Starbuck, Pomeroy", "yard debris in a recreational fire", "burn barrel is illegal"],
  "wa-ferry-pend-oreille-stevens-urban": ["Addy, Chewelah", "Usk, Valley", "yard debris in a recreational fire", "burn barrel is illegal"],
  "wa-klickitat-white-salmon-permits": ["inside city limits", "509-493-2996 before lighting any fire, including a recreational one"],
  "wa-northwest-urban-debris": ["permanent burn bans", "doesn’t limit the bans to certain kinds"],
  "wa-okanogan-city-permit": ["of any kind", "June 1 through September 30, even with a permit", "only leaves, clippings, prunings", "fire chief can close"],
  "wa-whitman-pullman-yard-waste": ["burn ban is in effect", "leaves, garbage and yard waste", "WSU campus", "charcoal grills", "wood-burning campfires", "no date"],
  "or-crook-county-permit": ["Before any outdoor burning, get and read the permit", "until the fire is completely out"],
  "or-klamath-aqz-ordinance": ["Inside the Klamath Falls-area Air Quality Zone", "banned except in a declared burn window", "approved county variance", "decides each day, so check that day’s notice", "no earlier than 8 a.m.", "completely out by 5 p.m.", "equipment to put it out", "only residential yard debris", "can’t burn waste", "fireproof container above the ground", "2 feet across and 2 feet high", "Burn barrels are prohibited"],
  "or-mid-columbia-burn-permits": ["to burn anywhere inside its boundaries", "both inside The Dalles and outside the city", "before lighting any fire, including a recreational one"],
  "or-ontario-burn-permit": ["open burning or a residential burn barrel", "inspect the site before", "541-881-3216", "seven days", "at least 20 feet", "fences, trees and property lines", "at least 10 feet"],
  "id-arco-permits": ["Before any burning in the city", "signed by the fire chief", "when you light the fire and when it’s out", "after dawn", "before dusk", "15 feet", "10 mph or more", "control could be hard", "tires", "Stay until it’s out"],
  "id-blackfoot-registration": ["Register every burn", "closed season", "after dark", "15 mph", "over 18", "if anyone complains"],
  "id-central-fire-registration": ["every day you burn", "DEQ", "by sunset", "75 feet", "20 mph", "over 18", "closed season", "if anyone complains"],
  "id-fort-hall-fire-notice": ["expired December 31, 2026", "Get a current permit", "208-478-3784", "no earlier than 7 a.m.", "half an hour before sunset", "before sunset or by 8 p.m., whichever comes first", "50 feet", "windy, extremely dry", "smoke won’t disperse", "grazing land", "written permission", "Plastic, rubber, roofing", "wet material", "Tribal police dispatch"],
  "id-madison-registration": ["every day you burn", "DEQ", "after dark", "75 feet", "20 mph", "over 18", "closed season", "if anyone complains"],
  "id-mountain-home-permits": ["208-587-2100 before burning yard waste and again", "water source and a shovel", "3 feet across and 2 feet high", "Yard waste in a pit needs a permit", "check for a burn ban", "smoke offends neighbors"],
  "id-payette-city-permits": ["Every fire", "dawn to dusk", "No open burning during the yearly ban, July 1 through October 1 and sometimes earlier", "90°F", "10 mph", "208-642-6006", "18 or older", "inspection"],
  "id-st-maries-permits": ["inside city limits requires a permit", "lists no exceptions"],
  "id-teton-burn-permits": ["208-776-8200 before and after", "after dawn", "before dusk", "50 feet", "over 10 mph", "calendar year", "3 feet across and 2 feet high", "25 feet", "when the fire official prohibits it", "bans burning tires"],
  "id-weiser-burn-notice": ["ask whether the fire district allows it that day", "208-414-2121", "June 1 through October 20"],
  "wi-madison-burn-permit": ["outdoor burning requires a permit", "Confirm any exception", "before burning"],
  "wi-lake-geneva-burning-rule": ["Confirm an exception with the city", "before lighting a cooking fire"],
  "wi-janesville-town-burn-permit": ["trained and insured", "conduct, control and supervise", "more than 25 square feet"],
  "wi-hayward-outdoor-burning-rule": ["30 inches", "clean, dry wood", "extreme fire danger", "Bonfires need written approval"],
  "wi-fond-du-lac-city-burning": ["11 a.m.", "11 p.m. Sunday–Thursday", "night before a federal holiday", "6 feet", "25 feet", "10 feet", "never leaves", "dug, lined pit up to 36 inches across", "wind carries embers or smoke", "Bonfires need Fire Chief approval", "Brush needs a permit and is only for land development"],
  "wi-dodgeville-town-burn-notice": ["even when no town permit is needed", "separate state permits", "completely out before leaving"],
  "wi-darlington-burning-rule": ["Never burn leaves, yard waste", "treated or painted wood", "3 feet across", "25 feet from property lines and structures", "age 18 or older", "hose or extinguisher", "completely out", "Fire Chief may prohibit all fires"],
  "wi-centuria-burning-rule": ["4 feet across", "25 feet", "clean wood only", "out by 11 p.m.", "needs a Fire Chief permit", "4 by 4 by 3 feet", "50 feet from structures", "prior written approval", "age 16 or older"],
  "wi-beaver-dam-town-burn-permit": ["fire department permission", "Fire Chief or DNR ban", "air quality watch or advisory", "50 feet from anything combustible", "200 feet", "250 feet with a burn barrel", "daylight only", "confined in a ring or pit", "Bonfires need the chief’s approval", "age 18 or older", "until the fire is cold", "Yard burns and bonfires must also be 200 feet"],
  "wi-bayfield-city-ordinance": ["designed for cooking", "prior written approval", "prohibit any fire"],
  "wi-appleton-fireplace-permit": ["inspection of both the appliance and the site", "approval", "Nuisance complaints"],
  "ny-newark-burning": ["Planned Unit Development", "3 feet across", "150 feet", "outside the development", "supervision"],
  "wa-yakima-residential-burning": ["including recreational ones, during any stage of burn ban", "within 50 feet", "urban growth areas", "Daylight only", "only natural vegetation", "Burn barrels, manufactured backyard devices", "are prohibited"],
  "wa-spokane-land-clearing": ["residential project", "forest fire hazard", "confirm that classification", "Parcel size alone"],
  "wa-lincoln-residential-notice": ["509-725-3501 before burning", "burned there by the owner or a designee", "4 by 4 by 3 feet", "air pollution episodes"],
  "wa-asotin-controlled-burning": ["the chief can stop any burn", "only April 1–May 31 and October 15–December 15", "509-243-2002", "all embers by 4 p.m.", "50 feet", "4 by 4 by 3 feet", "air-quality"],
  "va-william-and-mary-local-rule": ["in writing", "7 business days", "more than 25 feet", "fire extinguisher training"],
  "va-stafford-local-rule": ["at least 10 days", "4 p.m.–midnight", "18 or older must stay", "50 feet from structures", "300 feet from neighbors’ occupied buildings", "Never burn trash or construction debris", "Urban Services Area", "540-658-4440", "limited to 3 hours"],
  "va-loudoun-local-rule": ["3 feet across", "2 feet high", "at least 50 feet", "wire mesh cover", "clean seasoned wood", "15 feet from structures", "36 inches or less", "42-inch pit counts as open burning", "required except at single-family homes"],
  "va-lexington-local-rule": ["private premises", "an attendant", "75 feet", "designated time"],
  "va-goochland-local-rule": ["8 by 8 by 8 feet", "Residential piles smaller than", "Call the Sheriff at 804-556-5348 before burning", "4 p.m.–midnight", "300 feet from neighbors’ occupied buildings", "never under 50 feet", "RPUD and MPUD", "carries smoke to others’ buildings or roads", "Attend the fire until it is out", "1,000 feet from structures and 100 feet from woods", "In other districts, stay 50 feet"],
  "va-emporia-local-rule": ["fire or smoke hazard", "continuously", "completely after use", "Fire Chief and fire official"],
  "va-campbell-local-rule": ["50 feet from structures", "300 feet of flammable material", "before 4 p.m.", "after midnight"],
  "va-blacksburg-local-rule": ["Report planned open burning", "non-emergency line", "before lighting", "even overnight"],
  "nv-named-residential-burning-areas": ["All open burning must be attended and controlled at all times", "concurrence"],
  "nv-ely-open-burning": ["sunrise to noon", "no visible smoke after 1 p.m.", "above 15 mph are forecast", "25 feet", "one weed pile", "under 1 inch thick", "water and a tool ready"],
  "ut-wayne-burn-permit-season": ["only when conditions are favorable", "proper clearing index", "prevent escape", "advance notice to Public Safety Dispatch"],
  "ut-salt-lake-city-open-burning": ["3 feet across and 2 feet high", "25 feet", "portable outdoor fireplaces", "15 feet away"],
  "ut-box-elder-burning-permit": ["only for March 30–May 30", "below 500 unless the Fire Marshal allows it", "8 a.m.–6 p.m.", "an hour before sunset", "Sundays", "county fair week", "Burn barrels are not allowed"],
  "tx-copperas-cove-open-burning": ["No recreational fires", "objectionable or unsafe", "approved, screened containers", "3 feet across and 2 feet high", "15 feet from structures and anything that can burn", "Attend until out", "recognized forestry, range or wildlife management and for disease or pest control"],
  "nd-lisbon-fire-warden": ["approved screened metal receptacles", "time and weather", "daylight and constant adult attendance"],
  "co-summit-backyard-fire": ["Get a permit before any recreational or backyard campfire", "each of its towns", "on/off switch do not need one", "Ask your local fire district"],
  "co-yuma-washington-notice": ["can report a controlled burn", "we suggest calling before you light it"],
  "co-alamosa-city": ["prohibits open burning, including leaves and yard waste", "trash, plastic or treated wood is always prohibited", "written permission", "10 feet from combustibles", "1 foot high and 2 by 8 feet", "burn ban overrides every exception"],
  "co-eagle-open-fire": ["before burning", "enclosed fire pit", "fire restrictions can still limit or prohibit burning"],
  "mo-maysville-local-rule": ["Only yard waste may be burned", "permit from City Hall", "8 a.m. to 6 p.m.", "before burning begins"],
  "mo-milan-local-rule": ["No burning during a city burn ban", "by dusk", "only on the property where it originated", "tires, plastics and treated wood", "find it hazardous"],
  "mo-stockton-local-rule": ["at least one adult over 18", "6 a.m.–9 p.m."],
  "mo-new-london-local-rule": ["completely out by 6 p.m.", "15 feet", "24 feet across and 6 feet high", "age 16 or older", "refuse or revoke permits in dangerous weather", "Ask whether you need one"],
  "mo-lockwood-local-rule": ["Do not burn in windy or extremely dry conditions", "Paper, garbage, tires", "burn barrels are prohibited"],
  "mo-battlefield-local-rule": ["Outside Battlefield city limits", "200-yard", "each burn day", "completely out by 4 p.m."],
  "mn-pennington-thief-river-falls-local-rule": ["fully out by 8 p.m.", "5 feet", "public property or riverbanks", "City Council extension", "rubbish, trash or other material is prohibited", "218-681-3943", "2 feet high, 25 feet from structures", "before any fire", "an adult attending until out"],
  "mi-thomas-township-burning": ["inside a barbecue pit", "small recreational fire inside a pit or approved burning container"],
  "ia-rule-clinton": ["landscape waste, tree trimmings, farm structures, yards", "name and phone", "exact location, date and time", "adult must attend", "nuisance fires"],
  "az-superstition-open-burn-permits": ["Area A prohibition", "throughout the district", "May 1–September 30", "Do not burn household trash"],
  "wi-township-fire-burn-permit": ["where the material was generated", "completely out by midnight", "Confirm any cooking or recreational exception"],
  "wi-tomahawk-open-burning-approval": ["wind exceeds 9 mph", "4 feet by 3 feet high", "25 feet from structures", "15 feet in an approved burner", "when the chief forbids it", "age 16 or older", "until out"],
  "wi-spring-brook-dispatch-notice": ["permit agent first", "one fire on its issue date", "conflicting end times", "can stop all open burning and suspend permits", "contact rule lists no campfire exception"],
  "wi-sheboygan-town-burning": ["250 feet", "another property", "4–9 p.m.", "until cold", "no open burning during a Fire Chief or DNR burning ban", "must be confined in a ring", "25 feet from anything combustible", "age 18 or older", "Bonfires must be confined too and keep the 250-foot distance"],
  "wi-racine-city-burning-rule": ["3–11 p.m.", "3 feet across", "10 feet", "gusts over 15 mph", "ozone alerts", "burn bans", "Never leave a fire unattended", "bonfires need a Fire Prevention Bureau permit"],
  "wi-prairie-du-chien-burn-permit": ["prior written approval to burn leaves or refuse", "36 inches", "4 feet", "15 feet", "adult supervision", "voids permits and stops recreational fires too"],
  "wi-park-falls-burning-rule": ["must be attended and contained", "Ask the Fire Chief whether yours needs a permit", "street, curb, gutter or sidewalk", "Grass may be burned only for environmental management", "chief can prohibit bonfires"],
  "wi-oshkosh-outdoor-burning": ["screens and covers", "15 feet", "lot lines", "responsible adult", "completely out"],
  "wi-monroe-city-burn-permit": ["clean wood", "halt open burning for weather", "suspend permits already issued"],
  "wi-menominee-nation-burn-permit": ["solely for personal warmth", "out before leaving"],
  "wi-grantsburg-burning-rule": ["Village Board dates and times", "adult within 50 feet", "Grass clippings are not included", "4 by 4 by 3 feet", "50 feet from structures", "clean wood only", "4 feet across", "25 feet from structures", "out by midnight", "ban all open burning", "Other open burning needs a permit, and bonfires need Fire Chief approval", "age 16 or older"],
  "wi-door-county-burn-permit": ["100 feet from buildings on other properties", "25 feet from anything combustible", "county, Fire Chief or DNR burning ban", "ozone action day", "age 18 or older", "confined in a ring or pit", "Bonfires need the chief’s approval", "town ordinance controls"],
  "wi-colby-burn-permit": ["one-time permit", "compliant campfires are permit-exempt", "suspend existing permits"],
  "wi-baraboo-burning-rule": ["City Clerk", "at least 7 calendar days", "5.09(2)"],
  "wa-wahkiakum-burn-notice": ["Before any burning, call the Wahkiakum County Sheriff’s Office at 360-795-3242", "give your address", "daily burn site list"],
  "wa-snohomish-residential-permits": ["requires a permit", "inside a fire protection district", "outside both urban growth areas"],
  "wa-skamania-burn-permits": ["grown and cut on the property", "permanent no-burn areas", "banned July through September", "Dates can vary by county"],
  "wa-lewis-open-burning-permits": ["garbage, paper or other refuse", "year-round, even with a permit"],
  "wa-cowlitz-outdoor-permits": ["completed general permit on site", "10 feet in diameter", "Larger piles require a Department of Natural Resources permit"],
  "wa-clark-outdoor-permits": ["does not permit outdoor burning during the summer", "Confirm the exact dates"],
  "va-wintergreen-local-rule": ["without exception", "campfires", "almost all in-ground pits", "A screen alone"],
  "va-waynesboro-local-rule": ["10 working days", "5 by 5 by 5 feet", "300 feet", "October 15–December 15", "even with a permit", "must be 15 feet away", "Attend every fire", "Hazardous conditions or a city burn ban bar open burning even with a permit", "Ceremonial bonfires"],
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
  "tn-davidson-rule": ["Recreational and ceremonial fires need a Fire Marshal permit", "plastics, rubber or similar refuse", "approved device, an approved site", "both the health department’s Director and the Fire Marshal", "no other practical, safe and lawful way", "no general exception for burning leaves at home"],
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
  "tn-knox-rule": ["Never burn leaves", "under 3 inches", "144 cubic feet", "9 a.m. to 3 p.m.", "out by 4 p.m.", "No open burning on air pollution action days or in adverse weather, even with a permit", "established home, farm or church", "construction sites", "Inside Knoxville, burning any solid waste, including yard waste, is banned", "50 feet from structures", "never leave a fire"],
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
  "sc-beaufort-permit": ["First-time permits require inspection", "one pile", "3 feet across", "50 feet from property lines", "15 feet", "notarized permission", "Attend it constantly", "No flammable liquids", "each burn day to make sure burning is allowed"],
  "pa-tamaqua-burning": ["dawn to dusk", "50 feet", "moratorium", "until the fire is cold", "barred during fire chief, county or state bans", "Bonfires need Fire Chief approval", "where it was generated"],
  "pa-port-royal-burning": ["8 a.m. to midnight", "burn bans apply to all fires", "10 feet", "30 days", "Wednesday 8 a.m.–4 p.m. or Saturday 8 a.m.–noon", "extinguishing equipment", "must be contained in an appliance", "No burn barrels", "The code conflicts on gas recreational fires, so ask the borough first"],
  "pa-loyalsock-burning": ["20 feet", "but not newspaper, cardboard or other recyclables", "weekdays from sunrise to sunset", "in a screened container with an adult attending", "need township and fire company approval", "homes lack public sewer or water", "300 feet from adjoining inhabited structures and 20 feet"],
  "or-roseburg-open-burning": ["No outdoor fire without a permit", "occupied home with the owner’s permission", "Burn barrels and burning garbage or household waste are prohibited", "at most two weeks", "before dark", "unless the permit expressly allows longer", "connected hose", "25 feet from structures and fences", "3 feet across and 2 feet high"],
  "ny-north-hempstead-open-fires": ["25 feet", "10 feet", "metal container", "adult"],
  "ny-geneseo-burning": ["6 a.m. to 11 p.m.", "gas, charcoal or burnable wood", "responsible adult"],
  "ny-canandaigua-burning": ["recreational bonfires", "50 feet", "above 10 mph", "yard cleanup waste", "adult must attend until out with water, a rake and a shovel", "No permit is needed for barbecue grills", "Put out any fire when", "leaves, household garbage or construction debris"],
  "nv-tahoe-douglas-burning-permits": ["excess natural vegetation deemed a fire hazard", "safe pile location", "green waste only"],
  "nj-ocean-stafford-burning": ["written request and fee", "at least 10 days", "special permit"],
  "nd-devils-lake-fire-permits": ["at most 3 feet across", "2 feet high", "other uses require"],
  "mt-rule-mccone-dispatch": ["immediately before", "After dusk", "No burning on Red Flag days", "calm days only", "485-3405", "tires, waste oil, roofing", "notice, not permission to burn"],
  "mo-tipton-local-rule": ["25 feet", "property lines", "if a neighbor"],
  "mo-rock-port-local-rule": ["50 feet", "public rights-of-way", "connected hose", "weather bans"],
  "mo-lexington-local-rule": ["Get a Fire Department permit", "ban all burning in severe drought", "5 feet", "hose and rake", "out by 6 p.m.", "site inspection", "Never burn on a public street or sidewalk", "No trash or other solid waste without an approved incinerator"],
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
  "mi-owosso-open-fires": ["Tuesdays and Thursdays", "7 a.m. to 7 p.m.", "noon", "10 p.m.", "midnight", "approved covered container", "3 feet across and 2 feet high", "25 feet", "only clean untreated wood or charcoal, in a fire pit or portable container"],
  "mi-norton-shores-backyard-burning": ["more than 25 feet", "more than 15 feet", "no higher than 2 feet"],
  "mi-newberry-open-burning": ["natural wood or charcoal", "15 feet", "25 feet", "50 feet"],
  "mi-mt-pleasant-outdoor-burning": ["20 feet", "at least 10 days", "high fire risk"],
  "mi-georgetown-yard-waste": ["homeowners", "before burning", "weekday office hours"],
  "mi-flushing-township-debris": ["sunrise to 30 minutes after sunset", "50 feet", "Attend the fire"],
  "mi-eureka-open-burning": ["requires a permit", "each four-day period", "989-831-5253", "8 a.m. to 8 p.m.", "100 feet", "25 feet", "1,400 feet", "campfires included, during burning bans", "campfires are exempt from the permit and hours", "Every open fire needs an adult attending"],
  "mi-eaton-rapids-township-burning": ["Unless the permit says otherwise", "sunrise to sunset", "Air Quality Action Day"],
  "mi-crystal-falls-open-burning": ["advance written approval", "fire department permit", "time, place and conditions"],
  "mi-chesterfield-debris-seasons": ["only in daylight", "completely before sunset"],
  "id-wendell-open-burning": ["10 consecutive days", "sunrise to sunset", "50 feet", "adult", "Using a burn barrel doesn’t make a fire allowed", "illegal to burn"],
  "id-twin-falls-city-permits": ["11:59 p.m. December 31", "8 a.m. to 7 p.m.", "No open fires in wind"],
  "id-jerome-city-permits": ["sunrise to sunset", "10 mph", "3 feet", "2 feet"],
  "id-idaho-city-open-burning": ["early morning or late afternoon", "Boise County Sheriff’s Office at 208-392-4411", "Don’t burn in wind", "covers piled yard debris and burn barrels", "only paper products, under a 1/4-inch mesh screen", "lumber, tree stumps"],
  "ia-rule-marshalltown": ["single-family backyards", "50 feet", "15 feet", "supervise constantly", "Never burn garbage or rubbish", "with fires out by 7"],
  "co-mesa-residential-season": ["March 1–May 31", "September 1–October 30", "In Grand Junction they end earlier, on April 30 and September 30", "under one acre", "one hour before sunset", "invalidate permits", "50 feet from structures", "250 cubic feet", "attend until out", "No trash, treated wood"],
  "co-gilpin-slash": ["slash under 6 inches thick", "No stumps, trash or lumber", "4 inches of snow", "10 mph at ignition", "8 feet across and 6 feet high", "50 feet from structures", "before sunset", "Notify dispatch at 303-582-5511", "No burning on holidays", "Campfires are banned during fire bans or restrictions", "fire districts also require notice", "noncombustible enclosure up to 3 feet across, 25 feet from structures"],
  "az-douglas-open-burn-permits": ["site evaluation", "50 feet", "15 feet", "high fire danger"],
  "az-desert-hills-burn-validation": ["8 a.m. to 3 p.m.", "May 1", "confirm the end date", "one pile at a time", "Never burn trash or oleander", "928-764-3333"],
  "co-custer-open-fire": ["High, Very High or Extreme", "Red Flag Warning or a burn ban", "including agricultural", "separate state permit", "50 feet", "before ignition", "three piles a day", "512 cubic feet", "extinguishing equipment", "by sunset"],
  "co-ouray-city-permit": ["state permit", "each burn", "out by 7 p.m.", "20 feet"],
  "co-archuleta-open-fire": ["is banned during fire restrictions or a Red Flag Warning", "must be put out", "permit or written county agreement first", "970-731-2160 within one hour", "8 × 8 feet and 4 feet tall", "50 feet"],
  "co-clear-creek-slash": ["10 a.m. to 2 p.m.", "fully out by sunset"],
  "co-gunnison-dispatch-notice": ["No burning is allowed during a burn ban or dangerous conditions", "970-641-8200", "when it is finished", "does not issue burn permits", "None are issued in the towns of Crested Butte or Mt. Crested Butte"],
  "co-huerfano-open-fire": ["Get an approved permit first", "48 hours", "5 days", "red flag warning voids it", "Don’t burn on an Ozone Action Day", "719-738-1044", "8 × 8 × 8 feet", "by sunset", "No barrels"],
  "co-las-animas-open-fire": ["during a Red Flag Warning", "existing burns must be put out", "fire restrictions can also prohibit fires", "including campfires", "on the permitted day", "hand tool and extinguisher", "must first notify the fire district and sheriff"],
  "co-limon-controlled-fire": ["and campfires, as controlled burns"],
  "co-mesa-verde-fires": ["generally prohibited", "under its listed conditions"],
  "co-montrose-city-fire": ["outside city limits", "249-9110 before burning and when finished"],
  "co-pueblo-rural-burn": ["583-2876 before and after any fire", "burn address and a phone number"],
  "co-rio-grande-south-fork": ["requires a burn permit within town limits"],
  "co-saguache-town-fire": ["No open fires of any kind on no-burn days", "Immediately before any open fire", "A campfire in a ring or grate", "written approval from all three", "50 feet from structures", "wood only, 15 feet", "charged hose or extinguisher nearby"],
  "id-ammon-permits": ["seven days", "daylight", "50 feet", "over 10 mph", "before and after", "recreational", "208-948-6526 before and after", "never grass clippings, hay, straw", "material from the property", "issued to the landowner"],
  "id-boise-city": ["60 or higher", "even with a permit", "25 feet", "15 feet", "IR1", "Most open burning is prohibited", "High winds", "Burn barrels are illegal", "garbage or lawn clippings", "only firewood"],
  "id-lewiston-open-burning": ["25 feet", "15 feet", "3 feet", "2 feet", "adult", "until out"],
  "id-moscow-yard-waste": ["no burning after dark", "25 feet", "leaves", "grass trimmings", "clean dry wood", "spark"],
  "id-rupert-open-burning": ["50 feet", "inversions", "heavy cloud cover", "high humidity", "daylight", "adult"],
  "mi-bear-creek-outdoor-burning": ["prohibits open burning", "forest land", "Michigan DNR permit"],
  "mi-benzonia-open-burning": ["DNR ban", "25 feet", "50 feet", "18 or older", "until cold"],
  "mi-brighton-township-burning": ["50 feet", "sunrise to sunset", "5 feet", "25 feet", "3 feet", "2 feet", "permit"],
  "mi-cheboygan-city-permits": ["before any open burning", "small piles", "barrels"],
  "mi-clark-open-burning": ["requires a township permit", "calendar year", "on or after May 1", "30 feet", "4 by 4", "No trash or paper", "Burn debris only after 8 a.m. and be completely out by 8 p.m.", "ring 12 inches tall", "For any fire, check Michigan DNR burn status", "cleared 10 feet"],
  "mi-constantine-leaf-burning": ["prohibits burning leaves", "public or private", "October 15 and November 25", "noon through 6 p.m."],
  "mi-dewitt-summer-open-burning": ["14 days", "two acres", "midnight to 6 a.m.", "10 mph", "4 feet across", "25 feet from structures and property lines", "at the rear of the property"],
  "mi-east-lansing-fire-permits": ["R-1 and R-2", "over 15 mph", "state fire ban", "25 feet", "15 feet"],
  "mi-evart-open-burning": ["30 feet", "10 feet", "fire ring"],
  "mi-frenchtown-outdoor-burning": ["and for campfires", "No burn barrels", "complete burning ban", "two business days", "wet leaves", "more than 30 feet", "adult", "in a pit, grill or other containment", "grass clippings or wet leaves"],
  "mi-galien-township-open-burning": ["before any burn", "Confirm any exception", "Village of Galien"],
  "mi-gladwin-city-open-fires": ["private property", "Ordinance 276", "15 feet", "property lines", "ashes are cold"],
  "mi-ishpeming-open-burning": ["7 business days ahead", "until cold", "designated campground receptacles", "small enclosed", "solely for food", "local or state bans"],
  "mi-lapeer-city-fire-code": ["portable outdoor fireplaces", "May 1 through October 31", "outside local bans", "by appointment"],
  "mi-leland-open-burning": ["Ask whether you need one when the ground is snow covered", "burn bans stop all open burning, campfires included", "25 feet", "18 or older", "until cold", "No plastic, newspaper, cardboard, tires or treated wood"],
  "mi-macomb-open-burning": ["Dug-out fire pits are prohibited", "100 feet", "15 feet", "5 by 5 feet", "No leaves or grass", "daylight", "within 5 by 5 feet unless the permit allows more"],
  "mi-manistee-debris-burning": ["City Manager", "Public Safety Director", "solid waste", "prohibited"],
  "mi-port-huron-township-burning": ["for campfires outside licensed campgrounds", "expire March 1", "before sunset", "1,400 feet", "1,000 feet", "school in session", "air quality action days", "25 feet", "4 by 4 by 4 feet", "neighboring buildings"],
  "mi-sherman-huron-permits": ["day you call", "midnight on day three", "building materials", "high winds"],
  "mi-vassar-daily-burn-permit": ["forecast", "11 mph", "by dusk", "water at hand", "brush and leaves"],
  "mi-warren-burning-ordinance": ["50 feet from structures, or 15 feet", "1 a.m. to 11 a.m.", "seasoned firewood", "spark arrestor", "over 18", "Bonfires require a permit", "off the ground, with a solid top and a spark arrestor"],
  "mi-kalamazoo-leaf-brush": ["prohibits bonfires, campfires and burning leaves, brush or trash", "Fire Marshal’s permission", "needs a permit unless", "15 feet", "constant attendance", "burn barrel", "firewood up to 3 inches thick"],
  "mi-big-rapids-leaf-burning": ["permit for every fire except cooking fires: 231-527-0024", "1/4-inch mesh or finer", "never 11 p.m. to 7 a.m.", "Linden Street and the river", "can ban all burning", "ceremonial occasions"],
  "mi-marshall-open-burning": ["before any fire except cooking", "over 10 mph", "1 acre", "1,400 feet", "10 by 10 by 10 feet", "4 feet across, 4 hours", "single-family homes only", "15 mph or less", "Brush, trees, stumps", "25 feet from structures and combustibles"],
  "mi-gaylord-open-burning": ["unless its ordinance specifically permits it", "no burn barrels", "15 feet", "25 feet", "do not light one unless the city confirms"],
  "mi-saugatuck-district-open-burning": ["No open burning is allowed", "each burn day: 269-857-3000", "1,400 feet", "out at sunset", "No leaves, grass clippings", "18 or older"],
  "mi-wayne-open-burning": ["air quality action days", "ban it in a drought or emergency", "rear yards", "50 feet", "steel mesh", "resident over 18", "11 a.m.–1 a.m.", "Fire pits and patio units", "plastic deck"],
  "mi-ingham-open-burning": ["sunrise to sunset", "18 or older", "spark arrestor", "permit and inspection", "2 to 7 a.m.", "container. No burning in winds of 10 mph or more", "more than 25 feet from buildings", "Never burn trash, plastics or building materials", "more than 25 feet from buildings and 10 feet from property lines"],
  "mi-grand-haven-township-rule": ["any burning on Ozone Action or state Extreme Fire Danger days", "7 a.m.–7 p.m.", "October or November", "January, February, March or September", "limbs from that lot", "burning to clear land"],
  "mi-hartland-deerfield-open-burning": ["810-632-7676", "do not start", "50 feet", "3 feet high and 5 feet across", "Lake Shannon"],
  "mi-watersmeet-outdoor-fires": ["above 5 mph", "Notify the township before burning", "18 or older, water on site", "10 feet", "No burn barrels"],
  "mi-spring-arbor-open-burning": ["allows, and the fire chief can prohibit any fire", "out by 9 p.m.", "15 feet", "5 feet from property lines", "18 to 48 inches", "36 inches", "8 inches deep", "approval before construction", "permit and constant attendance"],
  "mi-genesee-township-permits": ["one open fire a day. Do not start fires in high wind", "sunrise to sunset", "50 feet", "18 or older", "48 inches", "not before sunrise and out by midnight", "ringed pits at least 18 inches deep", "gasoline, kerosene or other flammable liquids"],
  "mi-garfield-open-burning": ["burning to clear or improve land", "burn barrels", "under 5 acres", "3 feet across", "no higher than 2 feet", "lot lines", "usually valid for 24 hours"],
  "mi-benton-township-permits": ["all open burning", "Burn sunrise to sunset, attended", "4 by 4 by 4 feet", "25 feet", "No stumps, logs", "petroleum products"],
  "mi-chassell-outdoor-burning": ["even in a barrel or fire pit", "Urban Residential", "Snake River", "non-chlorinated paper", "DNR-approved container", "In every district", "Business (except Portage Entry)"],
  "mi-denton-open-ground-burning": ["outdoor burning of any material", "before lighting any fire"],
  "mi-ann-arbor-bonfires": ["larger than 3 by 3 feet", "5 by 5 feet", "within 50 feet"],
  "mi-ionia-open-burning": ["in the city. No burning from 1 to 6 a.m.", "4 feet across and 3 feet high", "10 mph", "25 feet", "same-day permit", "townships allow only brush, grass and leaves"],
  "mi-iron-mountain-open-burning": ["State burn bans apply", "2 inches across", "3 feet across and 2 feet high", "Bonfires: 50 feet", "extinguishing equipment", "untreated paper", "container 15 feet from structures and combustibles"],
  "mi-lawton-open-burning": ["burn barrels. Campfires, organizational bonfires", "village or fire department approval", "25 feet", "ashes are cold", "one-time Village Council permit"],
  "mi-livonia-open-burning": ["cook food", "seasoned dry firewood", "3 feet wide and 3 feet high", "25 feet", "dispose of waste"],
  "mi-midland-city-fire-rules": ["manmade materials. No open burning when smoke", "sticks, firewood or charcoal", "3 feet across and 2 feet high", "25 feet", "50 feet", "until it is out", "conditions are hazardous"],
  "mi-newaygo-recreational-fire": ["private property", "unprocessed wood", "four feet", "completely extinguish"],
  "mi-saginaw-recreational-fire": ["inspection and then a city permit", "25 feet", "9 square feet", "clean wood only", "No leaves"],
  "mi-shelby-village-debris": ["24 inches long", "no wider than 24 inches", "25 feet", "Attend at all times", "Put the fire out"],
  "mi-st-johns-debris-burning": ["contained in a fire pit", "may not burn leaves or trash"],
  "mi-waterford-open-burning": ["any other material", "only burning allowed", "in advance"],
  "mi-baraga-burn-barrels": ["trash barrels", "household trash", "does not authorize any other fire"],
  "mi-belding-bonfire-permits": ["fire department permit before", "pit inspection"],
  "mi-elk-rapids-village-debris": ["permit from the village office", "natural debris only", "supervise it at all times"],
  "mi-adrian-township-burning": ["before burning any materials", "name, address, phone number"],
  "mi-fabius-park-burning": ["businesses from burning anything", "tires, building materials", "black smoke"],
  "mi-irving-daily-permits": ["each day before burning", "recreational fires", "not all"],
  "mi-isle-royale-fire-rings": ["prohibits fires outside", "natural firewood", "flammable liquids", "Confirm the current locations"],
  "mi-lapeer-township-controlled-burning": ["including bonfires and campfires", "No lumber, plywood"],
  "mi-marine-city-area-permits": ["24 hours ahead", "Sending the form is not a permit", "Do not burn until"],
  "mi-mayville-permit": ["24 hours", "Do not burn until the approved permit appears"],
  "mi-monitor-township-permits": ["brush burning and recreational fires", "three days", "nuisance smoke", "ready to extinguish"],
  "mi-orangeville-debris-permit": ["each day you plan to burn", "do not burn", "phone number and burn address first", "Burn only limbs"],
  "mi-sleeping-bear-fires": ["including charcoal fires", "natural firewood", "flammable liquids", "Confirm the listed locations"],
  "mi-speaker-township-burning": ["requires a permit before burning", "or call if you cannot text", "Ask whether you must also notify"],
  "mn-anoka-nowthen-local-rule": ["3 by 3 feet", "3 inches", "10 mph", "one pile", "3 days", "both DNR", "untreated lumber", "adult must attend", "Recreational fires follow these rules"],
  "mn-big-stone-ortonville-local-rule": ["air quality alert", "25 feet", "3 feet high", "one recreational fire", "adult"],
  "mn-brown-local-rule": ["No open or recreational fires during a county burning ban or MPCA air quality alert", "carryovers", "50 feet", "written permission", "Wind must blow away", "smolder", "completely out", "Keep campfires within 3 feet across"],
  "mn-dakota-burnsville-local-rule": ["20 mph", "50 feet", "DNR variance", "each day"],
  "mn-fillmore-rushford-village-local-rule": ["Fire Warden", "150 feet", "18 or older", "Burn barrels are prohibited"],
  "mn-leech-lake-local-rule": ["10 mph", "embers", "ceremonial fires", "6 p.m.–8 a.m.", "during a fire ban", "50 feet from property lines", "An adult must stay", "218-335-7400", "Never burn garbage, cardboard, plastic or treated wood"],
  "mn-mille-lacs-milaca-local-rule": ["2 feet across", "10 feet", "20 feet", "18 or older", "boundary map", "never a burn barrel", "notify the Fire Chief", "DNR or city ban", "only for listed purposes", "wind blowing away", "needs a city permit"],
  "mn-morrison-little-falls-local-rule": ["windy days", "shorter than 2 feet", "3 feet across", "25 feet", "construction activity"],
  "mn-pope-local-rule": ["No open or recreational fires during a county burning ban or MPCA air quality alert", "after 5 p.m.", "earlier start", "out by 8 a.m. the next day", "50 feet", "each day", "completely out", "Keep campfires within 3 feet across", "smolder"],
  "mn-ramsey-gem-lake-local-rule": ["below 10 mph", "over 10 mph", "25 feet", "15 feet", "10 a.m. to 11 p.m.", "during a ban"],
  "mn-red-lake-local-rule": ["No open or recreational fires", "MPCA air quality alerts", "sheriff each day", "after 3 p.m.", "by 7 a.m.", "10 mph or less", "50 feet", "Keep campfires within 3 feet across", "completely out", "Burn only wood and vegetation", "Cities may restrict"],
  "mn-redwood-falls-local-rule": ["at least 25 feet", "adult must be present", "extinguisher nearby", "No garbage"],
  "mn-renville-local-rule": ["complete county burning ban", "MPCA air quality alert", "including carryovers", "50 feet", "at least 25 feet"],
  "mn-todd-long-prairie-local-rule": ["prohibits burning garbage, paper, cardboard, yard clippings", "carry a written city permit", "times and conditions", "extinguish it completely", "written permission"],
  "mn-washington-stillwater-township-local-rule": ["3 days", "7-day window", "6 p.m.–8 a.m.", "at least 3 inches", "and a permit"],
  "mn-white-earth-local-rule": ["written permission", "time and place in advance", "air pollution alerts", "50 feet", "200 feet", "campfire and ceremonial", "during a Natural Resources ban", "wind blowing away", "No garbage, plastic or treated wood", "owner’s written permission"],
  "mo-aurora-local-rule": ["prohibited unless city code allows it", "sunrise to sunset", "at least 25 feet", "never on city right-of-way", "5 × 5 × 5", "55 gallons", "never flammable liquids", "adult must attend", "must prohibit hazardous burning", "Missouri DNR and city permits"],
  "mo-bolivar-local-rule": ["No open burning on city no-burn days", "over 10 mph", "10 × 10 × 5", "2 feet tall", "stumps and roots need a written permit", "50 feet from structures", "Polk County Dispatch first", "Over 12 × 12 × 10 feet needs a permit", "Never burn on paved streets, sidewalks or parking lots", "adult must attend", "No household refuse or building materials", "Land clearing and untreated business wood need a city permit", "No other business waste"],
  "mo-canton-local-rule": ["R-V Fire Protection District", "Mayor or City Clerk", "Missouri Air Conservation Commission", "Executive Secretary"],
  "mo-cape-girardeau-local-rule": ["on no-burn days", "most other piles only 9 a.m.–5 p.m.", "Never burn on a paved street", "10 × 10 × 5", "Bonfires are limited to 5 × 5 × 5 feet and 3 hours", "Missouri DNR permit", "only for the day"],
  "mo-carrollton-local-rule": ["give the Fire Department the time and location", "Fire Chief authorizes", "daylight to dusk", "written permit", "25 feet", "5 × 5 × 5", "No burning on town right-of-way", "no flammable liquids", "adult must attend", "Missouri DNR and town"],
  "mo-fredericktown-local-rule": ["1 inch in diameter", "Trees and stumps", "Commercial lots", "Missouri DNR permit", "March 1–April 30", "October 15–December 15"],
  "mo-kennett-local-rule": ["temporary bans", "outside October–December", "extremely dry", "exceeds 7 mph", "paved street, sidewalk or alley", "sundown", "over 18", "200 yards"],
  "mo-nevada-local-rule": ["417-448-5105 for permission", "7 a.m. to midnight", "15 mph", "25 feet", "6 × 6 × 4", "off streets and sidewalks", "complaints revoke permission", "No flammable liquids, garbage, plastics or construction materials"],
  "mo-ozark-district-local-rule": ["Fremont Hills", "6 a.m.–4 p.m.", "red flag warnings", "drought alerts", "road visibility", "adult must attend"],
  "mo-palmyra-local-rule": ["does not apply in blocks 13, 20, 28, 29, 36, 37, 43 or 67", "8 a.m. and 5 p.m.", "constant attendance"],
  "mo-platte-city-local-rule": ["25 feet from combustible structures", "untreated wood, tree branches and logs", "No garbage"],
  "mo-raymore-local-rule": ["at least 200 yards", "you do not own", "air-incinerator", "waivers and district approval", "sunrise to sunset"],
  "mo-rogersville-local-rule": ["City Clerk permit", "fire control authority permission", "Supervise the fire throughout", "Never burn paper, trash, garbage or debris, even in a container", "Missouri DNR permit filed", "Recreational fires don’t need prior notice"],
  "mo-st-joseph-local-rule": ["Fully extinguish by 6 p.m.", "one upright cylindrical metal container", "55 gallons", "at least 15 feet", "dry yard waste grown on site"],
  "mo-sunrise-local-rule": ["above 10 mph", "below 30% humidity", "by dark", "need a permit, even after sundown", "Never leave it unattended", "25 feet"],
  "mo-warrenton-local-rule": ["bonfires or burning solid waste", "excludes stumps, roots", "before sunrise", "after sunset", "easements", "hazardous or objectionable", "immediate extinguishment"],
  "mo-albany-local-rule": ["temporary city ban", "carry embers", "neighbor’s windows", "20 feet"],
  "mo-farmington-local-rule": ["streets, sidewalks, parking lots, gutters", "prohibited without written permission"],
  "mo-green-ridge-local-rule": ["Green Ridge or Pettis County fire chief has banned it", "15 feet", "public streets"],
  "mo-kearney-local-rule": ["No Burning ordinance applies inside city limits", "issues no burn permits there"],
  "mo-lake-ozark-local-rule": ["Do not burn during Red Flag conditions or a statewide burn ban", "below 10 mph", "above 30%", "below 95°F", "on burn day", "request form that day", "50 feet", "hose and rake", "out by dark"],
  "mo-lebanon-local-rule": ["No household trash", "3 feet wide and 2 feet high", "50 feet", "25 feet for recreational fires", "15 feet in an approved container", "completely out", "Missouri DNR permit"],
  "mo-leeton-local-rule": ["Chief of Police must prohibit it", "50 feet", "15 feet in an approved container", "Attend constantly"],
  "mo-louisiana-local-rule": ["four dwelling units", "out by 9 p.m.", "adult supervising", "open barrels"],
  "mo-marceline-local-rule": ["does not endanger life or property", "Other solid waste may not be burned"],
  "mo-marshfield-local-rule": ["Get a city permit first", "15 mph or more", "in daylight", "25 feet", "10 feet from combustibles", "6 feet from property lines", "streets or alleys", "adult must attend", "200 feet", "24 hours ahead", "Red Flag Warnings", "paper and cardboard in an approved container"],
  "mo-maryville-local-rule": ["No burning during a burn ban", "never in steel barrels", "25 feet", "16 feet across and 4 feet high", "16 or older", "drenched", "need a Fire Chief permit"],
  "mo-poplar-bluff-local-rule": ["landowner", "50 feet", "wooden shingles", "5 × 5 × 5 feet and three hours", "seasoned dry firewood"],
  "mo-rolla-local-rule": ["Get a Fire Chief permit", "time and place", "must prohibit burning", "50 feet", "15 feet in an approved container", "rights-of-way", "No trash or paper", "Bonfires also need a permit", "three hours", "Missouri DNR permit"],
  "mo-scott-city-local-rule": ["is generally prohibited", "only with written Fire Chief approval", "only safe or feasible disposal method", "state agency issues a no-burn order", "8 a.m. to 8 p.m.", "50 feet", "9 a.m. to 6:30 p.m.", "9 a.m. to 5 p.m. from November 1 to April 1"],
  "mo-troy-local-rule": ["October 1 through March 31", "local suspension", "sustained winds exceed 15 mph or gusts exceed 25 mph", "out by nightfall", "adult must supervise", "rights-of-way", "No household trash"],
  "mo-warrensburg-local-rule": ["prohibited when weather or local conditions make it hazardous", "landowner", "50 feet", "recreational fires at least 25 feet", "portable fireplaces at least 15 feet"],
  "mt-deq-winter-open-burning": ["on Friday before 3 p.m.", "by 4 p.m. the day before", "DEQ approval"],
  "mt-rule-blaine-permit": ["renew it each calendar year", "January 1 through December 31", "after sunset"],
  "mt-rule-fergus-permit": ["Activate each burn day", "less than 48 inches", "nonflammable surround", "no county restrictions", "exactly 48 inches"],
  "mt-rule-northern-cheyenne-permit": ["under 4 feet", "under 3 feet", "two working days", "at least one hour", "regular business hours"],
  "nd-forman-fire-permits": ["waste wood and yard clippings, anywhere in the city", "Ask the Chief before any other open fire", "streets, sidewalks or alleys", "25 feet", "written Fire Chief permit", "approved metal receptacle", "time and weather", "extinguish all embers", "wet down hot ashes"],
  "nd-mandan-open-burning": ["manufacturer instructions", "15 feet", "conflicting metric value", "one- and two-family", "Confirm the required distance"],
  "nh-gorham-permit-rule": ["No burning on red flag days", "no snow cover", "beginning of each year"],
  "nh-hanover-snow-rule": ["less than 6 inches", "after 5 p.m.", "Fire Warden", "steady, soaking rain", "asks you to call Dispatch before burning"],
  "nh-sullivan-warden-rule": ["100 feet", "Fires over 2 feet across", "5 p.m.–9 a.m.", "Class 3", "under 5 inches", "suppression equipment", "needs a permit, even in rain", "Stay until completely out", "issued only on the burn day or just before"],
  "nj-camden-pennsauken-burning": ["Never burn refuse, brush, leaves or grass", "without accelerants", "15 feet from off-property", "5 feet from combustible", "No decks", "within 10 feet", "multifamily areas require a separate exemption"],
  "nj-middlesex-woodbridge-burning": ["only at single-family homes, duplexes and townhomes", "3 feet in diameter", "2 feet high", "at least 10 feet", "branches under 3 inches", "Attend continuously", "by 1 a.m."],
  "nj-salem-city-burning": ["only at one- and two-family homes, duplexes and townhouses", "never on a porch, deck or balcony", "rear yard", "at least 25 feet", "3 feet in diameter", "2 feet in height", "by midnight", "approved firefighting equipment"],
  "nv-pahrump-residential-burning": ["8 a.m.–4 p.m. weekdays", "8 a.m.–noon weekends", "legal holidays", "over 5 mph", "conflicting setbacks", "call before burning each day"],
  "ny-attica-burning": ["grills used for cooking", "permanent masonry fireplace with a chimney", "nonprofit barbecues and roasts"],
  "ny-canajoharie-burning": ["weather moratorium", "suspend permits already issued", "Violations void the permit", "outdoor campfire"],
  "ny-canastota-burning": ["12 months", "state bans", "written owner permission", "3 feet wide and high", "25 feet", "2 feet from property lines", "15 feet"],
  "ny-corning-burning": ["Open burning, outdoor fires and burn barrels are prohibited", "7 a.m.–11 p.m.", "10 feet clear", "posted prohibitions", "bonfires", "spark arrestor", "attend until out", "no accelerants"],
  "ny-fulton-burning": ["one- or two-family dwellings", "11 p.m. and 7 a.m.", "at least 25 feet", "3 feet across", "1 foot high", "adult must attend", "can ban all outdoor fires", "treated wood", "bonfires are banned in built-up areas", "certified letter from the owner"],
  "ny-huntington-burning": ["at least 50 feet", "25 feet", "property lines and structures", "Attend until fully extinguished", "untreated, unpainted wood", "4-A"],
  "ny-jamestown-burning": ["prior written permission", "New York State DEC permit", "additional permission", "designated burning area"],
  "ny-lockport-open-fires": ["prohibits open burning and open fires", "open-flame cooking devices", "LP-gas", "New York State Fire Code"],
  "ny-medina-burning": ["wood only", "15 feet", "barbecue pit", "adult must supervise", "extinguisher or garden hose"],
  "ny-monroe-sanitary-code": ["leaves or lawn and garden debris", "does not qualify as recreation", "excludes Rochester", "local restrictions still apply"],
  "ny-niskayuna-burning": ["No burn barrels", "25 feet", "1 foot above", "seasoned firewood", "Extinguish immediately", "nuisance smoke complaint", "fire officials can halt all burning", "extinguisher or connected hose", "above the first floor", "within 25 feet of the building", "never on a raised balcony, porch or deck"],
  "ny-olean-recreational": ["15 feet", "3 feet in diameter", "2 feet high", "over 18", "Add nothing after 10 p.m.", "a hose, water or an extinguisher ready", "must not create a nuisance", "make a fire hazardous"],
  "ny-penn-yan-burning": ["pit built to prevent spread", "3 feet above the fuel", "4 feet across", "DEC regulations"],
  "ny-rensselaer-burning": ["50 feet", "15 feet for approved containers", "25 feet for piles", "barbecue pit", "Attend until extinguished"],
  "ny-seneca-falls-burning": ["36 inches", "2 feet high", "15 feet", "No excessive smoke", "written Fire Chief approval"],
  "ny-watkins-glen-fire-pits": ["No open fires during bans", "Schuyler County", "4–11 p.m.", "25 feet", "3 feet across", "2 feet high"],
  "ny-albany-recreational": ["fireproof enclosure", "at least 25 feet", "at least 10 feet", "adult must attend", "Never burn garbage"],
  "ny-batavia-burning": ["wood only", "at least 25 feet", "at least 15 feet", "noncombustible surface", "can be ordered out"],
  "ny-binghamton-burning": ["Burning is prohibited outside listed exceptions", "only for organization-sponsored events", "before lighting", "No outdoor cooking on balconies"],
  "ny-brownville-fire-setbacks": ["burning barrels", "zoning setbacks", "within 25 feet of any structure"],
  "ny-cheektowaga-burning": ["wood in its natural state", "3 feet in diameter and 2 feet in height", "local fire district", "exceeds only one limit"],
  "ny-horseheads-burning": ["no open burning is allowed", "rubbish barrel", "lists no exceptions", "before lighting"],
  "ny-hudson-burning": ["Use only a smokeless container", "25 feet from wood structures", "10 feet from any structure", "adult must attend", "on-site inspection", "can halt all burning", "noxious odors or smoke", "No outdoor cooking on balconies"],
  "ny-islip-burning": ["at least 25 feet", "at least 15 feet", "banned on all Town property", "any other combustible material needs a permit", "as the manufacturer directs"],
  "ny-ithaca-permits": ["before any bonfire", "at most one day", "one- and two-family dwellings are exempt", "construction materials or demolition waste is not allowed", "operating permit before open burning"],
  "ny-kent-permits": ["Lake Carmel Sanitation District", "Sundays or holidays, in burn barrels", "sunrise to sunset", "50 feet", "25 feet", "Never use accelerants", "branches over 6 inches thick", "calls to Kent police and Putnam County dispatch", "Do not burn branches over 6 inches thick."],
  "ny-oneonta-burning": ["Outdoor fires need state DEC permission and advance notice", "3 feet across", "10 feet from property lines", "Attend constantly with extinguishing equipment", "No treated wood", "may prohibit any outdoor fire", "ask the Fire Department first"],
  "ny-orangetown-burning": ["Open fires are prohibited except as listed", "30 days ahead", "50 feet", "two-family detached home", "25 feet", "over 18", "can halt all burning", "allowed only at those homes", "Never burn garbage", "within 10 feet of a multiple dwelling", "48 hours’", "until fully out"],
  "ny-owasco-burning": ["30 inches across", "15 feet from any structure", "only untreated wood", "wind and weather", "10 feet from the lake", "prohibited outside listed exceptions"],
  "ny-poughkeepsie-open-fires": ["No burning on streets", "charitable, nonprofit, religious, political or social groups", "Exceptions need a state DEC permit, then a fire district permit", "Town Board authorization", "revoke its permit", "on-site land-clearing waste from construction"],
  "ny-syracuse-burning": ["Ask the Fire Prevention Bureau before lighting", "yard waste", "portable outdoor fireplace", "at least 25 feet", "over 21", "Add nothing after 10 p.m.", "30 days ahead", "City law bars fires outside designated places without a permit", "larger open burns must be 50 feet away", "never on a deck or porch", "Open burning needs a permit"],
  "ny-warwick-controlled-burns": ["Orange County Clean Air Act", "Fire Marshal must first check", "Warwick police"],
  "or-bend-open-burning": ["always closed", "Do not burn yard debris at any time"],
  "or-columbia-river-fire-permits": ["will not issue permits", "businesses, churches", "building contractors", "multi-dwelling sites", "daily decision"],
  "or-hines-burn-permit": ["before burning", "8 a.m.–5 p.m.", "wind and inversion", "No grass clippings, leaves", "Never leave the fire unattended", "a rake and a shovel"],
  "pa-bedford-borough-burning": ["Do not burn during a borough burn ban", "15 feet", "50 feet", "No street burning", "No garbage, plastics"],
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
  "mi-alma-brush-burn-permit": ["requires a Department of Public Safety permit", "not valid until signed", "brush only", "daylight only", "never in high wind"],
  "mi-battle-creek-burning": ["prohibits burning leaves, grass clippings", "3 feet across and 2 feet high", "15 feet", "permit for the specific day", "50 feet", "up to 8 feet across and 3 feet high", "public rights of way"],
  "mi-ithaca-open-burning": ["hedges, weeds", "Trash may not be burned outdoors", "confined to a fire pit, ring"],
  "mi-midland-debris-burning": ["no burning is allowed in the Village of Sanford", "needs a Michigan DNR permit", "when fire danger is high"],
  "mi-munising-open-burning": ["prohibits open burning unless", "only clean wood", "25 feet", "15 feet", "do not light one unless the city confirms", "18 or older must attend"],
  "mi-pictured-rocks-campfires": ["If there is no fire ring, fires are prohibited", "only in the fire ring provided"],
  "pa-allegheny-open-burning": ["All wood burning is prohibited on Air Quality Action Days", "watches or warnings", "2 feet high", "at least 15 feet", "property lines", "may be stricter", "needs a permit unless it meets county limits", "Listed permits cover ceremonies, agriculture"],
  "pa-altoona-burn-permit": ["brush burning", "need a permit", "25 feet", "15 feet from combustible material except at one- and two-family dwellings", "Attend every fire until out", "4-A"],
  "pa-bloomsburg-burning": ["No fires from midnight to 7 a.m. Keep", "under 2 feet wide", "15 feet from structures", "adult must attend", "two weeks ahead", "fire ban revokes it", "written permission"],
  "pa-bradford-city-burn-permit": ["operational permit", "do not spell out outdoor fire limits", "before lighting"],
  "pa-butler-township-burning": ["only in March, April, September, October and November", "Monday through Saturday", "5 p.m.", "30 feet", "10 feet", "completely out"],
  "pa-chambersburg-burning": ["Open burning and recreational fires are prohibited", "15 feet", "Attend until out", "4-A", "smoke offends neighbors", "only when used under the manufacturer’s instructions", "exempt from that distance only"],
  "pa-dubois-burning": ["prior written approval", "9 a.m. and 9 p.m.", "no practical disposal alternative", "No burning on streets or sidewalks"],
  "pa-harris-township-burning": ["Only yard waste", "sunrise and sunset", "before burning", "ring or pit", "also apply to campfires"],
  "pa-hermitage-burn-permit": ["6 a.m. to noon", "300 feet", "Sundays or legal holidays", "No leaves, grass", "15 feet", "10 days", "three hours", "5-foot square area", "people and equipment ready", "Special permits cover 6 a.m. to noon", "no smoldering after 6 p.m.", "except for household fires of wood"],
  "pa-indiana-borough-burning": ["prior consent", "one square yard", "5 feet", "nontreated wood", "18 or older"],
  "pa-lock-haven-burning": ["3 feet across and 2 feet high", "more than 25 feet", "Attend constantly", "objectionable smoke"],
  "pa-meadville-burning": ["banned from 11 p.m. to 6 a.m.", "25 feet", "10 feet from property lines", "15 feet", "never on a deck", "adult must attend", "50 feet", "including those in portable outdoor fireplaces", "UL-approved", "not treated, painted or stained"],
  "pa-north-lebanon-burning": ["prohibited in R-1 and R-2", "1/4-inch screen", "30 feet", "Sundays, Mondays, New Year’s Day, Memorial Day, July 4, Labor Day, Thanksgiving or Christmas", "No leaf waste", "bans can stop burning", "Confirm their hours", "8 a.m. to 4:30 p.m. from October 1 to March 30", "never after 8 p.m.", "yard waste, garbage or rubbish", "be at most 3 feet across. Outside R-1 and R-2, keep them at least 30 feet from buildings with an adult present at all times"],
  "pa-oil-city-burn-permit": ["inspection before burning", "50 feet", "15 feet in an approved container", "Tend the fire at all times", "25 feet", "less than 2 feet high"],
  "pa-sunbury-burning": ["openings screened", "10 feet", "porch, deck or balcony", "out by 11 p.m. Stay", "landlord’s approval", "prohibit all burning in dry conditions", "branches under 3 inches thick"],
  "pa-warren-city-burning": ["Open burning is prohibited", "25 feet", "fireplaces 15 feet", "50 feet of clearance", "10 feet from property lines", "city permit", "adult must attend", "Use portable fireplaces as the manufacturer directs"],
  "pa-west-kittanning-burning": ["Only recreational fires are allowed: 6 p.m. to midnight Monday through Thursday", "noon to midnight Sunday", "48 inches", "at least 15 feet", "over 18", "No burn barrels", "24 inches above the ground"],
  "pa-philadelphia-open-fires": ["any other combustible material", "Outdoor home cooking is exempt", "order from the Health Commissioner"],
  "pa-huntingdon-burning": ["defines as fires used to cook food", "only in approved containers", "flue or chimney", "Mayor’s approval"],
  "pa-towanda-burning": ["one recreational fire at a time", "at least 25 feet from combustible structures", "No burn barrels", "burn bans apply", "no other practical fix"],
  "pa-milford-borough-burning": ["any fire on the paved parts of streets, alleys or public grounds", "noncombustible container", "2-inch mesh", "safe distance from buildings and property lines", "Zoning Committee’s approval first"],
  "ar-fayetteville-permit": ["must be requested online", "not allowed on City construction projects", "ask the fire department"],
  "ar-harrison-permit": ["approve all outdoor burning", "dawn to dusk", "no accelerants", "at least 10 feet", "3 feet across and 2 feet high", "even without a county or state ban", "no thicker than 6 inches", "inspected in person and approved first"],
  "ar-paragould-rule": ["city or county burn ban", "over 13 mph", "7 a.m. to sunset", "50 feet", "25 feet for piles up to 3 feet across and 2 feet high", "from anything that can burn", "Stay until the fire is out", "connected hose or 4-A extinguisher"],
  "ar-pine-bluff-permit": ["inside city limits must have a permit", "wire mesh cover", "only yard waste on the ground", "prohibits burning anything other than yard waste"],
  "ar-russellville-permit": ["All residents must register", "before burning", "No permit calls are taken on weekends"],
  "az-central-arizona-pile-permits": ["burn day before registering each burn", "completely out", "fire restrictions can apply", "25 feet", "15 feet", "bonfires 50 feet", "water and an extinguisher nearby", "valid through the end of the calendar year"],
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
  "nv-elko-district-burning-permits": ["until it announces a reopening", "don’t burn unless the district confirms the season is open", "covers debris piles", "suspends permits issued earlier", "Warming fires need their own permit", "windy days", "valid district permit", "only natural vegetation", "attended at all times"],
  "nv-lincoln-burning-permits": ["any type of burning", "State and federal rules also apply"],
  "nv-mineral-burning-permits": ["without a valid permit is prohibited", "valid only after the fire department receives and signs it"],
  "nv-storey-burning-permits": ["775-847-0950", "6 a.m. to noon", "after 1 p.m.", "under 10 mph", "at least 30 feet", "No burn barrels", "two more hours"],
  "ok-idabel-permit": ["6 by 6 by 6 feet", "away from structures", "under 10 mph", "gusts under 15 mph", "No burning during a state, county or city burn ban"],
  "ok-norman-open-burning": ["1 hour before sunset", "after 2 p.m.", "Red Flag Alert or Ozone Alert Day", "over 13 mph", "below 40%", "150 feet", "land zoned agricultural", "only on the property where it grew", "Confirm your address qualifies", "20 by 20 by 6 feet", "air curtain", "one week ahead"],
  "ar-bella-vista-permit": ["put it out if the wind picks up", "demolition waste and treated lumber"],
  "ar-monticello-permit": ["1 hour before sunrise, fully out by 2 hours after sunset", "unsigned and undated", "at least one acre", "ditches, alleys or streets", "charged hose", "24 hours' notice", "state, county or city burn ban", "required free permit"],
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
  "ia-rule-ames": ["approved container", "3 feet across and 2 feet high", "more than 15 feet from combustibles", "adult must attend", "No flammable liquids", "prohibit all recreational fires"],
  "ia-rule-jackson": ["other rural ground", "date and place"],
  "ia-rule-mills": ["at least one hour", "pasture, woodland, other rural ground or contained yard waste"],
  "ia-rule-muscatine": ["cooking fires and outdoor fireplaces", "ask before lighting"],
  "ia-rule-waukee": ["more than 3 feet across or 2 feet high", "15 mph", "city, county or state burn ban", "25 feet", "15 feet with a portable outdoor fireplace (25 feet at apartments and condos)", "Attend constantly", "Never burn yard waste"],
  "nj-gloucester-county-parks": ["Charcoal is the only cooking fuel", "Propane and other bottled fuels are prohibited", "completely before leaving"],
  "nj-hudson-union-city-burning": ["prohibits open burning anywhere in the city", "Ask the city about grills"],
  "nd-turtle-mountain-permits": ["10-foot break", "while there is smoke or flame", "Burn barrels", "25 feet of clearance and constant attendance", "never during a burn ban or on a windy day"],
  "ia-rule-coralville": ["Open burning is banned throughout Coralville", "only exception is a recreational fire", "pre-approved by the Fire Chief", "15 feet", "under a wire mesh cover", "adult must attend", "hazardous weather"],
  "ia-rule-davenport": ["unless the fire chief has declared a burn day", "sunrise and sunset", "50 feet", "Attend continuously", "connected hose", "public property are generally prohibited", "stumps, lumber", "clear land for development", "ban all open fires", "solid fuel except at one- and two-family homes"],
  "ia-rule-decatur": ["verbal confirmation", "leaves and yard trimmings", "within one hour before", "Call again when done", "Red Flag Warnings", "without a Fire Chief permit, state burn bans", "does not override a state or county ban", "Local fire departments can also prohibit", "adult must attend"],
  "ia-rule-franklin": ["No burning is allowed during Red Flag Warnings", "in place before ignition", "fire suppression methods"],
  "ia-rule-jasper": ["at least one hour before", "verbal confirmation", "again when the burn is complete", "does not exempt"],
  "ia-rule-jefferson": ["verbal confirmation", "leaves and yard trimmings", "within one hour before", "Call again when done", "Red Flag Warnings", "without a Fire Chief permit, state burn bans", "does not override a state or county ban", "Local fire departments can also prohibit", "adult must attend"],
  "ia-rule-poweshiek": ["verbal confirmation", "leaves and yard trimmings", "within one hour before", "Call again when done", "Red Flag Warnings", "without a Fire Chief permit, state burn bans", "does not override a state or county ban", "Local fire departments can also prohibit", "adult must attend"],
  "ia-rule-sioux-city": ["Burning branches, twigs or garden waste requires a permit", "24 hours", "712-279-6377", "directly on the ground", "15 mph", "10 feet", "screen", "raised balcony or deck"],
  "ia-rule-winnebago": ["other rural ground", "Conservation Reserve Program", "nearest fire chief"],
  "nd-und-open-burning": ["campfires also need", "case by case", "City Fire Marshal approval"],
  "nd-bismarck-open-burning": ["high, very high or extreme", "At other times it needs a permit", "very high or extreme and during any Red Flag Warning", "25 feet", "confirm the required clearance", "conflicting metric value", "from the distance only"],
  "nd-cando-fire-permits": ["remove or wet down hot ashes", "inspected and approved", "even in a container", "proclamation prohibits it"],
  "nd-cavalier-controlled-burns": ["256-2555", "very high or extreme", "Red Flag Warning", "fire district chief", "again once the fire is out"],
  "nd-edgeley-refuse": ["LaMoure County burn bans", "yard clippings and waste wood", "in a container", "streets, sidewalks or alleys"],
  "nd-fargo-bonfires": ["at least 50 feet", "Fire Department permit", "Red Flag Warnings"],
  "nd-mayville-open-burning": ["prohibits open burning within city limits without a permit"],
  "nd-valley-city-open-burning": ["No recreational fires during a fire ban", "15 feet", "3 feet by 3 feet", "16 inches", "never leaves", "Attend constantly"],
  "nj-burlington-county-parks": ["No fires are allowed, even there, while fire restrictions are in effect"],
  "nj-cape-may-ocean-city-burning": ["prohibits all open burning on public property", "beaches", "chimeneas", "tiki torches", "sky lanterns", "burning rubbish", "need a permit", "state fire code regulates other open burning", "No burning leaves"],
  "nj-passaic-west-milford-burning": ["only gas or propane fire pits and barbecue grills", "Wood-burning fire pits and outdoor fireplaces also need", "3 feet across and 2 feet high", "10 feet", "screened", "Attend constantly", "No porches"],
  "nj-somerset-bernards-burning": ["need both a State Forest Fire Service permit and a township", "50 feet", "5 by 5 by 5 feet", "three hours", "25 feet", "seasoned dry firewood", "Ask the township whether they need a permit"],
  "ut-cache-open-burning-permit": ["each location and event", "Burn only during designated windows", "March 30–May 31", "September 15–October 31", "above 500", "suspended or revoked", "outside city limits", "Check city and other local restrictions"],
  "ut-grand-open-burning-permit": ["one-day", "435-259-4321", "Moab city limits", "November 1–March 31", "435-220-0179", "None are available when the clearing index", "April 1–May 31 and September 15–October 31", "lists June 1–October 31 as closed"],
  "ut-juab-district-burning-permit": ["March 30–May 30", "June 1–October 31", "above 500", "435-623-1349", "50 feet", "standing brush, grass", "No burning at night, in wind", "confirm fall dates", "never trash, lumber", "An adult must attend"],
  "ut-kanab-burning-permit": ["above 500", "end of May", "October"],
  "ut-layton-open-burning": ["only for cooking or recreation", "25 fruit trees", "put out hazardous fires", "yard waste", "3 feet across and 2 feet high", "25 feet of clearance", "18 or older", "daylight", "50 feet", "fire control equipment", "336-3940 before any of these fires", "deny all burning"],
  "ut-unified-residential-open-burning": ["green burn day", "3 feet across and 2 feet high", "25 feet", "15 feet", "until fully out"],
  "ak-houston-open-burning": ["Never burn within 25 feet of a structure or forested land.", "at most 4 feet high"],
};

for (const [id, phrases] of Object.entries(conditions)) {
  test(`${id} retains the permit limits on both paths`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const [reviewedAt, , path] = reviews[id];
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    const body = path.endsWith(".gz") ? gunzipSync(bytes) : bytes;
    const now = winterAfter(reviewedAt);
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
  "ak-houston-open-burning": "Residential burning is restricted June 1–July 30",
  "va-goochland-local-rule": "RPUD and MPUD districts allow only recreational fires",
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
      const { rows } = await source.fetch({ now: winterAfter(reviews[id][0]) });
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.note.startsWith(opening)).toBe(true);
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
  "nv-elko-district-burning-permits": "The district closed open burning on June 10, 2026",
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
  "id-nez-perce-reservation-permits": ["During burn bans no type of burning is permitted", "During burn bans small recreational burning is permitted"],
  "id-blackfoot-registration": ["exceed 15 MPH", "exceed 10 MPH"],
  "id-central-fire-registration": ["DONE BURNING BY SUNSET", "DONE BURNING BY NOON"],
  "id-madison-registration": ["No fires are allowed after dark", "No fires are allowed after noon"],
  "id-mountain-home-permits": ["must call Elmore County Dispatch at 208-587-2100", "must call the fire station"],
  "id-payette-city-permits": ["the wind tops 10 mph", "the wind tops 5 mph"],
  "id-teton-burn-permits": ["greater than 10mph", "greater than 5mph"],
  "az-superstition-open-burn-permits": ["May 1 through September 30", "April 1 through September 30"],
  "co-montrose-city-fire": ["<strong>If you burn outside of city limits please call", "<strong>If you burn outside of city limits you need not call"],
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
      await expect(source.fetch({ now: winterAfter(reviews[id][0]) })).rejects.toThrow(/rule changed/);
    } finally {
      fetch.mockRestore();
    }
  });
}

// These summer rules are inactive during the current review window.
// A matching response next summer can restrict burning. An expired copy cannot.
const summerConditions = {
  "wa-southwest-summer": ["ban outdoor burning July 15 through September 30", "before lighting any fire, including a recreational one"],
  "wa-yakima-summer": ["bans residential outdoor burning June 1 through August 31", "yard waste and ditch banks", "approved campground devices and private residential fire pits"],
  "id-washington-season": ["bans open burning from June 1 through October 20", "campfires and warming fires outside a permanent fire grate or fire pit","on private property, a developed picnic ground or a campground","about 16 inches deep"],
  "ut-fayette-residential-burning-season": ["open burning from June 1 through September 30", "on any Red Flag Warning day", "town permit", "Whenever you burn yard debris, clear the site to bare soil", "recreational fires are also banned on Red Flag Warning days", "9 a.m.–11 p.m.", "15 feet", "emergency closure can stop all fires"],
  "wa-chelan-summer": ["residential recreational campfires", "charcoal briquettes beginning July 1", "approved pit or device"],
  "wa-okanogan-county-season": ["June 15 through October 15", "start earlier or extend later", "recreational fires", "do not establish an exception"],
  "wa-clallam-summer": ["can start early", "recreational cooking fire", "do not confirm an exemption"],
  "wa-adams-summer": ["Burn barrels are illegal", "can never be burned", "25 feet", "charged water line", "constant attendance", "open fires, including recreational ones", "written exemption", "Outside fire districts"],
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
      const winter = await source.fetch({ now: winterAfter(reviewedAt) });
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
      const { rows } = await source.fetch({ now: winterAfter(reviews[id][0]) });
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


// The label leads the answer. It can't suggest a permit or a phone call is enough while burning is barred.
const closedLabels = {
  "wa-okanogan-city-permit": "Burn permit required, with all outdoor burning banned each summer",
};
for (const [id, label] of Object.entries(closedLabels)) {
  test(`${id} leads with the closure`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const path = reviews[id][2];
    const bytes = readFileSync(new URL("../" + path, import.meta.url));
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(path.endsWith(".gz") ? gunzipSync(bytes) : bytes));
    try {
      for (const day of ["2026-12-29T21:00:00Z", "2027-07-15T21:00:00Z"]) {
        const { rows } = await source.fetch({ now: new Date(day) });
        expect(rows.map(row => row.label)).toEqual([label]);
      }
    } finally {
      fetch.mockRestore();
    }
  });
}

// A short excerpt can't show that a full page lists no exceptions.
for (const id of ["wa-adams-district-5-permit", "wa-klickitat-white-salmon-permits", "or-mid-columbia-burn-permits"]) {
  test(`${id} doesn't claim the publisher lists no exceptions`, async () => {
    const source = SOURCES.find(source => source.id === id);
    const fetch = spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(readFileSync(new URL("../" + reviews[id][2], import.meta.url))));
    try {
      const { rows } = await source.fetch({ now: winterAfter(reviews[id][0]) });
      expect(rows.length).toBeGreaterThan(0);
      for (const { note } of rows) expect(note).not.toContain("no exceptions");
    } finally {
      fetch.mockRestore();
    }
  });
}
