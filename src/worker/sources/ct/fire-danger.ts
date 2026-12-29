import type { CountyStatus } from "../../../shared/types";
import { countiesInState } from "../../counties";
import { isoDay, localClock, localDayWindow, parseWeekdayDate, shiftDay, US_ZONES } from "../lib/dates";
import { extractHtml } from "../lib/html";
import { BlockedError, getText } from "../lib/http";
import type { ActiveSource } from "../types";
import { latestMail, listservRows } from "./listserv";

const ZONE = US_ZONES.Eastern;
const HEADING = "Daily Forest Fire Danger Report";
export const REPORT_PREFIX = "The Forest Fire Danger Level for ";
const COUNTIES = countiesInState("CT");
const META = {
  id: "ct-deep-fire-danger", state: "CT", scope: "part", stack: "ASP.NET Razor / HTML table (Sitecore embed)",
  sourceName: "Connecticut DEEP Forestry",
  sourceUrl: "https://www.depdata.ct.gov/forestry/forestfire/firerpt.cshtml",
  officialUrl: "https://portal.ct.gov/deep/forestry/forest-fire/forest-fire-danger-report",
} as const;

async function webReportText(input: Response | string): Promise<string> {
  const { tables } = await extractHtml(input);
  const prefix = REPORT_PREFIX;
  const reports = tables.filter(({ heading, rows }) => heading === HEADING && rows[0]?.[0]?.startsWith(prefix));
  const [report] = reports;
  if (reports.length !== 1 || report.rows.length !== 1 || report.rows[0].length !== 1) {
    throw new Error("Connecticut DEEP: expected one daily fire danger report cell");
  }

  return report.rows[0][0].slice(prefix.length).replace(/\.$/, "");
}

export async function parseCtFireDanger(input: Response | string, now: Date): Promise<CountyStatus[]> {
  return parseCtFireDangerText(await webReportText(input), now);
}

const NEXT_UPDATE = /,? Next update will be (\d{1,2})-(\d{1,2})-(\d{2}) unless conditions change$/i;
const MAX_REPORT_DAYS = 8;

/**
 * The Eastern days a report covers: from its own date until (not including) `until`. In quiet weeks DEEP names
 * its next update, and the report holds until that day, for at most 8 days. Any other report covers one day.
 */
export function ctReportDays(text: string): { date: string; until: string } | null {
  const date = parseWeekdayDate(/^(.+?) is /.exec(text)?.[1] ?? "");
  if (!date) return null;
  const next = NEXT_UPDATE.exec(text);
  const until = next ? isoDay(2000 + Number(next[3]), Number(next[1]), Number(next[2])) : shiftDay(date, 1);
  return until && until > date && until <= shiftDay(date, MAX_REPORT_DAYS) ? { date, until } : null;
}

/** Where a validated report came from. The listserv copy links to DEEP's public report page. */
type ReportOrigin = "web" | "listserv";

/**
 * Validate the text after "The Forest Fire Danger Level for ": days that include today in
 * Eastern time, a rating, and either no geography, all counties, or a complete county split.
 * Shared by the web report and DEEP's email distribution list.
 */
export function parseCtFireDangerText(text: string, now: Date, origin: ReportOrigin = "web"): CountyStatus[] {
  const match = /^(.+?) is (LOW|MODERATE|HIGH|VERY HIGH|EXTREME)(?: (.+))?$/i.exec(text.replace(NEXT_UPDATE, ""));
  if (!match) throw new Error("Connecticut DEEP: unrecognized fire danger rating");
  const [, , rawRating, rawAreas] = match;
  // DEEP sometimes adds an outlook such as "until it rains" (December 14). It
  // names no place, and each report only covers its own date, so drop it.
  const areas = rawAreas?.replace(/ until (?:it rains|further notice)$/i, "");
  const rating = rawRating.toUpperCase();
  const today = localClock(now, ZONE).date;
  const days = ctReportDays(text);
  if (!days || today < days.date || today >= days.until) throw new Error("Connecticut DEEP: expected today's Eastern report");
  if ((rating === "LOW" || rating === "MODERATE") && !areas) return [];

  // Accept a complete named group and its explicit complement. Towns, roads
  // and partial lists are not county decisions.
  const byCounty = new Map(COUNTIES.map(({ name }) => [name.replace(/ County$/, ""), rating]));
  if (areas?.toUpperCase() !== `ALL COUNTIES ${rating}`) {
    const split = /^([A-Za-z ]+(?:, [A-Za-z ]+)*) counties (LOW|MODERATE|HIGH|VERY HIGH|EXTREME), all other counties (LOW|MODERATE|HIGH|VERY HIGH|EXTREME)$/i.exec(areas ?? "");
    const names = split?.[1].split(", ") ?? [];
    if (!split || split[3].toUpperCase() !== rating || names.length >= byCounty.size ||
        names.some((name) => !byCounty.has(name)) || new Set(names).size !== names.length) {
      throw new Error("Connecticut DEEP: expected an explicit all-counties rating or complete county split");
    }
    for (const name of names) byCounty.set(name, split[2].toUpperCase());
  }
  const window = localDayWindow(today, ZONE);
  const checked = now.toISOString();
  return COUNTIES.flatMap(({ fips, name }) => {
    const local = byCounty.get(name.replace(/ County$/, ""))!;
    if (local === "LOW" || local === "MODERATE") return [];
    return [{
      ...window, fips, county: name, state: META.state, sourceId: META.id, status: "restricted",
      scope: META.scope, scopeNote: "Brush burning within 100 feet of woodland or grassland",
      label: `Brush burning restricted by ${local.toLowerCase()} fire danger`,
      note: "DEEP's rating limits brush burning within 100 feet of woodland or grassland even with a permit. Ask your town's open-burning official or fire marshal about your permit, air quality and other local restrictions.",
      sourceName: META.sourceName, ...(origin === "web"
        ? { sourceUrl: META.sourceUrl, officialUrl: META.sourceUrl }
        : { sourceUrl: META.officialUrl, officialUrl: META.officialUrl }),
      checked, sourceUpdated: days.date, since: null, expires: null,
    } satisfies CountyStatus];
  });
}

export const CT_DAILY_POLL_GROUP = "ct-daily";
export const CT_DAILY_POLL_HOURS = [8, 11, 15] as const;

export const ctDeepFireDanger: ActiveSource = {
  ...META, mode: "positive-only", coverage: "restrictions", keepRowLinks: true,
  reportingFips: COUNTIES.map(({ fips }) => fips),
  // DEEP normally publishes before 8 a.m. Eastern. Recheck for late reports and revisions.
  cadence: { kind: "daily", zone: ZONE, hours: CT_DAILY_POLL_HOURS },
  pollGroup: CT_DAILY_POLL_GROUP,
  staleMs: 24 * 3_600_000,
  async fetch({ now, kv }) {
    const today = localClock(now, ZONE).date;
    let pageRead = false;
    const read = async (headers: HeadersInit) => {
      const html = await getText(META.sourceUrl, { headers, maxBytes: 64_000, attempts: 1 });
      const blocked = (reason: string) => new BlockedError(META.sourceUrl, 200, `Connecticut DEEP: ${reason}`);
      if (/the requested URL was rejected/i.test(html)) throw blocked("origin rejected the report request");
      // The gateway also adds its script to real reports. Only a page without the report is a challenge.
      if (!html.includes(HEADING) && /\/TSPD\/|<APM_DO_NOT_TOUCH>/i.test(html)) {
        throw blocked("gateway returned a script challenge without the report");
      }
      // Seen from Cloudflare Worker egress since at least Dec 14: HTTP 200, a gateway cookie and a
      // generic "Page Not Found" body, while other clients get the report at the same moment.
      if (!html.includes(HEADING) && /<title>\s*Page Not Found\s*<\/title>/i.test(html)) {
        throw blocked("gateway served a Page Not Found page instead of the report");
      }
      pageRead = true;
      const text = await webReportText(html);
      const rows = parseCtFireDangerText(text, now);
      const date = ctReportDays(text)!.date;
      // A report from an earlier day holds only while nothing newer has come by mail.
      const mail = date < today && kv ? await latestMail(kv) : null;
      if (mail && (mail.date > date || (mail.date === date && mail.text !== text))) {
        throw new Error("Connecticut DEEP: a newer email replaced the report on the web page");
      }
      return rows;
    };
    try {
      return { rows: await read({ accept: "text/html" }) };
    } catch (first) {
      try {
        return { rows: await read({ accept: "text/html, application/xhtml+xml;q=0.9", referer: META.officialUrl, "cache-control": "no-cache" }) };
      } catch (second) {
        // DEEP's email list is the second official route. Only a verified report that covers today counts.
        // If the web page was read and did not hold up, an earlier day's email can't stand in for it.
        const mailed = kv ? await listservRows(kv, now) : null;
        if (mailed && (!pageRead || mailed.receivedDate === today)) return { rows: mailed.rows, routes: [{ id: "depdata", status: "unavailable" }, { id: "listserv", status: "ok" }] };
        const detail = `report unavailable after same-day retry (${String(first)}; ${String(second)})`;
        if (first instanceof BlockedError && second instanceof BlockedError) throw new BlockedError(META.sourceUrl, 200, `Connecticut DEEP ${detail}`);
        throw new Error(`Connecticut DEEP ${detail}`);
      }
    }
  },
};
