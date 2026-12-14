import { countiesInState } from "../../counties";
import { readAgency } from "../lib/agency";
import { calendarStatusRows } from "../lib/calendar";
import { US_ZONES } from "../lib/dates";
import { extractHtml } from "../lib/html";
import { monitorPdf } from "../lib/pdf";
import { RuleChangedError } from "../statutory-fallback";
import type { ActiveSource } from "../types";

const index = "https://www.isletapueblo.com/2018/05/24/recent-publications/";
const order = "https://www.isletapueblo.com/wp-content/uploads/2026/10/GOV-ExecutiveOrder2026-03RescidingBurnBan.pdf";
const digest = "894858c2e83bdb7995aa7941bc983eaf566a644e481eccd54d89aa002aa5eb3c";
// The Pueblo's presentation to the state legislature identifies these four counties.
// https://www.nmlegis.gov/handouts/IAC%20112823%20Item%206%20Isleta%20Pueblo%20presentation.pdf
const counties = countiesInState("NM").filter(c => ["35001", "35053", "35057", "35061"].includes(c.fips));
const publisher = {
  id: "nm-isleta-permit", state: "NM", scope: "part", sourceName: "Pueblo of Isleta Office of the Governor",
  sourceUrl: index, officialUrl: order,
} as const;

// The September order was absent from the index. Only publish the ongoing permit
// requirement in the signed rescission. Never derive the daily decision or a lift.
const reviewedLabels = [
  "Isleta Fire Department Assistance of Approved Burn Days", "Executive Order 2026-01 Burn Ban",
  "Executive Order 2026-03 Resciding Pueblo of Isleta Burn Ban",
  "Executive Order 2025-04 Prohibition On Photography/Recording During Traditional Dances/Ceremonies",
  "Executive Order – No swimming or fishing in the Rio Grande river",
  "Community Fire Restrictions Update – Stage I", "Burn Permits",
];
const reviewedPaths = [
  "/wp-content/uploads/2026/06/GOV-ExecutiveOrderBurnBan-062926.pdf", new URL(order).pathname,
  "/wp-content/uploads/2025/12/GOV-ExecutiveOrder-2025-04ProhibitionOnPhotographyRecording-12232025.pdf",
  "/wp-content/uploads/2026/03/NAT-CommunityFireRestrictionsUpdate.jpg",
  "/wp-content/uploads/2021/02/OSPD-BurnPermits-scaled.jpg",
];
const relevant = /burn|executive[\s_-]*order|fire[\s_-]*(?:restriction|ban)|open fire|stage [1-4iv]+\b/i;
function same(values: string[], expected: string[]) {
  return values.length === expected.length && expected.every(v => values.filter(item => item === v).length === 1);
}

export async function checkIsletaIndex(html: string) {
  const parts = await extractHtml(html, { links: true });
  const labels = parts.blocks.map(b => b.text).filter(text => relevant.test(text));
  // The publication links wrap images without anchor text.
  const links = parts.links.filter(link => relevant.test(link.href)).map(link => new URL(link.href, index).href);
  if (!same(labels, reviewedLabels) ||
      !same(links, reviewedPaths.map(path => new URL(path, index).href))) {
    throw new RuleChangedError("Isleta executive order index changed. Review new restrictions and rescissions.");
  }
}

export function isletaRows(hash: string, now: Date) {
  if (hash !== digest) throw new RuleChangedError("Isleta Executive Order 2026-03 changed");
  return calendarStatusRows({
    ...publisher, zone: US_ZONES.Mountain, status: "restricted", scopeNote: "Pueblo of Isleta lands only",
    label: "Pueblo burn permit and daily authorization required",
    note: "Order 2026-03 requires a valid Pueblo permit and Isleta Fire Department authorization on the day of covered burning. Follow the call-in process. Check current fire orders separately.",
  }, counties, publisher, now, { includeTomorrow: true });
}

export const nmIsleta: ActiveSource = {
  ...publisher, stack: "WordPress / signed executive order", mode: "positive-only", coverage: "restrictions",
  reportingFips: counties.map(c => c.fips), recurring: true, staleMs: 24 * 3_600_000,
  cadence: { kind: "daily", zone: US_ZONES.Mountain, hours: [7, 15] }, pollGroup: "nm-land-managers",
  fetch({ now, monitorRoutes }) {
    return readAgency(now, monitorRoutes, [{
      id: "isleta-publications", url: index,
      async parse(html) {
        await checkIsletaIndex(html);
        const pdf = await monitorPdf(order);
        if (pdf.notModified) throw new Error("Unexpected Isleta order 304");
        return isletaRows(pdf.document.sha256, now);
      },
    }]);
  },
};
