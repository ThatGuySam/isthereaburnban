// The answer for a city. County rows can be headed by any local order in the county, so a city needs its own decision:
// its own rule first, then reports that cover the whole county. Anything else is labeled, never the answer.
import { evidenceInEffect, reportDropped } from "../shared/evidence";
import { DEPENDS_SENTENCE, placeStatus, statusSentence } from "../shared/render";
import type { CityAnswer, CityReport, CountyReport, CountyStatus, PlaceStatus, ScopedOrder, SnapshotData, StoredCountyStatus } from "../shared/types";
import { isLinkedElsewhere, reach, type Reach } from "./city-reach";
import { COUNTY_BY_FIPS, countyPath } from "./counties";
import { activeStatus, isScopedBan, toCountyReport } from "./county-decision";
import { statusFor } from "./lookup";
import { SOURCES } from "./sources/registry";

export type City = { id: string; name: string; counties: string[] };
type Report = CountyReport | ScopedOrder;
type Mention = CityReport["others"][number];

const MAX_MIGHT_APPLY = 3;
const PART_SOURCES = new Set(SOURCES.filter((source) => source.scope === "part").map((source) => source.id));

function reportsIn(row: StoredCountyStatus): Report[] {
  return [...(row.candidates ?? [toCountyReport(row)]), ...(row.orders ?? [])];
}

const toCandidate = (report: Report): CountyReport => ({ ...report, sourceUrl: report.sourceUrl ?? report.officialUrl });

/** The county decision, made from only the reports we pass in. */
function decide(snapshot: SnapshotData, fips: string, base: CountyStatus | undefined, reports: Report[], now: number): CountyStatus {
  const counties: SnapshotData["counties"] = base && reports.length ? { [fips]: { ...base,
    candidates: reports.filter((report) => report.scope !== "part").map(toCandidate),
    orders: reports.filter((report): report is ScopedOrder => report.scope === "part") } } : {};
  return statusFor({ ...snapshot, counties }, fips, now);
}

/** Whether a rule covers the whole city, not one activity or area in it: "City of Eugene", not "Eugene city limits, woody yard debris". */
function coversWholeCity(scope = "", name: string): boolean {
  const place = scope.replace(/^(?:within )?(?:the )?(?:(?:city|town|village|borough|municipality) of )?/i, "").replace(/ (?:city|town|village|borough)?(?: ?limits)?$/i, "");
  return place === name || scope === name;
}

/** Inside its own city a citywide ban is a ban. The county page has to call it limited. */
function asWhole(report: Report, name: string): Report {
  const ban = isScopedBan(report);
  return { ...toCandidate(report), status: ban ? coversWholeCity(report.scopeNote, name) ? "ban" : "restricted" : report.status, scope: "county" };
}

function ownSentence(row: Pick<CountyStatus, "label" | "scopeNote">, name: string): string {
  const scope = row.scopeNote ?? "";
  return `${name}: ${row.label}${!scope || coversWholeCity(scope, name) || row.label.includes(scope) ? "" : ` (${scope})`}`;
}

function mention(kind: Mention["kind"], report: Report | CountyStatus, sentence: string): Mention {
  return { kind, sentence, status: report.status, scopeNote: report.scopeNote, note: report.note, checked: report.checked,
    sourceId: report.sourceId, sourceName: report.sourceName, sourceUrl: report.sourceUrl ?? report.officialUrl, officialUrl: report.officialUrl,
    sourceCheckFailed: report.sourceCheckFailed, sourceFailedSince: report.sourceFailedSince, lastAttemptedAt: report.lastAttemptedAt };
}

const isBan = (row: CountyStatus) => row.status === "ban" || row.scopedBan === true;

function outsideSentence(row: CountyStatus): string {
  if (row.conflict) return `Reports conflict for ${row.county}, and they only cover land outside city limits`;
  if (isBan(row)) return `${row.county}'s burn ban covers land outside city limits`;
  if (row.status === "none") return `No ${row.county} burn ban is reported, but that only covers land outside city limits`;
  return `${row.county}'s burning rule covers land outside city limits`;
}

function countyAnswer(city: City, fips: string, snapshot: SnapshotData, own: Report[], now: number): CityReport {
  const groups: Record<Reach, Report[]> = { own, covers: [], outside: [], elsewhere: [], unclear: [] };
  const row = snapshot.counties[fips];
  if (row) for (const report of reportsIn(row)) {
    const kind = reach({ ...report, state: row.state }, city);
    if (kind !== "own") groups[kind].push(report);
  }
  // Another place's failed check says nothing about this city.
  const sources = snapshot.sources.filter((s) => !isLinkedElsewhere(s.id, city.id) &&
    (!PART_SOURCES.has(s.id) || own.some((report) => report.sourceId === s.id)));
  const scoped = { ...snapshot, sources };
  const covers = decide(scoped, fips, row, groups.covers, now);
  // A rule can be stored in only one of a city's counties, so a neighboring county may have no row to start from.
  const ownRow = own.length ? decide(scoped, fips, row ?? covers, own.map((report) => asWhole(report, city.name)), now) : undefined;
  const inEffect = (report: Report) => activeStatus(report.status) && !reportDropped(report, now) && evidenceInEffect(report, now);
  const unclear = groups.unclear.filter(inEffect).sort((a, b) => Number(b.status === "ban") - Number(a.status === "ban"));
  const outside = groups.outside.length ? decide(scoped, fips, row, groups.outside, now) : undefined;

  const others: Mention[] = [];
  const answer = (basis: CityReport["basis"], from: CountyStatus, sentence: string, status = from.status): CityReport => {
    const { scopeNote, note, checked, sourceId, sourceName, sourceUrl, officialUrl, sourceCheckFailed, sourceFailedSince, lastAttemptedAt } = from;
    return { fips, county: covers.county, state: covers.state, url: countyPath(fips), basis, status, sentence,
      scopeNote, note, checked, sourceId, sourceName, sourceUrl, officialUrl, sourceCheckFailed, sourceFailedSince, lastAttemptedAt,
      // Only the county's own headline has a tracked change date.
      statusChangedAt: basis === "county" && row?.sourceId === from.sourceId ? from.statusChangedAt : undefined,
      others };
  };
  const addMightApply = (reports: Report[]) => {
    // One line per rule: an air district can publish the same no-burn day for seven regions.
    const rules = Map.groupBy(reports, (report) => `${report.sourceId}|${report.status}|${report.label}`);
    for (const [report, ...more] of [...rules.values()].slice(0, MAX_MIGHT_APPLY)) {
      const also = more.length ? `, and ${more.length} other area${more.length > 1 ? "s" : ""}` : "";
      const scope = report.scopeNote && !report.label.includes(report.scopeNote) ? ` (${report.scopeNote}${also})` : "";
      others.push(mention("might apply", report, `${report.label}${scope}`));
    }
  };
  /** Beside a confirmed answer, only a possible ban is worth the space. */
  const addPossibleBans = () => {
    addMightApply(unclear.filter((report) => report.status === "ban"));
    if (outside && isBan(outside)) others.push(mention("outside the city", outside, outsideSentence(outside)));
  };

  const ownActive = ownRow && activeStatus(ownRow.status);
  if (ownActive && !(covers.status === "ban" && ownRow.status !== "ban")) {
    if (activeStatus(covers.status)) others.push(mention("also applies", covers, statusSentence(covers)));
    if (ownRow.status !== "ban") addPossibleBans();
    return answer("city", ownRow, ownSentence(ownRow, city.name));
  }
  if (activeStatus(covers.status) || covers.conflict) {
    if (ownActive) others.push(mention("also applies", ownRow, ownSentence(ownRow, city.name)));
    if (covers.status !== "ban") addPossibleBans();
    return answer("county", covers, statusSentence(covers));
  }
  // The city has a rule we can't vouch for today, so a county all-clear doesn't answer either.
  if (ownRow?.sourceName) {
    if (covers.status === "none") others.push(mention("county report", covers, statusSentence(covers)));
    addMightApply(unclear);
    if (outside && isBan(outside)) others.push(mention("outside the city", outside, outsideSentence(outside)));
    return answer("city", ownRow, `We can't confirm ${city.name}'s rule right now`, "unknown");
  }
  addMightApply(unclear);
  if (covers.status === "none" && !(outside && isBan(outside))) {
    return unclear.length ? answer("county", covers, `${statusSentence(covers)}, but a local rule might apply`, "unknown")
      : answer("county", covers, statusSentence(covers));
  }
  if (outside && (outside.conflict || outside.status !== "unknown")) return answer("outside", outside, outsideSentence(outside), "unknown");
  if (groups.covers.length && covers.sourceUrl) return answer("county", covers, statusSentence(covers));
  return answer("none", covers, `No confirmed rule for ${covers.county}`);
}

function headline(name: string, status: PlaceStatus, reports: CityReport[]): string {
  const ownUnconfirmed = `We haven't confirmed ${name}'s own rule.`;
  const nothing = `We haven't confirmed a burning rule for ${name}. Check with the local fire department.`;
  if (reports.length === 1) {
    const [only] = reports;
    return only.basis === "none" ? nothing : only.basis === "outside" ? `${only.sentence}. ${ownUnconfirmed}` : `${only.sentence}${only.sentence.endsWith("right now") ? "." : ""}`;
  }
  if (status === "depends") return DEPENDS_SENTENCE;
  if (status !== "unknown") return `County reports for ${name}`;
  return reports.some((report) => report.basis === "outside") ? ownUnconfirmed : nothing;
}

/** One rule for the whole city, or nothing in any of its counties, is one answer rather than a list of counties. */
function combine(reports: CityReport[]): CityReport[] {
  const [first] = reports;
  const same = reports.every((report) => report.basis === first.basis && (first.basis === "none" || (first.basis === "city" && report.sentence === first.sentence)));
  if (!same) return reports;
  const others = new Map(reports.flatMap((report) => report.others).map((other) => [`${other.kind}|${other.sentence}`, other]));
  return [{ ...first, others: [...others.values()] }];
}

export function cityAnswer(city: City, snapshotFor: (fips: string) => SnapshotData, now = Date.now()): CityAnswer {
  const own = new Map<string, Report>();
  const ownIn = new Map<string, Report[]>();
  for (const fips of city.counties) {
    const row = snapshotFor(fips).counties[fips];
    for (const report of row ? reportsIn(row) : []) {
      if (report.status === "none" || reach({ ...report, state: row.state }, city) !== "own") continue;
      // "within Benton County" limits a rule to that part of the city. Otherwise it holds in every county.
      if (/\bwithin (?:the county|.*County)\b/.test(report.scopeNote ?? "")) ownIn.set(fips, [...(ownIn.get(fips) ?? []), report]);
      else own.set(`${report.sourceId}|${report.scopeNote}|${report.label}`, report);
    }
  }
  const counties = city.counties.map((fips) =>
    countyAnswer(city, fips, snapshotFor(fips), [...own.values(), ...(ownIn.get(fips) ?? [])], now));
  const status = placeStatus(counties);
  const reports = combine(counties);
  return { status, sentence: headline(city.name, status, reports), reports };
}
