// Inventory shapes HTML table and HTML text/list across Sitecore, Drupal, WordPress, SharePoint,
// CivicPlus, Granicus, WebForms and PHP. Publishers still supply the selectors and interpretation.
import { observeGrid, observeHtml } from "../structure";
import { sha256 } from "./hash";

export { atLocalTime, localClock, parseEndDate, parseLocalDateTime, parseUsDate, US_ZONES } from "./dates";

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", sect: "§",
  ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (entity, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? entity;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : +code.slice(1);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "�";
  });
}

export const cleanText = (text: string) => text.replace(/[\s\u200b\ufeff]+/g, " ").trim();

export function attributes(raw: string): Record<string, string> {
  const found: Record<string, string> = Object.create(null);
  const pairs = /([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=`<>]+)))?/g;
  for (const [, key, double, single, bare] of raw.matchAll(pairs)) {
    found[key.toLowerCase()] ??= decodeEntities(double ?? single ?? bare ?? "");
  }
  return found;
}

export type Table = { heading: string; id?: string; rows: string[][] };
export type Block = { tag: string; text: string; links?: Link[] };
export type Link = { href: string; text: string };
export type HtmlParts = { blocks: Block[]; tables: Table[]; links: Link[] };

const CONTROL_ID = /^[A-Za-z][A-Za-z0-9]*$/;
const CONTAINER_PATH = /^(?:ctl[0-9]+_)?(?:MainContent|ContentPlaceHolder[0-9]+)$/;

/**
 * WebForms prefixes a control's ID with its naming containers when a page moves under a master page
 * or content placeholder (`gvConditions` becomes `ctl00_MainContent_gvConditions`). Accept only that
 * exact form: the whole reviewed ID after a recognized content container.
 */
function isTableId(found: string | undefined, id: string): boolean {
  if (found === id) return true;
  if (!found || !CONTROL_ID.test(id) || !found.endsWith(`_${id}`)) return false;
  return CONTAINER_PATH.test(found.slice(0, -id.length - 1));
}

/**
 * Require one identified table with the expected heading and nonempty, fixed-width rows.
 * The reviewed ID and its container-qualified form count as the same table, so a page that carries
 * both, or a leftover table beside its replacement, is rejected instead of choosing between them.
 */
export function statusTableRows(parts: HtmlParts, { id, heading, columns }: {
  id: string; heading: string; columns: readonly string[];
}): string[][] {
  const [table, ...duplicates] = parts.tables.filter((entry) => entry.id === id || (CONTROL_ID.test(id) && entry.id?.endsWith("_" + id)));
  const [header, ...rows] = table?.rows ?? [];
  if (duplicates.length || !isTableId(table?.id, id) || table?.heading !== heading ||
      header?.length !== columns.length || columns.some((column, index) => header[index] !== column) ||
      !rows.length || rows.some((row) => row.length !== columns.length || row.some((cell) => !cell))) {
    throw new Error(`Missing or changed HTML status table: ${id}`);
  }
  return rows;
}

const HEAD = /^h[1-6]$/;
const BLOCK = /^(?:h[1-6]|p|li|dt|dd|blockquote|figcaption)$/;
const IGNORED = /^(?:script|style|template|noscript)$/;
const HTML_TAG = "h1,h2,h3,h4,h5,h6,p,li,dt,dd,blockquote,figcaption,table,tr,th,td,br,a,script,style,template,noscript";
type ActiveTable = { table: Table; row?: string[]; cell?: string };

type HtmlOptions = {
  links?: boolean;
  /** Keep links with their enclosing text blocks so callers can restrict them to a section. */
  blockLinks?: boolean;
  tableHeading?: (block: Block) => boolean;
};

function collector({ links: includeLinks = false, blockLinks = false, tableHeading }: HtmlOptions) {
  const parts: HtmlParts = { blocks: [], tables: [], links: [] };
  const tables: ActiveTable[] = [];
  const blocks: Block[] = [];
  let link: Link | undefined;
  let heading = "";
  let ignored = 0;

  function finishCell(table: ActiveTable) {
    if (table.cell !== undefined) table.row?.push(cleanText(table.cell));
    table.cell = undefined;
  }
  function finishRow(table: ActiveTable) {
    finishCell(table);
    if (table.row?.some(Boolean)) table.table.rows.push(table.row);
    table.row = undefined;
  }
  function finishBlock() {
    const block = blocks.pop()!;
    block.text = cleanText(block.text);
    if (block.text && (HEAD.test(block.tag) || tableHeading?.(block))) heading = block.text;
  }
  function finishLink() {
    if (link) {
      link.text = cleanText(link.text);
      if (includeLinks) parts.links.push(link);
      link = undefined;
    }
  }
  function text(value: string) {
    if (ignored) return;
    for (const block of blocks) block.text += value;
    const current = tables.at(-1);
    if (current?.cell !== undefined) current.cell += value;
    if (link) link.text += value;
  }

  return {
    parts,
    capturesText: () => !ignored && (blocks.length > 0 || tables.at(-1)?.cell !== undefined || link !== undefined),
    open(tag: string, get: (key: string) => string | null | undefined) {
      if (IGNORED.test(tag)) ignored++;
      if (ignored) return;
      if (BLOCK.test(tag)) {
        // Paragraph and list-item end tags can be omitted in older publisher pages.
        if (blocks.at(-1)?.tag === tag || blocks.at(-1)?.tag === "p") finishBlock();
        const block = { tag, text: "" };
        blocks.push(block);
        parts.blocks.push(block);
      }
      if (tag === "a" && (includeLinks || blockLinks)) {
        finishLink();
        const href = get("href");
        if (href) {
          link = { href, text: "" };
          if (blockLinks) for (const block of blocks) (block.links ??= []).push(link);
        }
      }
      if (tag === "br") text(" ");
      if (tag === "table") {
        const table = { heading, id: get("id") ?? undefined, rows: [] };
        tables.push({ table });
        parts.tables.push(table);
      }
      const current = tables.at(-1);
      if (tag === "p" && current?.cell !== undefined) current.cell += " ";
      if (current && tag === "tr") {
        finishRow(current);
        current.row = [];
      }
      if (current && (tag === "th" || tag === "td")) {
        finishCell(current);
        current.row ??= [];
        current.cell = "";
      }
    },
    close(tag: string) {
      if (IGNORED.test(tag)) ignored = Math.max(0, ignored - 1);
      if (ignored) return;
      const index = blocks.findLastIndex((block) => block.tag === tag);
      if (index !== -1) while (blocks.length > index) finishBlock();
      if (tag === "a") finishLink();
      const current = tables.at(-1);
      if (!current) return;
      if (tag === "td" || tag === "th") finishCell(current);
      if (tag === "tr" || tag === "table") finishRow(current);
      if (tag === "table") tables.pop();
    },
    text,
    finish() {
      while (blocks.length) finishBlock();
      while (tables.length) finishRow(tables.pop()!);
      finishLink();
      parts.blocks = parts.blocks.filter(({ text }) => text);
      observeHtml(parts);
      return parts;
    },
  };
}

/** Small fallback for fixtures and scripts. Supports quoted attributes and optional table end tags. */
export function parseHtml(html: string, options: HtmlOptions = {}): HtmlParts {
  const out = collector(options);
  const tokens = /<!--[\s\S]*?(?:-->|$)|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>|<(\/?)([a-z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi;
  for (const [token, ignored, close, rawTag, rawAttrs] of html.matchAll(tokens)) {
    if (ignored || token.startsWith("<!--")) continue;
    if (!rawTag) {
      if (!token.startsWith("<!")) out.text(decodeEntities(token));
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (close) out.close(tag);
    else {
      let attrs: Record<string, string> | undefined;
      out.open(tag, (key) => (attrs ??= attributes(rawAttrs))[key]);
    }
  }
  return out.finish();
}

/** Stream the publisher response through Workers HTMLRewriter. Tests can call parseHtml directly. */
export async function extractHtml(input: Response | string, options: HtmlOptions = {}): Promise<HtmlParts> {
  if (typeof HTMLRewriter === "undefined") return parseHtml(typeof input === "string" ? input : await input.text(), options);
  const out = collector(options);
  const rewriter = new HTMLRewriter()
    .on(HTML_TAG, {
      element(element) {
        const tag = element.tagName;
        out.open(tag, (key) => {
          const value = element.getAttribute(key);
          return value === null ? null : decodeEntities(value);
        });
        if (tag !== "br") element.onEndTag(() => out.close(tag));
      },
    })
    .onDocument({
      text(chunk) {
        if (!out.capturesText()) return;
        // Text chunks can split an entity. Decode the completed text-node run.
        pending += chunk.text;
        if (chunk.lastInTextNode) {
          out.text(decodeEntities(pending));
          pending = "";
        }
      },
    });
  let pending = "";
  const response = rewriter.transform(typeof input === "string" ? new Response(input) : input);
  if (response.body) await response.body.pipeTo(new WritableStream({ write() {} }));
  return out.finish();
}

/** Read CSS-selected status cells. Legacy portals can publish a direct URL outside the href. */
export async function extractHtmlGrid(input: Response | string, selectors: {
  row: string; cell: string; linkAttribute?: string; spaceLineBreaks?: boolean; allowParagraphWrapper?: boolean;
}) {
  let wrapped = false;
  const rows: { tag: string; text: string; className: string; id?: string; href?: string; src?: string }[][] = [];
  let row: (typeof rows)[number] | undefined;
  let cell: (typeof rows)[number][number] | undefined;
  const rewriter = new HTMLRewriter()
    .on(selectors.row, {
      element(element) {
        if (row) throw new Error("Nested status grid rows");
        row = [];
        rows.push(row);
        element.onEndTag(() => { row = undefined; });
      },
    })
    .on(selectors.cell, {
      element(element) {
        if (!row) return;
        // Some WordPress panels wrap a sequence of paragraphs in an empty p.
        // Keep every inner paragraph or list item distinct, and reject any mixed outer text.
        const parent = cell;
        if (parent) wrapped = true;
        if (parent && !(selectors.allowParagraphWrapper && parent.tag === "p" && ["p", "li"].includes(element.tagName) && !parent.text.trim())) {
          throw new Error("Nested status grid cells");
        }
        const selected: (typeof rows)[number][number] = {
          tag: element.tagName, text: "", className: element.getAttribute("class") ?? "",
        };
        const id = element.getAttribute("id");
        if (id) selected.id = id;
        row.push(selected);
        if (element.tagName === "img") {
          const src = element.getAttribute("src");
          if (src) selected.src = decodeEntities(src);
          return;
        }
        const href = element.tagName === "a" ? element.getAttribute(selectors.linkAttribute ?? "href") : null;
        if (href) selected.href = decodeEntities(href);
        cell = selected;
        element.onEndTag(() => {
          if (cell !== selected) throw new Error("Incomplete status grid cell");
          selected.text = cleanText(decodeEntities(selected.text));
          if (row && row.at(-1) !== selected && selected.text) throw new Error("Mixed paragraph wrapper text");
          cell = parent;
        });
      },
      text(chunk) {
        if (cell) cell.text += chunk.text;
      },
    });
  if (selectors.spaceLineBreaks) rewriter.on("br", { element() { if (cell) cell.text += " "; } });
  const response = rewriter.transform(typeof input === "string" ? new Response(input) : input);
  if (response.body) await response.body.pipeTo(new WritableStream({ write() {} }));
  if (row || cell) throw new Error("Incomplete status grid");
  observeGrid(rows, wrapped);
  return rows;
}

/** Read text from selected blocks within one recognized status section. */
export async function htmlStatusBlocks(input: Response | string, section: string, blocks: string, options: { allowParagraphWrapper?: boolean } = {}): Promise<string[]> {
  const [cells, ...extra] = await extractHtmlGrid(input, { row: section, cell: blocks, spaceLineBreaks: true, allowParagraphWrapper: options.allowParagraphWrapper });
  if (!cells || extra.length) throw new Error(`Expected one status section matching ${section}`);
  return cells.map(({ text }) => text).filter(Boolean);
}

/** Read one explicit statement and its captured fields from a dedicated status panel. */
export async function matchHtmlStatus<const Status>(
  input: Response | string,
  { section, blocks, choices }: {
    section: string;
    blocks: string;
    choices: readonly (readonly [Status, RegExp])[];
  },
): Promise<{ status: Status; match: RegExpMatchArray }> {
  const content = (await htmlStatusBlocks(input, section, blocks)).join("\n");
  let decision: { status: Status; match: RegExpMatchArray } | undefined;
  for (const [status, pattern] of choices) {
    const scan = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, "") + "g");
    for (const match of content.matchAll(scan)) {
      if (decision) throw new Error(`Ambiguous status in ${section}`);
      decision = { status, match };
    }
  }
  if (!decision) throw new Error(`Unrecognized status in ${section}`);
  return decision;
}

/** Read one explicit choice from a dedicated, visible status panel. */
export async function htmlStatusChoice<const Status extends string>(
  input: Response | string, config: Parameters<typeof matchHtmlStatus<Status>>[1],
): Promise<Status> {
  return (await matchHtmlStatus(input, config)).status;
}

export function blockAfterHeading(
  blocks: Block[], pattern: string | RegExp,
  { requireUnique = false, headingTag }: { requireUnique?: boolean; headingTag?: `h${1 | 2 | 3 | 4 | 5 | 6}` } = {},
): Block[] {
  const match = typeof pattern === "string" ? undefined : new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ""));
  // For unique literal headings tolerate typography changes only. Include
  // equivalent copies when checking uniqueness, even beside an exact match.
  const normalize = (text: string) => requireUnique ? cleanText(text).toLowerCase().replace(/\s*:$/, "") : text;
  const literal = typeof pattern === "string" ? normalize(pattern) : undefined;
  const isHeading = ({ tag, text }: Block) =>
    (headingTag ? tag === headingTag : HEAD.test(tag)) && (match ? match.test(text) : normalize(text) === literal);
  const start = blocks.findIndex(isHeading);
  if (start < 0 || (requireUnique && blocks.findLastIndex(isHeading) !== start)) return [];
  const end = blocks.findIndex(({ tag }, index) => index > start && HEAD.test(tag) && tag <= blocks[start].tag);
  return blocks.slice(start + 1, end < 0 ? undefined : end);
}

/** Read a panel without semantic headings. A missing panel is distinct from a partial or duplicate match. */
export function blocksBetweenMarkers(
  blocks: readonly Block[],
  { start, end }: { start: (block: Block) => boolean; end: (block: Block) => boolean },
): Block[] | undefined {
  const first = blocks.findIndex(start);
  const last = blocks.findIndex(end);
  if (first < 0 && last < 0) return;
  if (first < 0 || last <= first || blocks.findLastIndex(start) !== first || blocks.findLastIndex(end) !== last) {
    throw new Error("Missing, out-of-order or duplicate HTML panel markers");
  }
  return blocks.slice(first + 1, last);
}

/** Verify the normalized text under a unique heading, outside surrounding navigation. */
export async function matchesReviewedHtmlSection(blocks: Block[], heading: RegExp, fingerprint: string): Promise<boolean> {
  const section = blockAfterHeading(blocks, heading, { requireUnique: true });
  return section.length > 0 && await sha256(section.map(({ text }) => text).join("\n")) === fingerprint;
}

/** Fingerprint a section of one publisher content region, excluding adjacent subjects. */
export async function reviewedHeadingDigest(input: Response | string, selector: string, heading: string): Promise<string> {
  const blocks = ["h1", "h2", "h3", "h4", "h5", "h6", "p", "ul > li", "ol > li"];
  const [region, ...extra] = await extractHtmlGrid(input, {
    row: selector,
    cell: blocks.map((block) => `${selector} > ${block}`).join(", "),
    spaceLineBreaks: true,
  });
  const section = region && !extra.length ? blockAfterHeading(region, heading, { requireUnique: true }) : [];
  if (!section.some(({ text }) => text)) throw new Error(`Expected one nonempty reviewed HTML section: ${heading}`);
  return sha256(section.map(({ text }) => text).join("\n"));
}

/** Verify the content between named anchors in a long, single-page ordinance book. */
export async function reviewedAnchoredHtmlDigest(input: Response | string, {
  startAnchor, endAnchor, encoding,
}: { startAnchor: string; endAnchor: string; encoding?: string }): Promise<string> {
  const html = encoding && typeof input !== "string" ? new TextDecoder(encoding).decode(await input.arrayBuffer()) : input;
  const markup = typeof html === "string" ? html : await html.text();
  const positions = (name: string) => {
    if (!/^[\w.-]+$/.test(name)) throw new Error("Invalid ordinance anchor");
    const value = name.replaceAll(".", "\\.");
    return [...markup.matchAll(new RegExp(`<a\\b[^>]*?\\s(?:id|name)\\s*=\\s*(?:"${value}"|'${value}'|${value}(?=[\\s>]))`, "gi"))];
  };
  const [start, ...otherStarts] = positions(startAnchor);
  const [end, ...otherEnds] = positions(endAnchor);
  if (!start || !end || otherStarts.length || otherEnds.length || end.index <= start.index) {
    throw new Error(`Missing, duplicate or out-of-order ordinance anchors: ${startAnchor}, ${endAnchor}`);
  }
  const fragment = markup.slice(start.index, end.index);
  const text = htmlText(fragment);
  if (!text) throw new Error(`Empty reviewed HTML range: ${startAnchor}`);
  return sha256(text);
}

/**
 * Fingerprint one reviewed rule region so changed wording requires a fresh review.
 * "skipScripts" leaves out script and style text, which the rewriter still hands over after removing the element.
 * "links" adds each link's address, so a replaced document counts as a change even when its link text stays the same.
 */
export async function reviewedHtmlDigest(input: Response | string, selector: string, startsWith = "", spaceBlocks = false,
  { skipScripts = false, links = false }: { skipScripts?: boolean; links?: boolean } = {}): Promise<string> {
  const regions: string[] = [];
  let text: string | undefined;
  let skipped = 0;
  const rewriter = new HTMLRewriter()
    .on("script, style, template, noscript", { element(element) {
      if (!skipScripts) { element.remove(); return; }
      skipped++;
      element.onEndTag(() => { skipped--; });
    } })
    .on(selector, {
      element(element) {
        if (text !== undefined) throw new Error("Nested reviewed HTML rule regions");
        text = "";
        element.onEndTag(() => {
          const normalized = cleanText(decodeEntities(text ?? ""));
          if (normalized && normalized.startsWith(startsWith)) regions.push(normalized);
          text = undefined;
        });
      },
      text(chunk) { if (text !== undefined && !skipped) text += chunk.text; },
    });
  if (links) rewriter.on("a[href]", {
    element(element) { if (text !== undefined && !skipped) text += ` [${element.getAttribute("href")}] `; },
  });
  // Opt in per reviewed fingerprint. Keep inline spans contiguous.
  if (spaceBlocks) rewriter.on("p, ul, ol, li, br, h1, h2, h3, h4, h5, h6", {
    element() { if (text !== undefined) text += " "; },
  });
  const response = rewriter.transform(typeof input === "string" ? new Response(input) : input);
  if (response.body) await response.body.pipeTo(new WritableStream({ write() {} }));
  if (regions.length !== 1 || text !== undefined) throw new Error("Expected one reviewed HTML rule region");
  return sha256(regions[0]);
}

/** Read a numbered section whose heading is published as a paragraph. */
export function numberedRuleSection(
  { blocks }: HtmlParts, section: string, { compact = false } = {},
): string[] {
  if (!/^\d+(?:\.\d+)+$/.test(section)) throw new Error("Invalid rule section number");
  const chapter = section.slice(0, section.lastIndexOf(".")).replaceAll(".", "\\.");
  const title = compact ? "\\s*[A-Z]" : "\\s+[A-Z][A-Z0-9 ;()/–-]+:";
  const heading = new RegExp(`^${chapter}\\.\\d+${title}`);
  const target = new RegExp(`^${section.replaceAll(".", "\\.")}${title}`);
  const paragraphs = blocks.filter(({ tag }) => tag === "p").map(({ text }) => text);
  const matches = (text: string) => target.test(text);
  const start = paragraphs.findIndex(matches);
  if (start < 0 || paragraphs.findLastIndex(matches) !== start) return [];
  const end = paragraphs.findIndex((text, index) => index > start && heading.test(text));
  return end > start ? paragraphs.slice(start, end) : [];
}

/** Plain text for publisher-provided HTML fragments such as REST titles and notice bodies. */
export function htmlText(html: string): string {
  const visible = html.replace(/<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  const spaced = visible.replace(/<\/?(?:br|p|div|h[1-6]|li|td|th|tr)\b[^>]*>/gi, " ");
  return cleanText(decodeEntities(spaced.replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, "")));
}
