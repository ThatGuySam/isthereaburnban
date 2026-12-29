import { evidenceInEffect } from "../../shared/evidence";
import { shortDate } from "../../shared/render";
import type { CountyReport, CountyStatus, SnapshotData, StoredCountyStatus, VerifiedOrder } from "../../shared/types";
import { activeStatus, isScopedBan } from "../county-decision";
import { transitionNotice, type Transition } from "../notification-message";

type Evidence = CountyReport | NonNullable<StoredCountyStatus["orders"]>[number];
type SourceRead = { source: { id: string }; rows: readonly Omit<CountyStatus, "checked">[]; checked: string; lastGood?: string; error?: string };

const HOUR = 3_600_000;
/** A closure for one local day. 36 hours covers a date-only start read as UTC, plus a 25-hour day. */
const DAILY_MS = 36 * HOUR;
/** Closed until midnight, then listed again after the publisher's morning update. */
const SAME_DAY_MS = 12 * HOUR;
/** The longest stretch without a good check that can still join two closures. */
const OUTAGE_MS = 48 * HOUR;
const CLOCK_TIME = /\b\d{1,2}(?::\d{2})?\s*[ap]\.?m\b\.?/gi;

function orderState(report: Evidence): VerifiedOrder {
  return {
    source: ("issuerFor" in report ? report.issuerFor : undefined) ?? report.sourceId ?? "",
    scope: report.scope === "part" ? `part:${typeof report.scopeNote === "string" ? report.scopeNote.trim().toLowerCase() : ""}` : "countywide",
    document: "documentId" in report ? report.documentId : undefined,
    start: report.since ?? report.validFrom ?? undefined,
    end: report.validUntil ?? report.expires ?? undefined,
    expires: report.expires ?? undefined,
    terms: [(report.label ?? "").replace(CLOCK_TIME, "").trim()],
    status: report.status === "ban" || isScopedBan(report) ? "ban" : "restricted",
  };
}

function sameScope(a: VerifiedOrder, b: VerifiedOrder) {
  return a.source === b.source && a.scope === b.scope;
}

function sameOrder(a: VerifiedOrder, b: VerifiedOrder) {
  if (!sameScope(a, b)) return false;
  if (a.document && b.document) return a.document === b.document;
  return !a.start || !b.start || Date.parse(a.start) === Date.parse(b.start);
}

/** Orders without a fixed official start: one-day decisions, and listings that only say what applies now. */
function rolling({ start, end }: VerifiedOrder) {
  return !start || (end !== undefined && Date.parse(end) - Date.parse(start) <= DAILY_MS);
}

/** Whether a report that starts covering at `from` carries on `prior`. Anything unclear is a new order. */
function continues(prior: VerifiedOrder, from: number) {
  if (prior.absent === "withdrawn") return false;
  if (!prior.end) return true;
  const uncovered = from - Date.parse(prior.end);
  return uncovered <= SAME_DAY_MS || (uncovered <= OUTAGE_MS && !prior.absent);
}

function sameSeries(a: VerifiedOrder, b: VerifiedOrder) {
  return sameScope(a, b) && rolling(a) && rolling(b) && (!a.document || !b.document || a.document === b.document);
}

const later = (a?: string, b?: string) => !a || (b && Date.parse(b) > Date.parse(a)) ? b : a;

/** One entry per order. A source can list one twice, such as a fire-danger limit and a Red Flag Warning. */
function currentOrders(active: CountyStatus[]) {
  const merged: { report: CountyStatus; key: VerifiedOrder }[] = [];
  for (const report of active) {
    const key = orderState(report);
    const same = merged.find((entry) => sameOrder(entry.key, key) || sameSeries(entry.key, key));
    if (!same) {
      merged.push({ report, key });
      continue;
    }
    const prior = same.key;
    const stricter = key.status === "ban" && prior.status !== "ban";
    if (stricter) same.report = report;
    same.key = { ...prior, status: stricter ? "ban" : prior.status, start: later(prior.start, key.start), end: later(prior.end, key.end),
      expires: later(prior.expires, key.expires), terms: [...new Set([...prior.terms ?? [], ...key.terms ?? []])] };
  }
  return merged;
}

function historicalOrders(snapshot: SnapshotData | null, recurring: Set<string>) {
  const tracked: NonNullable<SnapshotData["verifiedOrders"]> = {};
  if (!snapshot) return tracked;
  const clock = Date.parse(snapshot.generated);
  for (const [fips, row] of Object.entries(snapshot.counties)) {
    const reports = row.candidates ? [...row.candidates, ...(row.orders ?? [])] : [...(row.orders ?? []), row];
    for (const report of reports) {
      if (report.standing || recurring.has(report.sourceId ?? "") || !activeStatus(report.status) ||
        (report.validFrom && Date.parse(report.validFrom) > clock)) continue;
      const key = orderState(report);
      const orders = tracked[fips] ??= [];
      if (!orders.some((prior) => sameOrder(prior, key))) orders.push(key);
    }
  }
  return tracked;
}

export function orderTracker(prev: SnapshotData | null, recurring: Set<string>, full: Set<string>, now: Date) {
  const ledger = { ...(prev?.verifiedOrders ?? historicalOrders(prev, recurring)) };
  const baselines = new Set(prev?.sources.filter((source) => source.lastSuccessfulAt || source.ok).map(({ id }) => id));
  const at = now.toISOString();
  const clock = now.getTime();

  function priorListing(fips: string, order: VerifiedOrder) {
    const row = prev?.counties[fips];
    const reports = row ? [...row.candidates ?? [row], ...row.orders ?? []] : [];
    return currentOrders(reports.filter((report) => activeStatus(report.status)) as CountyStatus[]).find(({ key }) => sameOrder(key, order))?.key;
  }

  function observe(evidence: CountyStatus | CountyStatus[], decision: CountyStatus, before?: CountyStatus) {
    // Contradictory current evidence cannot support a notification. Preserve history while it is resolved.
    if (decision.conflict) return [];
    const { fips } = decision;
    const prior = ledger[fips];
    const single = !Array.isArray(evidence);
    if (single && !prior && !activeStatus(evidence.status)) return [];
    const reports = (single ? [evidence] : evidence).filter((report) =>
      !report.standing && !report.sourceCheckFailed && !recurring.has(report.sourceId ?? "") &&
      report.status !== "unknown" && evidenceInEffect(report, clock));
    if (!reports.length) return [];
    let orders = prior?.slice() ?? [];
    const events: Transition[] = [];
    const known = (report: CountyStatus) => baselines.has(report.sourceId ?? "") || Boolean(before && !before.sourceId);

    for (const report of reports) {
      if (report.status !== "none") continue;
      const rescission = Boolean(report.issuerFor && report.documentId && report.validFrom);
      if (!rescission && !full.has(report.sourceId ?? "")) continue;
      const key = orderState(report);
      // The same read still lists a limit here, so this is not an all-clear.
      if (!rescission && reports.some((other) => activeStatus(other.status) && sameScope(orderState(other), key))) continue;
      const lifted = orders.filter((order) =>
        (sameScope(order, key) || (!order.source && before?.status === "ban" && order.scope === key.scope)) &&
        (!rescission || !order.start || Date.parse(order.start) <= Date.parse(report.validFrom!)));
      if (!lifted.length) continue;
      orders = orders.filter((order) => !lifted.includes(order));
      if (!known(report) && !rescission) continue;
      const oldStatus = lifted.some((order) => order.status === "ban") ? "ban" : "restricted";
      const scoped = key.scope !== "countywide";
      const event: Transition = { fips, oldStatus: scoped ? "restricted" : oldStatus, newStatus: "none", at };
      if (rescission || scoped || decision.status !== "none" || decision.sourceId !== report.sourceId) {
        const scope = scoped ? report.scopeNote : `${report.county}, ${report.state}`;
        const message = transitionNotice(event, report);
        event.notice = { ...message, emailStatus: "order-lifted", title: `${oldStatus === "ban" ? "Burn ban" : "Burning restrictions"} lifted: ${scope}`,
          body: `${report.sourceName} confirmed the lift. Check the official page for other rules before burning.` };
      }
      events.push(event);
    }

    // Prefer an independently verified issuer record when it duplicates an aggregate listing.
    const active = reports.filter((report) => activeStatus(report.status));
    const issuerOrders = active.filter((report) => report.issuerFor).map(orderState);
    const preferred = active.filter((report) => report.issuerFor || !issuerOrders.some((issuer) => sameOrder(issuer, orderState(report))));
    for (const { report, key } of currentOrders(preferred)) {
      const matches = orders.filter((order) => sameOrder(order, key) || sameSeries(order, key));
      const exact = key.start && matches.find((order) => order.start && Date.parse(order.start) === Date.parse(key.start!));
      const previous = exact || matches.reduce<VerifiedOrder | undefined>((last, order) =>
        !last || (last.end && (!order.end || Date.parse(order.end) > Date.parse(last.end))) ? order : last, undefined) ||
        (before?.sourceId ? undefined : orders.find((order) => !order.source && sameOrder({ ...order, source: key.source }, key)));
      const listed = previous && priorListing(fips, previous);
      // Records from before `expires` and `terms` existed take them from the last published report.
      const oldEnd = previous && (previous.expires ?? listed?.expires ?? (previous.start && !report.validUntil ? previous.end : undefined));
      const oldTerms = previous?.terms ?? listed?.terms;
      const isRolling = previous && rolling(previous);
      const from = key.start ? Date.parse(report.validFrom ?? key.start) : Date.parse(report.checked ?? at);
      const renewed = isRolling && !continues(previous, from);
      const newTerms = isRolling && oldTerms && key.terms?.some((term) => !oldTerms.includes(term));
      const extended = previous && !renewed && sameOrder(previous, key) && oldEnd && key.expires && Date.parse(key.expires) > Date.parse(oldEnd);
      const newStatus = key.scope === "countywide" ? key.status : "restricted";
      const { document = previous?.document, start = previous?.start, end = previous?.end, expires = oldEnd } = key;
      const entry = { ...key, document, start, end, expires };
      // A daily decision replaces the earlier days in its series.
      if (rolling(entry)) orders = orders.filter((order) => order === previous || !sameSeries(order, entry));
      if (previous) orders[orders.indexOf(previous)] = entry;
      else orders.push(entry);
      if ((previous && previous.status === key.status && !extended && !renewed && !newTerms) || !known(report)) continue;
      const event: Transition = { fips, oldStatus: before?.status ?? "unknown", newStatus, at };
      if (extended || decision.sourceId !== report.sourceId || decision.scopeNote !== report.scopeNote || decision.status !== newStatus) {
        const row: CountyStatus = { ...report, status: newStatus };
        if (isScopedBan(report)) {
          row.scopedBan = true;
          row.label = `Burn ban in ${report.scopeNote ?? report.county}`;
        }
        const notice = transitionNotice(event, row);
        const subject = key.status === "ban" ? "Burn ban" : "Burning restrictions";
        event.notice = extended ? { ...notice, emailStatus: "order-extended", title: `${subject} extended: ${report.scopeNote ?? `${report.county}, ${report.state}`}`,
          body: `${subject} extended through ${shortDate(key.expires)}. Source: ${report.sourceName}. Check the official page before burning.` } : notice;
      }
      events.push(event);
    }
    // Keep identities through failed checks or omissions. Retire long-ended identities once
    // the publisher reports a replacement in the same scope.
    const retireBefore = clock - 90 * 86_400_000;
    if (orders.length > 1) {
      orders = orders.filter((order) => !order.end || Date.parse(order.end) >= retireBefore ||
        !orders.some((replacement) => sameScope(order, replacement) && replacement.start && order.start &&
          Date.parse(replacement.start) > Date.parse(order.start)));
    }
    if (orders.length) ledger[fips] = orders;
    else delete ledger[fips];
    return events;
  }

  /** Record which rolling orders a good check left out, so their return counts as new. A failed check proves nothing. */
  function markAbsent(reads: readonly SourceRead[]) {
    const bySource = new Map(reads.map((read) => [read.source.id, read]));
    const listed = new Set<string>();
    for (const { rows, source } of reads) for (const row of rows) {
      if (!activeStatus(row.status)) continue;
      const key = orderState({ ...row, checked: null, sourceId: source.id });
      listed.add(`${row.fips} ${key.source} ${key.scope}`);
    }
    for (const [fips, orders] of Object.entries(ledger)) {
      const next = orders.map((order) => {
        const read = bySource.get(order.source);
        if (order.absent || !read || read.error || !rolling(order) || listed.has(`${fips} ${order.source} ${order.scope}`)) return order;
        const withdrawn = !order.end || Date.parse(read.lastGood ?? read.checked) < Date.parse(order.end);
        return { ...order, absent: withdrawn ? "withdrawn" as const : "missing" as const };
      });
      if (next.some((order, index) => order !== orders[index])) ledger[fips] = next;
    }
  }

  return { ledger, observe, markAbsent };
}
