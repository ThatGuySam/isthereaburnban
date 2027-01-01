import type { CountyStatus } from "../../../shared/types";
import { countyByName } from "../../counties";
import type { ActiveSource } from "../types";
import { localClock, localDayWindow, parseUsDate, shiftDay } from "./dates";
import { withheld } from "./withheld";

export type DailyDecision = {
  date: string;
  county: string;
  scopeNote: string;
  officialUrl?: string;
} & (
  /** `pending` is the publisher saying it hasn't decided yet. */
  | { status: "allowed" | "pending" }
  /** A page that can be read but leaves out this place's usual limit, so nothing says it was lifted. The place shows Unsure. */
  | { status: "omitted" }
  /** An opening that failed its checks. The place shows Unsure beside the closures on the same page; with no closure, it fails the reading. */
  | { status: "unreadable"; reason: string }
  /** `openToday` marks a limit that says burning is allowed today, so a failed later check withdraws it. */
  | { status: "ban" | "restricted"; label: string; note: string; openToday?: true }
);

type Publisher = Pick<ActiveSource, "id" | "state" | "sourceName" | "sourceUrl" | "officialUrl">;

/** Publish active limits, and the places whose decision can't be read, from today's or tomorrow's explicitly dated local decisions. */
export function dailyStatusRows(
  publisher: Publisher,
  zone: string,
  decisions: readonly DailyDecision[],
  now: Date,
): CountyStatus[] {
  const { date: today } = localClock(now, zone);
  const tomorrow = shiftDay(today, 1);
  const checked = now.toISOString();
  const windows = new Map<string, ReturnType<typeof localDayWindow>>();
  const seen = new Set<string>();
  const rows: CountyStatus[] = [];
  let fresh = false;
  let unreadable: string | undefined;
  for (const decision of decisions) {
    const { date, county: name, scopeNote } = decision;
    const county = countyByName(publisher.state, name);
    if (!county || parseUsDate(date) !== date || !scopeNote) {
      throw new Error(`${publisher.id}: invalid daily decision`);
    }
    const key = JSON.stringify([date, county.fips, scopeNote]);
    if (seen.has(key)) throw new Error(`${publisher.id}: duplicate daily decision for ${name} (${scopeNote})`);
    seen.add(key);
    if (date !== today && date !== tomorrow) continue;
    fresh = true;
    if (decision.status === "unreadable") unreadable ??= decision.reason;
    if (decision.status === "allowed" || decision.status === "pending") continue;
    let window = windows.get(date);
    if (!window) {
      window = localDayWindow(date, zone);
      windows.set(date, window);
    }
    const place = {
      fips: county.fips, county: county.name, state: publisher.state, scope: "part" as const, scopeNote,
      sourceId: publisher.id, sourceName: publisher.sourceName, sourceUrl: publisher.sourceUrl,
      officialUrl: decision.officialUrl ?? publisher.officialUrl,
    };
    rows.push("label" in decision ? {
      ...window, ...place, status: decision.status, label: decision.label, note: decision.note, checked,
      sourceUpdated: null, since: null, expires: date,
      ...(decision.openToday && { openToday: true as const }),
    } : { ...withheld(place, now), ...window });
  }
  if (!fresh) throw new Error(`${publisher.id}: no current dated decisions`);
  if (unreadable && !rows.some(({ status }) => status === "ban")) throw new Error(unreadable);
  return rows;
}
