/**
 * Compare the saved burning rules in this checkout with another checkout, usually main.
 *
 *   git worktree add --detach /tmp/main origin/main && (cd /tmp/main && bun install)
 *   bun scripts/check-saved-rules.ts /tmp/main [--json out.json]
 *
 * Reads only saved captures. It never contacts a publisher and never sends an alert.
 * Exits 1 when a check fails.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = fileURLToPath(new URL("..", import.meta.url));
const other = process.argv[2] && resolve(process.argv[2]);
if (!other) throw new Error("Give the path of the checkout to compare with.");
const jsonAt = process.argv.indexOf("--json");

const REVIEWS = "src/worker/sources/lib/local-reviews.json";
/** After the newest review, so every dated backup can answer. */
const NOW = "2027-01-02T21:00:00Z";
/** Enough dates to reach every season a rule can list. */
const DATES = [NOW, "2027-02-15T18:00:00Z", "2027-03-20T18:00:00Z", "2027-05-10T18:00:00Z", "2027-06-10T18:00:00Z", "2027-07-15T18:00:00Z", "2027-09-05T18:00:00Z", "2027-10-10T18:00:00Z", "2027-11-10T18:00:00Z"];

type Row = { fips: string; label: string; note?: string; scopeNote?: string; county: string; state: string; status: string };
type Rule = { reviewedAt: string; fixture: string; fingerprint: string; recurring: boolean; standing: string; headlines: string[]; evidence: string;
  notes: string[]; scope: string[]; reviewBy?: string; problem?: string; rows: Row[]; held: Row[] };

/** Every request is answered from a saved capture. */
const answer = (make: () => Response) => { globalThis.fetch = (async () => make()) as unknown as typeof fetch; };

async function load(dir: string) {
  const text = readFileSync(join(dir, REVIEWS), "utf8");
  const ids = [...text.matchAll(/^ {2}"([^"]+)":/gm)].map(([, id]) => id);
  const pins = JSON.parse(text) as Record<string, [string, string, string]>;
  const { SOURCES } = await import(join(dir, "src/worker/sources/registry.ts"));
  const { liftBlocks } = await import(join(dir, "src/worker/sources/lib/lift-blocks.ts"));
  const { mergeSources } = await import(join(dir, "src/worker/sources/merge.ts"));
  const restore = liftBlocks();
  const rules = new Map<string, Rule>();
  const duplicateSources = SOURCES.map((s: { id: string }) => s.id).filter((id: string, i: number, all: string[]) => all.indexOf(id) !== i);
  for (const [id, [reviewedAt, fingerprint, fixture]] of Object.entries(pins)) {
    const source = SOURCES.find((s: { id: string }) => s.id === id);
    const rule: Rule = { reviewedAt, fixture, fingerprint, recurring: source?.recurring === true, standing: source?.mode,
      headlines: [], evidence: "", notes: [], scope: [], rows: [], held: [] };
    rules.set(id, rule);
    if (!source) { rule.problem = "no source"; continue; }
    try {
      const bytes = readFileSync(join(dir, "src/worker/sources", fixture));
      const body = new Uint8Array(fixture.endsWith(".gz") ? gunzipSync(bytes) : bytes);
      const seen = { headlines: new Set<string>(), notes: new Set<string>(), scope: new Set<string>() };
      // The pinned description joins the headline of every season, including ones these dates miss.
      const [, headline, evidence] = /^(.*): ([a-z\d-]+ (?:SHA-256|ETag) .*)$/s.exec(source.review.pinned)!;
      seen.headlines.add(`[all] ${headline}`);
      rule.evidence = evidence!;
      for (const date of DATES) {
        answer(() => new Response(body));
        const { rows } = await source.fetch({ now: new Date(date) });
        for (const row of rows) { seen.headlines.add(row.label); seen.notes.add(row.note ?? ""); seen.scope.add(row.scopeNote ?? ""); }
        if (date === NOW) rule.rows = rows;
      }
      // A refusal makes the reader recompute the fingerprint before it serves the saved rule.
      answer(() => new Response("Forbidden", { status: 403 }));
      const held = await source.fetch({ now: new Date(NOW) });
      rule.held = held.rows;
      rule.reviewBy = held.fallback.reviewBy;
      if (held.fallback.reviewedAt !== reviewedAt) rule.problem = "review date does not match";
      for (const key of ["headlines", "notes", "scope"] as const) rule[key] = [...seen[key]].sort();
    } catch (error) { rule.problem = String(error); }
  }
  restore();
  return { ids, rules, duplicateSources, SOURCES, mergeSources };
}

const after = await load(root);
const before = await load(other);
const failures: string[] = [];
const report = (name: string, bad: string[], ok: string) => {
  console.log(`${bad.length ? "FAIL" : "ok  "} ${name}: ${bad.length ? bad.join(", ") : ok}`);
  if (bad.length) failures.push(name);
};
const all = [...after.rules.keys()];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const differs = (pick: (rule: Rule) => unknown) => all.filter((id) => before.rules.has(id) && !same(pick(after.rules.get(id)!), pick(before.rules.get(id)!)));

report("duplicate IDs", [...after.ids.filter((id, i) => after.ids.indexOf(id) !== i), ...after.duplicateSources], `none in ${after.ids.length} reviews and ${after.SOURCES.length} sources`);
report("IDs removed", [...before.rules.keys()].filter((id) => !after.rules.has(id)), "none");
report("IDs added", all.filter((id) => !before.rules.has(id)), "none");
report("fingerprints and captures", all.filter((id) => after.rules.get(id)!.problem).map((id) => `${id} (${after.rules.get(id)!.problem})`), `all ${all.length} valid`);
report("review dates", differs((r) => r.reviewedAt), "unchanged");
report("expiry dates", differs((r) => r.reviewBy), "unchanged");
report("saved captures", differs((r) => r.fixture), "unchanged");
report("counties covered", differs((r) => r.rows.map(({ fips }) => fips).sort()), "unchanged");
const silent = all.filter((id) => !after.rules.get(id)!.recurring);
report("rules marked recurring, which never alert", silent, `all ${all.length}`);

const auditDir = join(root, "docs/audits/saved-rules-2027-01-01");
const audits = readdirSync(auditDir).filter((f) => f.endsWith(".md") && f !== "README.md").map((f) => [f, readFileSync(join(auditDir, f), "utf8")] as const);
const areas = differs((r) => r.scope);
report("area wording changed without an audit note", areas.filter((id) => !audits.some(([, text]) => text.includes(id))), areas.length ? `none (changed and noted: ${areas.join(", ")})` : "none");
const headlines = differs((r) => r.headlines);
const summaries = differs((r) => r.notes);
const fingerprints = differs((r) => r.fingerprint);
report("fingerprint changed without a wording change", fingerprints.filter((id) => !headlines.includes(id) && !summaries.includes(id)), "none");
console.log(`\n${fingerprints.length} fingerprints, ${summaries.length} summaries and ${headlines.length} headlines differ.`);
const live = (id: string, rules: Map<string, Rule>) => rules.get(id)!.headlines.filter((h) => h.startsWith("[all] ")).map((h) => h.slice(6))[0];
const unmentioned: string[] = [];
for (const id of headlines) {
  const from = live(id, before.rules), to = live(id, after.rules);
  const files = audits.filter(([, text]) => text.includes(to) || text.includes(from) || text.includes(id)).map(([f]) => f);
  if (!files.length) unmentioned.push(id);
  console.log(`- ${id}\n    was: ${from}\n    now: ${to}\n    audit: ${files.join(", ") || "NOT FOUND BY ID OR TEXT"}`);
}
report("headline changes missing from the audit files", unmentioned, "none");

const evidence = differs((r) => r.evidence);
console.log(`\n${evidence.length} rules compare a different part of the live page than main does. If that part changed after the capture,\nthe rule is withheld at its first check after release:`);
for (const id of evidence) console.log(`- ${id}\n    was: ${before.rules.get(id)!.evidence}\n    now: ${after.rules.get(id)!.evidence}`);

// Publish main twice so every rule has a history, then publish this checkout, exactly as the worker merges them.
// A countywide order in every county stands in for the ordinary sources that do send alerts.
type Kind = "rows" | "held" | "withheld";
function alerts(kind: Kind, recurring: boolean) {
  const clock = (hours: number) => new Date(Date.parse(NOW) + hours * 3_600_000);
  const orders = [...new Map(all.flatMap((id) => before.rules.get(id)!.rows).map((row) => [row.fips, row])).values()];
  const inputs = (from: typeof after, hours: number, failing: boolean) => {
    const checked = clock(hours).toISOString();
    const rules = all.map((id) => {
      const source = from.SOURCES.find((s: { id: string }) => s.id === id);
      const rule = from.rules.get(id)!;
      const saved = rule[kind === "held" ? "held" : "rows"];
      const rows = failing && evidence.includes(id) ? [] : recurring ? saved : saved.map((row) => ({ ...row, standing: undefined }));
      return { source: recurring ? source : { ...source, recurring: false, id }, rows, checked,
        ...(failing && evidence.includes(id) ? { error: "reviewed local burning rule changed", ruleChanged: true, failedSince: checked, lastGood: clock(1).toISOString() } : {}) };
    });
    const county = { source: { id: "county-orders", state: "", mode: "positive-only", scope: "county" }, checked,
      rows: orders.filter((_, i) => i % 2).map(({ fips, state, county }, i) => ({ fips, state, county, status: i % 4 ? "restricted" : "ban", label: "County order",
        since: "2026-12-20", expires: null, sourceUpdated: null, sourceName: "County", sourceUrl: "https://example.test/", officialUrl: "https://example.test/" })) };
    return recurring ? [...rules, county] : rules;
  };
  let last = before.mergeSources(null, inputs(before, 0, false), clock(0));
  last = before.mergeSources(last.snapshot, inputs(before, 1, false), clock(1));
  const idle = last.transitions.length;
  const next = after.mergeSources(last.snapshot, inputs(after, 2, kind === "withheld"), clock(2));
  return { idle, sent: next.transitions.length, touched: Object.values(next.snapshot.changed).filter((at) => at === clock(2).toISOString()).length };
}
console.log("\nAlerts caused by publishing this checkout over the other one:");
for (const [kind, name] of [["rows", "publisher answers"], ["held", "saved copy served"], ["withheld", "every rule listed above withheld"]] as const) {
  const real = alerts(kind, true);
  console.log(`  ${name}: ${real.sent} alerts, ${real.touched} county change dates moved`);
  if (real.sent || real.idle) failures.push("alerts");
}
const control = alerts("rows", false);
console.log(`  control, same wording with the recurring mark removed: ${control.sent} alerts (${control.idle} before the change)`);

if (jsonAt > 0) writeFileSync(process.argv[jsonAt + 1]!, JSON.stringify(Object.fromEntries(all.map((id) => [id, { before: before.rules.get(id), after: after.rules.get(id) }]))));
console.log(failures.length ? `\nFAILED: ${failures.join(", ")}` : "\nAll checks passed.");
process.exit(failures.length ? 1 : 0);
