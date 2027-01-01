type MunicipalCode = {
  id: string;
  county: string;
  publisher: string;
  chapter: string;
  sections: readonly string[];
  digest: string;
  label: string;
  note: string;
};

export const paMunicipalCodes: readonly MunicipalCode[] = [
  {
    id: "towanda-burning", county: "Bradford", publisher: "Towanda Borough",
    chapter: "14272148", sections: ["16063094"],
    digest: "49261aa021add06c16cfe6de4f103da26775cd94d31a71d3c8045ec0351d5e55",
    label: "Open burning limited by borough ordinance",
    note: "Towanda Code § 253-7 prohibits open burning of leaves, weeds, grass clippings, food waste, building materials, treated wood and recyclables. Each property may have one recreational fire at a time, at most 3 feet high, burning dry, clean wood in a noncombustible ring up to 3 feet across and at least 25 feet from combustible structures. No burn barrels. An adult must tend it until out, and burn bans apply. Other open burning is for health or safety hazards with no other practical fix and needs any required permits first.",
  },
  {
    id: "clarion-burning", county: "Clarion", publisher: "Clarion Borough",
    chapter: "27387108", sections: ["27387109"],
    digest: "2bc6e77820a544fd780910ab8ff6d4a70749e8a30d2c93e0072c2a2dafa67c4c",
    label: "Outdoor burning limited by borough ordinance",
    note: "Clarion Code § 71-2 generally requires a purpose-built noncombustible device. Wood and fire logs require a noncombustible screen with mesh no larger than 1/2 inch. No ground fires. Yard waste is banned except for small dried branches used as kindling. Ceremonial fires need Borough Council special event approval on the recommendation of the fire chief, police chief and zoning officer.",
  },
  {
    id: "dubois-burning", county: "Clearfield", publisher: "City of DuBois",
    chapter: "14005685", sections: ["14005693", "14005697"],
    digest: "25c15745ef55804f876c218b21699fce84dd6de06325aeed9ffff0395f26bf8c",
    label: "Refuse burning prohibited and covered vegetation burns require approval",
    note: "DuBois Code §§ 154-2 and 154-3 prohibit open fires to destroy refuse or for salvage. Branches and other eligible vegetation may be burned only with the Fire Chief’s prior written approval, between 9 a.m. and 9 p.m., if no practical disposal alternative exists and the fire creates no hazardous or objectionable condition. No burning on streets or sidewalks.",
  },
  {
    id: "bloomsburg-burning", county: "Columbia", publisher: "Town of Bloomsburg",
    chapter: "37004592", sections: ["37004570", "37004587", "37004599", "37004600"],
    digest: "05940181087965f08c69060dee261c1fb917e56c30c1ad3a0c5d1e6c42663a5e",
    label: "Outdoor fires and bonfires limited by town ordinance",
    note: "No fires from midnight to 7 a.m. Keep fires on private property under 2 feet wide and at most 2 feet high, inside a noncombustible barrier, at least 15 feet from structures and 10 feet from property lines. Burn only charcoal, propane, natural gas or wood that is not pressure treated. A responsible adult must attend with water or an extinguisher until out. Bonfires are limited to certain districts and properties and need a permit, requested at least two weeks ahead. A town fire ban revokes it. Fires on town property need the Police Chief’s written permission.",
  },
  {
    id: "huntingdon-burning", county: "Huntingdon", publisher: "Huntingdon Borough",
    chapter: "31386164", sections: ["31386148", "31386162"],
    digest: "000306bf989301dae8cac591f2da77c572e276b038ec9fd3def6861db0a5e2b2",
    label: "Outdoor burning limited by borough ordinance",
    note: "Huntingdon Code § 7-302 prohibits outdoor burning with two exceptions. Recreational fires, which the code defines as fires used to cook food, are allowed only in approved containers. Those are listed appliances used as directed or outdoor fireplaces with a contained fire chamber and a flue or chimney. Bonfires for purposes such as fire company drills, pep rallies and public celebrations need an application and the Mayor’s approval.",
  },
  {
    id: "indiana-borough-burning", county: "Indiana", publisher: "Indiana Borough",
    chapter: "26868512", sections: ["26868513", "26868516", "26868517"],
    digest: "84fb5d2fa9c19edf8bcb76552833051fadbb283dc0cb654525de3196a87d0d9d",
    label: "Borough consent required for covered outdoor fires",
    note: "Indiana Borough Code §§ 212-1, 212-3 and 212-4 require prior consent from the Borough Manager or designee for outdoor fires. Use a fire-retardant container or keep the fire under one square yard, with no other combustible material within 5 feet of its center. Burn only nontreated wood. A responsible adult 18 or older must be present at all times. Fires in fixtures designed and built for outdoor cooking are exempt from these conditions.",
  },
  {
    id: "punxsutawney-burning", county: "Jefferson", publisher: "Punxsutawney Borough",
    chapter: "11592461", sections: ["11592449"],
    digest: "5a27234375b091e35a0cfffac6e273ba901b2d41fce3f1b05027f54449fbef5e",
    label: "Open burning limited by borough ordinance",
    note: "Punxsutawney § 97-5 prohibits open burning, including yard waste and domestic refuse. Except for fires solely for cooking, listed exceptions require state regional air quality approval and a borough open-burning permit. Fires solely for recreation or ceremony must also be set by or under the supervision of a public officer.",
  },
  {
    id: "loyalsock-burning", county: "Lycoming", publisher: "Loyalsock Township",
    chapter: "13036035", sections: ["13036034", "13036035", "13036042", "13036043", "13036044", "13331644", "13331645", "13331649"],
    digest: "664015f44b1897370e9b6633c28d947539345e623d3948a871663674d374108b",
    label: "Outdoor burning limited by township ordinance",
    note: "Loyalsock Township prohibits outdoor burning, including brush and yard debris, outside listed exceptions. Keep recreational fires at least 20 feet from buildings, structures, trees and shrubs. No recreational fires on streets or public grounds without authorization. Bonfires are for events such as pep rallies and public celebrations and need township and fire company approval. Only owners whose homes lack public sewer or water may burn paper, but not newspaper, cardboard or other recyclables, weekdays from sunrise to sunset, in a screened container with an adult attending, at least 300 feet from adjoining inhabited structures and 20 feet from any structure, tree or shrub. Cooking fires have separate safeguards.",
  },
  {
    id: "lewistown-burning", county: "Mifflin", publisher: "Lewistown Borough",
    chapter: "28668919", sections: ["28668932"],
    digest: "047638fd5f8094eba024fcb7d1a64a48be6dfc41caf5751c752f6dfad9b258a6",
    label: "Outdoor burning limited by borough ordinance",
    note: "Lewistown Code § 110-32 generally prohibits outdoor open fires. Incinerators for listed materials need location and construction approval, inspection and at least 15 feet from buildings and structures. The fire chief may prohibit use in hazardous weather. Qualifying organizational bonfires require the fire chief’s approval and fire department supervision. Limited Fire Prevention Code exceptions apply.",
  },
  {
    id: "east-stroudsburg-burning", county: "Monroe", publisher: "East Stroudsburg Borough",
    chapter: "12386954", sections: ["12386955", "12386960", "12386961"],
    digest: "0d9a75f166f4293fdd74f790e0e8e5295d5d8cb365c3099fa5081b6581f91e25",
    label: "Open burning limited by borough ordinance",
    note: "East Stroudsburg Code §§ 71-1 through 71-3 generally prohibit open fires. The barbecue exception covers only charcoal or wood confined to a commercially built or masonry grill solely for preparing food. Ceremonial bonfires at scheduled official public events need advance approval from Borough Council or Acme Hose Company No. 1. Other official exceptions are limited.",
  },
  {
    id: "mahoning-montour-burning", county: "Montour", publisher: "Mahoning Township",
    chapter: "12423811", sections: ["7260569", "7260586", "7260590"],
    digest: "e4e52ff67e585074974b123f5628d236e174f88744f4e75b2e07d3e1c6380586",
    label: "Outdoor burning limited by township ordinance",
    note: "Mahoning Township, Montour County, bars fires on streets, sidewalks, alleys and public grounds. Other outdoor fires are limited to 7 a.m. to 4 p.m. Tuesday, Thursday and Saturday, excluding holidays. Open refuse and salvage fires are generally prohibited. No garbage, offal, tires, rubber or plastics. Small campfires are for cooking only, using wood or charcoal in a nonflammable enclosed ring with constant adult supervision. Put them out immediately after use.",
  },
  {
    id: "sunbury-burning", county: "Northumberland", publisher: "City of Sunbury",
    chapter: "28785032", sections: ["28785040"],
    digest: "39283bd8a1f59db58b1fcfe66af7760accbe23c94353267d0cc4f0844ea9600a",
    label: "Outdoor burning limited by city ordinance",
    note: "Burn only firewood in a noncombustible chiminea, outdoor fireplace, fire pit or similar container, at most 3 feet across and 2 feet high, with openings screened against sparks. All fires must be out by 11 p.m. Stay at least 10 feet from structures and combustible material, never on a porch, deck or balcony or under an overhang. Attend constantly with water or other extinguishing means. Yard waste, brush, branches under 3 inches thick, treated lumber, garbage and paper are prohibited. Tenants need the landlord’s approval. Public bonfires need permission from the Police Chief and Fire Chief. The city, county or state can prohibit all burning in dry conditions.",
  },
  {
    id: "tamaqua-burning", county: "Schuylkill", publisher: "Tamaqua Borough",
    chapter: "30183329", sections: ["30183292", "30183302", "30183327"],
    digest: "2ea383666f846c0dafc5442d88e87e8029d44f854519fdd56831968e0a4890ca",
    label: "Burn permit required for covered vegetation and outdoor fireplaces",
    note: "Open burning is prohibited unless borough code allows it, and is barred during fire chief, county or state bans. Burning leaves, brush or clean wood needs a one-time permit. Burn it only from dawn to dusk, on the property where it was generated, at least 50 feet from neighbors’ buildings and any combustibles. Campfires need no permit but must be in a fire ring or pit, at least 50 feet from combustibles. Bonfires need Fire Chief approval. Outdoor fireplaces need permits. Someone 18 or older must stay with extinguishing equipment until the fire is cold. A moratorium can suspend issued permits.",
  },
  {
    id: "selinsgrove-burning", county: "Snyder", publisher: "Selinsgrove Borough",
    chapter: "44137497", sections: ["44137513", "44137514"],
    digest: "4f800525e4f3f6cb529ad21701e8709054a8832186eafb914b10b1ef1d6d21d9",
    label: "Outdoor burning limited by borough ordinance",
    note: "Selinsgrove §§ 10-104 and 10-105 generally prohibit outdoor burning. The exceptions include fires solely for cooking food or solely for ceremonies. The outdoor heating or lighting exception requires a ceramic, brick or steel chiminea using only wood, wood chips or charcoal. There is no general recreational exception in these sections.",
  },
  {
    id: "wellsboro-burning", county: "Tioga", publisher: "Wellsboro Borough",
    chapter: "32634334", sections: ["32634315"],
    digest: "113c8fbd28d3251193149e37aa7a2f83857aed307b11c28d7857d7b9202d842a",
    label: "Open burning limited by borough ordinance",
    note: "Wellsboro § 10-405 generally prohibits open burning, including yard waste and refuse. Cooking, recreational and ceremonial exceptions have limits. Obtain a borough bonfire permit at least 72 hours ahead. Public demonstrations involving burning need a separate permit. The owner or agent, age 18 or older, must attend with extinguishing equipment until the fire is out. No accelerants.",
  },
  {
    id: "warren-city-burning", county: "Warren", publisher: "City of Warren",
    chapter: "16100836", sections: ["16100821", "16100822"],
    digest: "fc71f588a885b138e18db4983c96052a0118beb1b8423cc55366adacc5a8c8bd",
    label: "Open burning prohibited and bonfires require a permit",
    note: "Open burning is prohibited, including to dispose of refuse. Bonfires need a city permit and 50 feet of clearance from structures and combustible material. Recreational fires need 25 feet and portable outdoor fireplaces 15 feet. Keep every fire at least 10 feet from property lines and public sidewalks. Burn only firewood in bonfires, and firewood or charcoal in recreational fires inside a noncombustible barrier. Use portable fireplaces as the manufacturer directs, burning only firewood, charcoal, propane or natural gas. An adult must attend until out with extinguishing equipment ready. Never light fires with liquids not made for that purpose.",
  },
  {
    id: "chambersburg-burning", county: "Franklin", publisher: "Chambersburg Borough",
    chapter: "10693403", sections: ["10693394"],
    digest: "42b85463aadfc8aae69fb93b45f6dfc851e40ea32292b95eaf6cbd21808a9c25",
    label: "Open burning and recreational fires prohibited",
    note: "Open burning and recreational fires are prohibited. Portable outdoor fireplaces are allowed only when used under the manufacturer’s instructions, at least 15 feet from structures and combustible material. One- and two-family dwellings are exempt from that distance only. Attend until out with an extinguisher rated at least 4-A or other approved equipment ready. Do not burn refuse, recyclables or leaf waste. The fire department can put out a hazardous fire or one whose smoke offends neighbors.",
  },
  {
    id: "duncannon-burning", county: "Perry", publisher: "Duncannon Borough",
    chapter: "13964629", sections: ["13964637"],
    digest: "c1748e2a8ac189009e3820942e0832d97548bfa2c2e3a01ddbef7502df04cf5c",
    label: "Police notification required for covered yard-waste burns",
    note: "Duncannon Code § 94-3 bars all fires during drought, extreme weather or a government burn ban. The sunset-to-sunrise ban exempts only fires solely for cooking. A responsible adult must attend with extinguishing equipment. Notify borough police by phone or in person ahead of eligible yard-waste fires, limited to waste generated and burned on the same premises used solely as a home for at most two families.",
  },
  {
    id: "kelly-township-burning", county: "Union", publisher: "Kelly Township",
    chapter: "44776582", sections: ["44776592"],
    digest: "f287d05987642e16b8d33722bfee842c548660ea2739122594923c5490723600",
    label: "Open fires limited by township ordinance",
    note: "Kelly Township § 7-105 limits listed dry materials in covered zones to sunrise–sunset Monday, Wednesday and Friday and sunrise–1 p.m. Saturday (sunset on the last Saturday). Use a vented noncombustible container with wire mesh up to 1/2 inch and supervision by someone 16 or older. Extinguish by closing time. Adult-supervised recreational fires need a metal or masonry enclosure up to 3 feet across, 25 feet from structures and 10 feet from adjoining property lines. Specified exceptions require written permission and county emergency notice. Group ceremonies need fire chief or delegate approval and supervision.",
  },
  {
    id: "milford-borough-burning", county: "Pike", publisher: "Milford Borough",
    chapter: "32395021", sections: ["47183351", "47183352"],
    digest: "de047a232b116dd6382634894499ed001718f0de439bb16a87938c53bfd6b026",
    label: "Leaf and garbage burning prohibited",
    note: "Milford Code Chapter 115 prohibits burning leaves and garbage, and any fire on the paved parts of streets, alleys or public grounds. Fires on private property must be confined to a suitable noncombustible container, such as one covered with a screen of at most 2-inch mesh, at a safe distance from buildings and property lines. Temporary exceptions need the Zoning Committee’s approval first. Barbecue grills and fireplaces used for cooking are exempt from the container and distance rules.",
  },
  {
    id: "bradford-city-burn-permit", county: "McKean", publisher: "City of Bradford",
    chapter: "49551437", sections: ["49551418", "49551423"],
    digest: "274ce521a126fd2a8e52eea8b2f56f108f00c3f6fae83441899725f5f830a1f7",
    label: "Confirm burn permit rules with the Fire Department",
    note: "Bradford Code Chapter 111 adopts the 2018 International Fire Code and later editions used by Pennsylvania, with local amendments. It requires an operational permit for activities listed in the fire code. The reviewed sections do not spell out outdoor fire limits or permit conditions. Confirm the requirements for your fire with the Fire Department before lighting.",
  },
];
