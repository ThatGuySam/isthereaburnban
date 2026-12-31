import { reviewExpiry } from "../../../shared/evidence";
import type { CountyStatus } from "../../../shared/types";
import { atLocalTime, localClock, parseEndDate, parseUsDate, shiftDay, US_ZONES } from "../lib/dates";
import { extractHtml, type HtmlParts } from "../lib/html";
import { fetchSource } from "../lib/http";
import { RuleChangedError, statutoryFailover } from "../statutory-fallback";
import type { ActiveSource, ReviewDeclaration } from "../types";

const FOREST = "https://www.fs.usda.gov/r04/humboldt-toiyabe";
const META = {
  id: "nv-usfs-spring-mountains", state: "NV", scope: "part",
  sourceName: "U.S. Forest Service, Humboldt-Toiyabe National Forest", stack: "Drupal / HTML table",
  sourceUrl: `${FOREST}/fire/fire-restrictions`,
  officialUrl: `${FOREST}/alerts/year-round-fire-restrictions-spring-mountains-national-recreation-area`,
} as const;
const ZONE = US_ZONES.Pacific;
const ORDER = "04-17-24-01";
const SINCE = "2024-01-08"; // Effective date in the Forest Service's current order table.
const EXPIRES = "2027-09-30"; // Midnight at the start of this date in the signed order.

export function parseSpringMountainsOrder(parts: HtmlParts, now: Date): CountyStatus[] {
  const [table, ...others] = parts.tables.filter(({ heading }) => heading === "Current Fire Restrictions");
  const [columns, ...rows] = table?.rows ?? [];
  if (others.length || columns?.join("|") !== "Forest Order No.|Title|Effective Date|Active Until") {
    throw new Error("Humboldt-Toiyabe: unexpected current order table");
  }
  const [row, ...duplicates] = rows.filter(([id]) => id.split(" ")[0] === ORDER);
  if (!row) return [];
  if (duplicates.length || row.length !== 4 || row[1] !== "Spring Mountains NRA: Year-Round" ||
      parseUsDate(row[2]) !== SINCE || parseEndDate(row[3]).kind !== "open-ended" ||
      !parts.links.some(({ href, text }) => href === "/media/115923" && text === ORDER) ||
      !parts.links.some(({ href, text }) => href === "/media/115807" && text === "Map")) {
    throw new Error("Humboldt-Toiyabe: reviewed order or link changed");
  }

  const today = localClock(now, ZONE).date;
  if (today < SINCE || today >= EXPIRES) return [];
  const stamps = parts.blocks.filter(({ tag, text }) => tag === "p" && text.startsWith("Last updated "));
  const [stamp] = stamps;
  const updated = stamp && parseUsDate(stamp.text.slice("Last updated ".length));
  const freshnessEnd = updated && shiftDay(updated, 120);
  if (stamps.length !== 1 || !updated || updated < SINCE || updated > today || !freshnessEnd || today >= freshnessEnd) {
    throw new Error("Humboldt-Toiyabe: missing, stale, or future last update");
  }
  const validUntil = atLocalTime(freshnessEnd < EXPIRES ? freshnessEnd : EXPIRES, 0, ZONE);
  if (!validUntil) throw new Error("Humboldt-Toiyabe: invalid end of order validity");

  return orderRows(now, validUntil,
    "The Forest Service limits campfires within the areas mapped in Order 04-17-24-01. Check the order and map for exceptions, including approved fire pits or grills at developed recreation sites and gas stoves.");
}

function orderRows(now: Date, validUntil: string, note: string): CountyStatus[] {
  return [{
    fips: "32003", county: "Clark County", state: META.state, sourceId: META.id,
    status: "restricted", scope: META.scope,
    scopeNote: "Mapped National Forest lands near homes in the Spring Mountains National Recreation Area",
    label: "Spring Mountains campfire restriction",
    note, since: SINCE, expires: EXPIRES, sourceUpdated: null, checked: now.toISOString(), validUntil,
    sourceName: META.sourceName, sourceUrl: META.sourceUrl, officialUrl: META.officialUrl,
  }];
}

// The order table captured November 24 and our notes from the signed order in nv/fixtures/README.md. Neither
// quotes the order's exceptions, so the backup points to the order instead of naming them.
const REVIEW: ReviewDeclaration = {
  reviewedAt: "2026-11-24T00:00:00.000Z",
  pinned: `Order ${ORDER} in the forest's current order table: Spring Mountains NRA: Year-Round, effective January 8, 2024, until rescinded. The signed order ends September 30, 2027`,
  urls: [META.sourceUrl, META.officialUrl, "https://www.fs.usda.gov/media/115923", "https://www.fs.usda.gov/media/115807"],
  file: "nv/usfs.ts", fixture: "nv/fixtures/usfs-current-fire-restrictions-2026-11-24.html",
};

export const nvUsfsSpringMountains: ActiveSource = {
  ...META, coverage: "restrictions", mode: "positive-only", recurring: true, review: REVIEW,
  cadence: { kind: "daily", zone: ZONE, hours: [2] },
  staleMs: 30 * 60 * 60 * 1_000,
  async fetch({ now, monitorRoutes }) {
    return statutoryFailover({
      now, monitorRoutes, reviewedAt: REVIEW.reviewedAt,
      primary: {
        id: "humboldt-toiyabe-orders",
        async fetch() {
          const reply = await fetchSource(META.sourceUrl, { headers: { accept: "text/html" }, maxBytes: 400_000 });
          if (reply.notModified) throw new Error("Unexpected Humboldt-Toiyabe order table 304");
          return extractHtml(reply.response, { links: true });
        },
        parse(parts) {
          const rows = parseSpringMountainsOrder(parts, now);
          // Once the forest stops listing the order, the saved review must not bring it back.
          if (!rows.length) throw new RuleChangedError("Humboldt-Toiyabe: Spring Mountains order is no longer listed");
          return rows;
        },
      },
      tertiary: { id: "reviewed-order", identity: META.officialUrl },
      reviewedRows() {
        const orderEnd = atLocalTime(EXPIRES, 0, ZONE);
        if (!orderEnd) throw new Error("Humboldt-Toiyabe: invalid end of order validity");
        return orderRows(now, [orderEnd, reviewExpiry(REVIEW.reviewedAt, false)].sort()[0],
          `The Forest Service limits campfires within the areas mapped in Order ${ORDER}. Check the order and map for its exceptions.`);
      },
    });
  },
};
