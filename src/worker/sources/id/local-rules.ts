import { countyByName } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedLocalCalendar, type LocalCalendarEvidence, type LocalCalendarRule } from "../lib/local-calendar";
import type { ActiveSource } from "../types";

type Rule = LocalCalendarRule & Pick<ActiveSource, "id" | "sourceName" | "sourceUrl" | "stack"> & {
  counties: readonly string[];
  officialUrl?: string;
  review: LocalCalendarEvidence;
  zone?: keyof typeof US_ZONES;
  /** Day the reviewed copy was saved. */
  captured?: string;
};

const rules: readonly Rule[] = [
  {
    id: "id-boise-city", counties: ["Ada"], scopeNote: "City of Boise",
    sourceName: "Boise Fire Department", stack: "Official fire regulations PDF",
    sourceUrl: "https://www.cityofboise.org/media/19124/openburningregulations.pdf",
    label: "Most open burning prohibited in Boise",
    note: "Most open burning is prohibited in Boise. All of it is, even with a permit, at an Idaho DEQ air quality index of 60 or higher for any pollutant. High winds also restrict burning. Burn barrels are illegal, and so is burning garbage or lawn clippings. Ditch, fence row and land management burns and bonfires require permits. Recreational fires may burn only firewood, at most 3 feet across and 2 feet high. Keep 25 feet from structures and combustibles, 15 feet for approved containers. Attend until out. IR1 foothills generally require written fire marshal permission.",
    review: { kind: "pdf",
      digest: "37303c86aa8145808edf41256d59631ad05b1c07ecb7c9a09043fcd0f7e4ffd7" },
  },
  {
    id: "id-fort-hall-fire-notice", counties: ["Bannock", "Bingham", "Caribou", "Power"], scopeNote: "Fort Hall Reservation",
    sourceName: "Shoshone-Bannock Tribes Land Use Department", stack: "WordPress / Tribal code reproduced in fire permit PDF",
    sourceUrl: "https://www.sbtribes.com/wp-content/uploads/2025/05/2026-Fire-Permit-4.pdf",
    officialUrl: "https://www.sbtribes.com/land-use/",
    label: "Dispatch notice required for fires likely to cause alarm",
    note: "The Tribes’ 2026 fire permits expired December 31, 2026. Get a current permit from Land Use at 208-478-3825 before burning. The 2026 permit required a call to Fort Hall Fire at 208-478-3784 before each burn, lighting no earlier than 7 a.m., stopping half an hour before sunset, fires out before sunset or by 8 p.m., whichever comes first, and 50 feet from structures. It barred burning in windy, extremely dry or hazardous conditions, when smoke won’t disperse, on grazing land, forest reserves or wildlands, or on others’ land without written permission. Plastic, rubber, roofing, paint, fuel, pesticides, dead animals and wet material were banned. Tribal code bars leaving grass or brush fires unattended, or lighting any fire likely to cause alarm without first notifying Tribal police dispatch.",
    zone: "Mountain",
    review: { kind: "pdf",
      digest: "4650f4639a4c0ca749c3a8c1beb1b1c5edb90e3c2c484e1d3f244f5752414174" },
  },
  {
    id: "id-pocatello-permits", counties: ["Bannock"], scopeNote: "City of Pocatello",
    sourceName: "Pocatello Fire Department", stack: "CivicPlus / HTML",
    sourceUrl: "https://pocatello.gov/204/Licenses-Permits",
    label: "City permit required for open burning",
    note: "Pocatello requires a burn permit for open burning, with exceptions for cooking and warming fires.",
    review: { kind: "html", selector: "#divEditorecf3749a-8280-45bd-8c05-c9bb11e45799 .fr-view > p", startsWith: "Open burning in Pocatello requires",
      digest: "a4a00697b4d02a98ebf9ace86df67d02f4f3340be5f069faac6c30ce4e012a3a" },
    captured: "2026-12-28",
  },
  {
    id: "id-st-maries-permits", counties: ["Benewah"], scopeNote: "City of St. Maries",
    sourceName: "St. Maries Fire Protection District", stack: "Wix / HTML",
    sourceUrl: "https://www.stmariesfire.com/burn-permit",
    label: "City permit required for covered open burning",
    note: "St. Maries Fire Protection District says burning inside city limits requires a permit. The notice lists no exceptions. Read the district’s current burn requirements first. Check separate state requirements outside the city.",
    zone: "Pacific",
    review: { kind: "html", selector: "p", startsWith: "For residents planning to burn outdoors",
      digest: "495db56e63d3dd979293f51e168387df04e9ec532be608826ef9e13c866d4ed6" },
  },
  {
    id: "id-blackfoot-registration", counties: ["Bingham"], scopeNote: "City of Blackfoot",
    sourceName: "Blackfoot Fire Department", stack: "CivicPlus / HTML",
    sourceUrl: "https://www.cityofblackfoot.org/435/Controlled-Burn-Guidelines",
    label: "Register covered open burns with the fire department",
    note: "Register every burn with the fire department first. Some burns also need state DEQ registration. Burning is never allowed during the closed season. No fire may start or continue after dark. Stop when winds reach 15 mph. An adult over 18 must attend at all times with water, or another way to put the fire out, and a phone. The fire must be put out if anyone complains.",
    review: { kind: "html", selector: "#divEditore7a87591-aa2a-419c-9cdd-42e4cd981e28 .fr-view", startsWith: "Regardless of the type of burning you are planning",
      spaceBlocks: true, skipScripts: true, links: true,
      digest: "458c991ae027b58649c243d78e6110b92ecc6bee3fd008a7fbc034d727d8e124" },
  },
  {
    id: "id-north-blaine-permits", counties: ["Blaine"], scopeNote: "North Blaine County Fire District",
    sourceName: "North Blaine County Fire District", stack: "Wix / HTML",
    sourceUrl: "https://www.northblainecountyfire.com/permits",
    label: "District permit required to open burn organic materials",
    note: "The district requires an open-burn permit and a property check before it approves outdoor burning of organic materials.",
    review: { kind: "html", selector: "#comp-k48z3j52__item1 > p", startsWith: "Burn permits are required for outdoor open burning",
      digest: "1c259fbccb166b410e48755d36e38a2a902961c22ff3b4587dc017d3ce1d573d" },
  },
  {
    id: "id-idaho-city-open-burning", counties: ["Boise"], scopeNote: "City of Idaho City",
    sourceName: "City of Idaho City", stack: "Municipal Impact / city fire permit PDF",
    sourceUrl: "https://idahocity.municipalimpact.com/documents/170/Burn_Permit..pdf",
    officialUrl: "https://idahocity.municipalimpact.com/forms",
    label: "City permit required for covered open burning",
    note: "Idaho City’s burn permit covers piled yard debris and burn barrels. Burn only in early morning or late afternoon. Call the Boise County Sheriff’s Office at 208-392-4411 first. Don’t burn in wind. Keep a hose and shovel ready and attend the fire until it’s out. Barrels may hold only paper products, under a 1/4-inch mesh screen. Garbage, lumber, tree stumps, plastics and rubber are banned. Check the city’s separate requirements for other fires.",
    zone: "Mountain",
    review: { kind: "pdf",
      digest: "f2e105c6ecd835145b339e546c330f6d09969fcf821293516c9f2551772c981b" },
  },
  {
    id: "id-sandpoint-open-burning", counties: ["Bonner"], scopeNote: "City of Sandpoint",
    sourceName: "City of Sandpoint", stack: "Statutory notice / HTML",
    sourceUrl: "https://hagadonenewsnetwork.com/news/2026/may/26/7-legals-for-may-26-2026/",
    label: "City prohibits slash piles and regulates covered open burns",
    note: "Sandpoint Ordinance 1440 prohibits burning slash piles in city limits. It requires a city permit for covered yard-debris burns and has separate requirements for other authorized fires.",
    zone: "Pacific",
    review: { kind: "html", selector: "p", startsWith: "SUMMARY OF ORDINANCE NO.1440 Fire Prevention and Protection",
      digest: "860b7de38832f859ed66c4d167fcedc205c93503dcc560192ff34a75b66f1bfa" },
  },
  {
    id: "id-ammon-permits", counties: ["Bonneville"], scopeNote: "City of Ammon",
    sourceName: "Bonneville County Fire District #1", stack: "Umbraco / HTML",
    sourceUrl: "https://www.bcfd1.us/burn-permit/",
    label: "City permit required for covered open burning",
    note: "Ammon requires a burn permit, issued to the landowner. It lasts seven days unless extended. Call Bonneville County Fire District 1 at 208-948-6526 before and after burning. Burn only in daylight, at least 50 feet from structures and fences. No controlled burning in winds over 10 mph or during bans. Attend the fire and keep water or extinguishing equipment ready. Burn only material from the property, never grass clippings, hay, straw, garbage, plastic, rubber or painted or treated wood. Only recreational fires meeting all fire code requirements are exempt from the permit.",
    review: { kind: "html", selector: ".base-text", startsWith: "A burn permit is required if you reside",
      spaceBlocks: true, skipScripts: true, links: true,
      digest: "fc3244dad27c9bc762959ae7565a19de1ea57764cd9b2a9aab69888ab760053e" },
  },
  {
    id: "id-arco-permits", counties: ["Butte"], scopeNote: "City of Arco",
    sourceName: "City of Arco", stack: "Municipal Impact / city code PDF",
    sourceUrl: "https://cityofarco.municipalimpact.com/documents/263/8.12_-_Garbage_and_Refuse.pdf",
    label: "Fire chief approval required for covered burning",
    note: "Before any burning in the city, get a burn permit signed by the fire chief, with a copy to the Butte County Sheriff’s Office. Tell sheriff’s dispatch when you light the fire and when it’s out. Start after dawn and put it out before dusk. Keep 15 feet from structures. Don’t light in winds of 10 mph or more, when control could be hard, or when smoke, odor or heat could enter nearby structures. Stay until it’s out, with water or an extinguisher. Never burn garbage, plastics, tires, petroleum products, paint, textiles or treated lumber.",
    review: { kind: "pdf",
      digest: "0bae364d7ae422c1b5d45b33667a6505f1dc90157da48d08348903889775dd66" },
  },
  {
    id: "id-nampa-permits", counties: ["Canyon"], scopeNote: "Former Nampa Fire Protection District service area",
    sourceName: "Treasure Valley Fire District", stack: "District HTML",
    sourceUrl: "https://nampafire.org/",
    label: "District permit required for residential vegetation burns",
    note: "The district’s Nampa permit page requires a residential permit to burn weeds, garden trimmings, branches and clean dry wood. Confirm the current district boundary and air-quality conditions.",
    review: { kind: "html", selector: ".permit-action-card > p", startsWith: "Apply online for a residential burn permit",
      digest: "992522e881deaece7210319b17fd329ada51236cd4a4968203635fef61bc2e15" },
  },
  {
    id: "id-nez-perce-reservation-permits", counties: ["Clearwater", "Idaho", "Lewis", "Nez Perce"], scopeNote: "1863 Nez Perce Reservation",
    sourceName: "Nez Perce Tribe Air Quality Program", stack: "Tribal program / HTML",
    sourceUrl: "https://farr.npterwmairquality.org/",
    label: "Tribal air-quality burn permit required year-round",
    note: "The Tribe requires an air-quality burn permit year-round for backyard, agricultural and forestry burning and fire department training. During a burn ban, no burning is allowed, including camp and recreational fires. Only cultural or traditional fires are exempt. Outside a ban, camp, recreational, cultural and traditional fires need no air-quality permit. You must also get any fire safety permit your local fire district or sheriff’s office requires.",
    zone: "Pacific",
    review: { kind: "html-blocks", section: "#singlecol",
      // The permit, burn ban and fire safety paragraphs.
      blocks: "#singlecol > p:nth-of-type(n+4):nth-of-type(-n+6)",
      digest: "94c7133c9f9bc7914d7989cb62895f1303eba907dc9ed12e1bfb3eb7a3683a6e" },
  },
  {
    id: "id-mountain-home-permits", counties: ["Elmore"], scopeNote: "City of Mountain Home",
    sourceName: "Mountain Home Fire Department", stack: "CivicPlus / HTML",
    sourceUrl: "https://www.mountain-home.us/174/Fire-Department",
    label: "City permit required for covered open burning and bonfires",
    note: "Get a permit for any open fire or bonfire. Call Elmore County Dispatch at 208-587-2100 before burning yard waste and again when you’re done. Someone must stay until the fire is out, with a water source and a shovel. Burn no rubbish except paper and wood products. Put out any fire that is hazardous or whose smoke offends neighbors. Recreational fires need no permit in a fireplace, grill or pit up to 3 feet across and 2 feet high. Yard waste in a pit needs a permit. Call dispatch to check for a burn ban.",
    review: { kind: "html-blocks", section: "#page",
      // The permit paragraphs, their list and the FAQ. The fire ban tab changes each season.
      blocks: "#divEditorcbe42bd1-0df7-426b-9952-280de9f05e54 .fr-view > p:nth-of-type(n+4):nth-of-type(-n+9), #divEditorcbe42bd1-0df7-426b-9952-280de9f05e54 .fr-view > ul:nth-of-type(2) > li, .widgetFAQ--list",
      digest: "ecf92c61fca6d847a2c107e95e1b8812c84507bd3925d51fb34d98a5021bba09" },
    captured: "2026-12-28",
  },
  {
    id: "id-franklin-permit-season", counties: ["Franklin"], scopeNote: "Franklin County Fire District",
    sourceName: "Franklin County Fire District", stack: "GoDaddy Website Builder / HTML",
    sourceUrl: "https://franklincountyfiredistrict.com/",
    label: "Summer suspension of district burn permits",
    note: "The district suspends permit issuance from June 1 through September 30 each year. Permits resume October 1, subject to other rules.",
    zone: "Mountain", seasons: [["06-01", "09-30"]],
    review: { kind: "html", selector: "#a98e953f-5815-41c9-94ce-90507a845ff0 p", startsWith: "BURN PERMITS WILL NOT BE ISSUED",
      digest: "9cd3f13f57bc28009a08fdfa48b590055c8b12de4bdab494961a3e7273c65bf8" },
  },
  {
    id: "id-wendell-open-burning", counties: ["Gooding"], scopeNote: "City of Wendell",
    sourceName: "Wendell City Fire Department", stack: "Juniper CMS / city burn permit PDF",
    sourceUrl: "https://storage.googleapis.com/juniper-media-library/234/2025/04/Burn-Permit.pdf",
    officialUrl: "https://wendell.id.gov/forms-permits/",
    label: "City permit required for covered vegetation burning",
    note: "Wendell’s open burn permit lasts 10 consecutive days from issue. Burn only weeds, leaves, yard waste and branches from sunrise to sunset. Using a burn barrel doesn’t make a fire allowed. Garbage and other human-made materials are illegal to burn. A competent adult must attend constantly with firefighting equipment ready. Keep 50 feet from structures unless a listed exception applies. No fire or smoke may remain at sunset.",
    zone: "Mountain",
    review: { kind: "pdf",
      digest: "7778b4173357fe8e0e7879664d1a3dcf19bd2a7dbf702cfdebc88fce52b9122b" },
  },
  {
    id: "id-central-fire-registration", counties: ["Jefferson"], scopeNote: "Central Fire District in Jefferson County",
    sourceName: "Central Fire District", stack: "WordPress / Beaver Builder HTML",
    sourceUrl: "https://www.centralfiredistrict.com/register-a-controlled-burn/",
    label: "Register each covered burn location with the district",
    note: "Register each burn location every day you burn. First check that DEQ hasn’t prohibited outdoor burning and that it isn’t the state’s closed season. Finish by sunset. Keep piles at least 75 feet from structures. Stop when winds reach 20 mph. An adult over 18 must stay with a phone and water or another way to put the fire out. Put it out if anyone complains. Burn only the natural materials the district lists. Crop residue also needs a DEQ permit.",
    review: { kind: "html-blocks", section: "#fl-main-content",
      blocks: ".fl-node-blkqwf3ajczy > p, .fl-node-5r8p419s32cx h3, #wpforms-1194-field_1 > p, .wpforms-field-description",
      digest: "42a8d99ff7730412de1dc670f58139493ce8ab7e0e0e15deddc1bf881e90fe1d" },
  },
  {
    id: "id-jerome-city-permits", counties: ["Jerome"], scopeNote: "City of Jerome",
    sourceName: "City of Jerome Fire Department", stack: "CivicPlus / HTML",
    sourceUrl: "https://www.ci.jerome.id.us/210/Fire-Burn-Permit",
    label: "City permit required for covered outdoor burning",
    note: "Apply in person at Jerome Fire Station 2. Confirm DEQ allows burning. Burn only from sunrise to sunset, never in winds over 10 mph. Stay with the fire, permit and firefighting equipment at hand. Permit-free recreational fires need an approved incinerator, outdoor fireplace or barbecue pit, no garbage or refuse and fuel no wider than 3 feet or taller than 2 feet.",
    review: { kind: "html", selector: "#page .fr-view", spaceBlocks: true, skipScripts: true, links: true,
      digest: "82a169be690500dc3eabcea11e8b2df857bb0e8d9937684ecf33012cf5af5126" },
  },
  {
    id: "id-moscow-yard-waste", counties: ["Latah"], scopeNote: "City of Moscow",
    sourceName: "Moscow Volunteer Fire Department", stack: "CivicPlus / fire department FAQ",
    sourceUrl: "https://www.ci.moscow.id.us/m/faq?cat=19",
    label: "Yard-waste open burning limited to declared periods",
    note: "Moscow generally prohibits outdoor burning. For yard debris, wait for a period declared by the fire marshal. The city FAQ says no burning after dark, no leaves, grass trimmings or rubbish containing paper, and at least 25 feet from buildings. Keep a hose or extinguisher handy. Approved recreational appliances require clean dry wood and the screen, spark arrestor or lid in place.",
    zone: "Pacific",
    review: { kind: "html", selector: "#question-83-answer .fr-view", startsWith: "If you are located within Moscow city limits",
      spaceBlocks: true, skipScripts: true, links: true,
      digest: "12f6225072bb54a022d75a8d303f0db7bd4931a7683a9f727140532748d4f306" },
  },
  {
    id: "id-madison-registration", counties: ["Madison"], scopeNote: "Madison Fire Department jurisdiction",
    sourceName: "Madison Fire Department", stack: "WordPress / Formidable Forms HTML",
    sourceUrl: "https://fdmadison.org/register-a-controlled-burn/",
    label: "Register covered controlled burns with Madison Fire",
    note: "Register with Madison Fire every day you burn. First check that DEQ hasn’t prohibited outdoor burning and that it isn’t the state’s closed season. No fires after dark. Keep piles at least 75 feet from structures. Stop when winds reach 20 mph. An adult over 18 must stay with a phone and water or another way to put the fire out. Put it out if anyone complains. Burn only the materials the department lists. Crop residue also needs a DEQ permit.",
    review: { kind: "html-blocks", section: "#pl-2175", blocks: "#panel-2175-0-0-0 h3, .frm_description",
      digest: "674a3e8cd548e92124f4559b3c65b1f0e346bbf242a8ffcb73550bad8e0715d2" },
  },
  {
    id: "id-rupert-open-burning", counties: ["Minidoka"], scopeNote: "City of Rupert",
    sourceName: "City of Rupert Fire Department", stack: "Municipal HTML",
    sourceUrl: "https://rupert-idaho.com/departments/fire#permits",
    label: "City limits open burning to listed vegetation and conditions",
    note: "Rupert’s permit covers only leaves, grass, weeds and tree trimmings. Burn only in daylight, more than 50 feet from buildings. No burning on days with air inversions, heavy cloud cover or high humidity. An adult must stay with the fire. Keep a hose with water and a shovel handy. The fire must not pose a health risk or offend neighbors.",
    review: { kind: "html", selector: "#permits",
      digest: "c8ed04d8960e046a26c90995de25565f4629eebf723b4cb430731f80b1ca2707" },
  },
  {
    id: "id-lewiston-open-burning", counties: ["Nez Perce"], scopeNote: "City of Lewiston",
    sourceName: "City of Lewiston Fire Department", stack: "CivicPlus / city fire code guidance PDF",
    sourceUrl: "https://www.cityoflewiston.org/DocumentCenter/View/163/Open-Burning-Versus-Recreational-Fires-PDF",
    label: "City prohibits most open burning",
    note: "Lewiston prohibits open burning with limited exceptions, including barbecues and recreational fires. Keep recreational fires at least 25 feet from structures, fences and other combustibles. Piles may be at most 3 feet across and 2 feet high. Keep portable outdoor fireplaces at least 15 feet from structures and combustibles. Both require an adult to stay until out and firefighting equipment ready.",
    zone: "Pacific",
    review: { kind: "pdf",
      digest: "225355890cca63e7c9f38c20eb02d9baa06c29db3f7f9bd800c24deaa95499ec" },
  },
  {
    id: "id-payette-city-permits", counties: ["Payette"], scopeNote: "City of Payette",
    sourceName: "Payette Fire Department", stack: "City fire department / HTML",
    sourceUrl: "https://payettefiredepartment.com/",
    officialUrl: "https://payettefiredepartment.com/#permits",
    label: "City permit required for covered open and recreational fires",
    note: "Every fire in Payette needs a permit. No open burning during the yearly ban, July 1 through October 1 and sometimes earlier. None above 90°F or in winds over 10 mph at any time. Open burning permits cover only natural yard debris, for up to 5 days, dawn to dusk. Call county dispatch at 208-642-6006 before an open burn or bonfire. Bonfires need the fire chief’s permission and an inspection. Covered backyard fire pits need a recreational permit, good for up to 90 days, even during a ban. Someone 18 or older must stay with water or an extinguisher.",
    zone: "Mountain",
    review: { kind: "html-blocks", section: "#permits",
      // Leaves out the status card, which changes with each ban.
      blocks: ".max-w-reading, .mt-14 p",
      digest: "917794ae56d264ecd20583c99d409f84dba8dcf1102390823bc0e166132e5660" },
  },
  {
    id: "id-teton-burn-permits", counties: ["Teton"], scopeNote: "Teton County Fire Protection District jurisdiction",
    sourceName: "Teton County Fire & Rescue", stack: "Streamline / HTML",
    sourceUrl: "https://www.tetoncountyfire.org/burn-permit-information",
    label: "Permit required for covered open burning",
    note: "Get a free permit, good for one calendar year, before any open fire. Call dispatch at 208-776-8200 before and after each burn. Start after dawn and put the fire out before dusk. Keep 50 feet from structures. No burning in winds over 10 mph or when the fire official prohibits it. An adult must stay with a way to put it out. Recreational fires need no permit, but must be attended the same way in an improved pit in a developed area, at most 3 feet across and 2 feet high, 25 feet from structures and combustibles. Idaho DEQ bans burning tires, plastics, treated lumber, paint and other listed materials.",
    review: { kind: "html", selector: "#poc .body", spaceBlocks: true, skipScripts: true, links: true,
      digest: "5d32b84feec365f00d8de19679d8e1159fe9ecfc8f2d5455c9505ac24fa68d7d" },
  },
  {
    id: "id-twin-falls-city-permits", counties: ["Twin Falls"], scopeNote: "City of Twin Falls",
    sourceName: "Twin Falls Fire Department", stack: "CivicPlus / HTML",
    sourceUrl: "https://www.tfid.org/734/Online-Burn-Permits",
    label: "City permit required for burning vegetation grown on site",
    note: "Twin Falls requires a permit per address for vegetation grown on site. Permits expire at 11:59 p.m. December 31. Burn only from 8 a.m. to 7 p.m. with constant supervision. No open fires in wind or near combustible structures. Cooking fires, small recreational fires and outdoor fireplaces are permit exceptions.",
    review: { kind: "html", selector: "#page .fr-view", spaceBlocks: true, skipScripts: true, links: true,
      digest: "f2080b24fdd021b756e67ae384602a162a09d229dcfac1ffa6e8268d656734ad" },
  },
  {
    id: "id-cascade-winter-permits", counties: ["Valley"], scopeNote: "Cascade Rural Fire Protection District",
    sourceName: "Cascade Rural Fire Protection District", stack: "Streamline / HTML",
    sourceUrl: "https://www.cascadefireid.gov/burn-permits",
    label: "District permit required for covered off-season burning",
    note: "Cascade Rural Fire Protection District issues local permits for covered burning from October 21 through May 9. City of Cascade and summer permits have separate instructions.",
    zone: "Mountain", seasons: [["10-21", "05-09"]],
    review: { kind: "html", selector: "#poc .body p", startsWith: "Submit an application to apply for a burn permit",
      digest: "7f88f7979c492444fa878a825b0ac505618f753716b7efd2a5259b5007e29fae" },
  },
  {
    id: "id-washington-season", counties: ["Washington"], scopeNote: "Unincorporated Washington County",
    sourceName: "Washington County", stack: "CivicPlus / county code PDF",
    sourceUrl: "https://www.co.washington.id.us/DocumentCenter/View/2027/Open-Burning",
    label: "Seasonal limits on open burning",
    note: "Washington County Code Chapter 10 bans open burning from June 1 through October 20. That includes campfires and warming fires outside a permanent fire grate or fire pit on private property, a developed picnic ground or a campground. A pit must be dug about 16 inches deep, ringed with rock or brick at least 6 inches high, and kept clear of brush with a shovel nearby. Exemptions include permitted farm burning and burns under another government agency’s permit. The sheriff can put out any unattended or uncontrolled fire at your expense.",
    zone: "Mountain", seasons: [["06-01", "10-20"]],
    review: { kind: "pdf",
      digest: "ae0fb9256bc1900d231f655a3e5534a4167bddc3c0c8c376ef15193e53261e88" },
  },
  {
    id: "id-weiser-burn-notice", counties: ["Washington"], scopeNote: "Weiser Fire District",
    sourceName: "Weiser Fire District", stack: "Squarespace / district HTML",
    sourceUrl: "https://www.weiserfiredistrict.com/",
    label: "Notify Washington County dispatch before covered burning",
    // The line above this block switches between allowed and not allowed, so the note doesn't repeat it.
    note: "Call Washington County dispatch at 208-414-2121 before any burning, and ask whether the fire district allows it that day. Outside Weiser city limits, a county ordinance generally bans open burning June 1 through October 20 each year.",
    review: { kind: "html", selector: "#block-yui_3_17_2_1_1677100832876_100041 p", startsWith: "Anyone wanting to burn is required",
      digest: "9b071973678e9653fc96120ca4f552e67c2b4b0075630fa082b538a3e08ae285" },
  },
];

export const idCountyCalendars = rules.map(({
  id, counties, sourceName, sourceUrl, officialUrl = sourceUrl, stack, review, zone = "Mountain", captured = "2026-11-26", ...rule
}) => {
  const state = "ID";
  const mapped = counties.map((name) => {
    const county = countyByName(state, name);
    if (!county) throw new Error(`${id}: unknown Idaho county ${name}`);
    return county;
  });
  const { source, parse } = reviewedLocalCalendar({
    publisher: { id, state, scope: "part", stack, sourceName, sourceUrl, officialUrl },
    counties: mapped, rule, review, zone: US_ZONES[zone], hour: 2,
  });
  return {
    source: { ...source, reportingFips: mapped.map(({ fips }) => fips) },
    parse,
    fixture: `${id}-${captured}.${review.kind === "pdf" ? "pdf" : "html.gz"}`,
  };
});
