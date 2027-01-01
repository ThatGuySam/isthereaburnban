// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import {
  butteBurnDay, colusaBurnDay, elDoradoBurnDay, featherRiverBurnDay, imperialBurnDay,
  tehamaBurnDay, venturaAgriculturalBurn, yoloSolanoBurnDay, yoloSolanoTentativeDay,
} from "./district-html";
import { mendocinoDaily, parseSacramentoWoodSmoke, parseValleyBurnDeclarations, sacramentoWoodSmoke, sacramentoWoodSmokeUrl, valleyAirBurnDeclarations } from "./district-json";
import { placerBurnMap, southCoastWoodSmoke } from "./district-maps";
import { sanBernardinoFire, parseSanBernardinoFire } from "./fire-district";
import { portolaCurtailment, portolaSource } from "./portola";
import { cityAnswer } from "../../city-answer";
import { countiesInState } from "../../counties";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { SOURCES } from "../registry";
import { caCountySources } from "./county-sources";
import { caLocalBurningRules } from "./local-rules";

const now = new Date("2026-11-25T20:30:00Z");
const yesterday = new Date("2026-11-24T20:30:00Z");
const read = (name, suffix = "html", date = "2026-11-25") =>
  readFileSync(new URL(`./fixtures/county/${name}-${date}.${suffix}`, import.meta.url), "utf8");
const fixture = (name, source, suffix = "html") => {
  const raw = read(name, suffix);
  return { source: source.source, raw, parse: (clock = now, input = raw) => source.parse(new Response(input), clock) };
};

const placer = fixture("placer", placerBurnMap, "json");
const coast = fixture("coast", southCoastWoodSmoke, "json");
const mendo = fixture("mendo", mendocinoDaily, "json");
const elDorado = fixture("eldor", elDoradoBurnDay);
const yolo = fixture("yolo", yoloSolanoBurnDay);
const yoloTentative = fixture("yolo", yoloSolanoTentativeDay);
const imperial = fixture("imperial", imperialBurnDay);
const colusa = fixture("colusa", colusaBurnDay);
const ventura = fixture("ventura", venturaAgriculturalBurn);
const feather = fixture("sierra-ag", featherRiverBurnDay);
const butte = fixture("butte", butteBurnDay);
const tehama = fixture("tehama-now", tehamaBurnDay);
const portola = fixture("no-portola", portolaCurtailment);
const countyFire = fixture("sbcfire", { source: sanBernardinoFire, parse: parseSanBernardinoFire });
const valleyToday = read("valley", "json", "2026-11-24");
const valleyTomorrow = read("valley", "json");
const valley = (clock = now, input = valleyToday, next = valleyTomorrow) =>
  parseValleyBurnDeclarations(JSON.parse(input), JSON.parse(next), clock);

test("Valley Air publishes eight covered counties and excludes voluntary advisories", () => {
  expect(valley()).toHaveLength(16);
  expect(valley(yesterday)).toHaveLength(32);
  expect(valley().every(({ scope, expires }) => scope === "part" && expires === "2026-11-25")).toBe(true);
  expect(valley().find(({ fips, status }) => fips === "06029" && status === "ban")).toMatchObject({
    fips: "06029", scopeNote: expect.stringContaining("San Joaquin Valley air basin"),
    label: "Hazard-reduction pile burning prohibited", officialUrl: expect.stringContaining("/daily-burn-declarations/"),
  });
  expect(() => valley(now, valleyToday.replace('"Stanislaus"', '"San Joaquin"'))).toThrow("unexpected declaration area");
  expect(() => valley(now, valleyToday, valleyToday)).toThrow("out-of-order forecast dates");
  expect(() => valley(new Date("2026-11-26T09:00Z"))).toThrow("no current dated decisions");
});

test("Placer checks zone boundaries and both dates before publishing hours", async () => {
  const change = (values) => {
    const data = JSON.parse(placer.raw);
    Object.assign(data.features[0].attributes, values);
    return JSON.stringify(data);
  };
  // The changed zone's opening is unconfirmed. Every closure on the map stays.
  const north = "North Shore of Lake Tahoe in Placer County";
  const closures = (await placer.parse()).filter(row => row.status === "ban");
  const earlier = Date.parse("2026-11-24T08:00:00Z");
  for (const values of [
    { areaDescription: "North Shore except for a closed district" },
    { statusDateTomorrow: earlier },
    { statusDateToday: earlier },
    { statusDateToday: earlier, statusDateTomorrow: null, burnStatusTomorrow: "" },
  ]) {
    const rows = await placer.parse(now, change(values));
    expect(rows.some(row => row.scopeNote.startsWith(north) && row.status !== "ban" && !row.withheld)).toBe(false);
    expect(rows.some(row => row.scopeNote.startsWith(north) && row.withheld)).toBe(true);
    for (const row of closures.filter(row => !row.scopeNote.startsWith(north))) expect(rows).toContainEqual(row);
  }
  expect(new URL(placer.source.sourceUrl).searchParams.get("outFields").split(",")).toContain("areaDescription");
  const next = await placer.parse(new Date("2026-11-26T12:00Z"));
  expect(next.map(({ status }) => status)).toEqual(Array(6).fill("ban"));
  const noForecast = change({ statusDateTomorrow: null, burnStatusTomorrow: "" });
  expect((await placer.parse(now, noForecast)).filter(row => row.status === "ban")).toHaveLength(5);
});

test("Placer preserves residential zones, local dates and pending versus no-burn codes", async () => {
  const rows = await placer.parse();
  expect(rows.filter(({ expires }) => expires === "2026-11-25")).toHaveLength(3);
  expect(rows.filter(({ status, validFrom }) => status === "ban" && validFrom === "2026-11-26T08:00:00.000Z")).toHaveLength(6);
  expect(rows.every(({ fips, scope }) => fips === "06061" && scope === "part")).toBe(true);
  await expect(placer.parse(now, placer.raw.replaceAll("4-8to6", "n/a"))).rejects.toThrow("unrecognized burn status");
  await expect(placer.parse(new Date("2026-11-27T09:00Z"))).rejects.toThrow("no current dated decisions");
});

test("dated district widget reports preserve permits, geography and no-burn days", async () => {
  expect(await mendo.parse()).toMatchObject([{ fips: "06045", status: "restricted", note: expect.stringContaining("permits are required") }]);
  expect(await imperial.parse()).toMatchObject([{ fips: "06025", status: "ban" }]);
  expect(await colusa.parse()).toMatchObject([
    { fips: "06011", status: "ban", expires: "2026-11-25" },
    { fips: "06011", status: "ban", expires: "2026-11-26" },
  ]);
  expect(await yolo.parse()).toMatchObject([
    { fips: "06113", status: "ban", expires: "2026-11-25" },
    { fips: "06095", status: "ban", expires: "2026-11-25", scopeNote: expect.stringContaining("northeastern Solano") },
  ]);
  await expect(mendo.parse(now, mendo.raw.replace('"Permissive"}', '"Unknown"}'))).rejects.toThrow();
  await expect(yolo.parse(new Date("2026-11-26T09:00Z"))).rejects.toThrow("no current dated decisions");
  await expect(imperial.parse(now, imperial.raw.replace("No Burn Day", "Possibly a Burn Day"))).rejects.toThrow("unrecognized burn decision");
  await expect(colusa.parse(now, colusa.raw.replace("25 - 27th", "27 - 25th"))).rejects.toThrow("invalid burn date range");
});

const yoloPage = (confirmed, decision, tentative, outlook) => `<div class="burn_widget"><h5>${confirmed}</h5>
  <a class="dropdown-item">${decision}</a><p>Tentative Burn Day Status </p><h5>${tentative}</h5><p>${outlook}</p></div>`;

test("Yolo-Solano shows only a tentative no-burn day for today, marked as unconfirmed", async () => {
  const raw = read("yolo", "html", "2026-12-31");
  const today = new Date("2026-12-31T17:24:00Z");
  const { parse } = yoloSolanoTentativeDay;
  const rows = await parse(new Response(raw), today);
  expect(rows.map(({ fips }) => fips)).toEqual(["06113", "06095"]);
  for (const row of rows) {
    expect(row).toMatchObject({ status: "restricted", label: "Tentative no-burn day", expires: "2026-12-31",
      validFrom: "2026-12-31T08:00:00.000Z", validUntil: "2027-01-01T08:00:00.000Z" });
    expect(row.note).toContain("hasn't confirmed it");
    expect(row.openToday).toBeUndefined();
  }
  // The confirmed reader still has nothing for today.
  await expect(yoloSolanoBurnDay.parse(new Response(raw), today)).rejects.toThrow("no current dated decisions");
  // The day before, the same outlook is about tomorrow. The day after, it is over.
  expect(await parse(new Response(raw), new Date("2026-12-30T20:00:00Z"))).toEqual([]);
  await expect(parse(new Response(raw), new Date("2027-01-01T08:07:00Z"))).rejects.toThrow("no current dated decisions");
  for (const outlook of ["BURN DAY", "MARGINAL BURN DAY", "PENDING", "NO BURN DAY LIFTED", "Call the district"]) {
    expect(await parse(new Response(yoloPage("December 30, 2026", "NO BURN DAY", "December 31, 2026", outlook)), today)).toEqual([]);
  }
  await expect(parse(new Response(yoloPage("December 29, 2026", "NO BURN DAY", "December 31, 2026", "NO BURN DAY")), today)).rejects.toThrow("invalid burn widget dates");
});

test("the two Yolo-Solano readers never ask the site twice within its 10-second crawl delay", async () => {
  const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout };
  const pages = [yoloSolanoBurnDay.source, yoloSolanoTentativeDay.source];
  const raw = read("yolo", "html", "2026-12-31");
  let clock = 0, status = 200;
  const asked = [];
  globalThis.setTimeout = (done, ms = 0) => { clock += ms; queueMicrotask(done); return 0; };
  globalThis.fetch = async (url) => { asked.push([String(url), clock]); return new Response(raw, { status }); };
  try {
    // Either order, and a failing page: one request each, with no quick retry.
    for (status of [200, 503]) for (const order of [pages, pages.toReversed()]) {
      for (const source of order) await source.fetch({ now: new Date("2026-12-31T17:24:00Z") }).catch(() => undefined);
    }
  } finally {
    Object.assign(globalThis, real);
  }
  expect(asked.map(([url]) => url)).toEqual(Array(8).fill("https://www.ysaqmd.org/"));
  for (let i = 1; i < asked.length; i++) expect(asked[i][1] - asked[i - 1][1]).toBeGreaterThanOrEqual(10_000);
});

test("a tentative no-burn day never alerts, whatever the final decision, and leaves confirmed alerts as they were", async () => {
  const evening = "2026-12-31T03:07:00Z", midnight = "2026-12-31T08:07:00Z", noon = "2026-12-31T20:07:00Z";
  const days = ["December 30, 2026", "December 31, 2026", "January 1, 2027"];
  async function replay(yesterday, final, withTentative) {
    const publishers = withTentative ? [yoloSolanoBurnDay, yoloSolanoTentativeDay] : [yoloSolanoBurnDay];
    const good = new Map();
    let prev = null;
    const steps = [];
    for (const [at, page] of [
      [evening, yoloPage(days[0], yesterday, days[1], "NO BURN DAY")],
      [midnight, yoloPage(days[0], yesterday, days[1], "NO BURN DAY")],
      [noon, yoloPage(days[1], final, days[2], "NO BURN DAY")],
    ]) {
      const now = new Date(at);
      const inputs = [];
      for (const { source, parse } of publishers) {
        try {
          good.set(source.id, { rows: await parse(new Response(page), now), lastGood: at });
          inputs.push({ source, checked: at, ...good.get(source.id) });
        } catch (error) {
          inputs.push({ source, checked: at, failedSince: at, error: error.message, ...good.get(source.id) });
        }
      }
      const { snapshot, transitions } = mergeSources(prev, inputs, now);
      steps.push({ answer: statusFor(snapshot, "06113", +now), transitions });
      prev = snapshot;
    }
    return steps;
  }
  for (const yesterday of ["BURN DAY", "NO BURN DAY", "PENDING"]) {
    for (const final of ["BURN DAY", "NO BURN DAY", "MARGINAL BURN DAY", "PENDING"]) {
      const [, appeared, decided] = await replay(yesterday, final, true);
      expect(appeared.answer).toMatchObject({ status: "restricted", label: expect.stringContaining("Tentative no-burn day") });
      expect(appeared.transitions).toEqual([]);
      expect(JSON.stringify(decided.answer)).not.toContain("Tentative");
      if (final === "BURN DAY" || final === "PENDING") {
        expect(decided.answer.status).toBe("unknown");
        expect(decided.transitions).toEqual([]);
      }
      if (yesterday === "NO BURN DAY" && final === "NO BURN DAY") expect(decided.transitions).toEqual([]);
      if (yesterday === "BURN DAY" && final === "NO BURN DAY") expect(decided.transitions).toMatchObject([{ fips: "06113" }, { fips: "06095" }]);
      // A confirmed closure alerts exactly when it would have without the tentative day.
      const alerts = (steps) => steps.map(({ transitions }) => transitions.map(({ fips, newStatus, notice }) => [fips, newStatus, notice?.title]));
      expect(alerts(await replay(yesterday, final, true))).toEqual(alerts(await replay(yesterday, final, false)));
    }
  }
});

test("El Dorado reads a date with a decoration after it", async () => {
  const january = new Date("2027-01-01T16:24:00Z");
  const page = read("eldor", "html", "2027-01-01");
  // Both tables say burn day, so no restriction is added.
  expect(await elDorado.parse(january, page)).toEqual([]);
  const plain = page.replace(" 🎉", "");
  const closed = (html) => elDorado.parse(january, html.replaceAll("<strong>BURN DAY", "<strong>NO BURN DAY"));
  expect(await closed(page)).toHaveLength(2);
  expect(await closed(page)).toEqual(await closed(plain));
  for (const words of ["Friday, January 1, 2027 (tentative)", "Saturday, January 1, 2027 🎉"]) {
    await expect(elDorado.parse(january, page.replace("Friday, January 1, 2027 🎉", words))).rejects.toThrow("missing date");
  }
});

test("district tables and notices keep activity and zone boundaries", async () => {
  expect(await elDorado.parse()).toEqual([]);
  expect(await elDorado.parse(now, elDorado.raw.replaceAll(">BURN DAY<", ">NO BURN DAY<"))).toMatchObject([
    { fips: "06017", scopeNote: expect.stringContaining("West Slope") },
    { fips: "06017", scopeNote: expect.stringContaining("South Lake Tahoe Basin") },
  ]);
  const rows = await ventura.parse();
  expect(rows).toHaveLength(7);
  expect(rows.every(({ fips, status }) => fips === "06111" && status === "ban")).toBe(true);
  expect(await feather.parse()).toHaveLength(22);
  expect(await butte.parse()).toHaveLength(3);
  expect(await tehama.parse()).toMatchObject([
    { fips: "06103", label: "Agricultural burning limited to prunings" },
    { fips: "06103", scopeNote: expect.stringContaining("outside Red Bluff"), status: "restricted" },
    { fips: "06103", scopeNote: "Red Bluff city limits", status: "ban", expires: "2026-11-25" },
  ]);
  await expect(ventura.parse(now, ventura.raw.replace(/6\s*(?:\ventura.raw.replace("6 &gt; 3k ft", "8")gt;|>)\s*3k ft/, "8"))).rejects.toThrow("unknown burn region or code");
  await expect(tehama.parse(now, tehama.raw.replace("Pruning’s only agricultural burn day", "unknown decision"))).rejects.toThrow("unrecognized daily decision");
});

test("Mendocino never publishes an opening against the dated public display or an unreadable limit", async () => {
  const parse = changes => {
    const doc = JSON.parse(mendo.raw);
    changes(doc);
    return mendo.parse(now, JSON.stringify(doc));
  };
  for (const change of [
    doc => { doc.html = ""; },
    doc => { doc.html = doc.html.replace("Permissive Burn", "No Burn"); },
    doc => { doc.html = doc.html.replace("Wednesday, November 25", "Tuesday, November 24"); },
    doc => { doc.html = doc.html.replace("3 p.m.", "1 p.m."); },
    doc => { doc.data.BurnMsg = "No burning today. Permits suspended."; },
    doc => {
      doc.data.BurnMsg = doc.data.BurnMsg.replace("3 p.m.", "7 a.m.");
      doc.html = doc.html.replace("3 p.m.", "7 a.m.");
    },
  ]) await expect(parse(change)).rejects.toThrow();
  await expect(mendo.parse(new Date("2026-11-26T08:00Z"))).rejects.toThrow("no current dated");
  const shorter = await parse(doc => {
    doc.data.BurnMsg = doc.data.BurnMsg.replace("3 p.m.", "1:30 p.m.");
    doc.html = doc.html.replace("3 p.m.", "1:30 p.m.");
  });
  expect(shorter[0].note).toContain("1:30 p.m.");
  const closed = await parse(doc => {
    Object.assign(doc.data, { type: "NoBurn", BurnStatus: "No Burn", BurnMsg: "No burning today." });
    doc.html = doc.html.replace("Permissive Burn", "No Burn");
  });
  expect(closed[0].status).toBe("ban");
  expect(closed[0].openToday).toBeUndefined();
  const conflict = await parse(doc => { doc.data.type = "NoBurn"; });
  expect(conflict).toMatchObject([{ status: "ban", note: expect.stringContaining("Do not burn") }]);
});

test("Butte never publishes a permissive day over a suspension or under the wrong activity", async () => {
  for (const changed of [
    butte.raw.replace("lifted on Sunday", "reinstated on Sunday"),
    butte.raw.replace(/was\s+lifted/, "is still in effect, not lifted"),
    butte.raw.replace("Burn hours are 8:45 AM", "Burn hours are suspended from 8:45 AM"),
    butte.raw.replace("additional requirements.", "additional requirements. Burning suspended for wind."),
    butte.raw.replace("Permissive burn day where burning is allowed.", "Agricultural Burn Day with valid District permit."),
    butte.raw.replace("8:45 AM", "8:99 AM"),
    ...closures.map(text =>
      butte.raw.replace("Permissive burn day where burning is allowed.", "Permissive burn day where burning is allowed. " + text + ".")),
  ]) {
    expect(changed).not.toBe(butte.raw);
    await expect(butte.parse(now, changed)).rejects.toThrow("Butte");
  }
  // December 30 wording from the live page.
  const reworded = butte.raw.replace(/Permissive burn day[^<]+/, "Permissive burn day where burning is allowed. Don't burn if it is unsafe. Note: burn permits are required in Paradise, Oroville, Biggs and Gridley. Burn hours are 8:45am - 1 hr before sunset.")
    .replace(/Agricultural burn day with[^<]+/i, "Agricultural burn day with valid District permit and CAL FIRE permit (if required by fire dept). Refer to the permit for addt'l requirements. Call 530-332-9406 to report or to request authorization.");
  expect((await butte.parse(now, reworded)).slice(0, 2)).toMatchObject([{ openToday: true }, { openToday: true }]);
  const agClosed = butte.raw.replace(/Permissive burn day[^<]+/, "See the new notice.").replace(/Agricultural burn day with[^<]+/i, "Agricultural No-Burn Day");
  expect((await butte.parse(now, agClosed)).some(row => row.status === "ban")).toBe(true);
  const alternate = await butte.parse(now, butte.raw.replace("8:45 AM", "9:30 AM"));
  expect(alternate[0].note).toContain("9:30 AM");
  const noBurn = butte.raw.replaceAll(/Permissive burn day[^<]+/g, "Residential No-Burn Day").replace("lifted on Sunday", "reinstated on Sunday");
  expect((await butte.parse(now, noBurn))[0].status).toBe("ban");
  await expect(butte.parse(new Date("2026-11-27T08:00Z"))).rejects.toThrow("no current dated");
});

test("Tehama requires complete local hours and does not ignore a changed agricultural decision", async () => {
  const [farm, homes] = await tehama.parse();
  expect(farm.note).toContain("Burn hours for the Capay Fire District are from 8:30AM to 3:00PM.");
  expect(homes.note).toContain("10:00AM to 5:00PM in all other");
  expect(homes.note).toContain("All fires must be completely out");
  for (const page of [
    tehama.raw.replace("8:30AM to 5:00PM", "8:30AM to"),
    tehama.raw.replace("10:00AM to 5:00PM", "10:00AM to 8:30AM"),
    tehama.raw.replace("Burn hours for orchard waste", "Burn hours withheld for orchard waste"),
    tehama.raw.replace("Today is a Pruning’s", "Today is not a Pruning’s"),
    tehama.raw.replace("</p>", "</p><p>Burning suspended after noon.</p>"),
    tehama.raw.replace("All fires must be completely out", "All burning is suspended"),
  ]) await expect(tehama.parse(now, page)).rejects.toThrow();
});

test("Tehama's countywide wording opens only outside Red Bluff and only on its own date", async () => {
  const today = new Date("2026-12-31T17:21:00Z");
  const raw = read("tehama-now", "html", "2026-12-31");
  const rows = await tehama.parse(today, raw);
  expect(rows).toMatchObject([
    { label: "Agricultural burning limited to prunings", status: "restricted", openToday: true, expires: "2026-12-31" },
    { label: "Residential burning limited to approved hours", scopeNote: "Residential open burning in Tehama County outside Red Bluff",
      status: "restricted", openToday: true, expires: "2026-12-31" },
    { scopeNote: "Red Bluff city limits", status: "unknown", withheld: true },
  ]);
  expect(rows).toHaveLength(3);
  const { snapshot } = mergeSources(null, [{ source: tehama.source, checked: today.toISOString(), rows }], today);
  const bluff = JSON.stringify(cityAnswer({ id: "0659892", name: "Red Bluff", counties: ["06103"] }, () => snapshot, +today));
  expect(bluff).not.toContain("Residential burning limited to approved hours");
  await expect(tehama.parse(new Date("2027-01-01T17:21:00Z"), raw)).rejects.toThrow("no current dated decisions");
  for (const changed of [
    raw.replace("(12/31/2026)", ""),
    raw.replace("Permissive Residential", "Residential"),
    raw.replace("burn day in Tehama County. </p>\n\n<p><strong>Residential", "burn day in Tehama County. Burning ends at noon. </p>\n\n<p><strong>Residential"),
    raw.replace("Residential burn day in Tehama County.", "Residential burn day in some of Tehama County."),
    raw.replace("10:00AM to 5:00PM", "10:00AM to"),
    raw.replace("District are 8:30AM to 3:00PM", "District are not 8:30AM to 3:00PM"),
  ]) {
    expect(changed).not.toBe(raw);
    await expect(tehama.parse(today, changed)).rejects.toThrow("Tehama:");
  }
  const closed = await tehama.parse(today, raw.replace("Today is a Permissive Residential burn day", "Today is a No Residential burn day"));
  expect(closed[1]).toMatchObject({ label: "Residential no-burn day", status: "ban" });
});

test("Tehama's residential exception is a dated prohibition in Red Bluff alone", async () => {
  const rows = await tehama.parse();
  const { snapshot } = mergeSources(null, [{ source: tehama.source, checked: now.toISOString(), rows }], now);
  const city = (id, name, at = now) => cityAnswer({ id, name, counties: ["06103"] }, () => snapshot, +at);
  const bluff = city("0659892", "Red Bluff");
  expect(bluff.status).toBe("restricted");
  expect(bluff.sentence).toContain("Residential burning is banned");
  expect(JSON.stringify(bluff)).not.toContain("Residential open burning in Tehama County outside Red Bluff");
  expect(JSON.stringify(city("0616322", "Corning"))).not.toContain("Residential burning is banned");
  expect(city("0659892", "Red Bluff", new Date("2026-11-26T08:00Z")).status).toBe("unknown");
  await expect(tehama.parse(new Date("2026-11-26T08:00Z"))).rejects.toThrow("no current dated decisions");
  for (const changed of ["", tehama.raw.replace("banned within", "allowed within"),
    tehama.raw.replace("Red Bluff", "Corning"), tehama.raw.replace("all other areas", "some areas")]) {
    await expect(tehama.parse(now, changed)).rejects.toThrow();
  }
});

test("a failed afternoon check withdraws daily openings and keeps independent closures", async () => {
  const later = new Date("2026-11-25T21:30Z");
  // The last two publishers showed only closures on capture day. Exercise their
  // existing positive codes by changing one decision in the saved response.
  for (const [publisher, input, fips] of [
    [butte, butte.raw, "06007"],
    [mendo, mendo.raw, "06045"],
    [feather, feather.raw, "06101"],
    [placer, placer.raw, "06061"],
    [tehama, tehama.raw, "06103"],
    [countyFire, countyFire.raw.replace("Burning Allowed", "Burning Suspended"), "06071"],
    [imperial, imperial.raw.replace("No Burn Day", "Burn Day"), "06025"],
    [ventura, ventura.raw.replace(">No<", ">Yes<"), "06111"],
  ]) {
    const source = publisher.source;
    const rows = await publisher.parse(now, input);
    const first = { source, rows, checked: now.toISOString() };
    const { snapshot } = mergeSources(null, [first], now);
    expect(statusFor(snapshot, fips, +now).orders.some(row => row.status === "restricted")).toBe(true);
    const failed = { ...first, checked: later.toISOString(), lastGood: first.checked, failedSince: later.toISOString(), error: "unreadable" };
    const view = statusFor(mergeSources(snapshot, [failed], later).snapshot, fips, +later);
    const closures = rows.filter(row => row.fips === fips && row.status === "ban");
    expect((view.orders ?? []).map(row => row.scopeNote)).toEqual(closures.map(row => row.scopeNote));
    if (!closures.length) expect(view.status).toBe("unknown");
  }
});

test("a failed Valley Air check withdraws burn permits for today without lifting no-burn declarations", () => {
  const later = new Date("2026-11-25T21:30Z");
  const rows = valley(now, valleyToday, valleyTomorrow.replace("Above 1,000 feet only", "Yes"));
  const first = { source: valleyAirBurnDeclarations, rows, checked: now.toISOString() };
  const { snapshot } = mergeSources(null, [first], now);
  expect(statusFor(snapshot, "06077", +now).orders).toHaveLength(2);
  const failed = { ...first, checked: later.toISOString(), lastGood: first.checked, failedSince: later.toISOString(), error: "unreadable" };
  const view = mergeSources(snapshot, [failed], later).snapshot;
  expect(statusFor(view, "06077", +later).orders).toMatchObject([{ label: "Residential wood burning limited to registered devices" }]);
  expect(statusFor(view, "06099", +later).orders).toHaveLength(2); // Elevation limit and wood-smoke restriction.
  expect(statusFor(view, "06029", +later).orders.some(row => row.status === "ban")).toBe(true);
});

test("Colusa publishes a dated burning suspension as a no-burn decision and never replays it", async () => {
  const raw = read("colusa", "html", "2026-12-12");
  const parse = (clock, input = raw) => colusaBurnDay.parse(new Response(input), clock);
  expect(await parse(new Date("2026-12-12T20:00Z"))).toMatchObject([
    { fips: "06011", status: "ban", scope: "part", label: "Air district burning suspended", expires: "2026-12-12" },
  ]);
  await expect(parse(new Date("2026-12-13T08:07Z"))).rejects.toThrow("no current dated decisions");
  await expect(parse(new Date("2026-12-12T20:00Z"), raw.replace("BURNING SUSPENDED", "BURNING SUSPENDED UNTIL NOON")))
    .rejects.toThrow("unrecognized burn decision");
  await expect(parse(new Date("2026-12-12T20:00Z"), raw.replace("BURNING SUSPENDED", "SUSPENSION LIFTED")))
    .rejects.toThrow("unrecognized burn decision");
});

test("Ventura applies a weekend status table to each day its heading names and to no other day", async () => {
  const raw = read("ventura", "html", "2026-12-12");
  const parse = (clock, input = raw) => venturaAgriculturalBurn.parse(new Response(input), clock);
  const heading = "Saturday, December 12 through Monday, December 14, 2026";
  expect(raw).toContain(heading);
  expect(venturaAgriculturalBurn.source.sourceUrl).toBe("https://www.vcapcd.org/forecast-report/");
  const sunday = await parse(new Date("2026-12-13T20:00Z"));
  expect(sunday).toHaveLength(14);
  expect(sunday.every(({ fips, status, scope }) => fips === "06111" && status === "ban" && scope === "part")).toBe(true);
  expect([...new Set(sunday.map(({ expires }) => expires))]).toEqual(["2026-12-13", "2026-12-14"]);
  expect(new Set((await parse(new Date("2026-12-12T20:00Z"))).map(({ expires }) => expires))).toEqual(new Set(["2026-12-12", "2026-12-13"]));
  expect(new Set((await parse(new Date("2026-12-14T20:00Z"))).map(({ expires }) => expires))).toEqual(new Set(["2026-12-14"]));
  const mixed = await parse(new Date("2026-12-13T20:00Z"), raw.replace(">No<", ">Yes<"));
  expect(mixed.filter(row => row.status === "restricted").map(row => row.expires)).toEqual(["2026-12-13", "2026-12-14"]);
  await expect(parse(new Date("2026-12-15T08:00Z"))).rejects.toThrow("no current dated decisions");
  await expect(parse(new Date("2026-12-16T20:00Z"))).rejects.toThrow("no current dated decisions");
  const at = new Date("2026-12-13T20:00Z");
  for (const changed of [
    "Friday, December 12 through Monday, December 14, 2026",
    "Saturday, December 12 through Tuesday, December 14, 2026",
    "Saturday, December 12 through Monday, December 21, 2026",
    "Monday, December 14 through Saturday, December 12, 2026",
    "Saturday, December 12 through Saturday, December 12, 2026",
    "Saturday, December 12 through Monday, December 14",
    "Saturday, December 12 until further notice",
  ]) {
    await expect(parse(at, raw.replace(heading, changed))).rejects.toThrow("missing date or incomplete burn regions");
  }
  const newYear = raw.replace(heading, "Thursday, December 31 through Saturday, January 2, 2027");
  expect(new Set((await parse(new Date("2027-01-01T20:00Z"), newYear)).map(({ expires }) => expires)))
    .toEqual(new Set(["2027-01-01", "2027-01-02"]));
  await expect(parse(at, raw.replace(">2<", ">1<"))).rejects.toThrow("unknown burn region or code");
});

test("South Coast wood smoke returns only scoped prohibitions", async () => {
  expect(await coast.parse()).toEqual([]);
  expect(await coast.parse(now, coast.raw.replaceAll("Wood Burning Permitted", "Wood Burning Prohibited"))).toMatchObject([
    { fips: "06037", status: "ban", scope: "part" },
    { fips: "06059", status: "ban", scope: "part" },
    { fips: "06065", status: "ban", scope: "part" },
    { fips: "06071", status: "ban", scope: "part" },
  ]);
  await expect(coast.parse(now, coast.raw.replaceAll("Exempt Areas", "Unknown"))).rejects.toThrow("changed designation");
});

const sacHistory = read("sac-history", "json");
const sac = (clock = now, input = sacHistory) => parseSacramentoWoodSmoke(JSON.parse(input), clock);

test("Sacramento uses date-keyed history for Rule 421 decisions", () => {
  expect(sac()).toEqual([]);
  expect(sac(new Date("2026-11-09T20:30Z"))).toEqual([]);
  expect(sac(now, sacHistory.replace('"2026-11-25":6', '"2026-11-25":8'))).toMatchObject([
    { fips: "06067", status: "restricted", scope: "part", expires: "2026-11-25" },
  ]);
  expect(sac(now, sacHistory.replace('"2026-11-25":6', '"2026-11-25":9'))).toMatchObject([
    { fips: "06067", status: "ban", scope: "part", expires: "2026-11-25" },
  ]);
  expect(() => sac(new Date("2026-11-26T20:30Z"))).toThrow("no current dated");
  expect(() => sac(now, sacHistory.replace('"2026-11-25":6', '"2026-11-25":4'))).toThrow("unrecognized");
  expect(sac(new Date("2027-03-01T17:00Z"))).toEqual([]);
  expect(sacramentoWoodSmokeUrl("2027-01-01")).toContain("2026-2027");
  expect(sacramentoWoodSmokeUrl("2027-11-01")).toContain("2027-2028");
});

const dailyFixtures = [
  { source: sacramentoWoodSmoke, parse: sac },
  { source: valleyAirBurnDeclarations, parse: valley },
  placer, coast, mendo, elDorado, yolo, yoloTentative, imperial, colusa, ventura, feather, butte, tehama, portola, countyFire,
];
const localFixtures = caLocalBurningRules.map(({ fixture, parse, source }) => {
  const bytes = readFileSync(new URL(`./fixtures/county/${fixture}`, import.meta.url));
  return { source, parse: (clock = now, input = bytes) => parse(new Response(input), clock) };
});

test("Portola avoids applying dated municipal curtailment to the whole county", async () => {
  const rows = await portola.parse();
  expect(rows).toHaveLength(4);
  expect(rows.slice(0, 2)).toMatchObject([
    { fips: "06063", status: "ban", scope: "part", scopeNote: expect.stringContaining("Zone 1 outside City of Portola"), expires: "2026-11-25" },
    { fips: "06063", status: "restricted", scope: "part", scopeNote: expect.stringContaining("uncertified wood stoves"), expires: "2026-11-25" },
  ]);
  await expect(portola.parse(new Date("2026-12-02T16:00Z"))).rejects.toThrow("no current dated decisions");
  await expect(portola.parse(now, portola.raw.replace("11/25, 11/26", "11/32, 11/26"))).rejects.toThrow("invalid curtailment date");
});

test("Portola rejects a dated curtailment table when the accompanying notice omits its scope", async () => {
  const html = `<h3>Wood Stove Curtailment Status</h3>
    <p>CURTAILMENT STATUS:<br>Wood burning curtailment for the 26/27 season resumes 9/1/2026.
    12/7 is not a curtailment day however, 12/11 and 12/12 are not curtailment days.
    12/13, and 12/14 will be curtailment days. Using an uncertified wood stove and outdoor residential burning
    will be prohibited at this time.</p>
    <table><tr><th>DATE</th><th>CURTAILMENT DAY?</th></tr>
    <tr><th>12/11, 12/12</th><td>NO</td></tr><tr><th>12/13, 12/14</th><td>YES</td></tr></table>`;
  await expect(portola.parse(new Date("2026-12-13T20:00Z"), html)).rejects.toThrow("missing season or scope");
});

test("San Bernardino County Fire's explicit status table preserves its division boundaries and permit rule", async () => {
  const rows = await countyFire.parse();
  expect(rows).toHaveLength(5);
  expect(rows.every(({ fips, scope, status }) => fips === "06071" && scope === "part" && status === "restricted")).toBe(true);
  expect(rows[2].scopeNote).toContain("except for within Running Springs Fire District");
  const suspended = await countyFire.parse(now, countyFire.raw.replace("Burning Allowed", "Burning Suspended"));
  expect(suspended[0]).toMatchObject({ status: "ban", scope: "part" });
  await expect(countyFire.parse(now, countyFire.raw.replace("Burning Allowed", "Unavailable"))).rejects.toThrow("unknown burn status");
  await expect(countyFire.parse(now, countyFire.raw.replace("You MUST obtain", "You can obtain"))).rejects.toThrow("missing permit policy");
});

const closures = [
  "IMPORTANT NOTICE: Suspension of Open Burning (Jan 2, 2027)", "Burning is not permitted until further notice", "Open burning is banned",
  "Today is a No-Burn Day", "No open or recreational fires until further notice", "Permits are not being issued", 
  "All burn permits are revoked", "No outdoor burning today", "Do not burn today", "Closure in effect",
];

test("San Bernardino withholds openings after a changed proclamation or permit warning", async () => {
  const notice = "IMPORTANT NOTICE: Burn Proclamation (Nov 2, 2026)";
  const change = (from, to) => countyFire.raw.replace(from, to);
  for (const changed of [
    change(notice, "IMPORTANT NOTICE: Open Burning Suspended"),
    change("Revocation-of-the-Suspension", "New-Suspension"),
    change("</a></p>", "</a></p><p>Open burning suspended in all divisions.</p>"),
    change('<p class="wp-block-paragraph"><a', '<p>All open burning is suspended.</p><p class="wp-block-paragraph"><a'),
    change("Please use our", "All permits are suspended. Please use our"),
    change("<table ", "<p>No burning in Division 1.</p><table "),
  ]) await expect(countyFire.parse(now, changed)).rejects.toThrow();
  // The live page's breadcrumb and two paragraphs above the table, December 31.
  const live = change('<p class="wp-block-paragraph"><a', '<p>Home ></p><p class="wp-block-paragraph"><a')
    .replace("<table ", `<p>NOTE: ALL open fires (except for fires fueled solely by natural gas or propane) must be extinguished during Red Flag or Fire Weather Watch Conditions, when local winds exceed 10 miles per hour, or when directed by Fire District personnel.</p>
      <p>Please note that you are required to report your intent to burn online by scanning or clicking the QR code below and following the instruction on the survey.</p><table `);
  expect(await countyFire.parse(now, live)).toHaveLength(5);
  for (const closure of closures) {
    await expect(countyFire.parse(now, live.replace("Home >", closure))).rejects.toThrow("proclamation");
    await expect(countyFire.parse(now, live.replace("<p>Please note that", `<p>${closure}</p><p>Please note that`))).rejects.toThrow("proclamation");
  }
  const partly = change(notice, "IMPORTANT NOTICE: Burn Proclamation (Dec 30, 2026)").replace("Burning Allowed", "Burning Suspended");
  const held = await countyFire.parse(now, partly);
  expect(held.map(({ status, withheld }) => [status, withheld])).toEqual([["ban", undefined], ...Array(4).fill(["unknown", true])]);
  expect(held.map(({ scopeNote }) => scopeNote)).toEqual((await countyFire.parse()).map(({ scopeNote }) => scopeNote));
  const closed = change(notice, "IMPORTANT NOTICE: Open Burning Suspended").replaceAll("Burning Allowed", "Burning Suspended");
  expect((await countyFire.parse(now, closed)).map(({ status }) => status)).toEqual(Array(5).fill("ban"));
  await expect(countyFire.parse(now, "<h1>Open Burning Status</h1>")).rejects.toThrow();
});

test("San Bernardino County Fire reads its status table when the page is close to 3 MB", async () => {
  const initialFetch = globalThis.fetch;
  // Measured 2,828,462 bytes on 2026-12-09; the default 2 MB cap rejected it.
  const body = `<!--${"x".repeat(2_900_000)}-->${countyFire.raw}`;
  globalThis.fetch = async () => new Response(body, { headers: { "content-type": "text/html" } });
  try {
    const result = await sanBernardinoFire.fetch({ now: new Date("2026-12-09T20:00:00Z") });
    expect(result.rows).toHaveLength(5);
  } finally {
    globalThis.fetch = initialFetch;
  }
});

test("reviewed rules use recurring status, have a seasonal boundary, and reject changed evidence", async () => {
  for (const { source, parse } of localFixtures) {
    const isBackyardPermit = source.id === "ca-monterey-bay-backyard-permits";
    const rows = await parse(isBackyardPermit ? new Date("2026-12-01T10:00Z") : now);
    expect(source).toMatchObject({ recurring: true, mode: "positive-only", coverage: "restrictions" });
    expect(rows.map(({ fips }) => fips)).toEqual(source.reportingFips);
    expect(rows.every(({ standing, status, scope, officialUrl }) =>
      standing && status === "restricted" && scope === "part" && officialUrl === source.officialUrl)).toBe(true);
  }
  const monterey = localFixtures.find(({ source }) => source.id === "ca-monterey-bay-backyard-season");
  expect(await monterey.parse(new Date("2026-12-01T08:00Z"))).toEqual([]);
  const permits = localFixtures.find(({ source }) => source.id === "ca-monterey-bay-backyard-permits");
  expect(await permits.parse()).toEqual([]);
  expect(await permits.parse(new Date("2026-12-01T08:00Z"))).toHaveLength(3);
  await expect(monterey.parse(now, "<h4>Backyard Burning is the burning of green waste material</h4>")).rejects.toThrow(/reviewed/i);
});

test("Monterey Bay accepts the same reviewed permit sentence as a heading", async () => {
  const { parse } = caLocalBurningRules.find(({ source }) => source.id === "ca-monterey-bay-backyard-permits");
  const html = readFileSync(new URL("./fixtures/county/mbard-permits-rule.html", import.meta.url), "utf8");
  const heading = html.replace("<p>", "<h4>").replace("</p>", "</h4>");
  const at = new Date("2026-12-11T15:00Z");
  await expect(parse(new Response(heading), at)).resolves.toEqual(await parse(new Response(html), at));
  await expect(parse(new Response(heading.replace("prior to any burning", "after burning")), at))
    .rejects.toThrow("reviewed local burning rule changed");
  await expect(parse(new Response(heading.replace("</h4>", "</h4>" + html.match(/<p>.*<\/p>/)[0])), at))
    .rejects.toThrow("Expected one reviewed HTML rule region");
});

test("the county pass produces scoped restrictions in all 58 California counties through the normal merge", async () => {
  const fixtures = [...dailyFixtures, ...localFixtures];
  expect(fixtures.map(({ source }) => source.id).sort()).toEqual(caCountySources.map(({ id }) => id).sort());
  expect(fixtures.every(({ source }) => SOURCES.includes(source))).toBe(true);
  const checked = now.toISOString();
  const inputs = await Promise.all(fixtures.map(async ({ source, parse }) => ({ source, rows: await parse(), checked })));
  const activeReports = inputs.slice(0, dailyFixtures.length).flatMap(({ rows }) =>
    rows.filter(({ validFrom }) => !validFrom || validFrom <= checked));
  expect(new Set(activeReports.map(({ fips }) => fips)).size).toBe(21);
  const { snapshot } = mergeSources(null, inputs, now);
  const results = countiesInState("CA").map(({ fips }) => statusFor(snapshot, fips, now.getTime()));
  expect(results).toHaveLength(58);
  expect(results.filter(({ status }) => status !== "restricted")).toEqual([]);
  expect(results.every(({ scope, countywide }) => scope === "part" && countywide === undefined)).toBe(true);
  expect(statusFor(snapshot, "06071", now.getTime()).orders).toEqual(expect.arrayContaining([
    expect.objectContaining({ officialUrl: countyFire.source.officialUrl, scope: "part" }),
  ]));
});

test("CA county publishers parse their fixtures below SPEED_LIMIT_MS p95", async () => {
  const fixtures = [...dailyFixtures, ...localFixtures];
  let slowest = { id: "", p95: 0 };
  for (const { source: { id }, parse } of fixtures) {
    for (let i = 0; i < 8; i++) await parse();
    const samples = [];
    for (let i = 0; i < 40; i++) {
      const start = process.threadCpuUsage();
      await parse();
      const { user, system } = process.threadCpuUsage(start);
      samples.push((user + system) / 1_000);
    }
    samples.sort((a, b) => a - b);
    if (samples[37] > slowest.p95) slowest = { id, p95: samples[37] };
  }
  console.log(`CA daily fixture parse p95 max ${slowest.p95.toFixed(3)} ms (${slowest.id})`);
  expect(slowest.p95).toBeLessThan(SPEED_LIMIT_MS);
});

test("Portola short notice needs a matching table and the adopted Zone 1 rule", async () => {
  const html = read("portola", "html", "2026-12-13");
  const rule = readFileSync(new URL("./fixtures/county/rule231-2026-12-13.pdf", import.meta.url));
  const verified = portolaSource(async () => new Bun.CryptoHasher("sha256").update(rule).digest("hex"));
  const today = new Date("2026-12-13T17:00Z");
  const rows = await verified.parse(new Response(html), today);
  expect(rows.map(r => r.expires)).toEqual(["2026-12-13", "2026-12-13", "2026-12-14", "2026-12-14"]);
  for (const row of rows) expect(row).toMatchObject({ scope: "part", scopeNote: expect.stringContaining("Zone 1") });
  await expect(verified.parse(new Response(html.replace(">YES<", ">NO<")), today)).rejects.toThrow("conflicting");
  await expect(portolaSource(async () => "changed").parse(new Response(html), today)).rejects.toThrow("rule changed");
  await expect(verified.parse(new Response(html), new Date("2026-12-15T08:01Z"))).rejects.toThrow("no current");
});

test("Portola's forecast notice bans only the named day and never reports the other days as allowed", async () => {
  const html = read("portola", "html", "2026-12-29");
  const rule = readFileSync(new URL("./fixtures/county/rule231-2026-12-13.pdf", import.meta.url));
  const verified = portolaSource(async () => new Bun.CryptoHasher("sha256").update(rule).digest("hex"));
  const parse = (day, input = html, source = verified) => source.parse(new Response(input), new Date(day));
  // December 27 is read on that day and the evening before.
  for (const day of ["2026-12-26T20:00Z", "2026-12-27T20:00Z"]) {
    expect(await parse(day)).toMatchObject([
      { fips: "06063", status: "ban", scope: "part", scopeNote: "Zone 1 outside City of Portola, outdoor residential burning", expires: "2026-12-27" },
      { fips: "06063", status: "restricted", scope: "part", scopeNote: "Greater Portola Zone 1, uncertified wood stoves", expires: "2026-12-27" },
    ]);
  }
  for (const day of ["2026-12-28T20:00Z", "2026-12-29T01:25Z", "2026-12-31T07:59Z"]) expect(await parse(day)).toEqual([]);
  await expect(parse("2026-12-31T08:00Z")).rejects.toThrow("no current dated decisions");
  const today = "2026-12-29T01:25Z";
  await expect(parse(today, html.replace(">NO<", ">YES<"))).rejects.toThrow("conflicting curtailment table");
  await expect(parse(today, html.replace("12/28, 12/29, and 12/30 are", "12/28 and 12/30 are"))).rejects.toThrow("conflicting curtailment table");
  await expect(parse(today, html, portolaSource(async () => "changed"))).rejects.toThrow("Zone 1 rule changed");
  await expect(parse(today, html.replace("not forecasted for curtailment.", "not forecasted for curtailment. 12/29 may change."))).rejects.toThrow("missing season or scope");
  await expect(parse(today, html.replace("not forecasted", "forecasted"))).rejects.toThrow("missing season or scope");
});
