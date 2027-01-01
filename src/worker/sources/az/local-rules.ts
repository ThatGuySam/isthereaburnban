import { countyByName } from "../../counties";
import { US_ZONES } from "../lib/dates";
import { reviewedLocalCalendar, type LocalCalendarEvidence, type LocalCalendarRule } from "../lib/local-calendar";

type Rule = LocalCalendarRule & {
  id: string;
  county: string;
  stack: string;
  sourceName: string;
  sourceUrl: string;
  officialUrl?: string;
  review: LocalCalendarEvidence;
  additionalRules?: readonly LocalCalendarRule[];
};

const rules: readonly Rule[] = [
  {
    id: "maricopa-open-burn-permits", county: "Maricopa", stack: "CivicPlus / HTML",
    sourceName: "Maricopa County Air Quality Department",
    sourceUrl: "https://www.maricopa.gov/1818/Permits-Forms-and-Payments",
    officialUrl: "https://www.maricopa.gov/1830/Burning-Activities",
    scopeNote: "Maricopa County Air Quality Department jurisdiction",
    label: "Open burn permit required for listed activities",
    note: "Always prohibited: burning garbage or lawn debris, clearing non-agricultural land, and any fire during a restricted-burn period. Agricultural clearing, ditchbank burning, tumbleweed disposal and other listed fires need a permit. Recreational fires need no permit from September 1 through April 30, but are not allowed on a declared No Burn Day. For other months and exceptions, check Rule 314.",
    review: {
      kind: "html", selector: "#divEditor920b1e3f-edfa-4f26-a0c3-2e965c3fd175 .fr-view",
      startsWith: "Burn activities that require a permit:", digest: "7931398d113f0fc18a9d960b6a6dd385653afe6cedd036a5544ab44154c78a10",
    },
  },
  {
    id: "maricopa-regional-parks-season", county: "Maricopa", stack: "Americaneagle / HTML",
    sourceName: "Maricopa County Parks & Recreation",
    sourceUrl: "https://www.maricopacountyparks.net/park-updates/",
    officialUrl: "https://www.maricopacountyparks.net/projects/fire-ban-vs-no-burn-day/",
    scopeNote: "Maricopa County regional parks within Maricopa County",
    label: "Annual regional park fire ban",
    note: "The parks department publishes a May 1 through September 30 fire ban. Staff can extend it or announce separate park restrictions. See the parks department for covered fires and exceptions.",
    seasons: [["05-01", "09-30"]],
    review: {
      kind: "html", selector: "table.park-entry-fees td > ul > li",
      startsWith: "Maricopa County's annual fire ban begins", digest: "9f2769971d101ad41eaffa5f5bd524c7c122b90edbfcd3dde0542275b75bbfc2",
    },
  },
  {
    id: "pima-open-burn-permits", county: "Pima", stack: "CivicPlus / HTML",
    sourceName: "Pima County Department of Environmental Quality",
    sourceUrl: "https://www.pima.gov/open-burning",
    scopeNote: "Pima County DEQ jurisdiction outside delegated fire districts",
    label: "Permit required for covered open burning",
    note: "Pima County Code Title 17 requires a permit for covered residential, construction and agricultural burning, with exemptions for qualifying cooking, warming and recreational fires. Delegated districts administer their own permits.",
    review: {
      kind: "html", selector: ".content-item--7515f82f-e12a-446c-abe2-4277e54ad4f1 .fr-view",
      startsWith: "Are You Planning to Conduct One of the Following?", digest: "dca08b66aecb46f91209e08738f9b195834544b69eb9f5d0a58b225013999c2b",
    },
  },
  {
    id: "superstition-open-burn-permits", county: "Pinal", stack: "WordPress / HTML",
    sourceName: "Superstition Fire & Medical District",
    sourceUrl: "https://sfmd.az.gov/fire-prevention/burn-permits/",
    scopeNote: "Superstition Fire & Medical District in Pinal County",
    label: "Permit required for covered plant-material burning",
    note: "Superstition Fire & Medical District says the Area A prohibition on open outdoor fires applies throughout the district May 1–September 30. For covered plant material from your own property, a Pinal County Air Quality permit covers only limited daytime hours. Do not burn household trash. Check emergency restrictions before burning.",
    review: { kind: "html", selector: ".post-entry-2271", spaceBlocks: true, skipScripts: true, links: true,
      digest: "2a01bbc219e660ff6cc52041353ed20ccf80d2b2fe18fb26f4e8e3fb1291cd44" },
  },
  {
    id: "douglas-open-burn-permits", county: "Cochise", stack: "CivicPlus / HTML",
    sourceName: "Douglas Fire Department",
    sourceUrl: "https://www.douglasaz.gov/231/Burn-Permits",
    scopeNote: "City of Douglas",
    label: "City permit required for covered open burning",
    note: "Douglas requires a permit for covered burning and a fire department site evaluation before the burn. Use natural materials only. Keep open piles at least 50 feet from structures and contained burns at least 15 feet away. Avoid overhead utilities and neighboring property. Attend the fire with water and tools ready. Do not burn in high wind, high fire danger, poor air quality, a ban or other unsafe conditions.",
    review: {
      kind: "html", selector: "#divEditoraf76e994-ef0a-4cc5-bb54-6d22aff7c812 .fr-view",
      startsWith: "Conditions", digest: "8563bd6e322ba4922b7675bd084e1bded0b96862cfeac7f48dc00597cd11b2bd",
    },
  },
  {
    id: "flagstaff-outdoor-fire-permits", county: "Coconino", stack: "CivicPlus / HTML",
    sourceName: "Flagstaff Fire Department",
    sourceUrl: "https://flagstaff.az.gov/2981/Fire-Restriction-Stages",
    scopeNote: "City of Flagstaff",
    label: "Written permit required for covered outdoor fires",
    note: "No outdoor fire of any kind without a written Fire Department permit. The city issues open burning permits only at Stage 0, not at Stages 1 to 3. The exception is a barbecue, grill, outdoor fireplace or similar appliance at an inhabited premises or designated campsite, at least 15 feet from anything that can burn. Fire restrictions and Red Flag Warnings can ban those too, so check the city's current stage first.",
    review: {
      kind: "html", selector: "#divEditor885613f5-9552-4478-9ac3-6a0e89aa039a .fr-view li",
      startsWith: "The Wildland Urban Interface (WUI) Code is always applicable", digest: "37a62c629f37ceb8c205e49a97cc13f53b3b260adaa1d6fa3625e2129d739a83",
    },
  },
  {
    id: "central-arizona-pile-permits", county: "Yavapai", stack: "CivicPlus / HTML",
    sourceName: "Central Arizona Fire & Medical Authority",
    sourceUrl: "https://www.cazfire.gov/341/Burn-Permits",
    scopeNote: "Central Arizona Fire & Medical Authority districts in Yavapai County",
    label: "Permit required for residential vegetation piles",
    note: "A CAFMA permit is required to burn piles of vegetation at home, valid through the end of the calendar year. Confirm it is a burn day before registering each burn, and close the burn only when the fire is completely out. Cooking and warming fires, outdoor fireplaces and bonfires need no permit, but fire restrictions can apply. Keep cooking and warming fires (at most 3 feet across and 2 feet high) 25 feet from structures, outdoor fireplaces 15 feet and bonfires 50 feet. Never leave a fire, and keep water and an extinguisher nearby. Commercial burns need a separate permit.",
    review: {
      kind: "html", selector: "#divEditorffad33e9-be7b-46b4-b247-c269cf352cf1 .fr-view > p",
      startsWith: "Residential burn permits", digest: "8b13b2f0e71d51e765d6f1e152fcb09e8b30cf07882443bff3f78407ac572980",
    },
  },
  {
    id: "navajo-dispatch-notification", county: "Navajo", stack: "ASP.NET WebForms / permit terms",
    sourceName: "Navajo County Emergency Management",
    sourceUrl: "https://extend.navajocountyaz.gov/EmergencyManagement/BurnPermit",
    scopeNote: "Unincorporated Navajo County outside fire districts",
    label: "Notify dispatch and the fire department before permitted burning",
    note: "Each time before burning, call Sheriff's Office Dispatch at 928-524-4050 and the local fire department. Give your name, permit number and the burn address. The county permit covers only unincorporated locations outside fire districts.",
    review: {
      kind: "html-blocks", section: "#form1", blocks: "p, mark", digest: "395acb18348aaf85bff8f6d21b1900d94258dbf1e898f51ba87f59a89003d4d6",
    },
  },
  {
    id: "eagar-open-burn-permits", county: "Apache", stack: "Apptegy / public form JSON",
    sourceName: "Town of Eagar",
    sourceUrl: "https://forms.services.thrillshare.com/api/v1/forms/burn-permit/elements?secondary_organization_id=24192",
    officialUrl: "https://www.eagaraz.gov/forms/8925/",
    scopeNote: "Town of Eagar",
    label: "Town permit and dispatch notice required for covered burning",
    note: "Everyone needs a town burn permit, requested by the property owner or a legal representative. Call dispatch at 928-537-4365 before starting the burn and again when it is finished. Burn only between 6 a.m. and 6 p.m. Ask the fire station about permits: 928-551-6200.",
    review: {
      kind: "json-apptegy-form", section: { id: "88900", title: "Burn Permit Rules" },
      digest: "20df0d837cc43dd0d3e1bc957f9ff62b6e232fd89511f1312a296611660a472f",
    },
  },
  {
    id: "pine-strawberry-open-burn-permits", county: "Gila", stack: "GoDaddy / HTML",
    sourceName: "Pine-Strawberry Fire District",
    sourceUrl: "https://psfdaz.com/burn-permits",
    scopeNote: "Pine-Strawberry Fire District in Gila County",
    label: "District permit required to burn yard debris",
    note: "Call the fire station before lighting any outdoor fire. Burning yard debris, pine needles or brush needs an inspection and a permit, issued only when no fire restrictions apply, and only within the allotted hours. No trash. Warming and cooking fires need no permit but may burn only wood, and you must still call first to confirm a fire is allowed.",
    review: {
      kind: "html", selector: "section .x-rt > p",
      startsWith: "When not under fire restrictions, we will inspect", digest: "63eceb0b1d26df4d3b673fd73604b144d8af02622fd1ee9193f9316b5b92c8be",
    },
  },
  {
    id: "duncan-valley-permits", county: "Greenlee", stack: "Wix / HTML",
    sourceName: "Duncan Valley Rural Fire District",
    sourceUrl: "https://www.duncanfireaz.org/burnpermits",
    scopeNote: "Duncan Valley Rural Fire District in Greenlee County",
    label: "Permit required for covered open burning",
    note: "The district issues permits inside its boundary. Small recreational, warming and outdoor cooking fires are exempt from the permit requirement. Confirm emergency restrictions directly with the district.",
    additionalRules: [{
      scopeNote: "Duncan Valley Rural Fire District in Greenlee County",
      label: "Summer open-burn permit suspension",
      note: "The district does not issue or honor open burn permits in June, July or August without express authorization from the fire chief.",
      seasons: [["06-01", "08-31"]],
    }],
    review: {
      kind: "html-blocks", section: "main", blocks: "#comp-lxf9jdyl p, #comp-lxf5b1oo2 p", digest: "8c46a6632b36d8e933349c842eec3c2e8847fdbcae89b6ba560dcee2ce435634",
    },
  },
  {
    id: "pima-rural-permits", county: "Graham", stack: "Squarespace / HTML",
    sourceName: "Pima Volunteer Fire Department",
    sourceUrl: "https://www.pimafire.com/open-burn-permit",
    scopeNote: "Town of Pima and Pima Rural Fire District in Graham County",
    label: "ADEQ permit required for covered open burning",
    note: "Pima Volunteer Fire directs property owners and residents in the town and rural district to obtain state open burn permits, follow all ADEQ rules and notify Graham County Dispatch before a controlled burn.",
    review: {
      kind: "html", selector: "#block-yui_3_17_2_1_1758143830487_4711 p",
      startsWith: "The Pima Volunteer Fire Department currently", digest: "34cb58b2c56044a77d544f9045320a540d1e4ddc467f74f1c4c93f6976f0899c",
    },
  },
  {
    id: "rio-rico-burn-approval", county: "Santa Cruz", stack: "Streamline / HTML permit terms",
    sourceName: "Rio Rico Medical & Fire District",
    sourceUrl: "https://www.rioricomedicalandfire.org/30-day-residential",
    scopeNote: "Rio Rico Medical & Fire District in Santa Cruz County",
    label: "Daily district approval required for residential permit burning",
    note: "Call 520-281-8687 for approval each day before burning. Fires must start at least one hour after sunrise and be out at least two hours before sunset. No burning during an air stagnation advisory or a declared air pollution episode. Stay until the fire is completely out and keep the permit on site. Other smoke and safety conditions also apply.",
    review: {
      kind: "html", selector: ".form-options",
      startsWith: "1. Permittee must call", digest: "ea8e6b20a57e556656e13bff790a9b6f9730d1eaf9dbb87fd6dc4542be5f3c79",
    },
  },
  {
    id: "yuma-rural-open-burn-permits", county: "Yuma", stack: "Squarespace / HTML",
    sourceName: "Rural Metro Fire Department, Yuma County",
    sourceUrl: "https://www.yumacountyfire.org/burn-permit-process",
    scopeNote: "Unincorporated Yuma County within Rural Metro Fire Department jurisdiction",
    label: "Permit required on prescribed burn days",
    note: "Rural Metro requires a permit for covered open burning and prohibits burning weeds in place. Cooking, warming, branding and firefighter training have exceptions. Contact the fire marshal for the permitted day and conditions.",
    review: {
      kind: "html", selector: "#block-yui_3_17_2_1_1775659067164_1584 .sqs-html-content > p",
      startsWith: "The responsibility of Rural Metro Fire Department", digest: "1896ca6d506d1a7f3c28c748c8b2fe2b6f8702441c7e582872b1982981edd4f0",
    },
  },
  {
    id: "la-paz-unified-permits", county: "La Paz", stack: "GoDaddy / PDF permit terms",
    sourceName: "La Paz Unified Fire-Medical District",
    sourceUrl: "https://img1.wsimg.com/blobby/go/2bc2d07c-9375-40cc-b09b-c126836ff0c9/downloads/69777f28-4e26-437d-977b-6f16dd3f7c06/Burn%20Permit.pdf?ver=1795640515462",
    officialUrl: "https://lapazfiremedical.com/fire-safety-1",
    scopeNote: "La Paz Unified Fire-Medical District",
    label: "Permit burning limited to approved dates and conditions",
    note: "Burn only on the dates and hours the district permit approves. No burning in high winds, Red Flag Warnings or air-quality restrictions. A responsible adult must stay until the fire is completely out, with water and tools on site and at least a 10-foot cleared firebreak. No burn barrels, plastics, tires, treated lumber or household garbage. Check for a burn ban before lighting.",
    review: { kind: "pdf", digest: "33ace62302c52c0c30e540829fd78dae90292cb1629eb79d922e519d4fac659f" },
  },
  {
    id: "desert-hills-burn-validation", county: "Mohave", stack: "HTML site / PDF permit terms",
    sourceName: "Desert Hills Fire Department",
    sourceUrl: "https://deserthillsfire.com/Site_DHFD/Contact_us__files/Burn%20Permit.pdf",
    scopeNote: "Desert Hills Fire Department jurisdiction in Mohave County",
    label: "District validation required for the permitted burn day",
    note: "Desert Hills must validate the permit for that day, 8 a.m. to 3 p.m. Call 928-764-3333 at the start and end. Burn only approved material, one pile at a time, in low wind. Never burn trash or oleander. Supervise constantly with pressurized water until completely out. Keep open and barrel burns 50 feet from structures and large vegetation, mechanical burners 4 feet away. All burns are restricted starting May 1. The form gives an invalid September date, so confirm the end date with the department.",
    review: { kind: "pdf", digest: "9a6ac6f78e7fb1839597ade363051eb33f8624098fdc380580d03e15ddaef34a" },
  },
];

export const azLocalBurnRules = rules.map(({
  id, county, stack, sourceName, sourceUrl, officialUrl = sourceUrl, review, additionalRules, ...rule
}) => {
  const area = countyByName("AZ", county);
  if (!area) throw new Error(`Unknown Arizona burning rule county: ${county}`);
  const civicPlus = stack.startsWith("CivicPlus");
  const { source, parse } = reviewedLocalCalendar({
    publisher: { id: `az-${id}`, state: "AZ", scope: "part", stack, sourceName, sourceUrl, officialUrl },
    counties: [area], rule, additionalRules, review, zone: US_ZONES.Arizona, hour: civicPlus ? 12 : 6, standing: true,
  });
  return {
    source: { ...source, pollGroup: civicPlus ? "az-county-daily" : "az-standing-rules", reportingFips: [area.fips] },
    parse,
    fixture: `${id}.${review.kind === "pdf" ? "pdf" : review.kind === "json-apptegy-form" ? "json" : "html"}`,
  };
});
