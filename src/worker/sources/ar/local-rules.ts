import { countyByName } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedLocalCalendar, type LocalCalendarEvidence, type LocalCalendarRule } from "../lib/local-calendar";

type Rule = LocalCalendarRule & {
  id: string;
  area: string;
  scopeNote: string;
  stack: string;
  sourceName: string;
  sourceUrl: string;
  /** The adopted rule, when the checked page only points to it. */
  officialUrl?: string;
  /** More conditions from the same rule. City pages list each one. */
  additionalRules?: readonly LocalCalendarRule[];
  review: LocalCalendarEvidence;
};

const rules: readonly Rule[] = [
  {
    id: "rogers-permit", area: "Benton", scopeNote: "City of Rogers", stack: "CivicPlus / HTML",
    sourceName: "Rogers Fire Department", sourceUrl: "https://ar-rogers.civicplus.com/542/Burn-Permit",
    review: { kind: "html", selector: "#divEditor2d13e66a-63c6-45d9-a159-9c702cf6e6b5 .fr-view",
      digest: "72f99a012077818b38534108613e9d95b34645a0ef6bb44d7720637c2fcc096c" },
    label: "Rogers open-burning permit required",
    note: "Rogers requires a permit for covered open burning. Permits are invalid when winds reach 10 mph. Construction sites must obtain permits from Community Risk Reduction.",
  },
  {
    id: "harrison-permit", area: "Boone", scopeNote: "City of Harrison", stack: "Apptegy / HTML page state",
    sourceName: "Harrison Fire Department", sourceUrl: "https://www.harrisonar.gov/page/burning-permits",
    review: { kind: "html-apptegy-node", pageId: 1687328, nodeId: "d351b098-4f4e-4721-b706-7c3a3f1efc82",
      digest: "9f8867ddbed94025b5903daff69b67591e65e9d3617700fdadc65a056daf84be" },
    label: "Harrison daily permit required for non-recreational fires",
    note: "The fire department must approve all outdoor burning. A permit is valid only on its issue day, dawn to dusk, and only for small limbs, leaves and grass clippings. Stay with every fire, keep something ready to put it out and use no accelerants. Recreational fires need no permit, but keep them in a fire ring or pit, at least 10 feet from structures and at most 3 feet across and 2 feet high, with wood no thicker than 6 inches. Land-clearing piles must be inspected in person and approved first. The fire chief can ban burning even without a county or state ban. Call ahead: 870-741-6384.",
  },
  {
    id: "van-buren-city-permit", area: "Crawford", scopeNote: "City of Van Buren", stack: "CivicPlus / HTML",
    sourceName: "Van Buren Fire Department", sourceUrl: "https://cityofvanburenar.gov/153/Fire-Department",
    review: { kind: "html", selector: "#divEditord52c4261-cb43-4df4-b072-2b580cbe6f81 .fr-view > p", startsWith: "Burn Permits",
      digest: "b04b2ff63fdd1d58eaf65c6c48c740db7e80dfc4d83905c709775cf6997c88ee" },
    label: "Van Buren residential open-burning permit required",
    note: "Van Buren requires an approved permit for residential open burning and limits burning to daylight. Ask your local fire station for the permit.",
  },
  {
    id: "paragould-rule", area: "Greene", scopeNote: "City of Paragould", stack: "CivicPlus / HTML",
    sourceName: "Paragould Fire Department", sourceUrl: "https://www.paragouldcityar.gov/183/OPEN-BURNING-REQUIREMENTS",
    review: { kind: "html", selector: "#page .pageContent .widget.editor > .fr-view",
      digest: "2c9499a2f17752b232dcf6b1fd8cbf8a8c9832d50364176821b3ec0af12c9072" },
    label: "Paragould requires fire department review for commercial vegetation burning",
    note: "No burning during a city or county burn ban or in wind over 13 mph. Burn only untreated wood and natural yard debris, from 7 a.m. to sunset. Fires must be out by sunset unless a permit allows more or the fire is in an approved manufactured fire pit. Keep open fires 50 feet from structures, or 25 feet for piles up to 3 feet across and 2 feet high. Keep bonfires 50 feet and recreational fires 25 feet from anything that can burn. Never burn under overhead lines. Stay until the fire is out, with a connected hose or 4-A extinguisher in reach. Before commercial clearing burns, call for an inspection: 870-938-1253.",
  },
  {
    id: "pine-bluff-permit", area: "Jefferson", scopeNote: "City of Pine Bluff", stack: "Streamline / HTML",
    sourceName: "Pine Bluff Fire and Emergency Services", sourceUrl: "https://www.pineblufffire.com/burn-permits",
    review: { kind: "html", selector: "#poc > .body",
      digest: "d87813b6915b0f84bee27b4f42f91a18fa66260a2e626d702c5d2e1367933100" },
    label: "Pine Bluff requires a permit to burn inside city limits",
    note: "Residents inside city limits must have a permit to burn. A container permit lasts one year and requires a closed metal, brick, concrete or rock container with a wire mesh cover of one inch mesh or smaller. A controlled burn permit lasts 60 days and allows only yard waste on the ground. The fire department says Arkansas law prohibits burning anything other than yard waste.",
  },
  {
    id: "russellville-permit", area: "Pope", scopeNote: "City of Russellville", stack: "CivicPlus / Form Center",
    sourceName: "Russellville Fire Department",
    sourceUrl: "https://www.russellvillefire.org/FormCenter/Fire-Department-3/Open-Burn-Permit-43",
    review: { kind: "html", selector: '#formWrap li[data-external-submission-name="e_1"] .tip',
      digest: "665cc3e4f734419406a71003ea0dd276bada672c93a2de55738c2411108bb272" },
    label: "Russellville open-burning registration required",
    note: "All residents must register with the fire department before burning, online or by phone at 479-968-2332, 8 a.m.–5 p.m. Monday–Friday. No permit calls are taken on weekends. Permits are good from January 1 through December 31 of the current year.",
  },
  {
    id: "fayetteville-permit", area: "Washington", scopeNote: "City of Fayetteville", stack: "CivicPlus / HTML",
    sourceName: "Fayetteville Fire Department", sourceUrl: "https://www.fayetteville-ar.gov/4050/Burn-Permits-and-Alternatives",
    review: { kind: "html", selector: "#divEditor29d3296e-2c35-463d-8762-971d2f1c3a1e .fr-view",
      digest: "8bc54ed72dda110b71ee084cd32e4f9dbb53e15a2d1d6e351be4aab448757ed5" },
    label: "Fayetteville residential open-burning permit required",
    note: "Residential burn permits must be requested online. The city warns that smoke and smell from burning brush can be a public nuisance. Open burning is not allowed on City construction projects. The permit page doesn't list allowed materials, hours or distances, so ask the fire department before burning.",
  },
  {
    id: "beebe-open-burning", area: "White", scopeNote: "City of Beebe", stack: "Apptegy / city code PDF",
    sourceName: "City of Beebe",
    sourceUrl: "https://files-backend.assets.thrillshare.com/documents/asset/uploaded_file/5299/Cob/0d517383-dd12-4cfe-bc67-c77a11402c49/Beebe-7---Public-Peace,-Safety-&-Morals.pdf?disposition=inline",
    review: { kind: "pdf", digest: "7d8076ac24905862399a57745ed928ff9e70f2533cd7250d4ab3c8dac0c0ac45" },
    label: "Beebe discourages burning yard waste and brush, and bans burning trash. Check for a burn ban first",
    note: "Officials can also stop open burning that becomes a nuisance or a fire hazard. In February 2026 a burn ban for Beebe and all of White County stopped all outdoor burning. Check for a burn ban and ask the fire department first.",
  },
  {
    id: "bella-vista-permit", area: "Benton", scopeNote: "City of Bella Vista", stack: "Revize / HTML",
    sourceName: "Bella Vista Fire Department", sourceUrl: "https://www.bellavistaar.gov/city_departments/fire___ems/burn_permits.php",
    review: { kind: "html", selector: "#freeform-main", spaceBlocks: true, skipScripts: true, digest: "857c0adda37b906fedcc5e5ae39d15bb636747b74b9c1854bd3adca39e66e1b8" },
    label: "Bella Vista requires a controlled burn permit before burning leaves, limbs or brush, and allows no open burning after sunset",
    note: "A Benton County or city burn ban stops all outdoor fires. Contact the city before every burn: 479-855-3771. Stay close to the fire with water nearby, and put it out if the wind picks up. The city's page says fires must be out by dark. The sunset limit comes from city Ordinance 2021-22. Household trash, construction and demolition waste and treated lumber are prohibited. Burning a lot cleared for a home needs a separate permit.",
  },
  {
    // The FAQ names the ordinance in force and links to it, so a replacement ordinance changes what we check.
    id: "bryant-yard-waste", area: "Saline", scopeNote: "City of Bryant", stack: "City website / HTML and ordinance PDF",
    sourceName: "Bryant Fire Department", sourceUrl: "https://www.bryantar.gov/pages/departments/fire/faq.php",
    officialUrl: "https://www.bryantar.gov/grab/departments/fire/open_burning_ord_2022-29.pdf",
    review: { kind: "html", selector: ".acc-item", startsWith: "Is open burning allowed", spaceBlocks: true, links: true, digest: "e9ec5df81f9a617942b7a1aaf7c00c3e0d3e825d3e01ebafce1fecec02838a1f" },
    label: "Bryant limits yard waste burning to November 1 through March 31, except on parcels of 2 acres or more",
    note: "Parcels of 2 acres or more are exempt from the season but not from the other rules. Yard waste fires must be attended and out by sunset. Burning trash is prohibited. A state, county or city burn ban stops burning inside Bryant.",
    additionalRules: [
      {
        scopeNote: "City of Bryant", seasons: [["04-01", "10-31"]],
        label: "Bryant prohibits yard waste burning from April 1 through October 31, except on parcels of 2 acres or more",
        note: "Parcels of 2 acres or more are exempt from the season but not from the other rules. Burning trash is prohibited all year. A state, county or city burn ban stops burning inside Bryant.",
      },
      {
        scopeNote: "City of Bryant",
        label: "No burning in Bryant on Easter, Thanksgiving or the day after, Christmas Eve, Christmas Day, New Year's Eve or New Year's Day",
        note: "Bryant Ordinance 2022-29 lists these days in its yard waste rules.",
      },
    ],
  },
  {
    id: "jacksonville-open-burning", area: "Pulaski", scopeNote: "City of Jacksonville", stack: "CivicPlus / fire chief order PDF",
    sourceName: "Jacksonville Fire Department",
    sourceUrl: "https://www.jacksonvillear.gov/DocumentCenter/View/235/Open-Burning-PermitPDF",
    review: { kind: "pdf", digest: "588d725420ce6277e00d34c0d0c192c85f4e36a45b9b6bcb481d830f84876cd8" },
    label: "Jacksonville does not authorize burning leaves, trash or other debris, under an undated fire chief's order the city still posts",
    note: "The fire department does not issue burn permits. Limited exceptions, such as cooking fires, depend on there being no county ban. The city picks up yard waste weekly: 501-982-6071.",
  },
  {
    id: "little-rock-permit", area: "Pulaski", scopeNote: "City of Little Rock", stack: "WordPress / HTML",
    sourceName: "Little Rock Fire Department",
    sourceUrl: "https://littlerock.gov/government/city-departments/fire-department/fees-permits/",
    review: { kind: "html", selector: ".entry-content", spaceBlocks: true, skipScripts: true, digest: "4de45a9117da84699d94b2c801bd44c7bdb362178d5f5354cb6fbaa86a705cfa" },
    label: "Little Rock has a burn permit system, but we haven't confirmed the full rule. Ask the fire department before any fire: 501-918-3700",
    note: "The city collects yard waste once a week. North Little Rock is a separate city with its own rules.",
  },
  {
    // The signed Ordinance 828 is an 8.8 MB scan. The city's web copy carries the same permit rule.
    id: "monticello-permit", area: "Drew", scopeNote: "City of Monticello", stack: "Drupal / HTML and ordinance PDF",
    sourceName: "City of Monticello",
    sourceUrl: "https://www.monticelloarkansas.us/ordinance-amend-ordinance-defining-and-limiting-conditions-open-burning-within-city-limits",
    officialUrl: "https://www.monticelloarkansas.us/sites/default/files/uploads/ordinances-resolutions/828-amend-ord.-1981-572-regarding-the-defining-limiting-conditions-for-open-burning-within-the-city-limits.pdf",
    review: { kind: "html", selector: ".field--name-bp-text", spaceBlocks: true, digest: "bd0a85e0b31a73efdba96a1925e51cfe6b0f7db3cc8175a3b721b853dbd4e440" },
    label: "Monticello requires a free fire department permit before burning yard waste",
    note: "A state, county or city burn ban stops burning. Get the required free permit at the central fire station during business hours. The city's posted ordinance text, which is unsigned and undated, requires permit holders to call the fire department before each burn: 870-367-5433. Confirm these limits on that call. Burn yard waste no earlier than 1 hour before sunrise, fully out by 2 hours after sunset, generally 50 feet from structures. Stay with a charged hose or other water ready. No trash or construction waste, and no burning in ditches, alleys or streets. Site clearing needs at least one acre and 24 hours' notice.",
  },
  {
    // The page says burning is prohibited. Its exceptions are in the linked ordinance, which gets a new address when the city replaces the file.
    id: "searcy-open-burning", area: "White", scopeNote: "City of Searcy", stack: "Squarespace / HTML",
    sourceName: "Searcy Fire Department", sourceUrl: "https://www.cityofsearcy.org/fire-department",
    officialUrl: "https://static1.squarespace.com/static/605fcc465a2b921a692e4835/t/650c5d1158b74f59a341aaed/1695309073608/2023-30+Ordinance_Amending+portions+of+Searcy+Maintenance+of+Property+Regulations%2C+burn+policy+-+Copy.pdf",
    review: { kind: "html", selector: ".sqs-html-content", startsWith: "Searcy Burning Policy", spaceBlocks: true, links: true, digest: "80d1cf10cce601c68d7402ea9daa9fc0cbc7eb76738b5de9ae32c0cc01308829" },
    label: "Searcy prohibits burning trash, leaves, limbs and brush, with few exceptions",
    note: "Bonfires and other exceptions need fire department approval first: 501-279-1066. The only exception without approval is a recreational fire pit or chimenea burning untreated wood, propane or natural gas, at least 10 feet from structures and anything that can burn. Check for a burn ban first. The city picks up leaves and limbs: 501-279-1000.",
  },
  {
    id: "texarkana-permit", area: "Miller", scopeNote: "City of Texarkana, Arkansas", stack: "Revize / fee schedule PDF",
    sourceName: "City of Texarkana, Arkansas",
    sourceUrl: "https://texarkanaar.gov/Documents/Departments/Finance/Other/Master_Fee_Schedule.pdf",
    review: { kind: "pdf", digest: "57be845de5bf0adb4efa1c4b33fe9be58930bb40b22d1dae780164e0f8b95995" },
    label: "Texarkana, Arkansas lists an open burning permit in a 2022 fee schedule, but we haven't confirmed whether the city allows any home burning. Don't burn before checking with the fire department: 870-779-4956",
    note: "The fee schedule lists a $200 permit from the Fire Marshal and doesn't say which fires qualify. Texarkana, Texas is a separate city with different rules.",
  },
  {
    // The list names the burn code in force and links to it, so a new or replacement ordinance changes what we check.
    id: "ward-permission", area: "Lonoke", scopeNote: "City of Ward", stack: "Fire department website / HTML and ordinance PDF",
    sourceName: "Ward Fire Department", sourceUrl: "https://fire.wardarkansas.org/ordinances",
    officialUrl: "https://fire.wardarkansas.org/documents/1549/O-2020-11_Control_of_Open_Burning_-_Adopted.pdf",
    review: { kind: "html", selector: "#accordion_docs", spaceBlocks: true, skipScripts: true, links: true, digest: "eda38f5d8c66c7d670a95824de44e33aacae35154a144f1b88f6ce0fcf2350c2" },
    label: "Ward requires fire department permission before burning yard waste. Call first: 501-286-6106",
    note: "Yard waste fires must be 25 feet from structures and attended by an adult. Don't start an open burn when wind is over 10 mph or humidity is under 30%. No open burning during a governor, county or city burn ban.",
  },
];

export const arLocalRules = rules.map(({ id, area, stack, sourceName, sourceUrl, officialUrl = sourceUrl, additionalRules, review, ...rule }) => {
  const county = countyByName("AR", area);
  if (!county) throw new Error(`Unknown Arkansas local-rule county: ${area}`);
  return reviewedLocalCalendar({
    publisher: { id: `ar-${id}`, state: "AR", scope: "part", stack, sourceName, sourceUrl, officialUrl },
    counties: [{ fips: county.fips, name: county.name }],
    rule, additionalRules, review, zone: US_ZONES.Central, hour: 9,
  });
});
