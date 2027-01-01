import { countyByName } from "../../counties";
import { reviewedLocalCalendar, type LocalCalendarEvidence, type LocalCalendarRule } from "../lib/local-calendar";
import { PACIFIC } from "./daily";

type LocalRule = LocalCalendarRule & {
  id: string;
  counties: readonly string[];
  sourceName: string;
  stack: string;
  url: string;
  officialUrl?: string;
  countyScopeNotes?: Readonly<Record<string, string>>;
  fixture: string;
  review: LocalCalendarEvidence;
};

const rules: readonly LocalRule[] = [
  {
    id: "bay-area-open-burning", counties: ["Alameda", "Contra Costa", "Marin", "Napa", "San Francisco", "San Mateo", "Santa Clara", "Solano", "Sonoma"],
    sourceName: "Bay Area Air District", stack: "Sitecore / HTML", url: "https://www.baaqmd.gov/permits/open-burn",
    fixture: "bay-status-rule.html",
    review: { kind: "html", selector: "p", startsWith: "To reduce the harmful effects of smoke on public health", digest: "f6a2a71e847644a1b8dff8b941d9bac71bd581903541d1e2612d38036beebde3" },
    label: "Open burning limited to listed burn types",
    scopeNote: "Bay Area Air District jurisdiction, open burning under Regulation 5",
    countyScopeNotes: { Solano: "Southwestern Solano County in Bay Area Air District jurisdiction", Sonoma: "Southern Sonoma County in Bay Area Air District jurisdiction" },
    note: "Regulation 5 limits open burning to listed exceptions. The district lists a permissible season and notification requirements for each eligible burn type.",
  },
  {
    id: "south-coast-open-burning", counties: ["Los Angeles", "Orange", "Riverside", "San Bernardino"],
    sourceName: "South Coast Air Quality Management District", stack: "PDF rule / Sitefinity",
    url: "https://www.aqmd.gov/docs/default-source/rule-book/rule-iv/rule-444.pdf",
    officialUrl: "https://www.aqmd.gov/home/rules-compliance/compliance/open-burn", fixture: "south-rule.pdf",
    review: { kind: "pdf", digest: "d3867cc29ba2917aa02be6d0af44211df56da5ae84f40923c367f2ef28251d35" },
    label: "Outdoor residential waste burning prohibited by Rule 444",
    scopeNote: "South Coast AQMD jurisdiction, outdoor residential waste burning",
    note: "Do not burn residential waste outdoors (Rule 444). Other eligible burns, such as agricultural, tumbleweed and declared fire-hazard burns, generally need a written permit, a day when the district and the fire agency allow burning, and a Burn Authorization Number for each day, requested by 4 p.m. the day before. Field crops may be lit only 10 a.m.–5 p.m. Most others may not start until an hour after sunrise, with no lighting or added fuel in the last two hours before sunset. Beach fires have separate limits.",
  },
  {
    id: "north-coast-burn-permits", counties: ["Del Norte", "Humboldt", "Trinity"],
    sourceName: "North Coast Unified Air Quality Management District", stack: "Streamline / HTML",
    url: "https://www.ncuaqmd.org/standard-burn-permits", fixture: "nocopermits-rule.html",
    review: { kind: "html", selector: "#poc .body p", startsWith: "It is mandatory to obtain a valid burn permit", digest: "46a3196f34ffb944940b4783b2030a1f25dd00d05742375dcabc53dee0f94bce" },
    label: "Permit required for open vegetation burning",
    scopeNote: "North Coast Unified air district, open burning of vegetation grown on site",
    note: "Get a valid district burn permit before any open outdoor burning of dried, natural vegetation grown on site. Small recreational and ceremonial campfires need no district permit. Call the district for the current zone decision.",
  },
  {
    id: "great-basin-burn-permits", counties: ["Alpine", "Inyo", "Mono"],
    sourceName: "Great Basin Unified Air Pollution Control District", stack: "HTML",
    url: "https://gbuapcd.org/PermittingAndRules/Burning/", fixture: "greatbasin-rule.html",
    review: { kind: "html", selector: ".mainDiv h5", startsWith: "For residential burning, a burn permit must be obtained", digest: "33e46f62cde3975f13da92fc3f8dd43f8ebc67ccf693862dfdd4e468031034f2" },
    label: "Fire agency permit required for residential open burning",
    scopeNote: "Great Basin Unified air district, residential open vegetation burning",
    note: "Get a burn permit from your local fire agency and burn only on California Air Resources Board permissive burn days. A permissive day does not mean the fire agency has found it safe to burn. Check with the agency that issued your permit before you burn.",
  },
  {
    id: "monterey-bay-backyard-season", counties: ["Monterey", "San Benito", "Santa Cruz"],
    sourceName: "Monterey Bay Air Resources District", stack: "Streamline / HTML",
    url: "https://www.mbard.org/burn-permits", fixture: "mbard-rule.html",
    review: { kind: "html", selector: "#poc .body h4", startsWith: "Backyard Burning is the burning of green waste material", digest: "b2cfb489fea29510a36f928d7d0db1bb9d95bf45389e6f70b9fc320a5bff732e" },
    seasons: [["05-01", "11-30"]], label: "Backyard green-waste burn season closed",
    scopeNote: "Monterey Bay Air Resources District, backyard green-waste burning",
    note: "The district's normal backyard burn season runs December 1 through April 30. During the season, residents must obtain required permits and check fire agency orders and daily authorization.",
  },
  {
    id: "monterey-bay-backyard-permits", counties: ["Monterey", "San Benito", "Santa Cruz"],
    sourceName: "Monterey Bay Air Resources District", stack: "Streamline / HTML",
    url: "https://www.mbard.org/burn-permits", fixture: "mbard-permits-rule.html",
    review: { kind: "html", selector: "#poc .body p, #poc .body h4", startsWith: "In addition to the MBARD permit, Backyard Burners", digest: "2eb13b3e1fe6b9c5d67fc2cde2791a69f4604433fb8de51cd2fa3e1cfacf97c8" },
    seasons: [["12-01", "04-30"]], label: "Backyard burning requires a district permit",
    scopeNote: "Monterey Bay Air Resources District, eligible backyard green-waste burning",
    note: "During the district's December through April season, eligible backyard burners need the air district permit and any required fire agency permits. Check for burn-day restrictions and applicable fire orders.",
  },
  {
    id: "sacramento-rural-yard-burning", counties: ["Sacramento"],
    sourceName: "Sacramento Metropolitan Air Quality Management District", stack: "SharePoint / HTML",
    url: "https://www.airquality.org/residents/outdoor-burning/open-burning-(rural-yard-burning)", fixture: "sac-rule-rule-2026-12-28.html",
    review: { kind: "html", selector: "#WebPartWPQ3 .ms-rtestate-field", startsWith: "Open burning is illegal in most parts of Sacramento County", digest: "72ad5e8d956f608a74e25dc97ce9e59fe47e4f58cf0bdcf443b08ac37ef95237" },
    label: "Yard burning limited to permitted rural areas",
    scopeNote: "Sacramento County, rural yard and open vegetation burning under Rule 407",
    note: "Open burning is illegal in most of Sacramento County, including all cities. Where it is legal, you need a residential burn permit from your local fire department and a legal burn day; call 279-972-2876 for the day’s status. Burn only dry, natural vegetation from your own residence. Check the district’s burning zone map first.",
  },
  {
    id: "northern-sierra-open-burning", counties: ["Nevada", "Plumas", "Sierra"],
    sourceName: "Northern Sierra Air Quality Management District", stack: "Streamline / HTML",
    url: "https://www.nsaqmdca.gov/burning-faq", fixture: "sierra-faq-rule.html",
    review: { kind: "html", selector: "#poc .body li", startsWith: "An Air Pollution Permit is required for any non-residential burn", digest: "f8f34dab973fab901110e9f8a1bd913bc1c6738a355704e166dbe766fd3b353d" },
    label: "Air district permit required for non-residential burning",
    scopeNote: "Northern Sierra air district, non-residential open burning",
    note: "The district requires an air pollution permit for any non-residential burn, such as a timber harvest, construction project or agricultural operation. Check the separate rules for residential burning.",
  },
  {
    id: "northern-sierra-city-burning", counties: ["Nevada", "Plumas"],
    sourceName: "Northern Sierra Air Quality Management District", stack: "Streamline / HTML",
    url: "https://www.nsaqmdca.gov/burn-day-status", fixture: "sierra-rule.html",
    review: { kind: "html", selector: "#poc .body p", startsWith: "Open Residential burning is NOT ALLOWED", digest: "1094cf90906250b937382a9cb2ae4d32be56f2913eb64df2acbfa15369378227" },
    label: "Open residential burning prohibited within listed cities",
    scopeNote: "Listed cities in the Northern Sierra air district",
    countyScopeNotes: { Nevada: "Cities of Grass Valley and Nevada City", Plumas: "City of Portola" },
    note: "The district lists Grass Valley and Nevada City in Nevada County and Portola in Plumas County as closed to open residential burning.",
  },
  {
    id: "shasta-vegetation-permits", counties: ["Shasta"],
    sourceName: "Shasta County Fire Department", stack: "WordPress / HTML",
    url: "https://shastacountyfire.org/burn-permits/", fixture: "shasta-rule.html",
    review: { kind: "html", selector: "p", startsWith: "Most open burning in Shasta County requires a permit", digest: "b45b16758af9ae814bf4f3c724dba66da1199240eaafdb0f9514496666a3f6cf" },
    label: "County permit required for covered hazard-reduction burns",
    scopeNote: "Shasta County, hazard-reduction burning covered by the county permit",
    note: "Most open burning in Shasta County requires a permit. In a State Responsibility Area (rural, unincorporated land), you need a CAL FIRE burn permit. You may also need a Shasta County Fire Hazard Reduction Burn Permit, depending on the type of burning. Check for burn bans and the daily burn decision before lighting.",
  },
  {
    id: "siskiyou-local-permits", counties: ["Siskiyou"],
    sourceName: "Siskiyou County Air Pollution Control District", stack: "CivicPlus / Drupal HTML",
    url: "https://www.siskiyoucounty.gov/914/Burn-Day-Information", fixture: "siskiyou-now-rule.html",
    review: { kind: "html-heading", selector: "div.fr-view", heading: "City Residential Burning Information", digest: "4679e3cb47108d83b7fa42835861db11350e740caf82a7efc18f056c8f107888" },
    label: "Local restrictions on residential open burning",
    scopeNote: "Siskiyou County communities listed on the air district's burn information page",
    note: "Residential burning requires year-round permits in Dorris, Etna, Fort Jones, McCloud, Montague, Mount Shasta, Weed and Yreka. It is prohibited in Lake Shastina and Tulelake. Check with local fire officials or City Hall and confirm the county’s daily burn decision.",
  },
  {
    id: "modoc-open-burning-rule", counties: ["Modoc"],
    sourceName: "Modoc County Air Pollution Control District", stack: "CARB rule repository / HTML",
    url: "https://ww2.arb.ca.gov/sites/default/files/classic/technology-clearinghouse/rules/RuleID1721.html",
    fixture: "modoc-rule.html",
    review: { kind: "html", selector: "body", digest: "0e05b432763518a6658515c533034ea6729b359ceb145f526e0c72f805df4df3" },
    label: "Open waste and clearing burns limited by Rule 4.3",
    scopeNote: "Modoc County APCD jurisdiction, outdoor waste burning and brush clearance",
    note: "The district limits open burning of waste. The rule allows certain right-of-way, brush and development waste burns on permissive days only. Follow current local fire and materials rules.",
  },
  {
    id: "el-dorado-pile-permits", counties: ["El Dorado"],
    sourceName: "El Dorado County Air Quality Management District", stack: "Granicus OpenCities / HTML",
    url: "https://www.eldoradocounty.ca.gov/Services/Burn-Day", fixture: "eldor-rule.html",
    review: { kind: "html", selector: "p", startsWith: "In El Dorado County, outdoor burning is limited", digest: "25e4d95219aede767c07ad97831214b980508a06d5a979862cfb108b7d58fb7a" },
    label: "Air district permit required for piles over four by four feet",
    scopeNote: "El Dorado County air district, outdoor vegetation pile burning",
    note: "Burn only dry vegetation from the same property. It is illegal to burn lumber or garbage. Any pile larger than 4 by 4 feet needs a free air district permit. Every outdoor burn must follow the county’s burn day and no burn day decisions. Check separate fire agency requirements.",
  },
  {
    id: "lake-south-district-permits", counties: ["Lake"],
    sourceName: "South Lake County Fire Protection District", stack: "Streamline / HTML",
    url: "https://www.southlakecountyfire.org/residential-burn-permit", fixture: "lake-fire-rule.html",
    review: { kind: "html", selector: "#poc .body p", startsWith: "Permit allowing Residents of 1.0 acre lot", digest: "0f95cf1c724b893d1be5cb8aab1811c8553bcef36ebccc1ba4fae8729012c51b" },
    label: "Residential hazard-reduction burns limited to qualifying lots",
    scopeNote: "South Lake County Fire Protection District, residential hazardous vegetation",
    note: "The district’s residential permit covers hazardous vegetation on lots of at least 1 acre with a one- or two-family dwelling. It is valid only with proof of payment. Burn only on days approved by the Lake County Air Quality Management District.",
  },
  {
    id: "san-luis-obispo-backyard-permits", counties: ["San Luis Obispo"],
    sourceName: "San Luis Obispo County Air Pollution Control District", stack: "PHP / HTML",
    url: "https://www.slocleanair.org/rules-regulations/burning.php", fixture: "ss-slo-rule.html",
    review: { kind: "html", selector: ".content.with-sidebar li", startsWith: "All Backyard burning requires an APCD Burn Permit.", digest: "53dfe87e58d41cf44258e3267e00596c6f1f8bf5932042cdf433d2a2a31bb629" },
    label: "Backyard vegetation burning requires an air district permit",
    scopeNote: "San Luis Obispo County air district, residential backyard burning",
    note: "All backyard burning needs an air district burn permit. Ask the district whether your address is eligible, since urban and village areas may be excluded, and whether burning is allowed that day before lighting.",
  },
  {
    id: "santa-barbara-pile-burning", counties: ["Santa Barbara"],
    sourceName: "Santa Barbara County Fire Department", stack: "WordPress / HTML",
    url: "https://sbcfire.com/permit-burning/", fixture: "santa-barbara-rule.html",
    review: { kind: "html", selector: ".et_pb_text_inner p", startsWith: "Permit burning is allowed within State Responsibility Areas", digest: "26e3fe0d5aaedf0b3f40e5bbc0bc140767c4d92c100d60fa42928cb1c4edbe90" },
    label: "County Fire limits permit pile burning by preparedness level",
    scopeNote: "Santa Barbara County Fire Department jurisdiction, permitted pile burning",
    note: "County Fire permits cover burn piles only, not standing vegetation. Permitted burning is allowed when the department is at its Low Fire Season Preparedness Level. Agricultural burning may be allowed under certain controlled conditions during high fire season. Check the county’s daily burn status before lighting.",
  },
  {
    id: "amador-open-burning-rule", counties: ["Amador"],
    sourceName: "Amador County Air Pollution Control District", stack: "CARB rule repository / HTML",
    url: "https://ww2.arb.ca.gov/sites/default/files/classic/technology-clearinghouse/rules/RuleID29.html", fixture: "amador-303-rule.html",
    review: { kind: "html", selector: "p", startsWith: "AMADOR COUNTY AIR POLLUTION CONTROL DISTRICT RULE 303", digest: "30d595192de3f87656673c1c0b8a2feae01eb10fa2597f24c61ab5480b474c02" },
    label: "Covered open burning limited to permissive days",
    scopeNote: "Amador County air district, burning covered by Rule 303",
    note: "Rule 303 restricts covered open burning to permissive days and preserves fire agency bans. The district lists separate permit and exception requirements.",
  },
  {
    id: "calaveras-open-burning-permits", counties: ["Calaveras"],
    sourceName: "Calaveras County Air Pollution Control District", stack: "DNN / HTML",
    url: "https://www.calaverasgov.us/ema/Air-Pollution-Control/Burn-Day-Permits-and-Information", fixture: "calaveras-rule.html",
    review: { kind: "html", selector: "p", startsWith: "When burning is allowed, you are required to have an Air Pollution Control Burning Permit", digest: "821aa564a167c0378793980a6544d981447c4a3b4288f1470fe286ff37507fd3" },
    label: "Air district permit required for qualifying vegetation burns",
    scopeNote: "Calaveras County air district, covered parcel and commercial burns",
    note: "When burning is allowed, the air district requires a permit for properties of five acres or more and for commercial operations. Check the district's telephone burn line and local fire requirements.",
  },
  {
    id: "tuolumne-covered-burn-permits", counties: ["Tuolumne"],
    sourceName: "Mi-Wuk Sugar Pine Fire Protection District", stack: "Streamline / HTML",
    url: "https://www.mwspfire.us/burn-permits-required", fixture: "tuol-wuk-rule.html",
    review: { kind: "html", selector: "#poc .body p", startsWith: "You need an APCD burn permit if you are", digest: "66497713ca982e88c0bb0ac4ba1061f2721450a7ff46b5113d06ef18a08a8e99" },
    label: "Air district permit required for specified vegetation burns",
    scopeNote: "Mi-Wuk Sugar Pine Fire Protection District, covered burns in Tuolumne County",
    note: "The district directs burners to obtain APCD permits for vegetation burns over two acres and for listed commercial, development and public agency work. Contact the district for residential permit availability.",
  },
  {
    id: "mariposa-hazard-reduction-permits", counties: ["Mariposa"],
    sourceName: "Mariposa County Air Pollution Control District", stack: "CivicPlus / PDF",
    url: "https://www.mariposacounty.gov/DocumentCenter/View/97105/APCD-Hazard-Reduction-Burning-Handout-V1-12-22-2023?bidId=",
    officialUrl: "https://www.mariposacounty.gov/2584/Air-Pollution-Burn-Permits", fixture: "mariposa-handout.pdf",
    review: { kind: "pdf", digest: "29094ab542bad05d83437b582b77554030f0cc9e5bcc3f7479f1cacb497901b4" },
    label: "District permit required for covered hazard-reduction burning",
    scopeNote: "Mariposa County air district, vegetation burning covered by district permit rules",
    note: "Call 209-966-1200 or 888-440-2876 first to verify a permissible burn day. In wildfire season (usually May–October) you need both CAL FIRE and air district permits. Once CAL FIRE declares burning allowed, residential clearance within 100 feet of structures needs no air district permit; burning farther out and commercial, development or public-agency clearing still do. Burn only clean, dry vegetation, never in a burn barrel. An adult must attend with fire tools and 10 feet of bare ground.",
  },
  {
    id: "glenn-agricultural-permits", counties: ["Glenn"],
    sourceName: "Glenn County Air Pollution Control District", stack: "CARB rule repository / HTML",
    url: "https://ww2.arb.ca.gov/sites/default/files/classic/technology-clearinghouse/rules/RuleID1127.html",
    fixture: "glenn-rule-rule.html",
    review: { kind: "html", selector: "body", digest: "81935426a7d09195d6ad83abef3582e1f5d4e1e47bbd9e2e51c91fa4600e253d" },
    label: "Agricultural burning requires a district permit",
    scopeNote: "Glenn County air district, agricultural open burning",
    note: "Agricultural burning needs a valid district permit. Do not burn on a no-burn day without a special district permit, or when a fire agency prohibits it. Get district approval first on restricted or quota days. Field crops harvested before September 10 need written district authority to burn October 1–November 15. Report the waste type and amount first. Unless your permit or burn plan sets other hours, light tree and vine prunings only 8:30 a.m.–5 p.m., other farm waste 10 a.m.–5 p.m. Burn only dry material with no tires, rubbish, tar paper or construction debris.",
  },
  {
    id: "lassen-residential-burning", counties: ["Lassen"],
    sourceName: "Lassen County Air Pollution Control District", stack: "CivicPlus / PDF",
    url: "https://www.lassenair.org/DocumentCenter/View/243/Residential-Waste-Brochure-PDF",
    officialUrl: "https://www.lassenair.org/167/Burn-Information", fixture: "lassen-form.pdf",
    review: { kind: "pdf", digest: "356be9e695a34dec8a2f6da8553e6a2a8bd4ea1c63a12d9c44becbe06d76ade9" },
    label: "Residential vegetation burning limited to approved days and material",
    scopeNote: "Lassen County APCD jurisdiction, outdoor residential burning",
    note: "Burn only vegetation grown on your own property, and only on a permissive burn day; call the Burn Line at 530-257-2876 first. Never burn household garbage or plastic. Burn barrels and backyard incinerators are not allowed. The district may exempt barrels, paper and cardboard in designated areas, so ask first. Start the fire with an ignition device the district approves.",
  },
  {
    id: "san-diego-city-recreational-fires", counties: ["San Diego"],
    sourceName: "City of San Diego Fire-Rescue Department", stack: "Drupal / HTML",
    url: "https://www.sandiego.gov/fire/community-risk-reduction/policies/recreational-fires", fixture: "sd-city-rule.html",
    review: { kind: "html", selector: "p", startsWith: "A recreational fire of the described size", digest: "37e871a99e5ce48aedd980cb5d06db0bc75bdb43f6f376f8643458911c661e60" },
    label: "City fire code limits recreational fire size and location",
    scopeNote: "City of San Diego, recreational outdoor fires",
    note: "Keep recreational fires to at most 3 feet across and 2 feet high, at least 25 feet from a structure. A fire in an approved container must be at least 15 feet from a structure. Remove anything that might let the fire spread. Check city and county rules for other activities.",
  },
  {
    id: "placer-city-open-burning", counties: ["Placer"],
    sourceName: "Placer County Air Pollution Control District", stack: "CivicPlus / HTML",
    url: "https://www.placerair.org/1671/Burn-Days", fixture: "placer-rule.html",
    review: { kind: "html", selector: "li", startsWith: "Burning is prohibited within the city limits of Roseville", digest: "c451b9bb79da5338f31a682984628efbb921579538362b441bf258954f068479" },
    label: "Residential open burning prohibited in listed cities",
    scopeNote: "Cities of Roseville, Rocklin and Lincoln",
    note: "The district says burning is prohibited within the city limits of Roseville, Rocklin and Lincoln. A burn day elsewhere in the county does not lift that. Ask your fire agency about other places and activities.",
  },
];

export const caLocalBurningRules = rules.map(({ counties: names, ...rule }, index) => {
  const counties = names.map((name) => {
    const county = countyByName("CA", name);
    if (!county) throw new Error(`Unknown California county: ${name}`);
    return { ...county, scopeNote: rule.countyScopeNotes?.[name] };
  });
  const reviewed = reviewedLocalCalendar({
    publisher: {
      id: `ca-${rule.id}`, state: "CA", scope: "part", stack: rule.stack, sourceName: rule.sourceName,
      sourceUrl: rule.url, officialUrl: rule.officialUrl ?? rule.url,
    },
    counties, rule, review: rule.review, zone: PACIFIC, hour: 5 + index % 4, standing: true,
  });
  return {
    ...reviewed,
    source: { ...reviewed.source, reportingFips: counties.map(({ fips }) => fips) },
    fixture: rule.fixture,
  };
});
