import { z } from "zod";
import { parseLocalDateTime } from "./dates";
import { parseFeed } from "./feeds";

// The JSON embed used by NPS park conditions pages. It is public and needs no API key.
const alertList = z.array(z.object({
  site_code: z.string(),
  id: z.uuid(),
  title: z.string().trim().min(1),
  description: z.string().trim(),
  category: z.string().min(1),
  is_active: z.union([z.literal(0), z.literal(1)]),
  start_date: z.string(),
  end_date: z.string(),
}));

export function parseNpsParkAlerts(data: unknown, parkCode: string) {
  const alerts = alertList.parse(data);
  if (alerts.some(({ site_code }) => site_code !== parkCode) || new Set(alerts.map(({ id }) => id)).size !== alerts.length) {
    throw new Error(`NPS ${parkCode}: unexpected park code or duplicate alert`);
  }
  return alerts;
}

export function npsAlertTime(raw: string, zone: string): string | null {
  if (!raw || /\b1900\b/.test(raw)) return null; // NPS Conditions treats 1900 as an unset date.
  const instant = parseLocalDateTime(raw.replace(/^([A-Za-z]+),\s+/, "$1 "), zone);
  if (!instant) throw new Error(`NPS: unrecognized alert timestamp ${raw}`);
  return instant;
}

/**
 * A park's public news-release RSS (https://www.nps.gov/feeds/getnewsrss.htm?id=<park>). Parks announce
 * fire-restriction changes there, so it shows whether a standing bulletin has been superseded.
 * Every release must carry a date and an nps.gov link (some are posted under regional /orgs/ pages).
 */
export function parseNpsNewsReleases(xml: string, parkCode: string) {
  const site = `https://www.nps.gov/${parkCode}`;
  const channel = /<channel\b[^>]*>[\s\S]*?<link>\s*([^<\s]+)\s*<\/link>/i.exec(xml)?.[1];
  if (channel?.replace(/\/$/, "") !== site) throw new Error(`NPS ${parkCode}: unexpected news feed`);
  const releases = parseFeed(xml).map(({ title, url, published }) => {
    if (!title || !published || !url.startsWith("https://www.nps.gov/")) throw new Error(`NPS ${parkCode}: undated or off-site news release`);
    return { title, url, published };
  });
  if (!releases.length) throw new Error(`NPS ${parkCode}: empty news feed`);
  return releases;
}
