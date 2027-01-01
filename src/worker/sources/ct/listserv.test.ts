// @ts-nocheck -- bun test types are not installed; this file runs under Bun.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { ctDeepFireDanger } from "./fire-danger";
import { confirmationCookie, listservReviews, listservRows, messageText, receiveListservMail, reportSentence, verifySender } from "./listserv";
import { liftBlocks } from "../lib/lift-blocks";

// Replays captures from publishers on the blocked list.
let restoreBlocks;
beforeAll(() => { restoreBlocks = liftBlocks(); });
afterAll(() => restoreBlocks());

// Synthetic messages. No real DEEP_ForestFireDanger post has been captured yet (the list mainly
// broadcasts in fire season); replace these with a real fixture once one arrives.
const received = new Date("2027-03-16T11:40:00Z"); // 7:40 a.m. EDT, Tuesday
const AUTH = "ARC-Authentication-Results: i=1; mx.cloudflare.net; dkim=pass header.d=ct.gov header.s=s1 header.b=abc; dmarc=pass header.from=ct.gov; spf=pass (mx.cloudflare.net: domain of owner-deep_forestfiredanger@list.ct.gov designates 159.247.104.215 as permitted sender) smtp.mailfrom=owner-deep_forestfiredanger@LIST.CT.GOV";
const LIST_ENVELOPE = "owner-DEEP_FORESTFIREDANGER@LIST.CT.GOV";

function kv() {
  const values = new Map();
  const metadata = new Map();
  return {
    values,
    get: async (key, type) => {
      const value = values.get(key);
      return value == null ? null : type === "json" ? JSON.parse(value) : value;
    },
    put: async (key, value, options) => { values.set(key, value); metadata.set(key, options?.metadata); },
    list: async ({ prefix }) => ({ keys: [...values.keys()].filter((key) => key.startsWith(prefix)).map((name) => ({ name, metadata: metadata.get(name) })) }),
  };
}

function mail(raw, { from = LIST_ENVELOPE, to = "ct-deep@isthereaburnban.com" } = {}) {
  const bytes = new TextEncoder().encode(raw);
  const rejected = [];
  return {
    from, to, rawSize: bytes.length, rejected,
    raw: new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close(); } }),
    setReject: (reason) => rejected.push(reason),
  };
}

const post = (body, { auth = AUTH, date = "Tue, 16 Mar 2027 07:35:00 -0400", id = "<report-1@ct.gov>", headers = "" } = {}) => [
  auth,
  "Received: from mxa-005c2f01.gslb.pphosted.com by mx.cloudflare.net",
  `Date: ${date}`,
  "From: DEEP Forestry <DEEP.Forestry@ct.gov>",
  "Sender: DEEP Forest Fire Danger <DEEP_FORESTFIREDANGER@LIST.CT.GOV>",
  "Subject: Forest Fire Danger Report",
  `Message-ID: ${id}`,
  "MIME-Version: 1.0",
  headers || "Content-Type: text/plain; charset=us-ascii",
  "",
  body,
].join("\r\n");

const HIGH = "The Forest Fire Danger Level for Tuesday, March 16, 2027 is HIGH All counties HIGH.\r\n\r\nPredictions are for 1:00 PM.";

test("a verified dated listserv report becomes today's CT evidence and feeds the blocked poller", async () => {
  const store = kv();
  const outcome = await receiveListservMail(mail(post(HIGH)), { kv: store, now: received });
  expect(outcome).toEqual({ kind: "report", date: "2027-03-16", rows: 8 });
  const today = await listservRows(store, new Date("2027-03-16T12:05:00Z"));
  expect(today.rows).toHaveLength(8);
  expect(today.rows[0]).toMatchObject({ status: "restricted", sourceUpdated: "2027-03-16", sourceId: "ct-deep-fire-danger",
    sourceUrl: ctDeepFireDanger.officialUrl, validUntil: "2027-03-17T04:00:00.000Z" });
  // The next Eastern day has no report: the old one is never reused.
  expect(await listservRows(store, new Date("2027-03-17T04:00:00Z"))).toBeNull();

  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("<html><head><title>Page Not Found</title></head></html>");
  try {
    const result = await ctDeepFireDanger.fetch({ now: new Date("2027-03-16T12:05:00Z"), kv: store });
    expect(result.rows).toHaveLength(8);
    expect(result.routes).toEqual([{ id: "depdata", status: "unavailable" }, { id: "listserv", status: "ok" }]);
    // No mailed report: the original blocked failure stands; silence is not "low".
    await expect(ctDeepFireDanger.fetch({ now: new Date("2027-03-18T12:05:00Z"), kv: store })).rejects.toThrow("Page Not Found");
  } finally {
    globalThis.fetch = original;
  }
});

test("listserv reports reuse the web validation and never turn silence or LOW into rows", async () => {
  const store = kv();
  expect(await receiveListservMail(mail(post(HIGH.replaceAll("HIGH", "LOW"), { id: "<low@ct.gov>" })), { kv: store, now: received }))
    .toEqual({ kind: "report", date: "2027-03-16", rows: 0 });
  const bad = await receiveListservMail(mail(post(HIGH.replace("All counties HIGH", "All counties HIGH except Litchfield"), { id: "<x@ct.gov>" })),
    { kv: store, now: received });
  expect(bad.kind).toBe("archived");
  expect(bad.review).toContain("all-counties rating");
  const yesterday = await receiveListservMail(mail(post(HIGH.replace("Tuesday, March 16", "Monday, March 15"), { id: "<y@ct.gov>" })),
    { kv: store, now: received });
  expect(yesterday.review).toContain("today's Eastern report");
  const reviews = await listservReviews(store);
  expect(reviews).toHaveLength(2);
  expect(reviews[0].detail).toContain("needs review");
});

test("unknown wording is archived and flagged, not guessed", async () => {
  const store = kv();
  const outcome = await receiveListservMail(mail(post("Fire danger today is elevated statewide. Use caution.")), { kv: store, now: received });
  expect(outcome).toEqual({ kind: "archived", review: "unrecognized fire danger message format" });
  const [archived] = [...store.values.entries()].filter(([key]) => key.includes(":message:"));
  expect(JSON.parse(archived[1])).toMatchObject({ subject: "Forest Fire Danger Report", raw: expect.stringContaining("elevated statewide") });
  expect(await listservRows(store, received)).toBeNull();
});

test("only the dedicated address and list.ct.gov are accepted; spoofed auth and replays are not evidence", async () => {
  const store = kv();
  const other = mail(post(HIGH), { to: "alerts@isthereaburnban.com" });
  expect((await receiveListservMail(other, { kv: store, now: received })).kind).toBe("rejected");
  expect(other.rejected).toEqual(["Unknown recipient"]);
  const stranger = mail(post(HIGH), { from: "someone@example.com" });
  expect((await receiveListservMail(stranger, { kv: store, now: received })).kind).toBe("rejected");
  expect(store.values.size).toBe(0);

  // A forged result lower in the header block does not count; the topmost one must be Cloudflare's pass.
  const forged = post(HIGH, { auth: "Authentication-Results: mx.cloudflare.net; spf=fail smtp.mailfrom=list.ct.gov\r\n" + AUTH, id: "<f@ct.gov>" });
  const spoof = await receiveListservMail(mail(forged), { kv: store, now: received });
  expect(spoof).toMatchObject({ kind: "archived", review: expect.stringContaining("unverified sender") });
  expect(await listservRows(store, received)).toBeNull();

  const stale = await receiveListservMail(mail(post(HIGH, { date: "Sat, 13 Mar 2027 07:35:00 -0500", id: "<old@ct.gov>" })), { kv: store, now: received });
  expect(stale.review).toContain("outside 36 hours");
  expect(await receiveListservMail(mail(post(HIGH, { id: "<old@ct.gov>" })), { kv: store, now: received })).toEqual({ kind: "duplicate" });
  expect(await listservRows(store, received)).toBeNull();
});

test("sender verification needs list.ct.gov envelope plus Cloudflare SPF or ct.gov DKIM", () => {
  const headers = (value) => [["arc-authentication-results", value]];
  expect(verifySender(headers(AUTH.slice(AUTH.indexOf(":") + 2)), LIST_ENVELOPE)).toBeNull();
  expect(verifySender([["authentication-results", "mx.cloudflare.net; spf=pass smtp.mailfrom=list.ct.gov"]], LIST_ENVELOPE)).toBeNull();
  // Shape of the real LISTSERV welcome received 2026-12-15: DKIM names header.i, and the first SPF pass is for the HELO.
  const real = "mx.cloudflare.net; dkim=pass header.i=@list.ct.gov header.s=default header.b=zvpGV4lH; dmarc=pass header.from=list.ct.gov policy.dmarc=quarantine; spf=pass (mx.cloudflare.net: domain of postmaster@EGTMail.ct.gov designates 159.247.72.109 as permitted sender) smtp.helo=EGTMail.ct.gov; spf=pass (mx.cloudflare.net: domain of owner-DEEP_FORESTFIREDANGER@LIST.CT.GOV designates 159.247.72.109 as permitted sender) smtp.mailfrom=owner-DEEP_FORESTFIREDANGER@LIST.CT.GOV";
  expect(verifySender([["arc-authentication-results", `i=1; ${real}`], ["authentication-results", real]], LIST_ENVELOPE)).toBeNull();
  expect(verifySender([["authentication-results", real.replace(/; spf=pass \(mx[^;]*smtp\.mailfrom=\S+$/, "")]], LIST_ENVELOPE)).toBeNull();
  expect(verifySender([["authentication-results", "mx.cloudflare.net; dkim=pass header.i=@evil.example; spf=none smtp.mailfrom=list.ct.gov"]], LIST_ENVELOPE)).toContain("neither");
  expect(verifySender([["authentication-results", "mx.cloudflare.net; dkim=pass header.d=evil.example; spf=softfail smtp.mailfrom=list.ct.gov"]], LIST_ENVELOPE))
    .toContain("neither");
  expect(verifySender([["authentication-results", "mx.example.net; spf=pass smtp.mailfrom=list.ct.gov"]], LIST_ENVELOPE)).toContain("not Cloudflare's");
  expect(verifySender([["authentication-results", "mx.cloudflare.net; spf=pass smtp.mailfrom=list.ct.gov"]], "x@ct.gov.example.com")).toContain("envelope");
});

test("quoted-printable and HTML-only bodies yield the same single report sentence", () => {
  const qp = post("The Forest Fire Danger Level for Tuesday, March 16, 2027 is =\r\nVERY HIGH All counties VERY HIGH=2E", {
    headers: "Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: quoted-printable" });
  expect(reportSentence(messageText(qp))).toBe("Tuesday, March 16, 2027 is VERY HIGH All counties VERY HIGH");
  const html = post([
    "--b1", "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "",
    btoa("<p><strong>The Forest Fire Danger Level for <font>Tuesday,&nbsp;March 16, 2027</font> is</strong> <b>HIGH</b>&nbsp; All counties HIGH</p><p>Thank you</p>"),
    "--b1--", ""].join("\r\n"), { headers: 'Content-Type: multipart/alternative; boundary="b1"' });
  expect(reportSentence(messageText(html))).toBe("Tuesday, March 16, 2027 is HIGH All counties HIGH");
  expect(reportSentence(`${HIGH}\r\n\r\n${HIGH}`)).toBeNull();
});

test("a LISTSERV subscription confirmation for this list is answered once with its OK cookie", async () => {
  const body = [
    "Your command:", "", "    SUBSCRIBE DEEP_FORESTFIREDANGER Is There A Burn Ban", "",
    "requires confirmation. To confirm the execution of your command, simply point your browser to the following URL:",
    "", "   https://list.ct.gov/scripts/wa.exe?OK=8C3A1F2E&L=DEEP_FORESTFIREDANGER", "",
    "Alternatively, if you have no WWW access, please send an e-mail message to LISTSERV@LIST.CT.GOV, with no subject and the following line in the body:",
    "", "   OK 8C3A1F2E",
  ].join("\r\n");
  const raw = [AUTH.replace(/owner-deep_forestfiredanger/gi, "LISTSERV"), "Date: Tue, 16 Mar 2027 07:35:00 -0400",
    "From: \"L-Soft list server at LIST.CT.GOV (1.8e)\" <LISTSERV@LIST.CT.GOV>",
    "Subject: Command confirmation request (8C3A1F2E)", "Message-ID: <confirm-1@list.ct.gov>", "", body].join("\r\n");
  expect(confirmationCookie(body, "Command confirmation request (8C3A1F2E)")).toBe("8C3A1F2E");
  const store = kv();
  const sent = [];
  const outcome = await receiveListservMail(mail(raw, { from: "LISTSERV@LIST.CT.GOV" }), { kv: store, now: received, send: async (m) => sent.push(m) });
  expect(outcome).toEqual({ kind: "confirmation", cookie: "8C3A1F2E", sent: true });
  expect(sent).toEqual([{ to: "LISTSERV@LIST.CT.GOV", subject: "Confirm", text: "OK 8C3A1F2E\n" }]);
  expect(await receiveListservMail(mail(raw, { from: "LISTSERV@LIST.CT.GOV" }), { kv: store, now: received, send: async (m) => sent.push(m) }))
    .toEqual({ kind: "duplicate" });
  expect(sent).toHaveLength(1);
  // Another list's confirmation is not answered.
  expect(confirmationCookie(body.replaceAll("DEEP_FORESTFIREDANGER", "OTHER_LIST"), "")).toBeNull();
});

const QUIET = "The Forest Fire Danger Level for Wednesday, December 23, 2026 is HIGH All counties HIGH, Next update will be 12-30-26 unless conditions change";
const page = readFileSync(new URL("./fixtures/fire-danger-2026-12-23.html", import.meta.url), "utf8").replaceAll("LOW", "HIGH");
const deliver = (store, body, day, at, id) =>
  receiveListservMail(mail(post(body, { date: `${day} 07:35:00 -0500`, id })), { kv: store, now: new Date(at) });
async function poll(html, at, store) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(html);
  try { return await ctDeepFireDanger.fetch({ now: new Date(at), kv: store }); } finally { globalThis.fetch = original; }
}
const BLOCKED = "<html><head><title>Page Not Found</title></head></html>";

test("a mailed quiet-week report covers its days only until its next update or a newer mail", async () => {
  const store = kv();
  expect(await deliver(store, QUIET, "Wed, 23 Dec 2026", "2026-12-23T12:40:00Z", "<w1@ct.gov>")).toEqual({ kind: "report", date: "2026-12-23", rows: 8 });
  expect((await poll(BLOCKED, "2026-12-28T13:05:00Z", store)).rows).toHaveLength(8);
  await expect(poll(BLOCKED, "2026-12-30T05:00:00Z", store)).rejects.toThrow("Page Not Found");
  // A newer report replaces it, and covers only its own day.
  await deliver(store, "The Forest Fire Danger Level for Saturday, December 26, 2026 is EXTREME All counties EXTREME", "Sat, 26 Dec 2026", "2026-12-26T12:40:00Z", "<w2@ct.gov>");
  expect((await poll(BLOCKED, "2026-12-26T13:05:00Z", store)).rows[0].label).toContain("extreme");
  await expect(poll(BLOCKED, "2026-12-27T13:05:00Z", store)).rejects.toThrow("Page Not Found");
});

test("a newer mail we can't read ends the older report by mail and on the web page", async () => {
  const store = kv();
  await deliver(store, QUIET, "Wed, 23 Dec 2026", "2026-12-23T12:40:00Z", "<u1@ct.gov>");
  expect((await poll(page, "2026-12-26T16:05:00Z", store)).rows).toHaveLength(8);
  await deliver(store, "Fire danger is changing today. Check with your town.", "Sat, 26 Dec 2026", "2026-12-26T16:40:00Z", "<u2@ct.gov>");
  await expect(poll(BLOCKED, "2026-12-26T20:05:00Z", store)).rejects.toThrow("Page Not Found");
  await expect(poll(page, "2026-12-26T20:05:00Z", store)).rejects.toThrow("newer email replaced");
});

test("changed wording on the web page is not covered by an earlier day's mail", async () => {
  const store = kv();
  await deliver(store, QUIET, "Wed, 23 Dec 2026", "2026-12-23T12:40:00Z", "<c1@ct.gov>");
  const changed = page.replace("All counties HIGH", "Most counties HIGH");
  await expect(poll(changed, "2026-12-28T13:05:00Z", store)).rejects.toThrow("all-counties rating");
  // Mail that arrived today still counts, as it did before.
  expect((await poll(changed, "2026-12-23T13:05:00Z", store)).rows).toHaveLength(8);
});
