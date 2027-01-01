import { statusSentence } from "../shared/render";
import type { BanStatus, CountyStatus } from "../shared/types";
import { isScopedBan } from "./county-decision";
import { countyPath, COUNTY_BY_FIPS } from "./counties";

export type Transition = { fips: string; oldStatus: BanStatus; newStatus: BanStatus; at: string; notice?: Notice };

export type ReviewDigest = { count: number; next: string; packets: string[]; idle?: string };

export type PipelineReport = {
  opened: string[];
  resolved: string[];
  /**
   * `sources`: failing over 7 days, each with its countdown to the public reporting cutoff.
   * `onBackup`: primaries failing over 7 days while a reviewed backup still serves rows.
   * `dropped`: source IDs past the cutoff, no longer shown publicly until they succeed again.
   * `blocked`: sources whose publisher refuses us, so they are not checked (`sources/lib/blocked-hosts.ts`),
   * each with its backup's expiry. They appear in no other failure list.
   * `reviews`: reviewed backups within 60 days of their due date (`review-inventory.ts`). Failing or
   * backup-served sources get a full review packet; those with healthy primaries collapse into `idle`.
   */
  digest?: { count: number; sources: string[]; onBackup?: string[]; dropped?: string[]; blocked?: string[]; reviews?: ReviewDigest };
};

export type Notice = {
  kind: "live" | "test" | "canary" | "ops";
  fips: string;
  title: string;
  body: string;
  url: string;
  emailStatus?: "ban" | "restricted" | "lifted" | "updated" | "bulletin" | "order-lifted" | "order-extended";
  incident?: { sourceIds: string[]; state: string; openedAt: number; nextStep: string };
  pipeline?: PipelineReport;
};

export function pipelineNotice(pipeline: PipelineReport): Notice {
  const { opened, resolved, digest } = pipeline;
  const body = [
    opened.length === 1 ? opened[0] : opened.length > 1 ? `${opened.length} new source pipeline issues.` : "",
    resolved.length ? `${resolved.length} resolved.` : "",
    digest ? `${digest.count} non-full sources failing for more than 7 days.` : "",
    digest?.onBackup?.length ? `${digest.onBackup.length} more on a reviewed backup.` : "",
    digest?.dropped?.length ? `${digest.dropped.length} dropped from public reporting.` : "",
    digest?.blocked?.length ? `${digest.blocked.length} blocked, not being checked.` : "",
    digest?.reviews ? `${digest.reviews.count} reviewed backup${digest.reviews.count === 1 ? "" : "s"} due for review (next ${digest.reviews.next}).` : "",
  ].filter(Boolean).join(" ");
  return { kind: "ops", fips: "", title: opened.length ? "Burn ban pipeline alert" : "Burn ban source digest",
    body, url: "/api/v1/coverage", pipeline };
}

export function countyLabel(fips: string): string {
  const county = COUNTY_BY_FIPS.get(fips);
  return county ? `${county.name}, ${county.state}` : fips;
}

export function transitionNotice(t: Transition, county?: CountyStatus): Notice {
  const where = county ? `${county.county}, ${county.state}` : countyLabel(t.fips);
  const title =
    county && isScopedBan(county) ? county.label
    : t.newStatus === "ban" ? `Burn ban: ${where}`
    : t.newStatus === "restricted" ? `Burning restricted: ${where}`
    : t.oldStatus === "ban" ? `Burn ban lifted: ${where}`
    : `Burn status changed: ${where}`;
  const body = county
    ? `${statusSentence(county)}. Source: ${county.sourceName}. Check the official page before burning.`
    : "Check the official source before burning.";
  const emailStatus = county?.conflict ? "updated"
    : t.newStatus === "ban" ? (county && isScopedBan(county) ? "restricted" : "ban")
    : t.newStatus === "restricted" ? "restricted"
    : t.oldStatus === "ban" && t.newStatus === "none" ? "lifted" : "updated";
  return { kind: "live", fips: t.fips, title, body, url: countyPath(t.fips), emailStatus };
}

export function countyBulletin(county: CountyStatus): Notice {
  const checked = county.checked?.slice(0, 16).replace("T", " ");
  return {
    kind: "live",
    fips: county.fips,
    title: `Burn status update: ${county.county}, ${county.state}`,
    body: `${statusSentence(county)}. Source: ${county.sourceName}${checked ? `, checked ${checked} UTC` : ""}. Check the official page before burning.`,
    url: countyPath(county.fips),
    emailStatus: "bulletin",
  };
}

export function testNotice(fips: string, kind: "test" | "canary", transition?: Transition): Notice {
  const title = transition ? `Test: ${transitionNotice(transition).title}`
    : kind === "canary" ? "Daily burn ban push check" : "Test burn ban notification";
  return {
    kind,
    fips,
    title,
    body: `Delivery test for ${countyLabel(fips)}. This message does not report the current burn status.`,
    url: countyPath(fips),
  };
}
