import type { CountyStatus } from "../../shared/types";
import { fetchSource } from "../sources/lib/http";
import { arcgisEditWindow, arcgisRows, arcgisUrl } from "../sources/lib/arcgis";
import { localDayWindow, parseUsDate, US_ZONES } from "../sources/lib/dates";
import { ninjaTablesUrl } from "../sources/lib/wordpress";
import { countiesInState } from "../counties";
import { type Adapter, countyByName, getText, toStatuses } from "./common";

const TABLE = 1775;
const meta = {
  state: "MS",
  sourceName: "Mississippi Forestry Commission",
  sourceUrl: ninjaTablesUrl("https://www.mfc.ms.gov", TABLE),
  officialUrl: "https://www.mfc.ms.gov/burning-info/burn-bans/",
};

type MsRow = { counties: string; issued: string; expires: string; exemptions: string; ___id___: number };

/** WordPress renders a separate row identifier for each record in the commission's table. */
export function msEditionIds(html: string): Set<number> {
  const table = new RegExp(`<table\\b[^>]*\\bid="footable_${TABLE}"[^>]*>`, "g");
  const styles = new RegExp(`<style\\b[^>]*\\bid="ninja_table_custom_css_${TABLE}"[^>]*>([\\s\\S]*?)</style>`, "g");
  const blocks = [...html.matchAll(styles)];
  if ([...html.matchAll(table)].length !== 1 || blocks.length !== 1) throw new Error("MS: unexpected burn ban table identity");
  const marker = new RegExp(`#footable_${TABLE}\\.ninja_footable\\.ninja_table_pro tbody tr\\.nt_row_id_(\\d+)\\s*\\{`, "g");
  const ids = [...blocks[0][1].matchAll(marker)].map((match) => Number(match[1]));
  if (!ids.length) {
    const configs = [...html.matchAll(/window\['ninja_table_instance_0'\] = (.+);/g)];
    const config = configs.length === 1 ? JSON.parse(configs[0][1]) : null;
    const empty = "There are no current burn bans.";
    if (config?.table_id !== String(TABLE) || config.title !== "Burn Bans" ||
        config.settings?.i18n?.no_result_text !== empty || config.init_config?.empty !== empty ||
        !Array.isArray(config.columns) || config.columns.map((c: { name: string }) => c.name).join(",") !== "counties,issued,expires,exemptions" ||
        !blocks[0][1].includes("#footable_1775") || /nt_row_id_/i.test(html)) {
      throw new Error("MS: unverified empty table configuration");
    }
  }
  if (new Set(ids).size !== ids.length) throw new Error("MS: duplicate rendered table row IDs");
  return new Set(ids);
}

export function msDate(raw: string): string | null {
  return /^\d{1,2}\/\d{1,2}\/(?:\d{2}|\d{4})$/.test(raw.trim()) ? parseUsDate(raw) : null;
}

function isRow(value: unknown): value is MsRow {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<MsRow>;
  return Number.isSafeInteger(row.___id___) && typeof row.counties === "string" && Boolean(row.counties.trim()) &&
    typeof row.issued === "string" && typeof row.expires === "string" && typeof row.exemptions === "string";
}

export function parse(data: unknown, checked: string, expectedIds: ReadonlySet<number>): CountyStatus[] {
  if (!Array.isArray(data) || !data.length) throw new Error("MS: missing or empty burn ban table");
  const seenIds = new Set<number>();
  const bans = new Map<string, MsRow>();
  for (const entry of data) {
    const value: unknown = entry?.value;
    if (!isRow(value)) throw new Error("MS: unexpected burn ban table schema");
    const id = value.___id___;
    if (seenIds.has(id)) throw new Error(`MS: duplicate table row ${id}`);
    if (!expectedIds.has(id)) throw new Error(`MS: table row ${id} is absent from the publisher page`);
    seenIds.add(id);
    for (const name of value.counties.split(/,|\band\b|&/)) {
      const county = countyByName("MS", name.trim());
      if (!county) throw new Error(`MS: unrecognized county ${name.trim()}`);
      if (bans.has(county.fips)) throw new Error(`MS: duplicate order for ${county.name}`);
      bans.set(county.fips, value);
    }
  }
  if (seenIds.size !== expectedIds.size) throw new Error("MS: incomplete burn ban table");

  const now = Date.parse(checked);
  let lastActiveEnd = 0;
  const rows = countiesInState("MS").map((county) => {
    const ban = bans.get(county.fips);
    const none = { county, status: "none" as const, label: "No county burn ban listed" };
    if (!ban) return none;
    const since = msDate(ban.issued);
    const rawEnd = msDate(ban.expires);
    const expires = rawEnd && (!since || rawEnd >= since) ? rawEnd : null;
    const validFrom = since ? localDayWindow(since, US_ZONES.Central).validFrom : undefined;
    const validUntil = expires ? localDayWindow(expires, US_ZONES.Central).validUntil : undefined;
    if (since && validUntil && Date.parse(validUntil) <= now) return none;
    if (validFrom && validUntil && Date.parse(validFrom) <= now) {
      lastActiveEnd = Math.max(lastActiveEnd, Date.parse(validUntil));
    }
    const exemptions = ban.exemptions.trim();
    const note = [
      since ? "" : `The commission's start date “${ban.issued}” could not be verified.`,
      expires ? "" : `The commission's end date “${ban.expires}” could not be verified.`,
      exemptions && !/^no exemptions?$/i.test(exemptions)
        ? `Exemptions: ${exemptions} (see the official page for what each number covers).`
        : "No exemptions listed.",
    ].filter(Boolean).join(" ");
    return {
      county, status: since ? "ban" as const : "unknown" as const,
      label: since ? "County burn ban" : "County burn ban start unconfirmed",
      since, expires, validFrom, validUntil, note,
    };
  });
  // A populated table can outlive every dated order. Neither an expired list
  // nor an unreadable end date can establish a negative for another county.
  const negativeUntil = lastActiveEnd ? new Date(lastActiveEnd).toISOString() : undefined;
  return toStatuses(meta, rows.map(row => {
    if (row.status !== "none") return row;
    return negativeUntil ? { ...row, validUntil: negativeUntil }
      : { county: row.county, status: "unknown", label: "County burn ban status unconfirmed" };
  }), checked, true);
}

const PERMIT_LAYER = "https://services5.arcgis.com/hE6urTTXj32LRUqx/arcgis/rest/services/MFC_Burn_Permits_County_Boundaries/FeatureServer/0";
const FLAGS = arcgisUrl(PERMIT_LAYER, ["NAME", "county_name_csv_match", "hasCountyBan", "hasMFCBan"]);
const MAX_AGE = 2 * 60 * 60 * 1000;

// The WordPress empty message is static. Require explicit negatives in the permit system too.
export function confirmEmptyEdition(layer: { serviceItemId?: string; editingInfo?: { dataLastEditDate?: number }; error?: unknown },
  flags: unknown, now: Date, modified: string | undefined) {
  const window = arcgisEditWindow(layer?.editingInfo?.dataLastEditDate, now, MAX_AGE);
  if (layer?.error || layer?.serviceItemId !== "dcb1866143464373a0626966bdd3e2fc" || !window) {
    throw new Error("MS: stale or unexpected permit layer");
  }
  // ArcGIS reports HTTP Last-Modified at whole-second precision. Reject mixed cache editions.
  if (!modified || new Date(window.sourceUpdated).toUTCString() !== modified) {
    throw new Error("MS: permit flags and layer editions differ");
  }
  const roster = new Map(countiesInState("MS").map(county => [county.name.replace(/ County$/, ""), county]));
  const rows = arcgisRows(flags, { requireComplete: true }).map(row => {
    const name = row.NAME;
    const county = typeof name === "string" ? roster.get(name) : undefined;
    const key = row.county_name_csv_match;
    if (!county || typeof key !== "string" || key.replace(/_MS$/, "").replaceAll("_", " ").toLowerCase() !== String(name).toLowerCase() ||
        row.hasCountyBan !== 0 || row.hasMFCBan !== 0) throw new Error("MS: permit flags do not confirm empty edition");
    return { county, status: "none" as const, label: "No county burn ban listed", ...window };
  });
  return toStatuses(meta, rows, now.toISOString(), true);
}

export const ms: Adapter = {
  id: "ms",
  mode: "full",
  ...meta,
  async fetch(now = new Date(), lastSuccessfulAt) {
    const read = (url: string) => getText(url, { maxResponseAgeMs: MAX_AGE });
    const fresh = async (url: string) => JSON.parse(await read(url));
    const [data, html] = await Promise.all([fresh(meta.sourceUrl), read(meta.officialUrl)]);
    const ids = msEditionIds(html);
    if (!ids.size && Array.isArray(data) && data.length === 0) {
      const options = { maxResponseAgeMs: 5 * 60 * 1000 };
      const [layer, flags] = await Promise.all([getText(PERMIT_LAYER + "?f=json", options), fetchSource(FLAGS, options)]);
      if (flags.notModified) throw new Error("MS: missing permit flag snapshot");
      const rows = confirmEmptyEdition(JSON.parse(layer), await flags.response.json(), now, flags.validators.lastModified);
      // A matching but older permit edition cannot supersede the last verified table.
      if (lastSuccessfulAt !== undefined && !(Date.parse(rows[0].sourceUpdated!) > Date.parse(lastSuccessfulAt))) {
        throw new Error("MS: permit edition does not postdate the last successful check");
      }
      return rows;
    }
    return parse(data, now.toISOString(), ids);
  },
};
