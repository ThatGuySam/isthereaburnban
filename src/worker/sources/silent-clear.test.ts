// @ts-nocheck -- bun test types aren't installed.
// Replays the recorded page of every parser, later and reworded. A ban that was there has to stay, end on a date the publisher
// gave, show as withheld, or fail the read. If it just disappears, a county's "no burn ban" answers for the place.
import { afterAll, expect, test } from "bun:test";
import { rewordFixtures, shiftClocks } from "../../../scripts/fixture-clock";
import { SOURCES } from "./registry";

const DAY = 86_400_000;
const BENCH = "../../../scripts/bench-sources.ts";
const registry = new Map(SOURCES.map((source) => [source.id, source]));
const active = ({ status }) => status === "ban" || status === "restricted";
const place = ({ fips, scopeNote }) => `${fips}|${scopeNote ?? ""}`;
const isRows = (rows) => Array.isArray(rows) && rows.length > 0 && rows.every((row) => row?.fips && row.status && row.sourceId);
/** A parser that throws marks its source as failing, which the site already treats as doubt. */
const replay = async (run) => { try { return await run(); } catch { return null; } };

/** Bans that may disappear as these days pass, and why. Add to this list only after reading the publisher's page. */
const AGES_OUT = {
  "mn-olmsted-sheriff-orders": "the recorded pages include the sheriff's lift",
  "va-nps-shenandoah-fire-restrictions": "the park gives each alert an end time",
  "mt-gallatin-open-burning": "the county's permit season, and with it this table, ends November 30",
  "nc-forest-service-orders": "the newsroom is read 60 days back; the state lifts these orders by press release within weeks",
  "il-crawford-county-orders": "the station's archive is read 120 days back; its notice is withheld for that long",
};
/** Rewordings that may go unnoticed, and why. */
const MISSED_WORDING = {
  "ut-ffsl-fire-orders": "the restriction type is a coded field of the order register, not a sentence",
  "wi-dnr-burn-permits": "the county stays withheld, under the DNR area in general rather than its snow-free part",
  "nd-des-restrictions": "thresholds are coded fields of the state layer",
};
const REWORDINGS = [
  [/\b(?:is |are )?(?:currently |now )?in effect\b/gi, "continues"],
  [/\bunder a\b/gi, "subject to a"],
  [/\bburn(?:ing)? ban\b/gi, "fire ban"],
  [/\b(?:issued|declared|enacted|implemented|imposed)\b/gi, "extended"],
  [/\bprohibit(ed|s|ing)?\b/gi, "disallow$1"],
  [/\bno[ -]burn\b/gi, "nonburn"],
  [/\bstage ([1I2]+)\b/gi, "Level $1"],
  [/\bsuspend(?:ed|s)?\b/gi, "paused"],
  [/\bclosed\b/gi, "shut"],
  [/\brestrict(ion|ions|ed)\b/gi, "limit$1"],
];

const { jobs } = await import(BENCH);
const recorded = [];
for (const [name, run] of jobs) {
  const rows = await replay(run);
  if (isRows(rows) && rows.some(active)) recorded.push({ name, run, source: registry.get(rows[0].sourceId), rows: rows.filter(active) });
}
const names = new Map(recorded.map((entry) => [entry.name, entry]));
afterAll(() => { shiftClocks(0); rewordFixtures(undefined); });

/** Active rows of the recorded page that the new reading neither keeps nor withholds. */
function vanished(rows, next) {
  if (!Array.isArray(next)) return [];
  const kept = new Set(next.filter((row) => active(row) || row.withheld).map(place));
  return rows.filter((row) => !kept.has(place(row)));
}

test("the replay covers the registry's parsers", () => {
  expect(recorded.length).toBeGreaterThan(500);
});

test.each([3, 15, 46, 91, 181])("no undated ban disappears %d days later", async (days) => {
  shiftClocks(days * DAY);
  const silent = {};
  for (const { run, source, rows } of recorded) {
    if (!source || source.recurring || AGES_OUT[source.id]) continue;
    // A day or an end the publisher named is a real end.
    const undated = vanished(rows, await replay(run)).filter((row) => !row.expires);
    if (undated.length) silent[source.id] = undated.map(({ label, scopeNote }) => `${label} (${scopeNote ?? "county"})`);
  }
  shiftClocks(0);
  expect(silent).toEqual({});
});

test.each(REWORDINGS.map(([from, to], index) => [to, from, index]))("no ban reworded to \"%s\" reads as nothing posted", async (to, from, index) => {
  rewordFixtures((text) => text.replace(from, to));
  const { jobs: changed } = await import(`${BENCH}?reworded=${index}`);
  rewordFixtures(undefined);
  const silent = {};
  for (const [name, run] of changed) {
    const entry = names.get(name);
    if (!entry?.source || MISSED_WORDING[entry.source.id]) continue;
    const lost = vanished(entry.rows, await replay(run));
    if (lost.length) silent[entry.source.id] = lost.map(({ label, scopeNote }) => `${label} (${scopeNote ?? "county"})`);
  }
  expect(silent).toEqual({});
}, 20_000);
