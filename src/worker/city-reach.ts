// Which reports reach inside a city. The default is "we can't tell": a report only answers for a city
// when it covers the whole county or state, or when a person has linked it to that city.
import orderPlaces from "../data/order-places.json";
import type { CountyStatus } from "../shared/types";

/** Reviewed links: source id -> exact scope text -> Census place GEOIDs. An empty list names an area that is no city's own rule. */
const ORDER_PLACES: Record<string, Record<string, string[]>> = orderPlaces;

/**
 * Reviewed reports stored as part of a county because they cover one activity, not because they skip cities.
 * Each comes from an agency whose rule applies inside city limits.
 */
const REACHES_CITIES: Record<string, string> = {
  "ca-bay-area-open-burning": "Bay Area Air District jurisdiction, open burning under Regulation 5",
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
 * elsewhere - names other places, or parks and other public land
 * unclear   - covers part of the county, and we can't tell whether the city is in it
 */
export type Reach = "own" | "covers" | "outside" | "elsewhere" | "unclear";

const CITY = "(?:cit(?:y|ies)|towns?|villages?|municipal(?:ity|ities)?|incorporated)";
const OUTSIDE = new RegExp(`\\bunincorporated\\b|\\boutside (?:of )?(?:any |all )?(?:incorporated |municipal )?${CITY}(?! of\\b)`, "i");
/** "Unincorporated X, including the City of Y" and "... and cities without their own rules" reach some cities. */
const REACHES_SOME = new RegExp(`\\bincluding\\b|\\band ${CITY}\\b`, "i");
/** Text after these words lists places the report leaves out. */
const EXCEPT = /\b(?:outside|excluding|except(?: for)?)\b(.*)$/i;
const NAMES_PLACE = /\b(?:City|Cities|Towns?|Villages?|Borough|Townships?|Municipality) of [A-Z]|\b(?:city|town) limits\b|\b[Tt]ownships?\b|\b[A-Z][\w.'’-]+ (?:Borough|City)\b(?! (?:and Borough|service|road system))|^[A-Z][^,]* and (?:its|their) urban growth/;
const MANAGED_LAND = /\bparks?\b(?! County)|\bpark system\b|\bnational (?:forest|lakeshore|recreation|grassland)s?\b|\bwilderness\b|\bwildlife management\b|\btrust lands?\b|\bBLM\b|\bcampus\b|\bcounty-owned\b/i;

type Scoped = Pick<CountyStatus, "state" | "scope" | "scopeNote" | "sourceId">;

export function reach(report: Scoped, place: { id: string; name: string }): Reach {
  const scope = report.scopeNote ?? "";
  const links = report.sourceId ? ORDER_PLACES[report.sourceId]?.[scope] : undefined;
  if (links) return links.includes(place.id) ? "own" : "elsewhere";
  // Texas Local Government Code 352.081: a county burn order covers only unincorporated land.
  if (report.state === "TX" && report.scope !== "state" && report.scope !== "part") return "outside";
  // "Town of X outside incorporated villages" is one town's rule, not the county's.
  if (/^(?:City|Town|Village) of /.test(scope)) return "elsewhere";
  if (OUTSIDE.test(scope)) return REACHES_SOME.test(scope) ? "unclear" : "outside";
  if (report.scope !== "part") return "covers";
  if (report.sourceId && REACHES_CITIES[report.sourceId] === scope) return "covers";
  if (EXCEPT.exec(scope)?.[1].includes(place.name)) return "elsewhere";
  // Alaska's boroughs are counties, so their names say nothing about a city.
  const named = scope.replace(EXCEPT, "");
  if (MANAGED_LAND.test(named) || NAMES_PLACE.test(named)) return "elsewhere";
  return "unclear";
}

/** True when the source only publishes rules we have linked to other places. */
export function isLinkedElsewhere(sourceId: string, id: string): boolean {
  const scopes = ORDER_PLACES[sourceId];
  return Boolean(scopes) && !Object.values(scopes).some((ids) => ids.includes(id));
}
