import { sha256 } from "./hash";
import { parseUsDate, US_ZONES } from "./dates";
import { cleanText, decodeEntities } from "./html";
import { fetchSource } from "./http";
import type { ActiveSource } from "../types";

// Forest Service Drupal alert indexes (/rNN/<forest>/alerts). The index lists every current
// forest alert in one unpaginated view plus the region's standing alerts. Alert levels are
// editorial, so fire rules also appear as Critical, Caution or Information cards.
//
// This reader never maps an order to counties and never infers a restriction from silence.
// It accepts the index as a reviewed "no positive" baseline only when every watched card is a
// reviewed non-burn alert with the same identity. Any new or changed watched card, including a
// new Stage order or a termination, opens an operator issue with the alert URLs that need review.

const ORIGIN = "https://www.fs.usda.gov";
const LEVELS = new Set(["critical", "caution", "information", "fire-restriction"]);
const CARD_CLASSES = new Set(["usa-card", "usa-card--flag", "wfs-alert-flag"]);
const MAX_CARDS = 200;
// Broad screen. A false match only asks for review; it never produces a status.
const FIRE_TERMS = /fire|burn|smok|stove|charcoal|spark|flame|ignit|pyrotechnic|explosive|chainsaw|welding|red flag|\bstage\s*(?:[1-3]|i{1,3}|one|two|three)\b/i;
const USE_RESTRICTION = /restrict|prohibit/i;

type Level = "critical" | "caution" | "information" | "fire-restriction";
type Section = "forest" | "region";

export type ForestAlertCard = {
  section: Section;
  level: Level;
  path: string;
  title: string;
  teaser: string;
  start: string;
  end?: string;
  order?: string;
};

type Draft = {
  section: Section | "legend" | "unknown";
  className: string;
  href?: string;
  title: string;
  teaser: string;
  fields: string[];
};

type ReviewedAlert = {
  path: string;
  level: Level;
  title: string;
  start: string;
  order?: string;
  /** Why the alert is not a burn rule. Only reasons verified from the alert itself. */
  disposition: "wildfire-closure" | "prescribed-fire-notice" | "termination" | "permanent-cfr";
};

export type ForestConfig = {
  id: string;
  state: string;
  region: string;
  slug: string;
  name: string;
  reviewed: readonly ReviewedAlert[];
};

/** Parse every card in the alerts index and reject template drift or pagination. */
export async function readForestAlertIndex(input: Response | string, forest: Pick<ForestConfig, "region" | "slug" | "name">) {
  const drafts: Draft[] = [];
  let card: Draft | undefined;
  let buffer: { text: string } | undefined;
  let views = 0, rowContainers = 0, inRows = 0, inRegion = 0, inTypes = 0, paged = 0;
  let heading = "";
  const options: string[] = [];

  // Structural types fit both Workers and Bun HTMLRewriter element and text objects.
  type Tag = { tagName: string; getAttribute(name: string): string | null; onEndTag(handler: () => void): void };
  type Chunk = { text: string };
  const nest = (on: () => void, off: () => void) => ({
    element(element: Tag) {
      on();
      element.onEndTag(off);
    },
  });
  const capture = (assign: (draft: Draft, text: string) => void) => ({
    element(element: Tag) {
      if (!card) throw new Error(`${forest.name}: alert card field outside a card`);
      if (buffer) throw new Error(`${forest.name}: nested alert card fields`);
      const target = card;
      const into = { text: "" };
      buffer = into;
      if (element.tagName === "a") target.href = decodeEntities(element.getAttribute("href") ?? "");
      element.onEndTag(() => {
        buffer = undefined;
        assign(target, cleanText(decodeEntities(into.text)));
      });
    },
    text(chunk: Chunk) {
      if (buffer) buffer.text += chunk.text;
    },
  });

  const page = ".view__alerts__alert_page";
  const rewriter = new HTMLRewriter()
    .on(page, { element() { views++; } })
    .on(`${page} h1`, { text(chunk: Chunk) { heading += chunk.text; } })
    .on(`${page} .rows__container`, nest(() => { rowContainers++; inRows++; }, () => inRows--))
    .on(`${page} .view__alerts__region_alerts_all, ${page} .view__alerts__region_alerts_specific`, nest(() => inRegion++, () => inRegion--))
    .on(`${page} .view__alert-types`, nest(() => inTypes++, () => inTypes--))
    .on(`${page} [class*="pager"], ${page} [class*="pagination"], ${page} a[href*="page="]`, { element() { paged++; } })
    .on(`${page} select[name="field_alert_type_target_id"] option`, {
      element() { options.push(""); },
      text(chunk: Chunk) { options[options.length - 1] += chunk.text; },
    })
    .on(`${page} li.wfs-alert-flag`, {
      element(element: Tag) {
        if (card) throw new Error(`${forest.name}: nested alert cards`);
        const section: Draft["section"] = inRows ? "forest" : inRegion ? "region" : inTypes ? "legend" : "unknown";
        const draft: Draft = { section, className: element.getAttribute("class") ?? "", title: "", teaser: "", fields: [] };
        drafts.push(draft);
        card = draft;
        element.onEndTag(() => { card = undefined; });
      },
    })
    .on(`${page} li.wfs-alert-flag .usa-card__header h3 a`, capture((draft, text) => { draft.title = text; }))
    .on(`${page} li.wfs-alert-flag .usa-card__body`, capture((draft, text) => { draft.teaser = text; }))
    .on(`${page} li.wfs-alert-flag .usa-card__footer .tablet\\:grid-col`, capture((draft, text) => { draft.fields.push(text); }));
  const response = rewriter.transform(typeof input === "string" ? new Response(input) : input);
  if (response.body) await response.body.pipeTo(new WritableStream({ write() {} }));
  if (card || buffer || inRows || inRegion || inTypes) throw new Error(`${forest.name}: incomplete alerts index`);

  const fail = (detail: string): never => { throw new Error(`${forest.name}: alerts index changed (${detail})`); };
  if (views !== 1 || cleanText(heading) !== "Alerts") fail("missing alerts view");
  if (rowContainers !== 1) fail("expected one forest alert list");
  if (paged) fail("paginated index cannot be read as complete");
  if (!options.map((option) => cleanText(decodeEntities(option))).includes("Fire Restriction")) fail("alert type filter");

  const forestPrefix = `/${forest.region}/${forest.slug}/alerts/`;
  const regionPrefix = `/${forest.region}/alerts/`;
  const cards: ForestAlertCard[] = [];
  for (const draft of drafts) {
    if (draft.section === "unknown") fail("alert card outside a known section");
    if (draft.section === "legend") {
      if (draft.href !== undefined || draft.fields.length) fail("alert key card with a link");
      continue;
    }
    const levels = draft.className.split(/\s+/).filter((name) => name && !CARD_CLASSES.has(name));
    const level = levels[0];
    if (levels.length !== 1 || !LEVELS.has(level)) fail(`alert level ${levels.join(" ") || "missing"}`);
    const path = draft.href?.startsWith(ORIGIN + "/") ? draft.href.slice(ORIGIN.length) : draft.href;
    const prefix = draft.section === "forest" ? forestPrefix : regionPrefix;
    if (!path?.startsWith(prefix) || path.length === prefix.length || /[?#]/.test(path) || !draft.title) {
      fail(`alert link ${draft.href ?? "missing"}`);
    }
    const parsed: ForestAlertCard = { section: draft.section as Section, level: level as Level, path: path!, title: draft.title, teaser: draft.teaser, start: "" };
    for (const field of draft.fields) {
      const match = /^(Alert Start Date|Alert End Date|Forest Order):\s*(.*)$/.exec(field);
      if (!match) fail(`alert field ${field.slice(0, 40)}`);
      const [, label, value] = match!;
      if (label === "Forest Order") {
        if (parsed.order !== undefined) fail("duplicate forest order");
        const order = value.replace(/^[#\s]+/, "").replace(/\s+/g, " ").trim();
        if (order) parsed.order = order;
        continue;
      }
      const date = parseUsDate(value);
      const key = label === "Alert Start Date" ? "start" : "end";
      if (!date || parsed[key]) fail(`alert ${key} date ${value}`);
      parsed[key] = date!;
    }
    if (!parsed.start) fail(`missing start date for ${path}`);
    cards.push(parsed);
  }
  const forestCards = cards.filter(({ section }) => section === "forest");
  if (!forestCards.length || cards.length > MAX_CARDS) fail(`${forestCards.length} forest alerts`);
  if (new Set(cards.map(({ path }) => path)).size !== cards.length) fail("duplicate alert links");
  return cards;
}

/** Cards that could carry a fire or use rule and therefore need a human review. */
export function isWatched(card: ForestAlertCard) {
  const text = `${card.title} ${card.teaser}`;
  return card.level === "fire-restriction" || FIRE_TERMS.test(text) ||
    (card.section === "forest" && card.order !== undefined && USE_RESTRICTION.test(text));
}

/** Accept the reviewed no-positive baseline, or name each alert that needs review. */
export function reviewForestAlerts(forest: ForestConfig, cards: readonly ForestAlertCard[]) {
  const reviewed = new Map(forest.reviewed.map((entry) => [entry.path, entry]));
  const pending: string[] = [];
  for (const card of cards) {
    if (!isWatched(card)) continue;
    const entry = reviewed.get(card.path);
    const url = ORIGIN + card.path;
    if (!entry) {
      pending.push(`${url} (new: ${card.title}${card.order ? `, order ${card.order}` : ""})`);
    } else if (entry.level !== card.level || entry.title !== card.title || entry.start !== card.start || entry.order !== card.order) {
      pending.push(`${url} (changed since review)`);
    }
  }
  return pending;
}

async function forestResult(forest: ForestConfig, cards: ForestAlertCard[]) {
  const pending = reviewForestAlerts(forest, cards);
  if (!pending.length) return { rows: [] };
  const watched = cards.filter(isWatched).map(card => JSON.stringify(card)).sort();
  const key = (await sha256(JSON.stringify(watched))).slice(0, 16);
  const priority = (text: string) => /campfire|fire.use|fire.restriction|burn.ban|stage.\d/i.test(text) ? 0 : 1;
  pending.sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
  const detail = forest.name + " has " + pending.length + " notices to review. " +
    ORIGIN + "/" + forest.region + "/" + forest.slug + "/alerts " +
    pending.slice(0, 3).map(item => item.split(" ")[0]).join(" ");
  return { rows: [], pendingReview: {key, detail} };
}

const FIREWORKS_TITLE = "Fireworks and Explosives are always Prohibited";
const fireworks = (region: string, start: string): ReviewedAlert => ({
  path: `/${region}/alerts/fireworks-and-explosives-are-always-prohibited`, level: "fire-restriction",
  title: FIREWORKS_TITLE, start, disposition: "permanent-cfr",
});
const nezPerce = (path: string, level: Level, title: string, order: string, start: string): ReviewedAlert => ({
  path: `/r01/nezperce-clearwater/alerts/${path}`, level, title, order, start, disposition: "wildfire-closure",
});
const okanogan = (path: string, title: string, order: string | undefined, start: string, disposition: ReviewedAlert["disposition"], level: Level = "fire-restriction"): ReviewedAlert => ({
  path: `/r06/okanogan-wenatchee/alerts/${path}`, level, title, order, start, disposition,
});

// Reviewed from the 2026-12-14 01:57 UTC captures. Only cards whose own text shows that they
// are not a burn rule are listed. Positive campfire orders stay unreviewed until a person maps
// their geography; they keep the source in review instead of becoming a county status.
export const FOREST_ALERT_CONFIGS: readonly ForestConfig[] = [
  {
    id: "wa-usfs-okanogan-wenatchee-alerts", state: "WA", region: "r06", slug: "okanogan-wenatchee",
    name: "Okanogan-Wenatchee National Forest",
    reviewed: [
      fireworks("r06", "2026-03-23"),
      okanogan("updated-little-giant-fire-closure-order-wenatchee-river-and-entiat",
        "Updated Little Giant Fire Closure Order- Wenatchee River and Entiat-Chelan Ranger Districts", "06-170-7-2026-48", "2026-11-01", "wildfire-closure"),
      okanogan("three-queens-fire-area-closure-reduced-cle-elum-ranger-district-nov-1",
        "Three Queens Fire Area Closure Reduced on the Cle Elum Ranger District Nov 1", "06-17-03-2026-47", "2026-11-01", "wildfire-closure"),
      okanogan("sisi-fire-trails-closure", "Sisi Fire Trails Closure", "06-17-02-2026-35", "2026-08-22", "wildfire-closure"),
      // Rescinded all forest fire-use restrictions as of 2026-09-18. A new Stage order or a
      // later termination is a different card or identity and returns to review.
      okanogan("termination-stage-1-public-use-restrictions-and-campfire-ban",
        "Termination of Stage 1 Public Use Restrictions and Campfire Ban", "06-17-00-2026-16", "2026-06-19", "termination"),
      okanogan("okanogan-wenatchee-fall-prescribed-burn-information", "Okanogan-Wenatchee Fall Prescribed Burn Information",
        undefined, "2026-10-14", "prescribed-fire-notice", "information"),
    ],
  },
  {
    id: "ca-usfs-los-padres-alerts", state: "CA", region: "r05", slug: "lospadres", name: "Los Padres National Forest",
    reviewed: [fireworks("r05", "2026-04-01")],
  },
  {
    id: "id-usfs-nez-perce-clearwater-alerts", state: "ID", region: "r01", slug: "nezperce-clearwater",
    name: "Nez Perce-Clearwater National Forests",
    reviewed: [
      nezPerce("moose-mountain-fire-area-closure", "critical", "Moose Mountain Fire Area Closure", "01-17-53-26-008", "2026-09-11"),
      nezPerce("little-weitas-trail-closures", "critical", "Little Weitas Trail Closures", "01-17-53-26-005", "2026-08-18"),
      nezPerce("little-weitas-trails-closure", "critical", "Little Weitas Trails Closure", "01-17-53-26-005", "2026-08-17"),
      nezPerce("nfsr-250-fire-closure", "critical", "NFSR 250 Fire Closure", "01-17-53-26-004", "2026-08-03"),
      nezPerce("white-pine-fire-scar-closure", "caution", "White Pine Fire Scar Closure", "01-17-52-26-002", "2026-06-05"),
      nezPerce("selway-falls-campground-closure", "caution", "Selway Falls Campground Closure", "01-17-06-26-003", "2026-05-21"),
    ],
  },
  {
    id: "ca-usfs-klamath-alerts", state: "CA", region: "r05", slug: "klamath", name: "Klamath National Forest",
    reviewed: [fireworks("r05", "2026-04-01")],
  },
  {
    id: "ca-usfs-tahoe-alerts", state: "CA", region: "r05", slug: "tahoe", name: "Tahoe National Forest",
    reviewed: [fireworks("r05", "2026-04-01")],
  },
];

function forestSource(forest: ForestConfig): ActiveSource {
  const url = `${ORIGIN}/${forest.region}/${forest.slug}/alerts`;
  return {
    id: forest.id, state: forest.state, scope: "part", stack: "Forest Service Drupal / HTML alerts",
    sourceName: `U.S. Forest Service, ${forest.name}`, sourceUrl: url, officialUrl: url,
    mode: "positive-only", coverage: "restrictions", staleMs: 30 * 60 * 60 * 1_000,
    cadence: { kind: "daily", zone: US_ZONES.Pacific, hours: [8, 16] }, pollGroup: "pacific-agency-bulletins",
    async fetch() {
      const reply = await fetchSource(url, {
        headers: { accept: "text/html" }, maxBytes: 1_000_000, maxResponseAgeMs: 6 * 60 * 60 * 1_000,
      });
      if (reply.notModified) throw new Error(`Unexpected ${forest.name} alerts 304`);
      const { response } = reply;
      if (response.url && new URL(response.url).pathname.replace(/\/$/, "") !== new URL(url).pathname) {
        await response.body?.cancel();
        throw new Error(`${forest.name}: alerts index redirected to ${response.url}`);
      }
      return forestResult(forest, await readForestAlertIndex(response, forest));
    },
  };
}

export const forestAlerts: ActiveSource[] = FOREST_ALERT_CONFIGS.map(forestSource);
