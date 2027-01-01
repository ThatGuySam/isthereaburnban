// @ts-nocheck -- bun test types aren't installed.
// A notice that stops being readable, and is readable again later, is not news. Runs the real queue, database and alert steps.
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { statusFor } from "../lookup";
import { INDEX_KEY } from "../snapshot-v2";
import { withheld, untilDoubtful } from "./lib/withheld";
import { consumeSourceMessage } from "./queue";
import { row, sandbox, source } from "./pipeline-test-fixtures";

const HOUR = 3_600_000;
const START = Date.parse("2026-11-23T17:00Z");
const FIPS = "41017";
const COUNTY = { fips: FIPS, county: "Deschutes County" };
afterEach(() => setSystemTime());

function pipeline(scope) {
  const box = sandbox();
  const place = { ...COUNTY, scope, ...(scope === "part" && { scopeNote: "Bend fire district" }) };
  let read = () => [];
  let agency = "none";
  const sources = [
    source("or-notices", async ({ now }) => ({ rows: read(now, place) }),
      { scope, mode: "positive-only", coverage: "restrictions", expectedFips: undefined, reportingFips: [FIPS] }),
    source("or-county-agency", async ({ now }) => ({ rows: [row(agency, now.toISOString(), { ...COUNTY, label: "County agency" })] }), { expectedFips: [FIPS] }),
  ];
  const run = (message, clock) => consumeSourceMessage(box.env, message, { sources, now: new Date(clock), sendNotices: box.sendNotices });
  return {
    notices: () => box.alerts.flatMap(({ notices }) => notices),
    /** The word the county page shows. */
    status: () => statusFor(box.snapshot(), FIPS, Date.now()).status,
    async hour(hours, next = read, { poll = true } = {}) {
      read = next;
      const slot = START + hours * HOUR;
      setSystemTime(new Date(slot));
      if (poll) for (const { id } of sources) await run({ kind: "source", id, slot, retry: 1 }, slot);
      await run({ kind: "merge", slot, due: poll ? sources.map(({ id }) => id) : [] }, slot + 120_000);
      while (box.continuations.length) await run(box.continuations.shift(), slot + 120_000);
    },
    /** As if an older version of the merge had published the current state. */
    forgetSignatures() {
      const index = box.catalog();
      for (const state of Object.values(index.states)) state.signature = "published by an older merge";
      return box.env.KV.put(INDEX_KEY, JSON.stringify(index));
    },
  };
}

const ban = (since) => (now, place) => [row("ban", now.toISOString(), { ...place, label: "Burn ban", since })];
const unread = (now, place) => [withheld(row("ban", now.toISOString(), { ...place, label: "Burn ban" }), now)];
const nothing = () => [];

for (const scope of ["county", "part"]) {
  test(`a ${scope} ban that turns unreadable and comes back sends no alert, and a new ban still does`, async () => {
    const box = pipeline(scope);
    await box.hour(0, nothing);
    await box.hour(1, ban("2026-11-20"));
    const first = box.notices().length;
    expect(first).toBe(1);
    await box.hour(2, unread);
    expect(box.status()).not.toBe("none");
    for (const [hours, next] of [[3, unread], [4, ban("2026-11-20")], [5, unread], [6, ban("2026-11-20")]]) await box.hour(hours, next);
    expect(box.notices()).toHaveLength(first);

    await box.hour(7, nothing);
    await box.hour(30, nothing);
    await box.hour(60, ban("2026-11-25"));
    expect(box.notices()).toHaveLength(first + 1);
  });

  test(`a quiet ${scope} notice that can't be confirmed sends no alert when it appears, ages or goes`, async () => {
    const box = pipeline(scope);
    await box.hour(0, nothing);
    expect(box.status()).toBe("none");
    for (const [hours, next] of [[1, unread], [2, unread], [3, nothing], [4, unread]]) await box.hour(hours, next);
    expect(box.notices()).toEqual([]);
  });

  test(`a ${scope} ban that ages past its limit sends nothing more`, async () => {
    const box = pipeline(scope);
    const posted = new Date(START).toISOString();
    const aging = (now, place) => untilDoubtful(row("ban", now.toISOString(), { ...place, label: "Burn ban" }), posted, now, 24 * HOUR);
    await box.hour(0, nothing);
    await box.hour(1, aging);
    const sent = box.notices().length;
    expect(sent).toBe(1);
    for (const hours of [20, 25, 30, 24 * 40]) await box.hour(hours);
    expect(box.status()).toBe("unknown");
    expect(box.notices()).toHaveLength(sent);
  });

  test(`publishing everything again after the merge changes sends nothing for a ${scope} ban or a withheld notice`, async () => {
    for (const next of [ban("2026-11-20"), unread]) {
      const box = pipeline(scope);
      await box.hour(0, nothing);
      await box.hour(1, next);
      const sent = box.notices().length;
      const status = box.status();
      await box.forgetSignatures();
      await box.hour(2, next, { poll: false });
      expect(box.status()).toBe(status);
      expect(box.notices()).toHaveLength(sent);
    }
  });
}

test("a notice that can't be read for one district leaves another district's alerts alone", async () => {
  const box = pipeline("part");
  const other = (now) => [withheld(row("ban", now.toISOString(), { ...COUNTY, scope: "part", scopeNote: "Sisters fire district" }), now)];
  const listed = (now, place) => [...ban(undefined)(now, place), ...other(now)];
  await box.hour(0, other);
  await box.hour(1, listed);
  expect(box.notices()).toHaveLength(1);
  await box.hour(24, other);
  await box.hour(24 * 40, listed);
  expect(box.notices()).toHaveLength(2);
});

test.each(["county", "part"])("a %s ban whose source stops answering never falls to the county agency's all-clear while it is still reported", async (scope) => {
  const box = pipeline(scope);
  await box.hour(0, nothing);
  await box.hour(1, ban("2026-11-20"));
  const sent = box.notices().length;
  const fail = () => { throw new Error("HTTP 503"); };
  for (const hours of [2, 12, 30, 47, 50, 73, 120, 240, 330]) {
    await box.hour(hours, fail);
    expect([hours, box.status()]).not.toEqual([hours, "none"]);
  }
  expect(box.notices()).toHaveLength(sent);
});
