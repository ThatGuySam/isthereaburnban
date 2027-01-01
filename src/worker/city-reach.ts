// Which reports reach inside a city. The default is "we can't tell": a report only answers for a city
// when it covers the whole county or state, or when a person has linked it to that city.
import countyPlaces from "../data/county-places.json";
import orderCoverage from "../data/order-coverage.json";
import orderPlaces from "../data/order-places.json";
import type { CountyStatus } from "../shared/types";

type Link = string[] | { places: string[]; limited?: true; standing?: true };
/**
 * Reviewed links: source id -> exact scope text -> Census place GEOIDs. An empty list names an area that is no city's own rule.
 * "limited" means a ban from this report covers one kind of burning or part of the city, so the city shows Limited. Without it, a ban is a Yes.
 * "standing" means a review found a rule that holds until the city changes it. When the report is missing, the city shows Unsure and never a county all-clear.
 */
const ORDER_PLACES = orderPlaces as Record<string, Record<string, Link>>;

type Coverage = { covers?: string[]; maybe?: string[]; complete?: boolean; prohibits?: boolean; limited?: boolean };
/**
 * Reviewed areas that hold several places: source id -> exact scope text -> the places inside. Read from each agency's own list, law or map.
 * "maybe" places are partly inside, or sit within a town the rule names. "complete" means every place left out is outside the area.
 * "prohibits" means the rule bars that burning in the places it covers, even when its label only says "restrictions".
 */
const ORDER_COVERAGE: Record<string, Record<string, Coverage>> = orderCoverage;

/**
 * Reviewed reports stored as part of a county because they cover one activity, not because they skip cities.
 * Each comes from an agency whose rule applies inside city limits. A ban from one of them shows as Limited.
 */
const REACHES_CITIES: Record<string, string> = {
  "mt-deq-winter-open-burning": "Minor open burning under Montana DEQ's winter air-quality program, outside Missoula, Cascade, Yellowstone and Flathead counties and tribal lands",
  "nc-deq-open-burning-hours": "Residential yard waste and land-clearing or right-of-way burning covered by the state air-quality rule",
  "nd-bowman-county-notices": "Open burning in Bowman County, including incorporated cities",
  "nm-bernalillo-open-burning": "Open burning within Albuquerque–Bernalillo County Air Quality Control Board jurisdiction",
  "nm-nmed-open-burning": "Vegetation burning under state air-quality rules outside Bernalillo County and tribal lands",
  "vt-open-burning-permits": "Open burning of natural wood, brush, weeds or grass covered by Vermont's permit law",
};

/**
 * own       - this city's own rule
 * covers    - county, district or state report that includes the city
 * outside   - applies only outside city limits
 * elsewhere - we know it is for other places or for land outside the city
 * unclear   - covers part of the county, and we can't tell whether the city is in it. Shown, never dropped.
 */
export type Reach = "own" | "covers" | "outside" | "elsewhere" | "unclear";

const CITY = "(?:cit(?:y|ies)|towns?|villages?|municipal(?:ity|ities)?|incorporated)";
const OUTSIDE = new RegExp(`\\bunincorporated\\b|\\boutside (?:of )?(?:any |all )?(?:incorporated |municipal )?${CITY}(?! of\\b)`, "i");
/** "Unincorporated X, including the City of Y" and "... and cities without their own rules" reach some cities. */
const REACHES_SOME = new RegExp(`\\bincluding\\b|\\band ${CITY}\\b`, "i");
/** Text after these words lists places the report leaves out. */
const EXCEPT = /\b(?:outside|excluding|except(?: for)?)\b(.*)$/i;
/** One municipality's name and nothing else. A civil town or township can have villages inside it, so those need a review first. */
const ONE_PLACE = /^(?:City|Village|Borough) of ([A-Z][^,;&()]*)$/;

const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\bsaint\b/g, "st").replace(/[^a-z0-9]+/g, " ").trim();
/** One key for the ways a name gets written: "Mt. Pleasant" and "Mount Pleasant", "LaPorte" and "La Porte", "OFallon" and "O'Fallon". */
const nameKey = (name: string) => plain(name).replace(/\bmount\b/g, "mt").replace(/\bfort\b/g, "ft").replace(/ /g, "");
/** Whether text is the name of an incorporated place in the county. */
const isPlaceIn = (fips: string | undefined, text: string) =>
  ((countyPlaces as Record<string, string>)[fips ?? ""] ?? "").split("|").some((name) => nameKey(name) === nameKey(text));
/** Loose on purpose: "Boise" matches Boise City, and "Saint Louis" matches St. Louis. A match only means the rule might be this city's. */
const mayBe = (text: string, place: string) => nameKey(text) === nameKey(place) || ` ${plain(text)} `.includes(` ${plain(place)} `) || ` ${plain(place)} `.includes(` ${plain(text)} `);

/** Whether text names this place, not a longer name that starts or ends with it: "Lake" is not in "Lake City". */
function names(text: string, place: string): boolean {
  const name = place.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])(?<!\\p{Lu}[\\p{L}.'’]* )${name}(?![\\p{L}\\p{N}]| \\p{Lu})`, "u").test(text);
}

const placesIn = (link: Link) => Array.isArray(link) ? link : link.places;

type Scoped = Pick<CountyStatus, "state" | "scope" | "scopeNote" | "sourceId"> & { fips?: string };

export function reach(report: Scoped, place: { id: string; name: string }): Reach {
  const scope = report.scopeNote ?? "";
  const links = report.sourceId ? ORDER_PLACES[report.sourceId]?.[scope] : undefined;
  const coverage = report.sourceId ? ORDER_COVERAGE[report.sourceId]?.[scope] : undefined;
  if (links && placesIn(links).includes(place.id)) return "own";
  if (coverage?.covers?.includes(place.id)) return "covers";
  if (coverage?.maybe?.includes(place.id)) return "unclear";
  if (links || coverage) return links || coverage?.complete ? "elsewhere" : "unclear";
  // County burn orders in Texas normally reach only unincorporated land.
  if (report.state === "TX" && report.scope !== "state" && report.scope !== "part") return "outside";
  const one = ONE_PLACE.exec(scope)?.[1];
  // A new local rule for one city may be this city's own under another spelling, so only a known neighbor's name rules it out.
  if (one) return !mayBe(one, place.name) && isPlaceIn(report.fips, one) ? "elsewhere" : "unclear";
  if (OUTSIDE.test(scope)) {
    // "Unincorporated Lake County and Leadville" reaches Leadville. "Unincorporated Kiowa County" doesn't name the city of Kiowa.
    const inside = scope.replace(EXCEPT, "").replace(/(?:[A-Z][\p{L}.'’-]*,? (?:and )?)+Count(?:y|ies)\b/gu, "");
    return REACHES_SOME.test(scope) || ` ${plain(inside)} `.includes(` ${plain(place.name)} `) ? "unclear" : "outside";
  }
  if (report.scope !== "part") return "covers";
  if (report.sourceId && REACHES_CITIES[report.sourceId] === scope) return "covers";
  if (names(EXCEPT.exec(scope)?.[1] ?? "", place.name)) return "elsewhere";
  return "unclear";
}

/** Whether a review found that a ban here covers only one kind of burning or part of the city. */
export function isLimited(report: Pick<CountyStatus, "sourceId" | "scopeNote">): boolean {
  const [source, scope] = [report.sourceId ?? "", report.scopeNote ?? ""];
  const link = ORDER_PLACES[source]?.[scope];
  return Boolean(link && !Array.isArray(link) && link.limited) || ORDER_COVERAGE[source]?.[scope]?.limited === true || REACHES_CITIES[source] === scope;
}

const STANDING = new Set(Object.values(ORDER_PLACES).flatMap((scopes) => Object.values(scopes))
  .flatMap((link) => !Array.isArray(link) && link.standing ? link.places : []));

/** Whether this city has a standing rule, even when no report of it is stored right now. */
export function hasStandingRule(id: string): boolean {
  return STANDING.has(id);
}

/** Whether a review found that the rule bars burning, not only limits it. */
export function prohibits(report: Pick<CountyStatus, "sourceId" | "scopeNote">): boolean {
  return ORDER_COVERAGE[report.sourceId ?? ""]?.[report.scopeNote ?? ""]?.prohibits === true;
}

/**
 * Mississippi county boards can restrict burning only on unincorporated land (Miss. Code 49-19-351(3)), so "no county ban" says
 * nothing about a city. A county ban still leads on city pages, because leaving it out could make a city look freer than it is.
 */
export function clearsOnlyOutside(report: Pick<CountyStatus, "status" | "scope">, state: string): boolean {
  return state === "MS" && report.status === "none" && report.scope !== "state" && report.scope !== "part";
}

function sourcesByPlace(entries: [string, string[]][]): ReadonlyMap<string, ReadonlySet<string>> {
  const sources = new Map<string, Set<string>>();
  for (const [source, places] of entries) for (const id of places) {
    const known = sources.get(id);
    if (known) known.add(source);
    else sources.set(id, new Set([source]));
  }
  return sources;
}
const LINKED = sourcesByPlace(Object.entries(ORDER_PLACES).map(([source, scopes]) => [source, Object.values(scopes).flatMap(placesIn)]));
const COVERING = sourcesByPlace(Object.entries(ORDER_COVERAGE).map(([source, scopes]) =>
  [source, Object.values(scopes).flatMap(({ covers = [], maybe = [] }) => [...covers, ...maybe])]));
const NO_SOURCES: ReadonlySet<string> = new Set();

/** Every source with a rule a review linked to the city, whether or not a snapshot has heard from it. */
export const linkedSources = (id: string) => LINKED.get(id) ?? NO_SOURCES;
/** Every source with a reviewed area that takes in the city, in full or in part. */
export const coveringSources = (id: string) => COVERING.get(id) ?? NO_SOURCES;

/** Whether a review linked one of this source's rules to the city. */
export function isLinkedTo(sourceId: string, id: string): boolean {
  return linkedSources(id).has(sourceId);
}

/** Whether a review tied this exact rule to any city. */
export function isReviewed(sourceId: string, scope: string): boolean {
  return Boolean(ORDER_PLACES[sourceId]?.[scope] ?? ORDER_COVERAGE[sourceId]?.[scope]);
}

/** True when the source only publishes rules we have linked to other places. */
export function isLinkedElsewhere(sourceId: string, id: string): boolean {
  return Boolean(ORDER_PLACES[sourceId]) && !ORDER_COVERAGE[sourceId] && !isLinkedTo(sourceId, id);
}
