import { z } from "zod";
import type { CountyStatus } from "../../../shared/types";
import { countiesInState, countyByName } from "../../counties";
import { parseLocalDateTime, expiredReport, reportWindow, US_ZONES } from "../lib/dates";
import { fetchPermitMap, MAP_URL } from "./daily-map";
import { sha256 } from "../lib/hash";
import { parseJson } from "../lib/feeds";
import { getText } from "../lib/http";
import type { ActiveSource } from "../types";

const META = {
  id: "mn-dnr-burning-restrictions", state: "MN", scope: "part",
  stack: "MapServer CGI / JSON", sourceName: "Minnesota Department of Natural Resources",
  sourceUrl: "https://maps.dnr.state.mn.us/cgi-bin/mapserv/burning_restrictions?mode=nquery",
  officialUrl: "https://www.dnr.state.mn.us/forestry/fire/firerating_restrictions.html",
} as const;
const MAX_REPORT_AGE = 48 * 60 * 60 * 1000;

const feed = z.object({
  result: z.object({
    status: z.literal("OK"),
    burning_restrictions: z.object({
      layer: z.literal("burning restrictions"),
      features: z.array(z.object({
        name: z.string().min(1),
        status: z.number().int(),
        last_update: z.string(),
      })).min(1),
    }),
  }),
});

// The map indexes by array position. "legOrder" only sorts the displayed legend.
const DECISIONS = new Map<number, Pick<CountyStatus, "status" | "label" | "note">>([
  [1, { status: "restricted", label: "DNR variance permits only",
    note: "The DNR map limits open-burning permits to variances. Check the DNR map and local rules for campfires." }],
  [2, { status: "restricted", label: "DNR debris-burning permit required",
    note: "The DNR map lists permits as required for debris burning. The DNR permit guide describes exceptions, including for qualifying campfires and snow cover." }],
  [3, { status: "ban", label: "DNR prohibits open burning and allows campfires",
    note: "The DNR map lists no open burning and allows campfires under this restriction. Confirm local and land manager rules for campfires." }],
  [4, { status: "ban", label: "DNR elevated burning restrictions",
    note: "The DNR map lists no open burning. The current order may also restrict campfires or other activities." }],
  [5, { status: "unknown", label: "DNR shows no debris-burning permit required",
    note: "Even where the DNR lists no debris-burning permit requirement, local rules may apply. Confirm current conditions on the DNR map." }],
  [6, { status: "restricted", label: "Agency-approved burning permits only",
    note: "The DNR map limits open burning to agency-approved permits. Check with the issuing agency for conditions." }],
]);

// The county permit directory confirms these are separate DNR administrative areas.
const SPLIT_AREAS = new Map([
  ["Beltrami County: North", ["Beltrami", "Northern Beltrami County"]],
  ["Beltrami County: South", ["Beltrami", "Southern Beltrami County"]],
  ["Cass County: North", ["Cass", "Northern Cass County"]],
  ["Cass County: South", ["Cass", "Southern Cass County"]],
  ["St. Louis County: North", ["St. Louis", "Northern St. Louis County"]],
  ["St. Louis County: South", ["St. Louis", "Southern St. Louis County"]],
  ["Polk East County", ["Polk", "Polk East"]],
  ["Roseau East County", ["Roseau", "Roseau East"]],
]);

function readAreas(text: string, now: Date, map?: Awaited<ReturnType<typeof fetchPermitMap>>) {
  const data = parseJson(text, (value): value is z.infer<typeof feed> => feed.safeParse(value).success);
  const { features } = data.result.burning_restrictions;
  const seen = new Set<string>();
  const checked = now.toISOString();
  const rows: CountyStatus[] = [];
  let hasRecentReport = false;
  let latest: string | null = null;
  let validDates = true;

  for (const { name, status, last_update } of features) {
    const area = name.trim().replace(/\s+/g, " ");
    const split = SPLIT_AREAS.get(area);
    const countyName = split?.[0] ?? /^(.+) County$/.exec(area)?.[1];
    const county = countyName && countyByName(META.state, countyName);
    if (!county) continue;
    if (seen.has(area)) throw new Error(`Minnesota DNR: repeated permit area ${area}`);
    seen.add(area);

    const stamp = parseLocalDateTime(last_update, US_ZONES.Central);
    if (!stamp || stamp > checked) validDates = false;
    else if (!latest || stamp > latest) latest = stamp;
    const window = map ?? reportWindow(stamp, now, MAX_REPORT_AGE);
    if (!window) continue;
    hasRecentReport = true;

    const decision = DECISIONS.get(status);
    if (!decision) continue;
    const areaName = split?.[1] ?? county.name;
    rows.push({
      ...decision, ...window, ...(status === 5 && { openToday: true as const }),
      fips: county.fips, county: county.name, state: META.state,
      scope: META.scope, scopeNote: `${areaName} DNR permit area`, sourceId: META.id,
      sourceName: META.sourceName, sourceUrl: map ? MAP_URL : META.sourceUrl, officialUrl: META.officialUrl,
      checked, since: null, expires: null,
    });
  }

  const error = expiredReport(validDates ? latest : null, now, MAX_REPORT_AGE,
    "Minnesota DNR: no mapped permit areas updated within 48 hours" + (validDates && latest ? " (latest " + latest + ")" : ""));
  return { rows, hasRecentReport, error, seen, eligible: validDates && seen.size === 92 &&
    features.length === 92 && features.every(area => area.status === 2) };
}

export function parseMinnesotaRestrictions(text: string, now: Date): CountyStatus[] {
  const result = readAreas(text, now);
  if (!result.hasRecentReport) throw result.error;
  return result.rows;
}

// A dated map is a separate publication. Never refresh a stale area from the
// browser-generated heading or combine an old map with a newly edited area.
export async function resolveMinnesota(text: string, now: Date, loadMap = fetchPermitMap) {
  const result = readAreas(text, now);
  if (result.hasRecentReport) return result.rows;
  if (!result.eligible || await sha256([...result.seen].sort().join("\n")) !==
      "570cc3e03b5270a205c9472384692de3ec7209fc17ed9db143ef732fe196b6a9") throw result.error;
  return readAreas(text, now, await loadMap(now)).rows;
}

export const mnRestrictions: ActiveSource = {
  ...META,
  coverage: "restrictions",
  reportingFips: countiesInState("MN").map(county => county.fips),
  mode: "positive-only",
  // The public map refreshes throughout the day and orders may change between daily map exports.
  cadence: { kind: "hourly" },
  async fetch({ now }) {
    const body = await getText(META.sourceUrl, { headers: { accept: "application/json" }, maxBytes: 64_000 });
    return { rows: await resolveMinnesota(body, now) };
  },
};
