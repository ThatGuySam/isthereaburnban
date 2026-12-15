import { countiesInState } from "../../counties";
import { CALENDAR_RULES, calendarStatusRows } from "../lib/calendar";
import { sha256 } from "../lib/hash";
import { cleanText, extractHtmlGrid } from "../lib/html";
import { getText } from "../lib/http";
import { RuleChangedError, statutoryFailover } from "../statutory-fallback";
import type { ActiveSource } from "../types";

const RULE = CALENDAR_RULES.NH;
const COUNTIES = countiesInState(RULE.state);
const META = {
  id: "nh-open-burning-permits", state: RULE.state, scope: RULE.scope,
  stack: "NH General Court / HTML and calendar", sourceName: "New Hampshire General Court (RSA 227-L:17)",
  sourceUrl: RULE.officialUrl, officialUrl: RULE.officialUrl,
};
const REVIEWED_SECTION = "e4ce26dc4210ed8072001f4cd20824c4ca84ca85bbe0d99255d4ea5029de972f";
const RULE_REVIEWED = "2026-11-24T16:20:16.000Z";

// The Division of Forests and Lands' online fire permit system (nhfirepermit.com redirects here).
// gc.nh.gov resets Cloudflare Worker connections (HTTP 520 since Nov 24) and DNCR's own site
// returns an Akamai 403, but this host answers Workers. Its FAQ restates RSA 227-L:17.
const PERMIT_SYSTEM = "https://nh.burnsafeamerica.com/";
const PERMIT_FAQ: readonly (readonly [string, string])[] = [
  ["Do I need a permit to burn?", "YES - Every person, firm or corporation who kindles or causes to be kindled any fire or burns or causes to be burned any material, except when the ground is covered with snow, SHALL obtain a written fire permit from the Forest Fire Warden in the town or city where the fire will be kindled. Your online fire permit meets this requirement."],
  ["Do I need a fire permit when the ground is covered with snow?", "When the area within a 100 foot radius from the fire edge is covered with snow or other frozen precipitation sufficient to prevent the combustion of woodland fuels until the fire is completely extinguished, a fire permit is not required. Before burning you should check with your local fire department for local restrictions."],
];

const permitRows = (now: Date, officialUrl = RULE.officialUrl) =>
  calendarStatusRows({ ...RULE, officialUrl }, COUNTIES, { ...META, sourceUrl: officialUrl }, now, { includeTomorrow: true });

type Evidence = { kind: "statute" | "permit-system"; html: string };

export async function parseNhOpenBurning(input: Response | string, now: Date) {
  const [[heading, section, ...extra] = [], ...otherRows] = await extractHtmlGrid(input, {
    row: "body", cell: "body > center > h3, body > codesect",
  });
  if (heading?.text !== "Section 227-L:17" || !section || extra.length || otherRows.length ||
      await sha256(section.text) !== REVIEWED_SECTION) {
    throw new RuleChangedError("New Hampshire RSA 227-L:17: reviewed statute changed or is missing");
  }
  return permitRows(now);
}

/** The DFL permit system's FAQ must still state the reviewed permit rule and snow exception. */
export async function parseNhPermitSystem(input: Response | string, now: Date) {
  const faqs = new Map((await extractHtmlGrid(input, { row: "#faqs .faq", cell: ".faq-q, .faq-a" }))
    .filter((cells) => cells.length === 2)
    .map(([question, answer]) => [cleanText(question.text), cleanText(answer.text.replaceAll("\u00a0", " "))]));
  if (PERMIT_FAQ.some(([question, answer]) => faqs.get(question) !== answer)) {
    throw new RuleChangedError("New Hampshire permit system: the reviewed permit FAQ changed or is missing");
  }
  return permitRows(now, PERMIT_SYSTEM);
}

export const nhOpenBurningPermits: ActiveSource = {
  ...META, mode: "positive-only", coverage: "restrictions", recurring: true,
  cadence: { kind: "daily", zone: RULE.zone, hours: [0] },
  review: {
    reviewedAt: RULE_REVIEWED, file: "nh/open-burning.ts",
    pinned: `${RULE.label}: RSA 227-L:17 SHA-256 ${REVIEWED_SECTION.slice(0, 16)}…, or the DFL permit system FAQ verbatim`,
    urls: [META.sourceUrl, PERMIT_SYSTEM],
    ...(RULE.seasons && { seasons: RULE.seasons, zone: RULE.zone }),
  },
  async fetch({ now, monitorRoutes }) {
    const read = (url: string) => getText(url, { headers: { accept: "text/html" }, maxBytes: 64_000 });
    return statutoryFailover<Evidence>({
      now, monitorRoutes, reviewedAt: RULE_REVIEWED,
      primary: {
        id: "nh-rsa-html",
        fetch: async () => ({ kind: "statute", html: await read(META.sourceUrl) }),
        alternates: [{ id: "nh-dfl-permit-system", fetch: async () => ({ kind: "permit-system", html: await read(PERMIT_SYSTEM) }) }],
        parse: ({ kind, html }) => kind === "statute" ? parseNhOpenBurning(html, now) : parseNhPermitSystem(html, now),
      },
      tertiary: { id: "nh-pinned-rule", identity: RULE.officialUrl },
      reviewedRows: (identity) => permitRows(now, identity),
    });
  },
};
