// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { mergeSources } from "../merge";
import { deflateSync, inflateSync } from "node:zlib";
import { statusFor } from "../../lookup";
import { MAP_URL, permitMapWindow } from "./daily-map";
import { mnRestrictions, parseMinnesotaRestrictions, resolveMinnesota } from "./restrictions";

const fixture = readFileSync(new URL("./fixtures/restrictions-2026-11-24.json", import.meta.url), "utf8");
const legend = JSON.parse(readFileSync(new URL("./fixtures/legend-2026-11-24.json", import.meta.url), "utf8"));
const captured = new Date("2026-11-24T05:31:57Z");
const edited = "2026-11-23 12:00";
const dataWith = (...features) => {
  const data = JSON.parse(fixture);
  data.result.burning_restrictions.features = features;
  return JSON.stringify(data);
};
const area = (name, status, last_update = edited) => ({ name, status, last_update });
const code = (label) => legend.findIndex(({ legText }) => legText.includes(label));
const merge = (rows, now = captured) =>
  mergeSources(null, [{ source: mnRestrictions, rows, checked: captured.toISOString() }], now).snapshot;

test("the real DNR feed has one recent area and preserves its split-county scope", () => {
  const rows = parseMinnesotaRestrictions(fixture, captured);
  expect(rows).toMatchObject([{
    fips: "27137", status: "restricted", label: "DNR debris-burning permit required",
    scope: "part", scopeNote: "Northern St. Louis County DNR permit area",
    sourceUpdated: "2026-11-23T18:00:00.000Z", validUntil: "2026-11-25T18:00:00.000Z",
    checked: captured.toISOString(), since: null, expires: null,
  }]);
  expect(merge(rows).sources[0]).toMatchObject({ counties: 1, bans: 0, ok: true });
  expect(merge(rows).counties["27153"]).toBeUndefined(); // Todd's November 1 report.
  expect(merge(rows, new Date("2026-11-25T18:00:00Z")).counties["27137"]).toBeUndefined();
});

test("permit-only conditions and both open-burning closures retain their own scopes", () => {
  const rows = parseMinnesotaRestrictions(dataWith(
    area("Cass County: North", code("Restricted - Variance Permits Only")),
    area("Cass County: South", code("Restricted - Agency Approved Permits Only")),
    area("Polk East County", code("No Open Burning - Campfires Allowed")),
    area("Roseau East County", code("Elevated Burning Restrictions")),
  ), captured);
  expect(rows.map(({ fips, status, label, scopeNote }) => [fips, status, label, scopeNote])).toEqual([
    ["27021", "restricted", "DNR variance permits only", "Northern Cass County DNR permit area"],
    ["27021", "restricted", "Agency-approved burning permits only", "Southern Cass County DNR permit area"],
    ["27119", "ban", "DNR prohibits open burning and allows campfires", "Polk East DNR permit area"],
    ["27135", "ban", "DNR elevated burning restrictions", "Roseau East DNR permit area"],
  ]);
  const { counties, sources } = merge(rows);
  expect(counties["27021"].orders).toHaveLength(2);
  expect(counties["27119"]).toMatchObject({
    status: "restricted", orders: [{ status: "ban", scope: "part", scopeNote: "Polk East DNR permit area" }],
  });
  expect(sources[0]).toMatchObject({ counties: 3, bans: 0 });
});

test("a failed Minnesota check withdraws the permit exception without lifting a ban", () => {
  const rows = parseMinnesotaRestrictions(dataWith(area("Todd County", code("No Permit Required")),
    area("Cook County", code("Elevated Burning Restrictions"))), captured);
  const later = new Date(+captured + 3_600_000);
  const snapshot = merge(rows);
  const failed = { source: mnRestrictions, rows, checked: later.toISOString(), lastGood: captured.toISOString(),
    failedSince: later.toISOString(), error: "unreadable" };
  const view = mergeSources(snapshot, [failed], later).snapshot;
  expect(statusFor(snapshot, "27153", +captured).orders[0].label).toContain("no debris-burning permit required");
  expect(statusFor(view, "27031", +later).orders[0].status).toBe("ban");
  for (const answer of [statusFor(view, "27153", +later), statusFor(snapshot, "27153", Date.parse(rows[0].validUntil))]) {
    expect(answer.status).toBe("unknown");
    expect(answer.orders ?? []).toHaveLength(0);
    expect(answer.note ?? "").not.toContain("The DNR map lists no debris-burning permit requirement");
  }
});

test("a permit exception, absent rows and unrecognized values never imply a countywide all-clear", () => {
  const rows = parseMinnesotaRestrictions(dataWith(
    area("Todd County", code("No Permit Required")),
    area("Wright County", code("No Data Available")),
    area("Cook County", 99),
    area("Cass County: Central", 4),
    area("Aitkin County", 4, "2026-11-24 00:00"), // Still November 23 in Central time.
  ), captured);
  expect(rows).toMatchObject([{ fips: "27153", status: "unknown", scope: "part" }]);
  expect(merge(rows).counties["27153"]).toMatchObject({
    status: "unknown", note: expect.stringContaining("no debris-burning permit requirement"),
  });
  expect(merge(rows).counties["27031"]).toBeUndefined();
});

test("stale, duplicate and changed publisher responses fail the poll", () => {
  expect(() => parseMinnesotaRestrictions(fixture, new Date("2026-11-25T18:00:00Z"))).toThrow("within 48 hours");
  expect(() => parseMinnesotaRestrictions(dataWith(area("Todd County", 2, "2026-11-31 12:00")), captured))
    .toThrow("within 48 hours");
  expect(() => parseMinnesotaRestrictions(dataWith(area("Todd County", 2), area(" Todd County ", 3)), captured))
    .toThrow("repeated permit area");
  expect(() => parseMinnesotaRestrictions(dataWith(area("Todd County", "Permits Required")), captured))
    .toThrow("Unexpected JSON feed shape");
  expect(() => parseMinnesotaRestrictions(dataWith(), captured)).toThrow("Unexpected JSON feed shape");
});

test("Minnesota parses its real CGI fixture well within the Worker CPU budget", () => {
  const run = () => parseMinnesotaRestrictions(fixture, captured);
  for (let i = 0; i < 20; i++) run();
  const samples = Array.from({ length: 120 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  expect(samples[113]).toBeLessThan(SPEED_LIMIT_MS);
});


const december = readFileSync(new URL("./fixtures/restrictions-2026-12-11.json", import.meta.url), "utf8");
const png = readFileSync(new URL("./fixtures/restrictions-2026-12-11.png", import.meta.url));
const modified = "Sat, 12 Dec 2026 05:30:02 GMT";
const evening = new Date("2026-12-12T05:30:18Z");

test("only a separately dated, matching map restores the expired 92-area publication", async () => {
  expect(() => parseMinnesotaRestrictions(december, evening)).toThrow("2026-11-24T16:12:00.000Z");
  const rows = await resolveMinnesota(december, evening, now => permitMapWindow(png, modified, now));
  expect(rows).toHaveLength(92);
  expect(new Set(rows.map(row => row.fips)).size).toBe(87);
  expect(rows.every(row => row.status === "restricted" && row.scope === "part" && row.sourceUrl === MAP_URL &&
    row.sourceUpdated === "2026-12-12T05:30:02.000Z" && row.validUntil === "2026-12-12T06:00:00.000Z")).toBe(true);
  expect(merge(rows, evening).counties["27137"].orders).toHaveLength(2);
  expect(merge(rows, new Date("2026-12-12T06:00:00Z")).counties["27137"]).toBeUndefined();
});

test("a missing, future, prior-day or re-stamped publication cannot renew the map", async () => {
  for (const stamp of ["", "invalid", "Sat, 12 Dec 2026 05:31:02 GMT", "Fri, 11 Dec 2026 05:30:02 GMT"]) {
    await expect(permitMapWindow(png, stamp, evening)).rejects.toThrow("outdated");
  }
  await expect(permitMapWindow(png, "Sat, 12 Dec 2026 06:01:00 GMT", new Date("2026-12-12T06:02Z")))
    .rejects.toThrow("date mismatch");
  await expect(permitMapWindow(png.subarray(0, 300), modified, evening)).rejects.toThrow();
});

test("changed, incomplete, malformed or newly reported areas never use a uniform map", async () => {
  const list = JSON.parse(december).result.burning_restrictions.features;
  let calls = 0;
  const reject = () => { calls++; throw new Error("unexpected map"); };
  for (const changed of [list.slice(1), [...list, list[0]], ...[area("Todd County", 3), area("Todd County", 2, "invalid"),
    area("Todd County", 2, "2026-12-12 12:00"), area("Aitkin County: East", 2)].map(x => [x, ...list.slice(1)])]) {
    await expect(resolveMinnesota(dataWith(...changed), evening, reject)).rejects.toThrow();
  }
  const live = dataWith(area("Todd County", 3, "2026-12-11 23:00"), ...list.slice(1));
  expect(await resolveMinnesota(live, evening, reject)).toMatchObject([{ status: "ban", fips: "27153" }]);
  expect(calls).toBe(0);
});

function alterMap(change) {
  const parts = [];
  for (let i = 33; i < png.length - 12; i += 12 + png.readUInt32BE(i)) {
    parts.push(png.subarray(i + 8, i + 8 + png.readUInt32BE(i)));
  }
  const pixels = inflateSync(Buffer.concat(parts));
  change(pixels);
  const data = deflateSync(pixels);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([png.subarray(0, 33), length, Buffer.from("IDAT"), data, Buffer.alloc(4), png.subarray(-12)]);
}

test("a map or legend change cannot borrow the date from an otherwise matching export", async () => {
  const changed = alterMap(pixels => { pixels[200 * 1531 + 301] ^= 255; });
  await expect(permitMapWindow(changed, modified, evening)).rejects.toThrow("permit map changed");
});

test("a DNR outage remains visible after the dated rows expire", () => {
  const at = evening.toISOString();
  const snapshot = mergeSources(null, [{ source: mnRestrictions, rows: [], checked: at, error: "expired" }], evening).snapshot;
  expect(statusFor(snapshot, "27001", +evening)).toMatchObject({
    status: "unknown", sourceCheckFailed: true, sourceId: mnRestrictions.id,
  });
});

test("the map may be exported in flight, but never after receipt or across Central midnight", async () => {
  const start = new Date("2026-12-12T05:30:00Z");
  expect((await permitMapWindow(png, modified, start, evening)).sourceUpdated).toBe("2026-12-12T05:30:02.000Z");
  await expect(permitMapWindow(png, modified, start, start)).rejects.toThrow("outdated");
  await expect(permitMapWindow(png, modified, evening, new Date("2026-12-12T06:00Z"))).rejects.toThrow("outdated");
});

test("read all ten day digits at two held-out subpixel positions and reject the adjacent day", async () => {
  // Nimbus Sans Bold, FreeType unhinted 16px, −0.375 and −0.125px, threshold 128.
  const samples = [
    ["007c66e7c3c3c3c3c3e77e3c", "000c3c7c1c1c1c1c1c1c1c1c", "007e67e743070e1c3060ffff", "107ee6c6061c1e0703e77e7e", "000e1e3e266646ceff0e0606", "007e7e60687ee70703c7fe7c", "083e7760c0fee7e3c3677e3c", "00ffff060e0c181838303030", "007e66c3667e7ee7c3e7ff7e", "107c66c7c3e77f7f03467e7c"],
    ["083e7663e3e3e3e3e3637e3e", "000c3c7c0c0c0c0c0c0c0c0c", "083e676343070e1c38707fff", "187e6767060e1e0703e37f3e", "000e1e1e362666ceff0f0606", "003f7e60687e670303e37e3e", "083e776060fef7e363637f3e", "00ff7f07060c1c1818383030", "083e6763633e7e63e3e37f3e", "003e66e3e3e77f3f03677e3c"],
  ];
  for (const set of samples) for (const [digit, mask] of set.entries()) {
    const stamp = new Date(Date.UTC(2026, 11, 10 + digit, 18));
    const sample = alterMap(pixels => {
      for (const [y, row] of Buffer.from(mask, "hex").entries()) for (let x = 0; x < 8; x++) {
        const i = (72 + y) * 1531 + 1 + (371 + x) * 3;
        pixels.fill(row & (128 >> x) ? 0 : 255, i, i + 3);
      }
    });
    expect((await permitMapWindow(sample, stamp.toUTCString(), stamp)).sourceUpdated).toBe(stamp.toISOString());
    const tomorrow = new Date(+stamp + 86400000);
    await expect(permitMapWindow(sample, tomorrow.toUTCString(), tomorrow)).rejects.toThrow("date mismatch");
  }
});
