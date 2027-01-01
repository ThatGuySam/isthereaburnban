// @ts-nocheck -- Bun tests run outside the Worker tsconfig.
import { expect, test } from "bun:test";
import { alertNotices } from "../snapshot";
import { localClock, US_ZONES } from "./lib/dates";
import { mergeSources } from "./merge";
import { miLocalNotices, parseLaketownNotices } from "./mi/local-notices";
import { miPermits, parseMichiganPermits } from "./mi/permits";
import { mtPermitPortals } from "./mt/permit-portal";
import { ndDesRestrictions, parseNdRestrictions } from "./nd/restrictions";
import { nvTmfpdPileBurning, parseTmfpdPileBurning } from "./nv/tmfpd";
import { orLrapaOutdoor, parseLrapaOutdoor } from "./or/lrapa";
import { parseWisconsinPermits, wiPermits } from "./wi/permits";

const HOUR = 3_600_000;
const fixture = (path) => Bun.file(new URL(`./${path}`, import.meta.url)).text();
const titles = ({ transitions, snapshot }) => alertNotices(transitions, snapshot).map(({ title }) => title);

/** Merge every hour, as production does. Between reads, and after a failed one, the last good rows stay in place. */
async function replay({ source, read, due, start, hours, fail = () => false }) {
  let prev = null, input;
  const events = [];
  for (let hour = 0; hour <= hours; hour++) {
    const now = new Date(Date.parse(start) + hour * HOUR);
    const checked = now.toISOString();
    if (!input || due(now)) {
      input = fail(now) ? { ...input, checked, error: "outage" }
        : { source, rows: await read(now), checked, lastGood: checked };
    }
    const result = mergeSources(prev, [input], now);
    events.push(...titles(result).map((title) => ({ hour, title })));
    prev = result.snapshot;
  }
  return { events, snapshot: prev };
}
const localHour = (zone, hours) => (now) => hours.includes(Math.floor(localClock(now, zone).minute / 60));

test("North Dakota's hourly state feed sends nothing while its limits stay the same", async () => {
  const declarations = JSON.parse(await fixture("nd/fixtures/restrictions-2026-11-24.json"));
  const ratings = JSON.parse(await fixture("nd/fixtures/fire-danger-2026-11-24.json"));
  const read = (now) => {
    const stamped = structuredClone(declarations);
    const shift = now - Date.parse("2026-11-24T10:06:16Z");
    for (const { attributes } of stamped.features) if (attributes.Script_Update_Date) attributes.Script_Update_Date += shift;
    const daily = structuredClone(ratings);
    for (const { attributes } of daily.features) attributes.DatePublished += shift;
    return parseNdRestrictions(stamped, daily, now);
  };
  const { events, snapshot } = await replay({ source: ndDesRestrictions, read, due: () => true, start: "2026-11-24T10:06:16Z", hours: 96 });
  expect(Object.keys(snapshot.verifiedOrders).length).toBeGreaterThan(20);
  expect(events).toEqual([]);
});

test("Michigan's hourly permit map sends nothing while its limits stay the same", async () => {
  const map = JSON.parse(await fixture("mi/fixtures/permits-2026-11-24.json"));
  const pulled = map.features[0].attributes.PullStamp;
  const read = (now) => {
    const copy = structuredClone(map);
    for (const { attributes } of copy.features) attributes.PullStamp = pulled + (now - Date.parse("2026-11-24T05:06:00Z"));
    return parseMichiganPermits(copy, now);
  };
  const { events, snapshot } = await replay({ source: miPermits, read, due: () => true, start: "2026-11-24T05:06:00Z", hours: 96 });
  expect(Object.keys(snapshot.verifiedOrders).length).toBeGreaterThan(5);
  expect(events).toEqual([]);
});

test("a Montana county portal read once a day sends nothing, even after a missed day", async () => {
  const { source, parse } = mtPermitPortals.find((entry) => entry.source.id === "mt-permit-ravalli");
  const page = await fixture("mt/fixtures/permit-ravalli-2026-12-14.html");
  const replayed = { source, read: (now) => parse(page, now), due: localHour(US_ZONES.Mountain, [7]), start: "2026-12-14T14:08:00Z", hours: 120 };
  const steady = await replay(replayed);
  expect(steady.snapshot.verifiedOrders["30081"]).toHaveLength(1);
  expect(steady.events).toEqual([]);
  const missed = await replay({ ...replayed, fail: (now) => now.toISOString().startsWith("2026-12-16") });
  expect(missed.events).toEqual([]);
});

const pileBurning = await fixture("nv/fixtures/tmfpd-pile-burning-2026-12-28.html");
const pileDay = (now) => {
  const [year, month, day] = localClock(now, US_ZONES.Pacific).date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
};
const pile = {
  source: nvTmfpdPileBurning, due: localHour(US_ZONES.Pacific, [2, 6, 9, 12, 15, 18]), start: "2026-12-28T10:07:00Z",
  read: (now) => parseTmfpdPileBurning(pileBurning.replaceAll("December 28, 2026", pileDay(now)), now),
};

test("Truckee Meadows' daily closure is one order, with no all-clear at midnight", async () => {
  const { events, snapshot } = await replay({ ...pile, hours: 120 });
  expect(events).toEqual([]);
  expect(snapshot.verifiedOrders["32031"]).toHaveLength(1);
  const missedDay = await replay({ ...pile, hours: 120, fail: (now) => pileDay(now) === "December 30, 2026" });
  expect(missedDay.events).toEqual([]);
});

test("Lane County's seven daily areas send nothing until one changes", async () => {
  const page = await fixture("or/fixtures/lrapa-outdoor-2026-11-24.html");
  const dated = (now) => {
    const { date } = localClock(now, US_ZONES.Pacific);
    const before = localClock(new Date(now - 24 * HOUR), US_ZONES.Pacific).date;
    const [year, month, day] = date.split("-");
    return page.replaceAll("11/24/2026", `${month}/${day}/${year}`).replaceAll("2026-11-24T", `${date}T`).replaceAll("2026-11-23T", `${before}T`);
  };
  const lane = { source: orLrapaOutdoor, due: localHour(US_ZONES.Pacific, [0, 8, 18]), start: "2026-11-24T08:07:00Z", hours: 96 };
  const steady = await replay({ ...lane, read: (now) => parseLrapaOutdoor(dated(now), now) });
  expect(steady.snapshot.verifiedOrders["41039"]).toHaveLength(7);
  expect(steady.events).toEqual([]);
  const stricter = await replay({ ...lane, read: async (now) => (await parseLrapaOutdoor(dated(now), now)).map((row) =>
    row.scopeNote.startsWith("Coastal") && now >= new Date("2026-11-26T08:00:00Z") ? { ...row, status: "ban", label: "Yard debris burning prohibited" } : row) });
  expect(stricter.events).toEqual([{ hour: 48, title: "Burn ban in Coastal Lane County, residential woody yard debris" }]);
});

// Small daily source for the cases where an alert must still go out.
const daily = { id: "daily", state: "OR", scope: "part", mode: "positive-only" };
const day = (n) => new Date(Date.UTC(2026, 11, n, 8)).toISOString();
const closed = (n, more = {}) => ({
  fips: "41039", county: "Lane County", state: "OR", status: "restricted", scope: "part", scopeNote: "North district", label: "No burning today",
  since: null, expires: `2026-12-${String(n).padStart(2, "0")}`, validFrom: day(n), validUntil: day(n + 1), sourceUpdated: null,
  sourceName: "District", sourceUrl: "https://example.gov", officialUrl: "https://example.gov", ...more,
});
function run(steps, source = daily) {
  let prev = null;
  return steps.map(([time, rows, more]) => {
    const now = new Date(time);
    const result = mergeSources(prev, [{ source, rows, checked: now.toISOString(), lastGood: now.toISOString(), ...more }], now);
    prev = result.snapshot;
    return titles(result);
  });
}
const at = (n, hour = 9) => new Date(Date.UTC(2026, 11, n, hour, 7));
const outage = (n) => ({ error: "outage", lastGood: at(n).toISOString() });
const RESTRICTED = "Burning restricted: Lane County, OR";

test("a new ban, a stricter status, a stricter limit and another area each alert", () => {
  expect(run([[at(1), []], [at(2), [closed(2)]]])).toEqual([[], [RESTRICTED]]);
  expect(run([[at(1), [closed(1)]], [at(2), [closed(2, { status: "ban" })]]])).toEqual([[], ["Burn ban in North district"]]);
  expect(run([[at(1), [closed(1)]], [at(1, 10), [closed(1, { status: "ban" })]]])).toEqual([[], ["Burn ban in North district"]]);
  expect(run([[at(1), [closed(1, { label: "Yellow advisory" })]], [at(2), [closed(2, { label: "Red advisory" })]]])).toEqual([[], [RESTRICTED]]);
  expect(run([[at(1), [closed(1)]], [at(2), [closed(2, { scopeNote: "North and south districts" })]]])).toEqual([[], [RESTRICTED]]);
  expect(run([[at(1), [closed(1)]], [at(2), [closed(2, { scope: "county", status: "ban" })]]])).toEqual([[], ["Burn ban: Lane County, OR"]]);
  // Different burn hours are the same limit.
  expect(run([[at(1), [closed(1, { label: "Limited to 10 AM–3 PM" })]], [at(2), [closed(2, { label: "Limited to 9 a.m.–2:30 p.m." })]]])).toEqual([[], []]);
});

test("a daily closure that returns after an open day alerts, and one read past the outage limit does too", () => {
  expect(run([[at(1), [closed(1)]], [at(2), []], [at(3), [closed(3)]]])).toEqual([[], [], [RESTRICTED]]);
  // Withdrawn during its own day, then closed again the next day.
  expect(run([[at(1), [closed(1)]], [at(1, 20), []], [at(2), [closed(2)]]])).toEqual([[], [], [RESTRICTED]]);
  // The publisher has not posted today's decision yet.
  expect(run([[at(1), [closed(1)]], [at(2), []], [at(2, 17), [closed(2)]]])).toEqual([[], [], []]);
  const failing = (n) => [at(n), [closed(1)], outage(1)];
  expect(run([[at(1), [closed(1)]], failing(2), failing(3), [at(4), [closed(4)]]])).toEqual([[], [], [], []]);
  expect(run([[at(1), [closed(1)]], failing(2), failing(3), failing(4), [at(5), [closed(5)]]])).toEqual([[], [], [], [], [RESTRICTED]]);
  // An outage does not hide a change.
  expect(run([[at(1), [closed(1)]], failing(2), [at(3), [closed(3, { status: "ban" })]]])).toEqual([[], [], ["Burn ban in North district"]]);
});

const rollingRow = (time, more = {}) => ({ ...closed(1), expires: null, validFrom: undefined, checked: time.toISOString(),
  validUntil: new Date(time.getTime() + 3 * HOUR).toISOString(), ...more });

test("a listing without dates alerts when it returns, not when our freshness limit moves", () => {
  const listed = (hour, more) => [at(1, hour), [rollingRow(at(1, hour), more)]];
  expect(run([listed(9), listed(10), listed(11)])).toEqual([[], [], []]);
  expect(run([listed(9), [at(1, 10), []], listed(11)])).toEqual([[], [], [RESTRICTED]]);
  expect(run([listed(9), [at(1, 14), [rollingRow(at(1, 9))], { error: "outage", lastGood: at(1, 9).toISOString() }], listed(15)])).toEqual([[], [], []]);
});

test("only the publisher's end date makes an extension", () => {
  const listed = (hour, expires) => [at(1, hour), [rollingRow(at(1, hour), { expires })]];
  const extended = run([listed(9, "2026-12-10"), listed(10, "2026-12-10"), listed(11, "2026-12-15"), listed(12, "2026-12-15")]);
  expect(extended).toEqual([[], [], ["Burning restrictions extended: North district"], []]);
  const long = (expires) => closed(1, { since: "2026-12-01", expires, validUntil: undefined });
  expect(run([[at(1), [long("2026-12-05")]], [at(2), [long("2026-12-05")]], [at(3), [long("2026-12-09")]]]))
    .toEqual([[], [], ["Burning restrictions extended: North district"]]);
  // A dated order that replaces an ended one is new.
  expect(run([[at(1), [long("2026-12-05")]], [at(5), [closed(5, { since: "2026-12-05", expires: "2026-12-12", validUntil: undefined })]]]))
    .toEqual([[], [RESTRICTED]]);
});

test("a full source lifts a daily closure only on a clear decision", () => {
  const full = { ...daily, mode: "full" };
  const clear = (n) => closed(n, { status: "none", label: "Burning allowed" });
  const steps = [[at(1), [closed(1)]], [at(2, 8), [closed(1)]], [at(2), [closed(2)]], [at(3), [clear(3)]], [at(4), [closed(4)]]];
  expect(run(steps, full)).toEqual([[], [], [], ["Burning restrictions lifted: North district"], [RESTRICTED]]);
  expect(run([[at(1), [closed(1)]], [at(2), [clear(2), closed(2)]]], full)).toEqual([[], []]);
});

test("records saved by the previous version cause no burst, and keep a real extension", () => {
  const saved = (row, order) => {
    const { snapshot } = mergeSources(null, [{ source: daily, rows: [row], checked: at(1).toISOString() }], at(1));
    return { ...snapshot, verifiedOrders: { "41039": [{ source: "daily", scope: "part:north district", status: "restricted", ...order }] } };
  };
  const next = (prev, now, row) => titles(mergeSources(prev, [{ source: daily, rows: [row], checked: now.toISOString() }], now));
  expect(next(saved(closed(1), { start: day(1), end: day(2) }), at(2), closed(2))).toEqual([]);
  const early = rollingRow(at(1), { expires: "2026-12-10" });
  const old = saved(early, { end: early.validUntil });
  expect(next(old, at(1, 10), rollingRow(at(1, 10), { expires: "2026-12-10" }))).toEqual([]);
  expect(next(old, at(1, 10), rollingRow(at(1, 10), { expires: "2026-12-15" }))).toEqual(["Burning restrictions extended: North district"]);
});

test("the issuer's own record still alerts when the aggregate feed lists the same order", () => {
  const issuer = { ...daily, id: "issuer" };
  const step = (prev, now, rows, issued) => mergeSources(prev, [
    { source: daily, rows, checked: now.toISOString() }, { source: issuer, rows: issued, checked: now.toISOString() }], now);
  const base = step(null, at(1), [], []).snapshot;
  const signed = closed(2, { sourceName: "Signed orders", issuerFor: "daily", documentId: "order-1", status: "ban" });
  const issued = step(base, at(2), [closed(2, { status: "ban" })], [signed]);
  expect(alertNotices(issued.transitions, issued.snapshot).map(({ body }) => body)).toEqual([expect.stringContaining("Source: Signed orders")]);
  expect(titles(step(issued.snapshot, at(2, 10), [closed(2, { status: "ban" })], [signed]))).toEqual([]);
});

const dated = (more) => ({ ...closed(1), since: "2026-12-01", expires: null, validFrom: undefined, validUntil: undefined, ...more });
const undated = (time, more) => rollingRow(time, { since: null, ...more });
const BAN = "Burn ban in North district";

test("a dated order that a good check left out alerts when it returns", () => {
  for (const [status, title] of [["restricted", RESTRICTED], ["ban", BAN]]) {
    // Back as a listing with no start date, long after the order ended.
    expect(run([[at(1), [dated({ expires: "2026-12-05", status })]], [at(6), []], [at(15), []], [at(20), [undated(at(20), { status })]]]))
      .toEqual([[], [], [], [title]]);
    // The same row, with the same official start.
    const listed = (n) => [at(n), [dated({ validUntil: at(n + 2).toISOString(), status })]];
    expect(run([listed(1), [at(3), []], [at(6), []], listed(11), listed(12)])).toEqual([[], [], [], [title], []]);
    // One missed listing, then no start date.
    expect(run([listed(1), [at(3), []], [at(4), [undated(at(4), { status })]], [at(4, 10), [undated(at(4, 10), { status })]]]))
      .toEqual([[], [], [title], []]);
  }
  const county = (n) => [at(n), [dated({ validUntil: at(n + 2).toISOString(), status: "ban", scope: "county" })]];
  expect(run([county(1), [at(3), []], [at(6), []], county(11)])).toEqual([[], [], [], ["Burn ban: Lane County, OR"]]);
});

test("a dated order stays quiet through an outage, past its end date, and while its replacement waits to start", () => {
  const order = dated({ expires: "2026-12-05" });
  expect(run([[at(1), [order]], [at(4), [order], outage(1)], [at(9), [order], outage(1)], [at(10), [order]], [at(11), [order]]]))
    .toEqual([[], [], [], [], []]);
  // Listed before it starts: one alert when it takes effect.
  const upcoming = dated({ since: "2026-12-05", validFrom: day(5), validUntil: day(12) });
  expect(run([[at(1), []], [at(3), [upcoming]], [at(4), [upcoming]], [at(5), [upcoming]], [at(6), [upcoming]]]))
    .toEqual([[], [], [], [RESTRICTED], []]);
  // A later order must not hide that the current one was left out.
  expect(run([[at(1), [dated()]], [at(2), [upcoming]], [at(3), [dated(), upcoming]]])).toEqual([[], [], [RESTRICTED]]);
});

test("a changed limit alerts for dated orders too, but new dates or hours in a label do not", () => {
  const labelled = (n, label, more) => [at(n), [dated({ label, ...more })]];
  expect(run([labelled(1, "Yellow advisory"), labelled(2, "Red advisory"), labelled(3, "Red advisory")])).toEqual([[], [RESTRICTED], []]);
  expect(run([[at(1), [closed(1, { label: "Marginal burn day for 2026-12-01" })]], [at(2), [closed(2, { label: "Marginal burn day for 2026-12-02" })]]]))
    .toEqual([[], []]);
  expect(run([labelled(1, "Permit hold posted Dec. 1, 2026"), labelled(2, "Permit hold posted December 2")])).toEqual([[], []]);
});

test("only the record that listed an order can leave it out", () => {
  const issuer = { ...daily, id: "issuer" };
  const signed = dated({ issuerFor: "daily", documentId: "order-1" });
  const steps = (list) => {
    let prev = null;
    return list.map(([n, rows, issued, failing = {}]) => {
      const checked = at(n).toISOString();
      const result = mergeSources(prev, [
        { source: daily, rows, checked, lastGood: checked, ...failing.aggregate },
        { source: issuer, rows: issued, checked, lastGood: checked, ...failing.issuer }], at(n));
      prev = result.snapshot;
      return titles(result);
    });
  };
  // The aggregate feed never listed the issuer's order.
  expect(steps([[1, [], [signed]], [2, [], [signed]], [3, [], [signed]]])).toEqual([[], [], []]);
  // The issuer never listed the aggregate feed's order.
  expect(steps([[1, [dated()], []], [2, [dated()], []], [3, [dated()], [], { aggregate: outage(2) }], [4, [dated()], []]])).toEqual([[], [], [], []]);
  // The order moves between the two records without a gap.
  expect(steps([[1, [dated()], []], [2, [], [signed]], [3, [dated()], []]])).toEqual([[], [], []]);
  // The issuer drops its own order while the aggregate feed is failing.
  expect(steps([[1, [], [signed]], [2, [], [], { aggregate: outage(1) }], [4, [], [signed]]])).toEqual([[], [], [RESTRICTED]]);
});

test("a real limit that turns unreadable and comes back sends no second alert", async () => {
  const hours = 12;
  const garbled = (hour) => [3, 4, 7].includes(hour);
  const replayed = async ({ source, start, read, fips }) => {
    const hour = (now) => Math.round((now - Date.parse(start)) / HOUR);
    const { events, snapshot } = await replay({ source, due: () => true, start, hours, read: (now) => read(now, hour(now)) });
    expect([source.id, events.map((event) => event.hour), snapshot.counties[fips].status]).toEqual([source.id, [1], "restricted"]);
  };

  const map = JSON.parse(await fixture("mi/fixtures/permits-2026-11-24.json"));
  const pulled = map.features[0].attributes.PullStamp;
  const start = "2026-11-24T05:06:00Z";
  await replayed({ source: miPermits, start, fips: "26083", read: (now, hour) => {
    const copy = structuredClone(map);
    for (const { attributes } of copy.features) {
      attributes.PullStamp = pulled + (now - Date.parse(start));
      // Open, then closed, with an unknown color in between.
      if (attributes.FIPS2 === "083") attributes.STATUS = hour === 0 ? 1 : garbled(hour) ? 9 : 0;
    }
    return parseMichiganPermits(copy, now);
  } });

  const feed = JSON.parse(await fixture("wi/fixtures/permits-2026-11-24.json"));
  await replayed({ source: wiPermits, start: "2026-11-24T15:30:00Z", fips: "55083", read: (now, hour) => {
    const copy = structuredClone(feed).filter(({ COUNTY_NAME }) => COUNTY_NAME === "Oconto");
    const north = "For northern Oconto County, including the Townships of Brazeau, Bagley, Breed or any Townships to the north, ";
    copy[0].LAST_UPDATE_DATE = `/Date(${Date.parse("2026-11-24T14:00:00Z")})/`;
    copy[0].PERMIT_RESTRICTIONS = hour === 0 ? "" : garbled(hour) ? "Fire crews ask residents to hold off." : `${north}burning is not allowed today.`;
    return parseWisconsinPermits(JSON.stringify(copy), now);
  } });

  const laketown = miLocalNotices.find(({ id }) => id === "mi-laketown-fire-notices");
  const post = (id, title, date, body) => ({ id, date_gmt: date, link: `https://laketowntwp.org/${id}/`, title: { rendered: title }, content: { rendered: `<p>${body}</p>` } });
  const scope = "Laketown Township and the area of Fillmore Township covered by the Graafschap Fire Department";
  const title = "Burn ban remains in effect, few chances of rain";
  const first = post(1, title, "2026-11-24T15:30:00", `A burn ban remains in effect for ${scope}.`);
  const second = post(2, title, "2026-12-03T15:30:00", `A burn ban remains in effect for ${scope}.`);
  // Unconfirmed from day 7, and confirmed again by the township's post on day 9.
  const { events, snapshot } = await replay({ source: laketown, due: () => true, start: "2026-11-24T15:00:00Z", hours: 24 * 10,
    read: (now) => parseLaketownNotices([second, first].filter(({ date_gmt }) => `${date_gmt}.000Z` <= now.toISOString()), now) });
  expect([events.map((event) => event.hour), snapshot.counties["26005"].status]).toEqual([[1], "restricted"]);

  // A lift in between makes the next ban news.
  const lift = post(3, "Burn ban lifted", "2026-12-02T15:30:00", "The burn ban has been lifted.");
  const renewed = await replay({ source: laketown, due: () => true, start: "2026-11-24T15:00:00Z", hours: 24 * 10,
    read: (now) => parseLaketownNotices([second, lift, first].filter(({ date_gmt }) => `${date_gmt}.000Z` <= now.toISOString()), now) });
  expect(renewed.events.map((event) => event.hour)).toEqual([1, 217]);
});

test("a ban posted long after an unconfirmed one is new", async () => {
  const laketown = miLocalNotices.find(({ id }) => id === "mi-laketown-fire-notices");
  const scope = "Laketown Township and the area of Fillmore Township covered by the Graafschap Fire Department";
  const post = (id, date) => ({ id, date_gmt: date, link: `https://laketowntwp.org/${id}/`, title: { rendered: "Burn ban remains in effect, few chances of rain" },
    content: { rendered: `<p>A burn ban remains in effect for ${scope}.</p>` } });
  const posts = [post(2, "2026-12-29T15:30:00"), post(1, "2026-11-24T15:30:00")];
  const { events } = await replay({ source: laketown, due: () => true, start: "2026-11-24T15:00:00Z", hours: 24 * 36,
    read: (now) => parseLaketownNotices(posts.filter(({ date_gmt }) => `${date_gmt}.000Z` <= now.toISOString()), now) });
  expect(events.map((event) => event.hour)).toEqual([1, 841]);
  // A lift after the doubt ends the old order at once, so a ban hours later is new.
  const lift = { ...post(3, "2026-12-01T18:30:00"), title: { rendered: "Burn ban lifted" }, content: { rendered: "<p>The burn ban has been lifted.</p>" } };
  const again = [post(4, "2026-12-02T01:30:00"), lift, posts[1]];
  const after = await replay({ source: laketown, due: () => true, start: "2026-11-24T15:00:00Z", hours: 24 * 10,
    read: (now) => parseLaketownNotices(again.filter(({ date_gmt }) => `${date_gmt}.000Z` <= now.toISOString()), now) });
  expect(after.events.map((event) => event.hour)).toEqual([1, 179]);
});
