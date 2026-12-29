import type { CountyStatus } from "../../../shared/types";
import { readAgency } from "../lib/agency";
import { civicPlusNewsFlash } from "../lib/civicplus";
import { localClock, parseUsDate, shiftDay, US_ZONES } from "../lib/dates";
import { cleanText, extractHtml, extractHtmlGrid } from "../lib/html";
import type { ActiveSource } from "../types";

// Brunswick County Fire Marshal's Office posts local burn bans, and their lifts, as CivicPlus
// News Flash items. The county ban covers only open burning within 100 feet of an occupied
// structure in unincorporated areas. Burning that the N.C. Forest Service permits is outside it.
const ZONE = US_ZONES.Eastern;
const SITE = "https://www.brunswickcountync.gov";
const STATUS_PAGE = `${SITE}/323/Burn-Ban-Open-Burning`;
const COUNTY_NEWS = `${SITE}/CivicAlerts.aspx?CID=1`;
const FIRE_MARSHAL_NEWS = "/CivicAlerts.aspx?CID=14";
const FIPS = "37019";
const SCOPE_NOTE = "Unincorporated areas, within 100 feet of an occupied structure";
const NOTE = "The county ban does not cover burning permitted by the N.C. Forest Service or NCDEQ. Towns set their own rules.";
/** A ban notice older than this needs review, even though the county ends bans only by notice. */
const MAX_BAN_AGE_DAYS = 400;

// News Flash text joins adjacent blocks without spaces ("2026BOLIVIA"), so bound dates by letters and digits.
const FULL_DATE = /(?<![A-Za-z])(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.? \d{1,2}, \d{4}(?!\d)/;
const LIFT_TITLE = /\bburn ban lifted\b/i;
const BAN_TITLE = /\bburn ban (?:issued|(?:still |remains )?in effect|reinstated|extended)\b/i;
const LIFT_BODY = /\blifted a ban on all open burning within 100 feet of an occupied structure for the unincorporated areas\b/i;

type Notice = { kind: "lift" | "ban"; day: string | null; title: string };

/** Classify one dated notice. Anything other than a reviewed lift or a scoped ban needs review. */
export function classifyBrunswickNotice(title: string, body: string): Notice {
  const lift = LIFT_TITLE.test(title);
  const ban = BAN_TITLE.test(title);
  if (lift === ban) throw new Error(`Brunswick County: unrecognized burn ban notice "${title}"`);
  if (lift) {
    const day = parseUsDate(/\bas of (.+?)\s*$/i.exec(title)?.[1] ?? "");
    if (!day || !LIFT_BODY.test(body)) throw new Error("Brunswick County: lift notice date or scope changed");
    return { kind: "lift", day, title };
  }
  // Ban notices say the county "will send out a notice when it is lifted", so only reject a reported lift.
  if (!/\bunincorporated areas?\b/i.test(body) || /\b(?:has|have|was|were) (?:been )?lifted\b/i.test(body)) {
    throw new Error("Brunswick County: ban notice scope requires review");
  }
  const stamp = FULL_DATE.exec(title)?.[0] ?? FULL_DATE.exec(body)?.[0];
  const day = stamp ? parseUsDate(stamp) : null;
  if (stamp && !day) throw new Error("Brunswick County: invalid ban notice date");
  return { kind: "ban", day, title };
}

function rows(notice: Notice, now: Date, links: { sourceUrl: string; officialUrl: string; documentId?: string }): CountyStatus[] {
  const today = localClock(now, ZONE).date;
  if (notice.day && notice.day > today) throw new Error("Brunswick County: future-dated notice requires review");
  if (!notice.day || notice.day === today) throw new Error("Brunswick County: undated or same-day notice requires time review");
  if (notice.kind === "lift") return [];
  if (notice.day && notice.day < shiftDay(today, -MAX_BAN_AGE_DAYS)) throw new Error("Brunswick County: ban notice is too old to trust");
  return [{
    state: "NC", fips: FIPS, county: "Brunswick County", status: "ban", scope: "part", scopeNote: SCOPE_NOTE,
    label: "Fire Marshal burn ban near occupied structures", note: NOTE,
    since: notice.day, expires: null, sourceUpdated: notice.day, checked: now.toISOString(),
    sourceId: brunswick.id, sourceName: brunswick.sourceName, ...links,
  }];
}

/** Primary route: the Fire Marshal News Flash widget on the burn ban page. */
export async function parseBrunswickStatusPage(html: string, now: Date): Promise<CountyStatus[]> {
  const parts = await extractHtml(html, { links: true });
  if (!parts.blocks.some(({ tag, text }) => tag === "h1" && text === "Burn Ban / Open Burning") ||
      !parts.blocks.some(({ tag, text }) => tag === "li" &&
        /Fire Marshal.s Office regulates all open burning activities within 100 feet of an occupied dwelling in the unincorporated areas/.test(text))) {
    throw new Error("Brunswick County: burn ban page heading or Fire Marshal scope changed");
  }
  const widgets = await extractHtmlGrid(html, {
    row: "section.widgetNewsFlash",
    cell: [".widgetHeader h2 a", ".widgetHeader h3 a", "li.widgetItem h3.widgetTitle a", "li.widgetItem h4.widgetTitle a", "li.widgetItem .widgetDesc"]
      .map((part) => `section.widgetNewsFlash ${part}`).join(", "),
  });
  const items = new Map<string, { title: string; body: string }>();
  let fireMarshalWidgets = 0;
  for (const [header, ...cells] of widgets) {
    if (header?.href !== FIRE_MARSHAL_NEWS) continue;
    fireMarshalWidgets++;
    let aid: string | undefined;
    for (const cell of cells) {
      if (cell.tag === "a") {
        aid = /^\/CivicAlerts\.aspx\?AID=(\d+)$/.exec(cell.href ?? "")?.[1];
        if (!aid || !cell.text) throw new Error("Brunswick County: unexpected Fire Marshal news link");
        const seen = items.get(aid);
        if (seen && seen.title !== cell.text) throw new Error("Brunswick County: Fire Marshal widgets disagree");
        if (!seen) items.set(aid, { title: cell.text, body: "" });
      } else {
        const item = aid && items.get(aid);
        if (!item) throw new Error("Brunswick County: news summary without a title");
        const body = cleanText(cell.text.replace(/\s*Read on\.\.\.\s*$/, ""));
        if (item.body && item.body !== body) throw new Error("Brunswick County: Fire Marshal widgets disagree");
        item.body = body;
      }
    }
  }
  const burn = [...items].filter(([, { title }]) => /\bburn ban\b/i.test(title));
  if (!fireMarshalWidgets || !burn.length) throw new Error("Brunswick County: no Fire Marshal burn ban notice found");
  // The widget lists newest first. Reject an older item that carries a later date.
  const notices = burn.map(([aid, { title, body }]) => ({ aid, ...classifyBrunswickNotice(title, body) }));
  const [latest] = notices;
  if (notices.some(({ day }) => day && latest.day && day > latest.day)) throw new Error("Brunswick County: notices are out of order");
  // The previous-notice archive can lag, but it must never be newer than the live notice.
  for (const { text } of parts.links) {
    const match = /^Brunswick County Burn Ban (Issued|Lifted) - (.+?) at .+$/.exec(text);
    const day = match && parseUsDate(match[2]);
    if (match && !day) throw new Error("Brunswick County: invalid archived notice date");
    if (day && (latest.day ? day > latest.day : match[1] === "Lifted")) {
      throw new Error("Brunswick County: archived notice conflicts with the current notice");
    }
  }
  const article = `${SITE}/CivicAlerts.aspx?AID=${latest.aid}`;
  return rows(latest, now, { sourceUrl: STATUS_PAGE, officialUrl: article, documentId: latest.aid });
}

/** Backup route: the County News category, whose burn ban article stacks dated updates newest first. */
export async function parseBrunswickCountyNews(html: string, now: Date): Promise<CountyStatus[]> {
  const burn = (await civicPlusNewsFlash(html, { id: 1, name: "County News" }))
    .filter(({ title }) => /\bburn ban\b/i.test(title))
    .sort((left, right) => right.updated.localeCompare(left.updated));
  const [item, next] = burn;
  if (!item) throw new Error("Brunswick County: no burn ban article in County News");
  if (next?.updated === item.updated) throw new Error("Brunswick County: ambiguous latest burn ban article");
  const [heading, top] = item.preview.split(/PUBLIC NOTICE \| Posted /);
  const posted = parseUsDate(/^(.+?\d{4})(?!\d)/.exec(top ?? "")?.[1] ?? "");
  if (cleanText(heading) !== item.title || !posted || posted > item.updated) {
    throw new Error("Brunswick County: latest article update does not match its title");
  }
  // Keep only the newest update. Drop the next update's heading after its last sentence.
  const body = top.slice(0, top.lastIndexOf(".") + 1);
  const notice = classifyBrunswickNotice(item.title, body);
  if (notice.kind === "ban" && posted < shiftDay(localClock(now, ZONE).date, -7)) {
    throw new Error("Brunswick County: backup ban notice needs recent confirmation");
  }
  return rows({ ...notice, day: notice.day ?? posted }, now, { sourceUrl: COUNTY_NEWS, officialUrl: STATUS_PAGE });
}

export const brunswick: ActiveSource = {
  id: "nc-brunswick-county-fire-marshal", state: "NC", scope: "part", keepRowLinks: true,
  mode: "positive-only", coverage: "restrictions", stack: "CivicPlus / burn ban page and News Flash",
  sourceName: "Brunswick County Fire Marshal's Office", sourceUrl: STATUS_PAGE, officialUrl: STATUS_PAGE,
  cadence: { kind: "daily", zone: ZONE, hours: [8, 12, 16] }, pollGroup: "nc-fire-orders",
  reportingFips: [FIPS], staleMs: 36 * 3_600_000,
  async fetch({ now, monitorRoutes }) {
    return readAgency(now, monitorRoutes, [
      { id: "status-page", url: STATUS_PAGE, parse: parseBrunswickStatusPage, maxBytes: 600_000 },
      { id: "county-news", url: COUNTY_NEWS, parse: parseBrunswickCountyNews, maxBytes: 600_000 },
    ]);
  },
};
