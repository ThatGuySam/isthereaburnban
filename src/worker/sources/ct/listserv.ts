import type { CountyStatus } from "../../../shared/types";
import { localClock, US_ZONES } from "../lib/dates";
import { sha256 } from "../lib/hash";
import { ctReportDays, parseCtFireDangerText, REPORT_PREFIX } from "./fire-danger";

/*
 * Connecticut DEEP's forest fire danger email list (DEEP_ForestFireDanger on list.ct.gov).
 * The web report blocks Cloudflare Worker egress, so the list is a second, official route.
 * Mail is archived for audit; only a verified, dated, fully validated report becomes evidence,
 * and the poller reads it only for the days the report itself covers. The newest fire danger mail
 * always replaces the one before it, even when we can't read it. Silence never means "low".
 * https://portal.ct.gov/DEEP/Forestry/Forest-Protection/Forest-Fire-Danger-ListServ
 */

export const LISTSERV_ADDRESS = "ct-deep@isthereaburnban.com";
export const LISTSERV_NAME = "DEEP_FORESTFIREDANGER";
const LISTSERV_COMMANDS = "LISTSERV@LIST.CT.GOV";
const KEY = "listserv:ct-deep:";
export const REVIEW_PREFIX = `${KEY}review:`;
const LATEST = `${KEY}latest`;
const MAX_RAW = 256 * 1024;
const ARCHIVE_BYTES = 96 * 1024;
const DAY_S = 86_400;
const ARCHIVE_TTL = 180 * DAY_S;
const REVIEW_TTL = 14 * DAY_S;
const LATEST_TTL = 9 * DAY_S;
const MAX_AGE_MS = 36 * 3_600_000;
const MAX_SKEW_MS = 15 * 60_000;
const ZONE = US_ZONES.Eastern;

type Header = [name: string, value: string];
/** The newest verified fire danger mail. `text` is null when its report could not be read. */
export type LatestMail = { receivedAt: string; text: string | null; message: string };
export type Outcome =
  | { kind: "rejected"; reason: string }
  | { kind: "duplicate" }
  | { kind: "report"; date: string; rows: number }
  | { kind: "confirmation"; cookie: string; sent: boolean }
  | { kind: "archived"; review?: string };

/** The subset of Cloudflare's ForwardableEmailMessage this handler uses. */
export type InboundMail = {
  from: string; to: string; raw: ReadableStream<Uint8Array>; rawSize: number;
  setReject(reason: string): void;
};
type Kv = Pick<KVNamespace, "get" | "put">;
type Mailer = (message: { to: string; subject: string; text: string }) => Promise<unknown>;

// ---------------------------------------------------------------- MIME

const latin1 = (bytes: Uint8Array) => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 8192) out += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return out;
};
const toBytes = (binary: string) => Uint8Array.from(binary, (c) => c.charCodeAt(0) & 0xff);

function splitMessage(binary: string): { headers: Header[]; body: string } {
  const end = /\r?\n\r?\n/.exec(binary);
  const head = end ? binary.slice(0, end.index) : binary;
  const body = end ? binary.slice(end.index + end[0].length) : "";
  const headers: Header[] = [];
  for (const line of head.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && headers.length) headers[headers.length - 1][1] += ` ${line.trim()}`;
    else {
      const colon = line.indexOf(":");
      if (colon > 0) headers.push([line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()]);
    }
  }
  return { headers, body };
}

const header = (headers: Header[], name: string) => headers.find(([key]) => key === name)?.[1];
const param = (value: string | undefined, name: string) =>
  value && new RegExp(`(?:^|;)\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i").exec(value)?.slice(1).find(Boolean);

function decodePart(body: string, encoding = "", charset = "utf-8") {
  let bytes: Uint8Array;
  if (/base64/i.test(encoding)) {
    try { bytes = toBytes(atob(body.replace(/[^A-Za-z0-9+/=]/g, ""))); } catch { bytes = toBytes(body); }
  } else if (/quoted-printable/i.test(encoding)) {
    bytes = toBytes(body.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))));
  } else bytes = toBytes(body);
  try { return new TextDecoder(charset, { fatal: false }).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export function htmlText(html: string) {
  return html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(?:p|div|tr|h\d|li|table)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (all, name: string) => name[0] === "#"
      ? String.fromCodePoint(parseInt(name.slice(name[1] === "x" || name[1] === "X" ? 2 : 1), name[1].toLowerCase() === "x" ? 16 : 10))
      : ENTITIES[name.toLowerCase()] ?? all);
}

/** Readable text of a message: text/plain parts, else HTML parts as text. Nested multiparts up to depth 4. */
export function messageText(binary: string): string {
  const plain: string[] = [];
  const html: string[] = [];
  const walk = (part: string, depth: number) => {
    const { headers, body } = splitMessage(part);
    const type = header(headers, "content-type") ?? "text/plain";
    const boundary = param(type, "boundary");
    if (/^multipart\//i.test(type) && boundary && depth < 4) {
      const pieces = body.split(new RegExp(`\\r?\\n?--${boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:--)?[ \\t]*\\r?\\n?`));
      for (const piece of pieces.slice(1, -1)) walk(piece, depth + 1);
      return;
    }
    if (/attachment/i.test(header(headers, "content-disposition") ?? "")) return;
    const text = decodePart(body, header(headers, "content-transfer-encoding"), param(type, "charset"));
    if (/^text\/html/i.test(type)) html.push(htmlText(text));
    else if (/^text\/plain/i.test(type)) plain.push(text);
  };
  walk(binary, 0);
  return (plain.length ? plain : html).join("\n\n");
}

// ---------------------------------------------------------------- sender verification

const domainOf = (address: string) => /@([^>\s]+)>?\s*$/.exec(address.trim())?.[1].toLowerCase() ?? "";
const ctGov = (domain: string) => domain === "ct.gov" || domain.endsWith(".ct.gov");

/**
 * The envelope sender must be ct.gov (normally list.ct.gov), and the topmost authentication result must be
 * Cloudflare's own (mx.cloudflare.net) with SPF or DKIM pass for a ct.gov domain.
 * Cloudflare prepends its results, so a forged header further down cannot be the topmost one.
 */
export function verifySender(headers: Header[], envelopeFrom: string): string | null {
  if (!ctGov(domainOf(envelopeFrom))) return `envelope sender ${domainOf(envelopeFrom) || "missing"} is not ct.gov`;
  const first = headers.find(([name, value]) => name === "authentication-results" ||
    (name === "arc-authentication-results" && /^\s*i=1\s*;/i.test(value)));
  if (!first) return "no authentication results";
  const value = first[0] === "arc-authentication-results" ? first[1].replace(/^\s*i=1\s*;\s*/i, "") : first[1];
  if (!/^mx\.cloudflare\.net\b/i.test(value.trim())) return "topmost authentication results are not Cloudflare's";
  const spf = /\bspf=pass\b[^;]*?\bsmtp\.mailfrom=([^\s;]+)/i.exec(value);
  // Cloudflare names the signer as header.d=domain or (as for list.ct.gov) header.i=@domain.
  const dkim = [...value.matchAll(/\bdkim=pass\b[^;]*?\bheader\.(?:d=|i=[^@\s;]*@)([^\s;]+)/gi)].map((m) => m[1].toLowerCase());
  if ((spf && ctGov(domainOf(spf[1].includes("@") ? spf[1] : `x@${spf[1]}`))) || dkim.some(ctGov)) return null;
  return "neither SPF nor DKIM passed for ct.gov";
}

// ---------------------------------------------------------------- report extraction

/** Exactly one "The Forest Fire Danger Level for ..." sentence, whitespace-collapsed, without its period. */
export function reportSentence(text: string): string | null {
  const paragraphs = text.replace(/\r/g, "").split(/\n[ \t ]*\n/).map((p) => p.replace(/[\s ]+/g, " ").trim());
  const found = paragraphs.flatMap((p) => {
    const at = p.indexOf(REPORT_PREFIX);
    if (at < 0) return [];
    const rest = p.slice(at + REPORT_PREFIX.length);
    const end = /\.(?:\s|$)/.exec(rest);
    return [(end ? rest.slice(0, end.index) : rest).trim()];
  });
  return found.length === 1 ? found[0] : null;
}

/** LISTSERV's "OK abcd1234" confirmation cookie for a subscription to this list. */
export function confirmationCookie(text: string, subject: string): string | null {
  if (!/\bSUBSCRIBE\b/i.test(text) || !new RegExp(`\\b${LISTSERV_NAME}\\b`, "i").test(text)) return null;
  const cookies = new Set([...`${subject}\n${text}`.matchAll(/(?:^|\n)\s*OK\s+([0-9A-F]{6,16})\s*(?:\n|$)|\(([0-9A-F]{6,16})\)/gi)]
    .map((m) => (m[1] ?? m[2]).toUpperCase()));
  return cookies.size === 1 ? [...cookies][0] : null;
}

// ---------------------------------------------------------------- handler

async function readCapped(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

const clip = (value: string | undefined, length = 200) => (value ?? "").replace(/[\r\n]+/g, " ").slice(0, length);

/**
 * Email Routing delivers ct-deep@isthereaburnban.com here. Everything from the list is archived
 * (size-capped); a verified report for today is saved for the CT fire danger poller; anything
 * the parser cannot finish is flagged for the ops digest.
 */
export async function receiveListservMail(message: InboundMail, { kv, send, now = new Date() }:
  { kv: Kv; send?: Mailer; now?: Date }): Promise<Outcome> {
  const reject = (reason: string): Outcome => {
    message.setReject(reason);
    return { kind: "rejected", reason };
  };
  if (message.to.trim().toLowerCase() !== LISTSERV_ADDRESS) return reject("Unknown recipient");
  if (message.rawSize > MAX_RAW) return reject("Message too large");
  const bytes = await readCapped(message.raw, MAX_RAW);
  if (!bytes) return reject("Message too large");
  const binary = latin1(bytes);
  const { headers } = splitMessage(binary);
  const unverified = verifySender(headers, message.from);
  // Mail from anyone but the list is not stored: there is nothing to audit, and storage would be abusable.
  if (unverified && !ctGov(domainOf(message.from))) return reject("Sender not accepted");

  const receivedAt = now.toISOString();
  const messageId = header(headers, "message-id") ?? "";
  const id = (await sha256(messageId ? messageId.toLowerCase() : binary)).slice(0, 32);
  const archiveKey = `${KEY}message:${id}`;
  if (await kv.get(archiveKey)) return { kind: "duplicate" };

  const subject = clip(header(headers, "subject"));
  const dated = Date.parse(header(headers, "date") ?? "");
  const text = messageText(binary);
  const remember = async (report: string | null) => {
    const previous = await kv.get<LatestMail>(LATEST, "json");
    if (previous && previous.receivedAt > receivedAt) return;
    await kv.put(LATEST, JSON.stringify({ receivedAt, text: report, message: archiveKey } satisfies LatestMail), { expirationTtl: LATEST_TTL });
  };
  let outcome: Outcome;
  let review: string | undefined;
  if (unverified) {
    review = `unverified sender: ${unverified}`;
    outcome = { kind: "archived", review };
  } else if (!Number.isFinite(dated) || dated < now.getTime() - MAX_AGE_MS || dated > now.getTime() + MAX_SKEW_MS) {
    review = `Date header ${clip(header(headers, "date"), 60) || "missing"} is outside 36 hours of receipt`;
    outcome = { kind: "archived", review };
  } else {
    const sentence = reportSentence(text);
    const cookie = sentence ? null : confirmationCookie(text, subject);
    if (sentence) {
      try {
        const rows: CountyStatus[] = parseCtFireDangerText(sentence, now, "listserv");
        await remember(sentence);
        outcome = { kind: "report", date: ctReportDays(sentence)!.date, rows: rows.length };
      } catch (error) {
        await remember(null);
        review = `report did not validate: ${clip(error instanceof Error ? error.message : String(error))}: "${clip(sentence, 160)}"`;
        outcome = { kind: "archived", review };
      }
    } else if (cookie && (/^(?:owner-)?listserv@list\.ct\.gov$/i.test(message.from.trim()) ||
        /\blistserv@list\.ct\.gov\b/i.test(header(headers, "from") ?? ""))) {
      let sent = false;
      if (send) {
        try {
          // LISTSERV reads commands from the body and ignores the subject.
          await send({ to: LISTSERV_COMMANDS, subject: "Confirm", text: `OK ${cookie}\n` });
          sent = true;
        } catch (error) {
          review = `could not confirm subscription cookie ${cookie}: ${clip(error instanceof Error ? error.message : String(error))}`;
        }
      } else review = `subscription confirmation ${cookie} needs a reply: OK ${cookie}`;
      outcome = { kind: "confirmation", cookie, sent };
    } else {
      // LISTSERV notices (welcome, command results) and any report wording the parser does not know yet.
      if (/fire danger/i.test(`${subject} ${text}`)) {
        review = "unrecognized fire danger message format";
        await remember(null);
      }
      outcome = { kind: "archived", review };
    }
  }

  const archived = bytes.length > ARCHIVE_BYTES ? binary.slice(0, ARCHIVE_BYTES) : binary;
  const summary = { receivedAt, envelopeFrom: clip(message.from, 120), from: clip(header(headers, "from"), 120), subject,
    date: clip(header(headers, "date"), 60), messageId: clip(messageId, 200), size: bytes.length, outcome };
  await kv.put(archiveKey, JSON.stringify({ ...summary, truncated: archived.length < binary.length, raw: archived }),
    { expirationTtl: ARCHIVE_TTL, metadata: { receivedAt, kind: outcome.kind } });
  if (review) {
    await kv.put(`${REVIEW_PREFIX}${id}`, archiveKey, { expirationTtl: REVIEW_TTL,
      metadata: { detail: clip(`ct-deep-fire-danger listserv mail "${subject}" at ${receivedAt} needs review: ${review}. Archived as ${archiveKey}.`, 900) } });
  }
  return outcome;
}

/** The newest verified fire danger mail and the Eastern day it arrived. */
export async function latestMail(kv: Pick<KVNamespace, "get">) {
  const latest = await kv.get<LatestMail>(LATEST, "json");
  return latest && { ...latest, date: localClock(new Date(latest.receivedAt), ZONE).date };
}

/** Rows from the newest mail, or null when it could not be read or does not cover today's Eastern date. */
export async function listservRows(kv: Pick<KVNamespace, "get">, now: Date) {
  const mail = await latestMail(kv);
  const days = mail?.text ? ctReportDays(mail.text) : null;
  const today = localClock(now, ZONE).date;
  if (!mail?.text || !days || today < days.date || today >= days.until) return null;
  return { rows: parseCtFireDangerText(mail.text, now, "listserv"), receivedAt: mail.receivedAt, receivedDate: mail.date };
}

/** Open review items for the ops monitor. */
export async function listservReviews(kv: Pick<KVNamespace, "list">): Promise<{ id: string; detail: string }[]> {
  const { keys } = await kv.list<{ detail?: string }>({ prefix: REVIEW_PREFIX, limit: 20 });
  return keys.map(({ name, metadata }) => ({ id: `listserv/${name.slice(REVIEW_PREFIX.length)}`,
    detail: metadata?.detail ?? `ct-deep-fire-danger listserv mail ${name} needs review.` }));
}
