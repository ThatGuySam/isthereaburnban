// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { latestWpNotice } from "../lib/wordpress";
import { parseLaketownNotices, parseSolonNotices } from "./local-notices";
import { running } from "../lib/running";

const read = (name) => readFileSync(new URL(`./fixtures/${name}-wp-notices-2026-11-25.json`, import.meta.url), "utf8");
const solon = read("solon");
const laketown = read("laketown");
const captured = new Date("2026-11-25T06:44:00Z");
const asOf = (fixture, now) => JSON.parse(fixture).filter(({ date_gmt }) => Date.parse(`${date_gmt}Z`) <= now.getTime());

test("Solon's restored permits supersede its dated issue and continuation", () => {
  const issue = new Date("2026-07-13T20:00:00Z");
  const continuation = new Date("2026-07-18T12:00:00Z");
  const lift = new Date("2026-07-27T14:00:00Z");
  expect(running(parseSolonNotices(asOf(solon, issue), issue), issue)).toMatchObject([{
    fips: "26081", status: "restricted", scope: "part", scopeNote: "Solon Township",
    officialUrl: "https://solonfire.org/burn-ban-in-effect-9/",
  }]);
  expect(running(parseSolonNotices(asOf(solon, continuation), continuation), continuation)).toMatchObject([{
    status: "restricted", officialUrl: "https://solonfire.org/burn-ban-continues/",
  }]);
  expect(parseSolonNotices(asOf(solon, lift), lift)).toEqual([]);
  expect(parseSolonNotices(JSON.parse(solon), captured)).toEqual([]);
  const stale = new Date("2026-07-25T12:00:00Z");
  // The department lifted this ban two days later, so it was still on.
  expect(parseSolonNotices(asOf(solon, stale), stale)).toMatchObject([{ status: "unknown", withheld: true, scopeNote: "Solon Township" }]);
});

test("Laketown uses the scope and dates of the actual permit suspension", () => {
  const september = new Date("2025-09-20T14:00:00Z");
  expect(parseLaketownNotices(asOf(laketown, september), september)).toMatchObject([{
    fips: "26005", status: "restricted", scope: "part", scopeNote: "Laketown Township",
    since: "2025-09-19", validUntil: "2025-09-21T04:00:00.000Z",
  }]);
  const weekend = new Date("2023-06-03T12:00:00Z");
  expect(parseLaketownNotices(asOf(laketown, weekend), weekend)).toMatchObject([{
    fips: "26005", status: "restricted", scope: "part",
    scopeNote: "Laketown Township and the part of Fillmore Township served by Graafschap Fire Department",
    validUntil: "2023-06-05T04:00:00.000Z",
  }, { withheld: true, validFrom: "2023-06-05T04:00:00.000Z" }]);
  const expired = new Date("2023-06-05T04:00:00.000Z");
  // The notice says "at least through the weekend", so the weekend's end is no lift.
  expect(parseLaketownNotices(asOf(laketown, expired), expired)).toMatchObject([{ status: "unknown", withheld: true, validUntil: "2023-07-05T04:00:00.000Z" }]);
  const month = new Date("2023-07-05T04:00:00.000Z");
  expect(parseLaketownNotices(asOf(laketown, month), month)).toEqual([]);
  expect(parseLaketownNotices(JSON.parse(laketown), captured)).toEqual([]);
});

test("latest WordPress notice checks dates, page completeness and article identity", () => {
  const [lift, , continuation] = JSON.parse(solon);
  const select = (items, options) => latestWpNotice(items, {
    site: "https://solonfire.org/", now: captured, limit: 50, matches: (title) => /burn ban/i.test(title), ...options,
  });
  expect(select([continuation, lift]).url).toBe(lift.link);
  expect(select([])).toBeUndefined();
  expect(() => select([lift], { limit: 1 })).toThrow("page limit");
  expect(() => select([lift, lift])).toThrow("duplicate");
  expect(() => select([lift, { ...continuation, date_gmt: lift.date_gmt }])).toThrow("Ambiguous");
  expect(() => select([{ ...lift, date_gmt: "2026-12-01T00:00:00" }])).toThrow("Invalid");
  expect(() => select([{ ...lift, link: "https://example.com/burn-ban-lifted" }])).toThrow("Invalid");
});

test("both real WordPress notice fixtures parse under SPEED_LIMIT_MS p95", () => {
  for (const [fixture, parse] of [[solon, parseSolonNotices], [laketown, parseLaketownNotices]]) {
    const run = () => parse(JSON.parse(fixture), captured);
    for (let i = 0; i < 10; i++) run();
    const samples = Array.from({ length: 30 }, () => {
      const start = process.threadCpuUsage();
      run();
      const { user, system } = process.threadCpuUsage(start);
      return (user + system) / 1_000;
    }).sort((a, b) => a - b);
    expect(samples[28]).toBeLessThan(SPEED_LIMIT_MS);
  }
});

test("a title that lifts only part of a ban, or another agency's, never clears a township's own notice", () => {
  const now = new Date("2026-11-25T18:00:00Z");
  const post = (site, title, body) => [{ id: 1, date_gmt: "2026-11-24T12:00:00", link: `${site}/notice/`, title: { rendered: title }, content: { rendered: `<p>${body}</p>` } }];
  for (const title of ["Burn ban lifted for recreational fires only", "Burn ban lifted for tonight only", "Kent County burn ban lifted", "Burn ban still on, state burn ban lifted"]) {
    expect([title, parseSolonNotices(post("https://solonfire.org", title, "The burn ban is in effect."), now)[0]?.status]).toEqual([title, "restricted"]);
  }
  expect(parseSolonNotices(post("https://solonfire.org", "Burn ban has been lifted", "Burning may resume."), now)).toEqual([]);
});
