// @ts-nocheck -- bun test types are not installed.
import { test, expect } from "bun:test";
import { observePoll } from "./structure";
import { parseHtml } from "./lib/html";
import { arcgisRows } from "./lib/arcgis";
import { parseJson } from "./lib/feeds";
import { pollSource, readHeads } from "./state";
import { row, source, sandbox } from "./pipeline-test-fixtures";
import { runSourceMonitor, pipelineStatus } from "./monitor";
import { mergeSources } from "./merge";

test("poll signatures isolate concurrent sources and ignore order and values", async () => {
  const sample = (record, html) => observePoll(async () => {
    parseHtml(html);
    await Promise.resolve();
    arcgisRows({ features: [{ attributes: record }] });
    parseJson(JSON.stringify(record), () => true);
  }).then(x => x.signature);
  const [a,b,c] = await Promise.all([sample({a:1,b:2}, "<p>1</p>"), sample({c:3}, "<p>2</p>"), sample({b:7,a:8}, "<p>3</p>")]);
  expect(a).toBeTruthy();
  expect(a).toEqual(c);
  expect(a).not.toEqual(b);
  expect(b).toEqual(await sample({c:4}, "<p>4</p>"));
});

test("only validated polls establish a layout baseline, changes alert ops without altering rows", async () => {
  const box = sandbox();
  let html = "<p>First</p>";
  const src = source("or", async ({now}) => {
    parseHtml(html);
    return { rows: html.includes("bad") ? [] : [row("ban", now.toISOString())] };
  });
  const t = Date.parse("2026-12-13T12:00Z");
  const poll = async n => {
    const at = t + n * 3600000;
    await pollSource(box.env, src, at, new Date(at));
    return (await readHeads(box.env.DB)).get("or");
  };
  const baseline = await poll(0);
  expect(baseline.structure).toHaveLength(64);
  html = "<h1>bad</h1>";
  expect((await poll(1)).structure).toEqual(baseline.structure);
  html = "<p>New text</p>";
  expect((await poll(2)).structureChangedAt).toBeUndefined();
  html = "<h2>Notice</h2><p>New text</p>";
  const changed = await poll(3);
  expect(changed.hash).toBe(baseline.hash);
  expect(changed.structureChangedAt).toBe(changed.checked);
  expect(changed.error).toBeUndefined();
  const now = Date.parse(changed.checked);
  await runSourceMonitor(box.env, [src], now);
  expect((await pipelineStatus(box.env, [src], now)).issues.map(x => x.id)).toContain("structure/or");
  await runSourceMonitor(box.env, [src], now + 48 * 3600000);
  expect((await pipelineStatus(box.env, [src], now)).issues.map(x => x.id)).not.toContain("structure/or");
});

test("merging two fresh opposite reports exposes the conflict without overriding precedence", () => {
  const now = new Date("2026-12-13T12:00Z");
  const checked = now.toISOString();
  const {snapshot} = mergeSources(null, ["ban","none"].map(status => ({
    source: source(status), rows:[row(status, checked)], checked
  })), now);
  expect(snapshot.sources.map(s => s.conflictsWith)).toEqual([["none"],["ban"]]);
  expect(snapshot.counties["41039"].status).not.toBe("none");
});

test("a changed standby cannot supply a later outage until reverified with the primary", async () => {
  const {statutoryFailover} = await import("./statutory-fallback");
  const {HttpError} = await import("./lib/http");
  const box = sandbox();
  let up = true, verdict = "differs";
  const src = source("or", async ({ now, monitorRoutes }) => {
    const makeRows = () => [row("restricted", now.toISOString())];
    return statutoryFailover({
      now, monitorRoutes, reviewedAt:"2026-12-01T12:00Z",
      primary:{id:"live",fetch:async () => { if (!up) throw new HttpError("https://example.org",503); return "valid"; },parse:makeRows},
      secondary:{id:"copy",identity:"copy",changedMessage:"changed",verify:async () => verdict},
      tertiary:{id:"saved",identity:"saved"},reviewedRows:makeRows
    });
  }, {recurring:true, mode:"positive-only"});
  const poll = async n => {
    const at = Date.parse("2026-12-13T12:00Z") + n * 3600000;
    await pollSource(box.env, src, at, new Date(at));
    return (await readHeads(box.env.DB)).get("or");
  };
  const first = await poll(0);
  expect(first.error).toBeUndefined();
  expect(first.ruleChanged).toBe(true);
  expect(first.routes[1].status).toBe("changed");
  up = false;
  verdict = "unverified";
  const held = await poll(1);
  expect(held.ruleReview).toBeUndefined();
  expect(held.error).toContain("needs review");
  up = true;
  expect((await poll(2)).ruleChanged).toBe(true);
  verdict = "match";
  expect((await poll(3)).ruleChanged).toBeUndefined();
  up = false;
  const backup = await poll(4);
  expect(backup.ruleReview).toBeDefined();
  expect(backup.error).toContain("503");
});

test("a removed local ordinance revokes a held rule until the publisher matches again", async () => {
  const { spyOn } = await import("bun:test");
  const { SOURCES } = await import("./registry");
  const { readFileSync } = await import("node:fs");
  const reviews = (await import("./lib/local-reviews.json")).default;
  const src = SOURCES.find(s => s.id === "tn-madison-rule");
  const html = readFileSync(new URL("./" + reviews[src.id][2], import.meta.url));
  const box = sandbox();
  let status = 403;
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async () => new Response(status === 200 ? html : "", { status }));
  const poll = async n => {
    const at = Date.parse("2026-12-13T12:00Z") + n * 3600000;
    await pollSource(box.env, src, at, new Date(at));
    return (await readHeads(box.env.DB)).get(src.id);
  };
  try {
    expect((await poll(0)).ruleReview).toBeDefined();
    status = 404;
    const removed = await poll(1);
    expect(removed.failure).toBe("gone");
    expect(removed.ruleReview.reviewBy).toBe(removed.checked);
    status = 403;
    expect((await poll(2)).error).toContain("needs review");
    status = 200;
    expect((await poll(3)).ruleChanged).toBeUndefined();
    status = 403;
    expect(Date.parse((await poll(4)).ruleReview.reviewBy)).toBeGreaterThan(Date.parse(removed.checked));
  } finally { fetch.mockRestore(); }
});
