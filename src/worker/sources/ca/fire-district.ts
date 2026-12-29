import type { CountyStatus } from "../../../shared/types";
import { countyByName } from "../../counties";
import { requirePublishedOrderLink } from "../lib/county-bulletin";
import { US_ZONES } from "../lib/dates";
import { blockAfterHeading, extractHtml } from "../lib/html";
import { fetchSource } from "../lib/http";
import type { ActiveSource } from "../types";

const sanBernardinoPage = "https://sbcfire.org/openburningstatus/";
const proclamation = "IMPORTANT NOTICE: Burn Proclamation (Nov 2, 2026)";
const proclamationUrl = "https://sbcfire.org/wp-content/uploads/sites/46/Revocation-of-the-Suspension-of-Open-Burning-and-Open-Burning-Permits-Nov-2026-002.pdf";
const SAN_BERNARDINO_MAX_BYTES = 5_000_000;
const sanBernardino = countyByName("CA", "San Bernardino")!;
const meta = {
  id: "ca-san-bernardino-fire-divisions", state: "CA", scope: "part", stack: "WordPress / HTML table",
  sourceName: "San Bernardino County Fire Protection District", sourceUrl: sanBernardinoPage, officialUrl: sanBernardinoPage,
} as const;
const permitRequirement = "You MUST obtain an open fire permit to conduct burning of residential or agricultural vegetation waste within the San Bernardino County Fire Protection District.";

export async function parseSanBernardinoFire(input: Response, now: Date): Promise<CountyStatus[]> {
  const { blocks, tables, links } = await extractHtml(input, { links: true });
  const [table, ...extra] = tables.filter(({ heading, rows: [header] }) =>
    heading === "Open Burning Status" && header?.length === 2 && header[0] === "Location" && header[1] === "Burn Status");
  const divisions = table?.rows.slice(1);
  if (!divisions || extra.length || divisions.length !== 5 || !blocks.some(({ text }) => text.startsWith(permitRequirement))) {
    throw new Error("San Bernardino Fire: incomplete division roster or missing permit policy");
  }
  // A new suspension can appear above an unchanged table. The saved page
  // identifies the proclamation by both its text and its attachment.
  if (divisions.some(([, code]) => code === "Burning Allowed")) {
    requirePublishedOrderLink(links, sanBernardinoPage, proclamation, proclamationUrl);
    const [notice, policy, firstDivision] = blockAfterHeading(blocks, "Open Burning Status", { requireUnique: true });
    if (notice?.text !== proclamation || !policy?.text.startsWith(permitRequirement + " Please use our online burn permit to obtain a permit.") ||
        /\b(?:suspend\w*|prohibit\w*|ban|closed|no burning)\b/i.test(policy.text) ||
        !firstDivision || divisions[0][0] !== `Division 1: ${firstDivision.text}`) {
      throw new Error("San Bernardino Fire: changed burn proclamation or permit policy");
    }
  }
  return divisions.map(([place, code, ...rest], index) => {
    if (!place.startsWith(`Division ${index + 1}: `) || rest.length || place.length > 350) {
      throw new Error("San Bernardino Fire: unexpected division");
    }
    const closed = code === "Burning Suspended" || code === "Burning Not Allowed" || code === "Burning Prohibited";
    if (!closed && code !== "Burning Allowed") throw new Error("San Bernardino Fire: unknown burn status");
    return {
      fips: sanBernardino.fips, county: sanBernardino.name, state: meta.state, scope: meta.scope,
      scopeNote: `County Fire ${place.replace(/\.{2}$/, ".")}`,
      status: closed ? "ban" : "restricted", ...(!closed && { openToday: true as const }),
      label: closed ? "County Fire has suspended open burning" : "County Fire requires an open fire permit",
      note: closed ? "The district lists this division as closed to covered open burning. Check the fire district for applicable exemptions."
        : "The district lists burning as allowed with an open fire permit for residential or agricultural vegetation. Confirm the air district decision and report your intent to burn to County Fire.",
      sourceId: meta.id, sourceName: meta.sourceName, sourceUrl: meta.sourceUrl, officialUrl: meta.officialUrl,
      checked: now.toISOString(), sourceUpdated: null, since: null, expires: null,
    };
  });
}

export const sanBernardinoFire: ActiveSource = {
  ...meta, mode: "positive-only", coverage: "restrictions", reportingFips: [sanBernardino.fips],
  cadence: { kind: "daily", zone: US_ZONES.Pacific, hours: [7, 13, 19] },
  staleMs: 24 * 60 * 60 * 1000,
  async fetch({ now }) {
    // The page was 2.83 MB on 2026-12-09, mostly inline theme markup ahead of the status table.
    const reply = await fetchSource(meta.sourceUrl, { headers: { accept: "text/html" }, maxBytes: SAN_BERNARDINO_MAX_BYTES });
    if (reply.notModified) throw new Error("Unexpected San Bernardino Fire HTTP 304");
    return { rows: await parseSanBernardinoFire(reply.response, now) };
  },
};
