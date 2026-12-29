// @ts-nocheck -- bun test types are not installed.
import { expect, test, spyOn } from "bun:test";
import { statusFor } from "../lookup";
import { mergeSources } from "../sources/merge";
import { SOURCES } from "../sources/registry";
import { sandbox } from "../sources/pipeline-test-fixtures";
import { pollSource, readHeads, sourceInputs } from "../sources/state";
import { confirmEmptyEdition, ms, msEditionIds, parse } from "./ms";

const html = await Bun.file(import.meta.dir + "/fixtures/ms-empty-2026-12-13.html").text();
const flags = await Bun.file(import.meta.dir + "/fixtures/ms-flags-2026-12-13.json").json();
const layer = { serviceItemId: "dcb1866143464373a0626966bdd3e2fc", editingInfo: { dataLastEditDate: 1797145531621 } };
const modified = "Sun, 13 Dec 2026 07:05:31 GMT";
const now = new Date("2026-12-13T07:36:00Z");
const populated = await Bun.file(import.meta.dir + "/fixtures/ms.json").json();
const ids = msEditionIds(await Bun.file(import.meta.dir + "/fixtures/ms-edition.html").text());

test("MS cannot use an expired table or unreadable end date to clear other counties in 2027", () => {
  for (const day of ["2027-01-01", "2027-02-01", "2027-03-01"]) {
    const checked = day + "T17:00:00Z";
    const rows = parse(populated, checked, ids);
    expect(rows).toHaveLength(82);
    expect(rows.filter(row => row.status === "none")).toHaveLength(0);
    expect(rows.find(row => row.county === "Lawrence County").note).toContain("1214/26");
    expect(rows.find(row => row.county === "Humphreys County").status).toBe("unknown");
    const dated = structuredClone(populated);
    dated.find(row => row.value.counties === "Lawrence").value.expires = "12/14/26";
    expect(parse(dated, checked, ids).every(row => row.status === "unknown")).toBe(true);
  }
});

test("MS negatives expire at the last confirmed order boundary even without another poll", () => {
  const checked = "2026-12-31T05:59:59.000Z";
  const source = SOURCES.find(s => s.id === "ms");
  const rows = parse(populated, checked, ids);
  const { snapshot } = mergeSources(null, [{ source, rows, checked }], new Date(checked));
  const harrison = rows.find(row => row.county === "Harrison County");
  expect(statusFor(snapshot, harrison.fips, Date.parse(checked)).status).toBe("none");
  expect(statusFor(snapshot, harrison.fips, Date.parse("2026-12-31T06:00:00Z")).status).toBe("unknown");
  const ahead = structuredClone(populated);
  for (const { value } of ahead) Object.assign(value, { issued: "1/1/27", expires: "1/5/27" });
  expect(parse(ahead, checked, ids).some(row => row.status === "none")).toBe(false);
});

test("MS requires an intact empty primary edition and a recent full roster of explicit negatives", async () => {
  const fetch = spyOn(globalThis, "fetch");
  try {
    const responses = [[], html, layer, flags];
    fetch.mockImplementation(async () => {
      const data = responses.shift();
      return new Response(typeof data === "string" ? data : JSON.stringify(data), { headers: { date: new Date().toUTCString(), "last-modified": modified } });
    });
    const rows = await ms.fetch(now);
    expect(rows).toHaveLength(82);
    expect(rows.every(r => r.status === "none" && r.validUntil === "2026-12-13T09:05:31.621Z")).toBe(true);
    expect(rows.find(r => r.fips === "28031").label).toBe("No county burn ban listed");
    expect(responses).toHaveLength(0);
  } finally {
    fetch.mockRestore();
  }
});

test("MS rejects broken empty configuration, ambiguous tables, conflicts and old permit data", () => {
  for (const page of [html.replace("no current", "no matching"), html.replace("1775", "1776"),
    html.replace("issued", "issue"), html + "nt_row_id_23", html + html]) expect(() => msEditionIds(page)).toThrow();
  for (const time of ["2026-12-13T07:04Z", "2026-12-13T09:06Z"]) {
    expect(() => confirmEmptyEdition(layer, flags, new Date(time), modified)).toThrow("stale");
  }
  for (const meta of [{}, { ...layer, error: {} }, { ...layer, serviceItemId: "other" }]) {
    expect(() => confirmEmptyEdition(meta, flags, now, modified)).toThrow();
  }
  const { features } = flags;
  for (const invalid of [{ exceededTransferLimit: true, features }, { features: features.slice(1) },
    { features: [features[1], ...features.slice(1)] }, { error: {}, features }]) {
    expect(() => confirmEmptyEdition(layer, invalid, now, modified)).toThrow();
  }
  for (const change of [{ hasCountyBan: 1 }, { hasMFCBan: 1 }, { hasCountyBan: "0" }, { hasMFCBan: null },
    { hasCountyBan: undefined }, { NAME: "Unknown" }, { county_name_csv_match: "Other" }]) {
    const first = { attributes: { ...features[0].attributes, ...change } };
    expect(() => confirmEmptyEdition(layer, { features: [first, ...features.slice(1)] }, now, modified)).toThrow();
  }
});

test("cached zero flags from an older edit cannot lift a previous Mississippi ban", async () => {
  const fetch = spyOn(globalThis, "fetch");
  const checked = "2026-12-13T06:36:00Z";
  const previous = {
    generated: checked,
    sources: [{ id: "ms", ok: true, lastSuccessfulAt: checked }],
    counties: { "28031": { fips: "28031", county: "Covington County", state: "MS", sourceId: "ms", status: "ban", checked } },
  };
  const source = SOURCES.find(s => s.id === "ms");
  try {
    const old = { ...layer, editingInfo: { dataLastEditDate: layer.editingInfo.dataLastEditDate - 3_600_000 } };
    const oldStamp = "Sun, 13 Dec 2026 06:05:31 GMT";
    for (const [metadata, stamp, error] of [[layer, oldStamp, "editions differ"], [layer, "", "editions differ"],
      [old, oldStamp, "does not postdate"]]) {
      const responses = [[], html, metadata, flags];
      fetch.mockImplementation(async () => {
        const data = responses.shift();
        return new Response(typeof data === "string" ? data : JSON.stringify(data), {
          headers: { date: new Date().toUTCString(), "last-modified": stamp },
        });
      });
      const [input] = await sourceInputs([source], previous, now);
      expect(input.error).toContain(error);
      const { snapshot, transitions } = mergeSources(previous, [input], now);
      expect(snapshot.counties["28031"].status).not.toBe("none");
      expect(transitions).toEqual([]);
      expect(input.lastGood).toBe(checked);
      expect(input.rows.map(row => row.status)).toEqual(["ban"]);
    }
  } finally {
    fetch.mockRestore();
  }
});

test("D1 keeps the populated MS edition when the permit edit equals its check time", async () => {
  const { env } = sandbox();
  const source = SOURCES.find(s => s.id === "ms");
  const checked = new Date(layer.editingInfo.dataLastEditDate);
  const responses = [
    await Bun.file(import.meta.dir + "/fixtures/ms.json").json(),
    await Bun.file(import.meta.dir + "/fixtures/ms-edition.html").text(),
    [], html, layer, flags,
  ];
  const fetch = spyOn(globalThis, "fetch");
  try {
    fetch.mockImplementation(async () => {
      const data = responses.shift();
      return new Response(typeof data === "string" ? data : JSON.stringify(data), {
        headers: { date: new Date().toUTCString(), "last-modified": modified },
      });
    });
    await pollSource(env, source, checked.getTime(), checked);
    const prior = (await readHeads(env.DB)).get("ms");
    expect(prior.lastGood).toBe(checked.toISOString());
    await pollSource(env, source, now.getTime(), now);
    const current = (await readHeads(env.DB)).get("ms");
    expect(current.error).toContain("does not postdate");
    expect(current.hash).toBe(prior.hash);
    expect(current.lastGood).toBe(prior.lastGood);
  } finally {
    fetch.mockRestore();
  }
});
