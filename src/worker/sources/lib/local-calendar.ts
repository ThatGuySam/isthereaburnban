import { apptegyFormSection, apptegyPageText } from "./apptegy";
import { calendarStatusRows, type CalendarCounty, type CalendarRule } from "./calendar";
import { civicPlusPageParagraphs } from "./civicplus";
import { reviewedEcode360Digest } from "./ecode360";
import { sha256 } from "./hash";
import { htmlStatusBlocks, reviewedAnchoredHtmlDigest, reviewedHeadingDigest, reviewedHtmlDigest } from "./html";
import { fetchSource } from "./http";
import { manualPdf, matchesPdfEtag } from "./pdf";
import { statutoryFailover, RuleChangedError, type VerifiedCopyPath } from "../statutory-fallback";
import reviews from "./local-reviews.json";
import type { ActiveSource } from "../types";

export type LocalCalendarRule = Pick<CalendarRule, "label" | "note" | "scopeNote" | "seasons" | "hours" | "hoursByDay" | "effectiveDates">;
export type LocalCalendarEvidence =
  | { kind: "html"; digest: string; selector: string; startsWith?: string; spaceBlocks?: boolean; skipScripts?: true; links?: true }
  | { kind: "html-blocks"; digest: string; section: string; blocks: string }
  | { kind: "html-heading"; digest: string; selector: string; heading: string }
  | ({ kind: "html-anchors"; digest: string } & Parameters<typeof reviewedAnchoredHtmlDigest>[1])
  | { kind: "html-apptegy-node"; digest: string; pageId: number; nodeId: string }
  | { kind: "json-apptegy-form"; digest: string; section: Parameters<typeof apptegyFormSection>[1] }
  | { kind: "html-ecode360"; digest: string; sections: readonly [string, ...string[]] }
  | { kind: "html-civicplus"; digest: string; title: string }
  | { kind: "pdf"; digest: string }
  | { kind: "pdf-etag"; etag: string };
type Publisher = Pick<ActiveSource, "id" | "state" | "scope" | "stack" | "sourceName" | "sourceUrl" | "officialUrl">;
type ReviewedLocalCalendar = {
  publisher: Publisher & { scope: "county" | "part" };
  counties: readonly CalendarCounty[];
  rule: LocalCalendarRule;
  additionalRules?: readonly LocalCalendarRule[];
  review: LocalCalendarEvidence;
  zone: string;
  hour: number;
  standing?: true;
  // An alternate publisher statement may support less than the full ordinance.
  secondary?: VerifiedCopyPath & { label: string; note: string };
};

async function matchesReview(input: Response, review: LocalCalendarEvidence): Promise<boolean> {
  switch (review.kind) {
    case "html":
      return await reviewedHtmlDigest(input, review.selector, review.startsWith, review.spaceBlocks, review) === review.digest;
    case "html-blocks": {
      const blocks = await htmlStatusBlocks(input, review.section, review.blocks);
      return blocks.length > 0 && await sha256(blocks.join("\n")) === review.digest;
    }
    case "html-heading":
      return await reviewedHeadingDigest(input, review.selector, review.heading) === review.digest;
    case "html-anchors":
      return await reviewedAnchoredHtmlDigest(input, review) === review.digest;
    case "html-apptegy-node":
      return await sha256(apptegyPageText(await input.text(), review.pageId, review.nodeId)) === review.digest;
    case "json-apptegy-form":
      return await sha256(apptegyFormSection(await input.json(), review.section)) === review.digest;
    case "html-ecode360":
      return await reviewedEcode360Digest(input, review.sections) === review.digest;
    case "html-civicplus":
      return await sha256((await civicPlusPageParagraphs(input, review.title)).join("\n")) === review.digest;
    case "pdf":
      return (await manualPdf(input)).sha256 === review.digest;
    case "pdf-etag":
      return matchesPdfEtag(input, review.etag);
  }
}

const pins: Record<string, readonly string[]> = reviews;

/** Plain description of the pinned evidence for a review packet. */
function describeEvidence(review: LocalCalendarEvidence) {
  if (review.kind === "pdf-etag") return `PDF ETag ${review.etag}`;
  const where = "selector" in review ? ` of ${review.selector}${"startsWith" in review && review.startsWith ? ` starting "${review.startsWith}"` : ""}`
    : "title" in review ? ` of the "${review.title}" page`
    : "sections" in review ? ` of ${review.sections.join(", ")}`
    : "section" in review && typeof review.section === "string" ? ` of section ${review.section}` : "";
  return `${review.kind} SHA-256 ${review.digest.slice(0, 16)}…${where}`;
}

/** Seasons only bound the rule when every rule is seasonal; a year-round rule keeps the plain expiry. */
const reviewSeasons = (rules: readonly LocalCalendarRule[]) =>
  rules.every(({ seasons }) => seasons?.length) ? rules.flatMap(({ seasons }) => seasons!) : undefined;

/** Poll the reviewed document before applying the standing local restriction. */
export function reviewedLocalCalendar({
  publisher, counties, rule, additionalRules = [], review, zone, hour, standing, secondary,
}: ReviewedLocalCalendar) {
  const rules = [rule, ...additionalRules];
  const accept = review.kind === "json-apptegy-form" ? "application/json"
    : review.kind.startsWith("html") ? "text/html" : "application/pdf";

  const pin = review.kind === "pdf-etag" || rules.some(r => r.effectiveDates) ? undefined : pins[publisher.id];

  function rowsAt(now: Date, opening = true) {
    const rows = rules.flatMap((entry) => calendarStatusRows({
      ...entry, zone, state: publisher.state, scope: publisher.scope, officialUrl: publisher.officialUrl, status: "restricted",
    }, counties, publisher, now, { includeTomorrow: true, includeSeasonDates: true, opening }));
    return standing ? rows.map((row) => ({ ...row, standing })) : rows;
  }

  async function parse(input: Response, now: Date) {
    if (!await matchesReview(input, review)) {
      throw new RuleChangedError(publisher.id + ": reviewed local burning rule changed");
    }
    return rowsAt(now);
  }

  async function read() {
    const reply = await fetchSource(publisher.sourceUrl, {
      method: review.kind === "pdf-etag" ? "HEAD" : "GET",
      headers: { accept },
    });
    if (reply.notModified) throw new Error("Unexpected " + publisher.id + " 304");
    return reply.response;
  }

  const source: ActiveSource = {
    ...publisher, mode: "positive-only", coverage: "restrictions", recurring: true,
    ...(pin && {
      review: {
        reviewedAt: pin[0],
        pinned: `${rules.map(({ label }) => label).join("; ")}: ${describeEvidence(review)}`,
        urls: [...new Set([publisher.sourceUrl, publisher.officialUrl, ...(secondary ? [secondary.identity] : [])])],
        file: "lib/local-reviews.json",
        ...(secondary && { copy: { id: secondary.id, required: false } }),
        ...(pin[2] && { fixture: pin[2] }),
        ...(reviewSeasons(rules) && { seasons: reviewSeasons(rules), zone }),
      },
    }),
    localRuleFips: (now) => rowsAt(now, false).map(({ fips }) => fips),
    keepRowLinks: counties.some(({ officialUrl }) => officialUrl !== undefined) || undefined,
    cadence: { kind: "daily", zone, hours: [hour] },
    async fetch({ now, monitorRoutes }) {
      if (!pin) return { rows: await parse(await read(), now) };
      const [reviewedAt, fingerprint] = pin;
      return statutoryFailover({
        now, monitorRoutes, reviewedAt,
        primary: { id: "publisher", fetch: read, parse: input => parse(input, now) },
        secondary,
        tertiary: { id: "reviewed-local-rule", identity: publisher.officialUrl },
        async reviewedRows(identity) {
          // Never reuse a dated review after a change to its geography, evidence or calendar.
          const scope = JSON.stringify({ publisher, counties, rules, review, zone, standing });
          if (await sha256(scope) !== fingerprint) throw new RuleChangedError(publisher.id + ": local review no longer matches");
          const rows = rowsAt(now);
          if (!secondary || identity !== secondary.identity) return rows;
          return rows.map(row => ({ ...row, sourceUrl: identity, label: secondary.label, note: secondary.note }));
        },
      });
    },
  };
  return { source, parse };
}
