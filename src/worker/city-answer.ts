// The answer for a city. County rows can be headed by any local order in the county, so a city needs its own decision:
// its own rule or one that covers it, whichever is stricter. Anything else is labeled, never the answer.
import { checkDeadline, DEFAULT_STALE_MS, endedUnread, evidenceDeadline, evidenceInEffect, nextEvidenceBoundary, reportDropped } from "../shared/evidence";
import { DEPENDS_SENTENCE, placeStatus, statusSentence } from "../shared/render";
import type { CityAnswer, CityReport, CountyReport, CountyStatus, PlaceStatus, ScopedOrder, SnapshotData, SourceHealth, StoredCountyStatus } from "../shared/types";
import { clearsOnlyOutside, coveringSources, hasStandingRule, isLimited, isLinkedElsewhere, isReviewed, linkedSources, prohibits, reach, type Reach } from "./city-reach";
import { COUNTY_BY_FIPS, countyPath } from "./counties";
import { activeStatus, isScopedBan, noCurrentReport, toCountyReport, withheldNow } from "./county-decision";
import { statusFor } from "./lookup";
import { SOURCES } from "./sources/registry";

export type City = { id: string; name: string; counties: string[] };
type Report = CountyReport | ScopedOrder;
type Mention = CityReport["others"][number];

/** Sources that can say, from their own calendar, which counties their rule should be running in. */
const CALENDARS = new Map(SOURCES.flatMap((source) => "localRuleFips" in source && source.localRuleFips ? [[source.id, source.localRuleFips]] : []));
const DAY_MS = 86_400_000;
const PART_SOURCES = new Set(SOURCES.filter((source) => source.scope === "part").map((source) => source.id));

function reportsIn(row: StoredCountyStatus): Report[] {
  return [...(row.candidates ?? [toCountyReport(row)]), ...(row.orders ?? [])];
}

const toCandidate = (report: Report): CountyReport => ({ ...report, sourceUrl: report.sourceUrl ?? report.officialUrl });

/** The county decision, made from only the reports we pass in. */
function decide(snapshot: SnapshotData, fips: string, base: StoredCountyStatus | undefined, reports: Report[], now: number): CountyStatus {
  const counties: SnapshotData["counties"] = base && reports.length ? { [fips]: { ...base,
    // Each city answers for its own lost rule. A neighbor's says nothing here.
    localRuleLost: undefined,
    candidates: reports.filter((report) => report.scope !== "part").map(toCandidate),
    orders: reports.filter((report): report is ScopedOrder => report.scope === "part") } } : {};
  return statusFor({ ...snapshot, counties }, fips, now);
}

const FORBIDS = /\b(?:prohibit(?:s|ed|ion)?|no[- ]burn|no open burning|closed|not allowed|bann?(?:ed|s)?)\b/i;
const PERMITS = /\b(?:without|unless|requires?|permit required)\b/i;

/** 3 ban, 2 no burning of some kind, 1 other limits. Decides which of two rules leads when both reach the city. */
function strictness(report: Report): number {
  if (!activeStatus(report.status)) return 0;
  if (report.status === "ban" && report.scope !== "part") return 3;
  return report.status === "ban" || prohibits(report) || (FORBIDS.test(report.label) && !PERMITS.test(report.label)) ? 2 : 1;
}

/** Strictest first. Equal reports keep their stored order. */
const byStrictness = (reports: Report[]) => [...reports].sort((a, b) => strictness(b) - strictness(a));

/** Inside the places it covers a ban is a ban, unless a review marked it as limited. The county page has to call it limited. */
function asWhole(report: Report): Report {
  return isScopedBan(report) && !isLimited(report) ? { ...toCandidate(report), status: "ban", scope: "county" } : report;
}

/** The label, with the city's name when the label doesn't say it and the scope when the rule covers less than the city. */
function ownSentence(row: Pick<CountyStatus, "label" | "scopeNote" | "sourceId">, name: string): string {
  const scope = row.scopeNote ?? "";
  return `${row.label.replaceAll(`${name} County`, "").includes(name) ? "" : `${name}: `}${row.label}${isLimited(row) && scope && !row.label.includes(scope) ? ` (${scope})` : ""}`;
}

function mention(kind: Mention["kind"], report: Report | CountyStatus, sentence: string): Mention {
  return { kind, sentence, status: report.status, scopeNote: report.scopeNote, note: report.note, checked: report.checked,
    since: report.since, expires: report.expires,
    sourceId: report.sourceId, sourceName: report.sourceName, sourceUrl: report.sourceUrl ?? report.officialUrl, officialUrl: report.officialUrl,
    sourceCheckFailed: report.sourceCheckFailed, sourceFailedSince: report.sourceFailedSince, lastAttemptedAt: report.lastAttemptedAt };
}

/**
 * Whether a source's last word still holds: its latest check passed and checks are still running, or its dated review covers today
 * and its text hasn't changed. Two days at least, so a source read only by day isn't doubted every night.
 */
const vouchedFor = ({ ok, checked, lastSuccessfulAt, staleMs = 0, ruleReview, ruleChanged }: SourceHealth, now: number) =>
  (ok && now < checkDeadline(lastSuccessfulAt ?? checked, Math.max(staleMs, DEFAULT_STALE_MS))) ||
  Boolean(ruleReview && !ruleChanged && now < Date.parse(ruleReview.reviewBy));

/** The source's calendar says its rule is running, but it has left no report in any of these counties and wasn't read in the last day. */
function missingReport({ id, ok, checked, lastSuccessfulAt }: SourceHealth, counties: string[], snapshot: SnapshotData, now: number): boolean {
  if ((ok && now < checkDeadline(lastSuccessfulAt ?? checked, DAY_MS)) || !CALENDARS.get(id)?.(new Date(now)).some((fips) => counties.includes(fips))) return false;
  return !counties.some((fips) => snapshot.counties[fips] && reportsIn(snapshot.counties[fips]).some((report) => report.sourceId === id));
}

const isBan = (row: CountyStatus) => row.status === "ban" || row.scopedBan === true;

function outsideSentence(row: CountyStatus): string {
  // A Texas county order normally stops at city limits, but our data can't tell an order from a disaster declaration.
  if (row.state === "TX") {
    if (row.conflict) return `Reports conflict for ${row.county}, and county burn bans normally apply only outside city limits`;
    if (isBan(row)) return `${row.county} has a burn ban that normally applies only outside city limits`;
    if (row.status === "none") return `No ${row.county} burn ban is reported, but county burn bans normally apply only outside city limits`;
    return `${row.county} has a burning rule that normally applies only outside city limits`;
  }
  if (row.conflict) return `Reports conflict for ${row.county}, and they only cover land outside city limits`;
  if (isBan(row)) return `${row.county}'s burn ban covers land outside city limits`;
  if (row.status === "none") return `No ${row.county} burn ban is reported, but that only covers land outside city limits`;
  return `${row.county}'s burning rule covers land outside city limits`;
}

function countyAnswer(city: City, fips: string, snapshot: SnapshotData, own: Report[], now: number): CityReport {
  const groups: Record<Reach, Report[]> = { own, covers: [], outside: [], elsewhere: [], unclear: [] };
  const row = snapshot.counties[fips];
  if (row) for (const report of reportsIn(row)) {
    const kind = reach({ ...report, state: row.state, fips }, city);
    if (kind !== "own") groups[kind === "covers" && clearsOnlyOutside(report, row.state) ? "outside" : kind].push(report);
  }
  // Another place's failed check says nothing about this city.
  const sources = snapshot.sources.filter((s) => !isLinkedElsewhere(s.id, city.id) &&
    (!PART_SOURCES.has(s.id) || own.some((report) => report.sourceId === s.id)));
  const scoped = { ...snapshot, sources };
  const unread = (snapshot.endedRules ?? []).flatMap((rule) => {
    const kind = reach({ ...rule, state: row?.state ?? "", scope: "part" }, city);
    // A city's own rule can be stored in one of its counties. An area rule only matters where its report was.
    return kind === "own" || city.counties.includes(rule.fips) ? [kind] : [];
  });
  const health = new Map(snapshot.sources.map((source) => [source.id, source]));
  /** A source the snapshot has never heard from is as lost as one that fails. */
  const lost = (id: string) => {
    const source = health.get(id);
    return !source || !vouchedFor(source, now) || missingReport(source, city.counties, snapshot, now);
  };
  const withheld = (report: Report) => withheldNow(report, now);
  const ownLost = hasStandingRule(city.id) || unread.includes("own") || own.some(withheld) || [...linkedSources(city.id)].some(lost);
  const inEffect = (report: Report) => activeStatus(report.status) && !reportDropped(report, now) && evidenceInEffect(report, now);
  /** An active report that nobody has been able to check lately. One that reached its own end date is over, not stale. */
  const stale = (report: Report) => activeStatus(report.status) && !reportDropped(report, now) && now >= evidenceDeadline(report) &&
    !(report.validFrom && Date.parse(report.validFrom) > now) && !(report.validUntil && Date.parse(report.validUntil) <= now);
  const ownReports = byStrictness(own.map((report) => {
    const whole = asWhole(report);
    return { ...toCandidate(whole), status: isScopedBan(whole) ? "restricted" as const : whole.status, scope: "county" as const };
  }));
  const ownActive = ownReports.filter(inEffect);
  const partial = new Set(groups.covers.filter((report) => report.scope === "part").map((report) => `${report.sourceId}|${report.scopeNote}`));
  const covering = byStrictness(groups.covers.filter(inEffect).map(asWhole));
  const unclear = byStrictness(groups.unclear.filter(inEffect));
  // Local rules only. A county or state agency that went quiet is the county decision's call.
  const unclearStale = byStrictness([...groups.unclear, ...groups.covers.filter((report) => report.scope === "part")].filter(stale));
  const local = [...groups.covers, ...groups.unclear].filter((report) => report.scope === "part");
  /** A rule for an area around the city that nobody can vouch for. Its last report may be gone. */
  const areaLost = unread.some((kind) => kind === "covers" || kind === "unclear") ||
    local.some((report) => activeStatus(report.status) && isReviewed(report.sourceId ?? "", report.scopeNote ?? "") && endedUnread(report, report.checked, now)) ||
    [...groups.covers, ...groups.unclear].some(withheld) ||
    [...coveringSources(city.id)].some((id) => lost(id) && !local.some((report) => report.sourceId === id && inEffect(report)));
  const ownStaleBan = own.find((report) => (report.status === "ban" || isScopedBan(report)) && stale(report));
  // A notice nobody could read only adds doubt. The reports that were read still decide.
  const decided = decide(scoped, fips, row, groups.covers.filter((report) => !report.withheld), now);
  // The county decision settles bans, clear reports and conflicts. Among other rules the strictest one leads.
  const lead = decided.conflict || decided.status === "ban" || !activeStatus(decided.status) ? undefined : covering[0];
  const covers = lead ? { ...decide(scoped, fips, row, [lead], now), sourceOutages: decided.sourceOutages } : decided;
  // A rule can be stored in only one of a city's counties, so a neighboring county may have no row to start from.
  const ownRow = ownReports.length ? decide(scoped, fips, row ?? covers, ownActive.length ? [ownActive[0]] : ownReports, now) : undefined;
  const outside = groups.outside.length ? decide(scoped, fips, row, groups.outside, now) : undefined;

  // With no current county report, the county row itself stands for the first failed check.
  const { sourceId: failed, sourceName = "", officialUrl = "", sourceFailedSince: since, lastAttemptedAt: tried } = decided;
  const outages = [...(decided.sourceCheckFailed && failed && since && tried
    ? [{ sourceId: failed, sourceName, officialUrl, sourceFailedSince: since, lastAttemptedAt: tried }] : []), ...(decided.sourceOutages ?? [])];

  const others: Mention[] = [];
  const answer = (basis: CityReport["basis"], from: CountyStatus, sentence: string, status = from.status): CityReport => {
    const { scopeNote, note, checked, since, expires, sourceId, sourceName, sourceUrl, officialUrl, sourceCheckFailed, sourceFailedSince, lastAttemptedAt } = from;
    return { fips, county: covers.county, state: covers.state, url: countyPath(fips), basis, status, sentence,
      scopeNote, note, checked, since, expires, sourceId, sourceName, sourceUrl, officialUrl, sourceCheckFailed, sourceFailedSince, lastAttemptedAt,
      sourceOutages: outages.length ? outages.filter((outage) => outage.sourceId !== sourceId) : undefined,
      // Only the county's own headline has a tracked change date.
      statusChangedAt: basis === "county" && row?.sourceId === from.sourceId ? from.statusChangedAt : undefined,
      others };
  };
  const add = (item: Mention) => {
    if (!others.some((other) => other.sentence === item.sentence)) others.push(item);
  };
  const addOwn = (reports: Report[]) => reports.forEach((report) => add(mention("also applies", report, ownSentence(report, city.name))));
  const addCovering = (reports: Report[]) => reports.forEach((report) => add(mention("also applies", report, coversSentence(report))));
  /** Every rule that could reach the city is shown, one line per rule: an air district can publish the same no-burn day for seven regions. */
  const addMightApply = () => {
    for (const [report, ...more] of Map.groupBy(unclear, (report) => `${report.sourceId}|${report.status}|${report.label}`).values()) {
      const also = more.length ? `, and ${more.length} other area${more.length > 1 ? "s" : ""}` : "";
      const scope = report.scopeNote && !report.label.includes(report.scopeNote) ? ` (${report.scopeNote}${also})` : "";
      add(mention("might apply", report, `${report.label}${scope}`));
    }
  };
  const unconfirmed = (report: Report, sentence: string) => add({ ...mention("might apply", report, `${sentence} right now`), status: "unknown" });
  const addOwnStaleBan = () => {
    if (ownStaleBan) unconfirmed(ownStaleBan, `We can't confirm ${city.name}'s own ban report`);
  };
  /** Another report can answer while the city's own rule is missing. Say so, or the page reads as if the city had no rule. */
  const addOwnUnconfirmed = () => {
    if (!ownActive.length && ownLost) {
      add({ ...mention("might apply", ownReports[0] ?? noCurrentReport(covers), `We can't confirm ${city.name}'s rule right now`), status: "unknown" });
    }
  };
  const addAreaUnconfirmed = () => {
    if (areaLost && !unclearStale.length) {
      add({ ...mention("might apply", noCurrentReport(covers), `We can't confirm a local rule that may cover ${city.name} right now`), status: "unknown" });
    }
  };
  const addOutsideBan = () => {
    if (outside && isBan(outside)) add(mention("outside the city", outside, outsideSentence(outside)));
  };
  /** A rule stored for part of a county keeps its own wording and scope. */
  const coversSentence = (report: Report) => partial.has(`${report.sourceId}|${report.scopeNote}`)
    ? `${report.label}${report.scopeNote && !report.label.includes(report.scopeNote) ? ` (${report.scopeNote})` : ""}`
    : statusSentence(decide(scoped, fips, row, [report], now));
  const coversRank = covers.conflict ? 0 : covers.status === "ban" ? 3 : lead ? strictness(lead) : 0;

  if (ownRow && ownActive.length && strictness(ownActive[0]) >= coversRank) {
    addOwn(ownActive.slice(1));
    addOwnStaleBan();
    if (covers.conflict) add(mention("county report", covers, statusSentence(covers)));
    else addCovering(covering);
    addMightApply();
    if (ownRow.status !== "ban") addOutsideBan();
    return answer("city", ownRow, ownSentence(ownRow, city.name));
  }
  if (activeStatus(covers.status) || covers.conflict) {
    addOwn(ownActive);
    addOwnUnconfirmed();
    addOwnStaleBan();
    addCovering(covering.filter((report) => report !== lead && !(covers.status === "ban" && report.sourceId === covers.sourceId && report.label === covers.label)));
    addMightApply();
    addAreaUnconfirmed();
    if (covers.status !== "ban") addOutsideBan();
    return answer("county", covers, lead ? coversSentence(lead) : statusSentence(covers));
  }
  // The city has a rule we can't vouch for today, so a county all-clear doesn't answer either.
  // A changed page, a missing page or an expired review can remove the city's report altogether.
  if (ownRow?.sourceName || ownLost) {
    if (covers.status === "none") add(mention("county report", covers, statusSentence(covers)));
    addMightApply();
    addOutsideBan();
    return answer("city", ownRow ?? noCurrentReport(covers), `We can't confirm ${city.name}'s rule right now`, "unknown");
  }
  addMightApply();
  if (covers.status === "none" && !(outside && isBan(outside))) {
    for (const report of unclearStale) unconfirmed(report, `We can't confirm "${report.label}"${report.scopeNote ? ` (${report.scopeNote})` : ""}`);
    addAreaUnconfirmed();
    return unclear.length || unclearStale.length || areaLost ? answer("county", covers, `${statusSentence(covers)}, but a local rule might apply`, "unknown")
      : answer("county", covers, statusSentence(covers));
  }
  if (outside && (outside.conflict || outside.status !== "unknown")) return answer("outside", outside, outsideSentence(outside), "unknown");
  if (groups.covers.length && covers.sourceUrl) return answer("county", covers, statusSentence(covers));
  return answer("none", covers, `No confirmed rule for ${covers.county}`);
}

/** State rules in effect in every county the city is in. They support the answer and never decide it. */
function stateRules(city: City, snapshot: SnapshotData, now: number): Mention[] {
  return (snapshot.cityRules ?? []).filter(({ counties, rule }) => city.counties.every((fips) => counties.includes(fips)) &&
    activeStatus(rule.status) && !reportDropped(rule, now) && evidenceInEffect(rule, now))
    .map(({ rule }) => mention("state rule", rule, rule.label));
}

/** When a state rule shown on a city's page starts or stops counting. County answers don't depend on it. */
export function cityRuleBoundary(snapshot: SnapshotData, now: number): number {
  return Math.min(Infinity, ...(snapshot.cityRules ?? []).map(({ rule }) => nextEvidenceBoundary(rule, now)));
}

function headline(name: string, status: PlaceStatus, reports: CityReport[], stateRule: boolean): string {
  const ownUnconfirmed = `We haven't confirmed ${name}'s own rule.`;
  const nothing = `We haven't confirmed ${stateRule ? `${name}'s own burning rule` : `a burning rule for ${name}`}. Check with the local fire department.`;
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
  const same = reports.every((report) => report.basis === first.basis &&
    (first.basis === "none" || (first.basis !== "outside" && report.sourceId === first.sourceId && report.sentence === first.sentence)));
  if (!same) {
    // A rule stored for two of the city's counties is still one line.
    const shown = new Set<string>();
    return reports.map((report) => ({ ...report, others: report.others.filter(({ kind, sentence }) =>
      !shown.has(`${kind}|${sentence}`) && Boolean(shown.add(`${kind}|${sentence}`))) }));
  }
  const others = new Map(reports.flatMap((report) => report.others).map((other) => [`${other.kind}|${other.sentence}`, other]));
  const outages = new Map(reports.flatMap((report) => report.sourceOutages ?? []).map((outage) => [outage.sourceId, outage]));
  return [{ ...first, others: [...others.values()], sourceOutages: outages.size ? [...outages.values()] : undefined }];
}

export function cityAnswer(city: City, snapshotFor: (fips: string) => SnapshotData, now = Date.now()): CityAnswer {
  const own = new Map<string, Report>();
  const ownIn = new Map<string, Report[]>();
  for (const fips of city.counties) {
    const row = snapshotFor(fips).counties[fips];
    for (const report of row ? reportsIn(row) : []) {
      if (report.status === "none" || reach({ ...report, state: row.state, fips }, city) !== "own") continue;
      // "within Benton County" limits a rule to that part of the city. Otherwise it holds in every county.
      if (/\bwithin (?:the county|.*County)\b/.test(report.scopeNote ?? "")) ownIn.set(fips, [...(ownIn.get(fips) ?? []), report]);
      else own.set(`${report.sourceId}|${report.scopeNote}|${report.label}`, report);
    }
  }
  const counties = city.counties.map((fips) =>
    countyAnswer(city, fips, snapshotFor(fips), [...own.values(), ...(ownIn.get(fips) ?? [])], now));
  const status = placeStatus(counties);
  const reports = combine(counties);
  const rules = stateRules(city, snapshotFor(city.counties[0]), now);
  // Last on the list, once, below everything a city, district or county has said.
  reports[reports.length - 1]?.others.push(...rules);
  return { status, sentence: headline(city.name, status, reports, rules.length > 0), reports };
}
