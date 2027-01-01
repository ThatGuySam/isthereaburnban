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
/** How long a notice nobody could confirm can still be the same order. After that, a ban we can read is news. */
const UNREAD_MS = 14 * 24 * HOUR;
const DATE_OR_TIME = new RegExp([
  /\b\d{4}-\d{2}-\d{2}\b/, /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:, \d{4})?\b/, /\b\d{1,2}(?::\d{2})?\s*[ap]\.?m\b\.?/,
].map(({ source }) => source).join("|"), "gi");

function orderState(report: Evidence): VerifiedOrder {
  return {
    source: ("issuerFor" in report ? report.issuerFor : undefined) ?? report.sourceId ?? "",
    via: "issuerFor" in report && report.issuerFor ? report.sourceId : undefined,
    scope: report.scope === "part" ? `part:${typeof report.scopeNote === "string" ? report.scopeNote.trim().toLowerCase() : ""}` : "countywide",
    document: "documentId" in report ? report.documentId : undefined,
    start: report.since ?? report.validFrom ?? undefined,
    end: report.validUntil ?? report.expires ?? undefined,
    expires: report.expires ?? undefined,
    terms: [(report.label ?? "").replace(DATE_OR_TIME, "").trim()],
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

/** A date without a time runs to the end of that day. */
const endTime = (end: string) => Date.parse(end) + (/^\d{4}-\d{2}-\d{2}$/.test(end) ? 24 * HOUR : 0);

/** Orders without a fixed official start: one-day decisions, and listings that only say what applies now. */
function rolling({ start, end }: VerifiedOrder) {
  return !start || (end !== undefined && endTime(end) - Date.parse(start) <= DAILY_MS);
}

/** Whether a report carries on `prior`. Anything unclear is a new order. */
function continues(prior: VerifiedOrder, key: VerifiedOrder, report: CountyStatus, now: number) {
  if (prior.absent === "withdrawn") return false;
  // The publisher still gives the same official start, and no good check has left the order out.
  if (!prior.absent && key.start && !rolling(prior) && sameOrder(prior, key)) return true;
  if (!prior.end) return true;
  const from = key.start && rolling(key) ? Date.parse(report.validFrom ?? key.start) : report.checked ? Date.parse(report.checked) : now;
  return from - endTime(prior.end) <= (prior.absent ? SAME_DAY_MS : prior.unread ? UNREAD_MS : OUTAGE_MS);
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
      const lasts = ({ absent, end }: VerifiedOrder) => absent ? -Infinity : end ? endTime(end) : Infinity;
      const previous = exact || matches.reduce<VerifiedOrder | undefined>((last, order) => !last || lasts(order) > lasts(last) ? order : last, undefined) ||
        (before?.sourceId ? undefined : orders.find((order) => !order.source && sameOrder({ ...order, source: key.source }, key)));
      const listed = previous && priorListing(fips, previous);
      // Records from before `expires` and `terms` existed take them from the last published report.
      const oldEnd = previous && (previous.expires ?? listed?.expires ?? (previous.start && !report.validUntil ? previous.end : undefined));
      const oldTerms = previous?.terms ?? listed?.terms;
      const renewed = previous && !continues(previous, key, report, clock);
      const newTerms = oldTerms && key.terms?.some((term) => !oldTerms.includes(term));
      const extended = previous && !renewed && sameOrder(previous, key) && oldEnd && key.expires && Date.parse(key.expires) > Date.parse(oldEnd);
      const newStatus = key.scope === "countywide" ? key.status : "restricted";
      const { document = previous?.document, start = previous?.start, end = previous?.end, expires = oldEnd } = key;
      const entry = renewed ? key : { ...key, document, start, end, expires };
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

  /** Record which orders a good check left out, so their return counts as new. A failed check proves nothing. */
  function markAbsent(reads: readonly SourceRead[]) {
    const bySource = new Map(reads.map((read) => [read.source.id, read]));
    // Rows count as listed whatever their dates, including tomorrow's decision and an issuer's copy of the order.
    const listed = new Map<string, VerifiedOrder[]>();
    // A notice the reader could not confirm proves nothing either, so the order it hides is not a new one when it can be read again.
    // It covers its own area only. Another place in the county can still be lifted. A notice for the whole county covers every area.
    const unread = new Set<string>();
    for (const { rows, source } of reads) for (const row of rows) {
      if (row.withheld && !(row.validFrom && Date.parse(row.validFrom) > clock)) unread.add(`${source.id}|${row.fips}|${orderState({ ...row, checked: null }).scope}`);
      if (!ledger[row.fips] || !activeStatus(row.status)) continue;
      const keys = listed.get(row.fips);
      const key = orderState({ ...row, checked: null, sourceId: source.id });
      if (keys) keys.push(key);
      else listed.set(row.fips, [key]);
    }
    for (const [fips, orders] of Object.entries(ledger)) {
      const keys = listed.get(fips) ?? [];
      const next = orders.map((order) => {
        const read = bySource.get(order.via ?? order.source);
        if (order.absent || !read || read.error) return order;
        if (unread.has(`${read.source.id}|${fips}|${order.scope}`) || unread.has(`${read.source.id}|${fips}|countywide`)) {
          // With no start from the publisher, the end was only our own confirmation window, and the notice outlived it.
          return order.start || !order.end || endTime(order.end) > clock ? order : { ...order, unread: true as const };
        }
        if (keys.some((key) => sameOrder(key, order) || sameSeries(key, order))) return order;
        const withdrawn = !order.end || order.unread || Date.parse(read.lastGood ?? read.checked) < endTime(order.end);
        return { ...order, absent: withdrawn ? "withdrawn" as const : "missing" as const };
      });
      if (next.some((order, index) => order !== orders[index])) ledger[fips] = next;
    }
  }

  return { ledger, observe, markAbsent };
}
