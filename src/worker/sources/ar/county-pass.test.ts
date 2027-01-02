// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { manualPdf } from "../lib/pdf";
import { countyDecision } from "../../county-decision";
import { statusFor } from "../../lookup";
import { mergeSources } from "../merge";
import { arGarlandAlerts, arHotSpringsAlerts, arNashvilleAlerts, parseGarlandAlerts, parseHotSpringsAlerts, parseNashvilleAlerts } from "./county-alerts";
import {
  arBaxterStatus, arConwayStatus, arLittleRiverStatus, arLonokeStatus, arMillerStatus, arPulaskiStatus,
  arSalemStatus, arUnionStatus, arVanBurenStatus, parseBaxterStatus, parseConwayStatus, parseLittleRiverStatus,
  parseLonokeStatus, parseMillerStatus, parsePulaskiStatus, parseSalemStatus, parseUnionStatus, parseVanBurenStatus,
} from "./county-status";
import { arLocalRules } from "./local-rules";
import reviews from "../lib/local-reviews.json";

const captured = new Date("2026-11-25T05:45:00Z");
const modified = "Wed, 25 Nov 2026 00:03:48 GMT";
const file = (name: string, extension: string) => Bun.file(new URL(`./fixtures/${name}-2026-11-24.${extension}`, import.meta.url));
const html = (name: string) => file(name, "html").text();
const json = (name: string) => file(name, "json").json();
const [baxter, pulaski, lonoke, miller, union, littleRiver, littleRiverPdf, garland, garlandOrder, nashville,
  salem, conway, hotSprings, hotSpringsOrder] = await Promise.all([
  html("baxter-status"), html("pulaski-status"), json("lonoke-burn"), json("miller-status"),
  html("union-status"), html("little-river-status"), file("little-river-order", "pdf").arrayBuffer(),
  html("garland-active-alerts"), html("garland-order"), json("nashville-alerts"),
  html("salem-status"), html("conway-permits"), html("hot-springs-alerts"), html("hot-springs-order"),
]);
const vanBuren = await Bun.file(new URL("./fixtures/van-buren-home-2027-01-02.html", import.meta.url)).text();
const readLittleRiverOrder = () => manualPdf(new Response(littleRiverPdf));
const readGarlandOrder = async () => garlandOrder;

const pollers = [
  [arBaxterStatus, () => parseBaxterStatus(baxter, captured)],
  [arPulaskiStatus, () => parsePulaskiStatus(pulaski, captured, modified)],
  [arLonokeStatus, () => parseLonokeStatus(lonoke, captured)],
  [arMillerStatus, () => parseMillerStatus(miller, captured)],
  [arUnionStatus, () => parseUnionStatus(union, captured)],
  [arLittleRiverStatus, () => parseLittleRiverStatus(littleRiver, captured, readLittleRiverOrder)],
  [arGarlandAlerts, () => parseGarlandAlerts(garland, captured, readGarlandOrder)],
  [arNashvilleAlerts, () => parseNashvilleAlerts(nashville, captured)],
  [arSalemStatus, () => parseSalemStatus(salem, captured)],
  [arConwayStatus, () => parseConwayStatus(conway, captured)],
  [arHotSpringsAlerts, () => parseHotSpringsAlerts(hotSprings, captured, async () => hotSpringsOrder)],
  [arVanBurenStatus, () => parseVanBurenStatus(vanBuren, captured)],
] as const;

const ruleFixtures = await Promise.all(arLocalRules.map(async ({ source, parse }) => {
  const path = reviews[source.id]?.[2] ?? `ar/fixtures/${source.id.slice(3)}-2026-11-24.html`;
  const content = await Bun.file(new URL("../" + path, import.meta.url)).arrayBuffer();
  return [source, () => parse(new Response(content), captured)] as const;
}));

test("Arkansas county decisions retain county and city scope on the map", async () => {
  const checked = captured.toISOString();
  const inputs = await Promise.all(pollers.map(async ([source, parse]) => ({ source, rows: await parse(), checked })));
  const { snapshot } = mergeSources(null, inputs, captured);
  const answers = Object.fromEntries(Object.entries(snapshot.counties).map(([fips, row]) => [fips, countyDecision(row, +captured)]));
  expect(Object.fromEntries(Object.entries(answers).map(([fips, row]) => [fips, row.status]))).toEqual({
    "05005": "none", "05045": "restricted", "05051": "restricted", "05061": "restricted", "05081": "ban",
    "05085": "ban", "05091": "ban", "05119": "restricted", "05125": "restricted", "05139": "ban", "05141": "ban",
  });
  expect(answers["05051"].orders[0]).toMatchObject({ scopeNote: "Unincorporated Garland County", since: "2026-08-14" });
  expect(answers["05051"].orders.find(({ sourceId }) => sourceId === arHotSpringsAlerts.id)).toMatchObject({ scopeNote: "City of Hot Springs", validFrom: "2026-08-04T18:30:00.000Z" });
  expect(answers["05061"].orders[0]).toMatchObject({ scopeNote: "City of Nashville", officialUrl: "https://www.nashar.org/live_feeds/13727209" });
  expect(answers["05081"]).toMatchObject({ since: "2026-11-16", officialUrl: "https://lrcounty.org/news/" });
  expect(answers["05085"]).toMatchObject({ since: null, sourceUpdated: "2026-11-24T13:31:00.000Z" });
  expect(answers["05139"]).toMatchObject({ since: null, sourceUpdated: "2026-11-20T06:00:00.000Z" });
});

const vanBurenNotice = "Van Buren County is currently under a burn ban. Please follow local guidelines and help keep our community safe.";
const vanBurenSays = (text: string) => vanBuren.replace(vanBurenNotice, text);
const vanBurenSnapshot = (previous, now: Date, result) =>
  mergeSources(previous, [{ source: arVanBurenStatus, checked: now.toISOString(), ...result }], now).snapshot;

test("Van Buren reads the ban in the home page's announcement data", () => {
  expect(parseVanBurenStatus(vanBuren, captured)).toMatchObject([{
    status: "ban", county: "Van Buren County", sourceUrl: "https://www.vanburencountyar.gov/", officialUrl: "https://www.vanburencountyar.gov/",
  }]);
});

test("Van Buren ends the ban only on a clear lift, and the county then reads Unsure", () => {
  const banned = vanBurenSnapshot(null, captured, { rows: parseVanBurenStatus(vanBuren, captured) });
  expect(statusFor(banned, "05141", +captured).status).toBe("ban");
  for (const text of [
    "The burn ban has been lifted.",
    "Van Buren County is no longer under a burn ban.",
    "The Van Buren County burn ban has been lifted. Thank you for your cooperation.",
  ]) {
    const rows = parseVanBurenStatus(vanBurenSays(text), captured);
    expect(rows).toEqual([]);
    expect(statusFor(vanBurenSnapshot(banned, captured, { rows }), "05141", +captured).status).toBe("unknown");
  }
});

test("Van Buren fails on a missing, hidden or reworded notice", () => {
  const announcement = /"announcementBarSettings":\{.*?\}/;
  expect(vanBuren).toMatch(announcement);
  for (const page of [
    vanBuren.replace(announcement, '"other":{}'),
    vanBuren.replace('"style":1', '"style":2'),
    vanBuren.replace(/<script[\s\S]*<\/script>/, ""),
    vanBuren.replace('"siteTitle":"Van Buren County Arkansas"', '"siteTitle":"Another county"'),
    vanBuren.replace('"fullUrl":"/"', '"fullUrl":"/news"'),
    vanBurenSays("The courthouse is closed on Monday."),
    vanBurenSays("A burn ban is in effect for Van Buren County until further notice."),
    vanBurenSays("The burn ban has been lifted for campfires only."),
    vanBurenSays("The burn ban will be lifted on Monday."),
    vanBurenSays("The burn ban has not been lifted."),
    vanBurenSays("Cleburne County has lifted its burn ban."),
    vanBurenSays(`${vanBurenNotice} The burn ban has been lifted.`),
  ]) {
    expect(page).not.toBe(vanBuren);
    expect(() => parseVanBurenStatus(page, captured)).toThrow();
  }
});

test("Van Buren rejects an old copy, even one that says the ban is lifted, and turns Unsure after 18 hours", async () => {
  const original = globalThis.fetch;
  const requests: string[] = [];
  const serve = (body: string, age: number) => {
    globalThis.fetch = async (url, init) => {
      requests.push(String(url.url ?? url));
      expect(new Headers(init.headers).get("user-agent")).toStartWith("isthereaburnban.com status checker");
      return new Response(body, { headers: { "content-type": "text/html", date: new Date(Date.now() - age * 1000).toUTCString(), age: String(age) } });
    };
  };
  try {
    serve(vanBuren, 0);
    expect((await arVanBurenStatus.fetch({ now: captured })).rows).toMatchObject([{ status: "ban" }]);
    for (const body of [vanBuren, vanBurenSays("The burn ban has been lifted.")]) {
      serve(body, 107_914);
      await expect(arVanBurenStatus.fetch({ now: captured })).rejects.toThrow("stale or undated HTTP response");
    }
  } finally { globalThis.fetch = original; }
  expect(new Set(requests)).toEqual(new Set(["https://www.vanburencountyar.gov/"]));

  // A failed check keeps the last good rows.
  const rows = parseVanBurenStatus(vanBuren, captured);
  const at = (hours: number) => new Date(+captured + hours * 3_600_000);
  const failed = (hours: number) => vanBurenSnapshot(null, at(hours), { rows, lastGood: captured.toISOString(), error: "stale or undated HTTP response" });
  expect(statusFor(failed(17), "05141", +at(17)).status).toBe("ban");
  expect(statusFor(failed(19), "05141", +at(19)).status).toBe("unknown");
});

test("Miller ignores a switched-off notice and reports unknown, never an all-clear", async () => {
  const live = miller.content.rendered;
  const page = (rendered: string) => ({ ...miller, content: { ...miller.content, rendered } });
  const [notice] = live.match(/\[et_pb_text disabled_on=&#8221;off\|off\|off&#8221;[\s\S]*?\[\/et_pb_text\]/);
  expect(notice).toContain("Miller County is under a Burn Ban Until Further Notice");
  const off = notice.replace("disabled_on=&#8221;off|off|off&#8221;", "disabled_on=&#8221;on|on|on&#8221; disabled=&#8221;on&#8221;");

  const rows = await parseMillerStatus(page(live.replace(notice, off)), captured);
  expect(rows).toEqual([]);
  const { snapshot } = mergeSources(null, [{ source: arMillerStatus, rows, checked: captured.toISOString() }], captured);
  expect(statusFor(snapshot, "05091", +captured).status).toBe("unknown");

  // A live notice still counts, alone or beside a switched-off copy.
  await expect(parseMillerStatus(miller, captured)).resolves.toMatchObject([{ status: "ban" }]);
  await expect(parseMillerStatus(page(live.replace(notice, off + notice)), captured)).resolves.toMatchObject([{ status: "ban" }]);
  // Switching off the surrounding row hides the notice too.
  await expect(parseMillerStatus(page(live.replace("[et_pb_row ", "[et_pb_row disabled=&#8221;on&#8221; ")), captured)).resolves.toEqual([]);
  // A damaged block fails the check instead of hiding the rest of the page.
  await expect(parseMillerStatus(page(live.replace(notice, off.replace("[/et_pb_text]", ""))), captured)).rejects.toThrow("Unclosed");
});

test("the Salem and Conway notices apply to their own service areas", async () => {
  await expect(parseSalemStatus(salem.replace(/<p [^>]+>.*?<\/p>/, ""), captured)).resolves.toEqual([]);
  await expect(parseConwayStatus(conway, captured)).resolves.toMatchObject([{
    scopeNote: "City of Conway", validUntil: "2026-11-25T06:00:00.000Z",
  }]);
  await expect(parseConwayStatus(conway.replace(/<font [^>]+>.*?<\/font>/, ""), captured)).resolves.toEqual([]);
  const allowed = '<font color="green">Burning Allowed Today!</font>';
  await expect(parseConwayStatus(conway.replace(/<font [^>]+>.*?<\/font>/, allowed), captured)).resolves.toEqual([]);
  await expect(parseConwayStatus(conway.replace(/<font [^>]+>.*?<\/font>/, allowed.replace("Today", "After 3 PM")), captured)).rejects.toThrow("unrecognized");
  await expect(parseConwayStatus(conway.replace("<font ", `${allowed}<font `), captured)).rejects.toThrow("unrecognized");
});

test("each standing rule is recurring and produces only a scoped restriction", async () => {
  const checked = captured.toISOString();
  const inputs = await Promise.all(ruleFixtures.map(async ([source, parse]) => {
    expect(source).toMatchObject({ mode: "positive-only", recurring: true, scope: "part" });
    return { source, rows: await parse(), checked };
  }));
  const { snapshot } = mergeSources(null, inputs, captured);
  expect(Object.keys(snapshot.counties).sort()).toEqual(["05007", "05009", "05033", "05043", "05055", "05069", "05085", "05091",
    "05115", "05119", "05125", "05143", "05145"]);
  for (const county of Object.values(snapshot.counties)) {
    expect(countyDecision(county, +captured)).toMatchObject({ status: "restricted", scope: "part" });
  }
  const { parse } = arLocalRules.find(({ source }) => source.id === "ar-harrison-permit");
  const harrison = await html("harrison-permit");
  await expect(parse(new Response(harrison.replace("1538", "9999")), captured)).rejects.toThrow("rule changed");
  await expect(parse(new Response(harrison.replace("1687328", "1687329")), captured)).rejects.toThrow("identity");
});

test("a failed Baxter recheck withdraws the flag from the note too", async () => {
  const rows = await parseBaxterStatus(baxter, captured);
  const first = { source: arBaxterStatus, rows, checked: captured.toISOString() };
  const { snapshot } = mergeSources(null, [first], captured);
  expect(statusFor(snapshot, "05005", +captured).status).toBe("none");
  const later = new Date(+captured + 900_000);
  const failed = { ...first, checked: later.toISOString(), lastGood: first.checked,
    failedSince: later.toISOString(), error: "unreadable" };
  const result = statusFor(mergeSources(snapshot, [failed], later).snapshot, "05005", +later);
  expect(result.status).toBe("unknown");
  expect(result.note ?? "").not.toMatch(/ban is off/i);
  expect(statusFor(snapshot, "05005", +captured + arBaxterStatus.staleMs).status).toBe("unknown");
});

test("the Baxter flag distinguishes no county order from an unincorporated-area ban", async () => {
  await expect(parseBaxterStatus(baxter.replace("Is Off", "Is On"), captured)).resolves.toMatchObject([
    { status: "ban", scope: "part", scopeNote: "Unincorporated Baxter County" },
  ]);
  await expect(parseBaxterStatus(baxter + baxter, captured)).rejects.toThrow("one status section");
  await expect(parseBaxterStatus(baxter.replace("Is Off", "Unavailable"), captured)).rejects.toThrow("unrecognized");
});

test("county notices reject stale timestamps, changed documents and changed scope", async () => {
  const winter = new Date("2027-01-01T18:00:00Z");
  await expect(parsePulaskiStatus(pulaski, winter, modified)).rejects.toThrow("stale");
  await expect(parsePulaskiStatus(pulaski.replace(">ON<", ">OFF<"), captured, modified)).resolves.toEqual([]);
  await expect(parsePulaskiStatus(pulaski.replace("Burn Ban", "Burn Advisory"), captured, modified)).rejects.toThrow("changed");
  await expect(parseMillerStatus(miller, winter)).rejects.toThrow("stale");
  await expect(parseUnionStatus(union, winter)).rejects.toThrow("stale");
  await expect(parseLittleRiverStatus(littleRiver, winter, readLittleRiverOrder)).rejects.toThrow("stale");
  await expect(parseLittleRiverStatus(littleRiver, captured, async () => ({ sha256: "wrong" }))).rejects.toThrow("PDF changed");
  // The alert is still posted after 120 days, so the ban is unconfirmed and never just gone.
  await expect(parseGarlandAlerts(garland, winter, readGarlandOrder)).resolves.toMatchObject([{ status: "unknown", withheld: true, scopeNote: "Unincorporated Garland County" }]);
  await expect(parseGarlandAlerts(garland, captured, async () => garlandOrder.replace("all unincorporated areas", "all areas")))
    .rejects.toThrow("scope");
  await expect(parseGarlandAlerts(garland.replace('class="alert on"', 'class="alert off"'), captured, readGarlandOrder)).resolves.toEqual([]);
  const newerLift = garland.replace(/<\/ol>/, `<li><div class="alert on"><span class="date">November 24, 2026 8:00 AM</span>
    <h3><a href="/AlertCenter.aspx?AID=228">Garland County Burn Ban Lifted</a></h3></div></li></ol>`);
  await expect(parseGarlandAlerts(newerLift, captured, async () => { throw new Error("should not read the earlier order"); })).resolves.toEqual([]);
});

test("the Lonoke mirror needs a recent official report and never derives an all-clear", () => {
  expect(parseLonokeStatus({ ...lonoke, status: "none" }, captured)).toEqual([]);
  for (const lost of [{ unknownSince: lonoke.checked }, { status: "unknown" }]) {
    expect(parseLonokeStatus({ ...lonoke, ...lost }, captured)).toMatchObject([{ fips: "05085", status: "unknown", withheld: true }]);
  }
  expect(() => parseLonokeStatus({ ...lonoke, county: "Lincoln" }, captured)).toThrow();
  expect(() => parseLonokeStatus(lonoke, new Date("2026-11-26T18:00:00Z"))).toThrow("stale");
});

test("a newer city lift displaces the Nashville ban and an old reminder becomes unconfirmed", () => {
  const lift = { ...nashville.live_feeds[0], status: "The City of Nashville burn ban has been lifted." };
  const updated = { ...nashville, live_feeds: [lift, ...nashville.live_feeds.slice(1)] };
  expect(parseNashvilleAlerts(updated, captured)).toEqual([]);
  for (const status of ["UPDATE: BURN BAN LIFTED AS OF 11/23/2026. *****BURN BAN***** A burn ban has been issued.", "Nashville is no longer under a burn ban."]) {
    expect(parseNashvilleAlerts({ ...nashville, live_feeds: [{ ...lift, status }, ...nashville.live_feeds.slice(1)] }, captured)).toEqual([]);
  }
  // Age is no lift, and neither is wording nobody reviewed. Both leave the city unconfirmed.
  for (const status of ["The burn ban is no longer in effect.", "There is no burn ban in Nashville at this time.", "The City is no longer under the burn ban."]) {
    expect([status, parseNashvilleAlerts({ ...nashville, live_feeds: [{ ...lift, status }, ...nashville.live_feeds.slice(1)] }, captured)]).toEqual([status, []]);
  }
  for (const status of ["The state has lifted its burn ban, but the City of Nashville is still under one.", "Burn ban in effect now that the exemption has ended", "Judge lifts burn ban",
    "Burn ban lifted for recreational fires only", "Burn ban is over the entire city until further notice."]) {
    expect(parseNashvilleAlerts({ ...nashville, live_feeds: [{ ...lift, status }, ...nashville.live_feeds.slice(1)] }, captured)[0]).toMatchObject({ withheld: true });
  }
  const month = parseNashvilleAlerts(nashville, new Date("2026-12-06T18:00:00Z"));
  expect(month).toMatchObject([{ status: "unknown", withheld: true, scopeNote: "City of Nashville" }]);
  for (const status of ["The burn ban remains in effect.", "Burn ban issued effective today.", "The burn ban has not been lifted.",
    "A ban on all outdoor burning will remain in effect until further notice.", "The burn ban stays until it is lifted."]) {
    const rows = parseNashvilleAlerts({ ...nashville, live_feeds: [{ ...lift, status }, ...nashville.live_feeds.slice(1)] }, captured);
    expect([status, rows.every((row) => row.withheld)]).toEqual([status, true]);
    expect(rows.length).toBeGreaterThan(0);
  }
  expect(() => parseNashvilleAlerts({ ...nashville, live_feeds: [...nashville.live_feeds].reverse() }, captured)).toThrow("chronology");
  expect(() => parseNashvilleAlerts({ ...nashville, meta: { sections: [{ id: 42 }] } }, captured)).toThrow("section");
});

test("each Arkansas county status and rule fixture parses under SPEED_LIMIT_MS p95 thread CPU", async () => {
  for (const [source, read] of [...pollers, ...ruleFixtures]) {
    for (let i = 0; i < 8; i++) await read();
    const times: number[] = [];
    for (let i = 0; i < 32; i++) {
      const start = process.threadCpuUsage();
      await read();
      const { user, system } = process.threadCpuUsage(start);
      times.push((user + system) / 1_000);
    }
    times.sort((left, right) => left - right);
    const p95 = times[Math.ceil(times.length * 0.95) - 1];
    if (p95 >= SPEED_LIMIT_MS) throw new Error(`${source.id} used ${p95.toFixed(2)} ms CPU p95`);
  }
});

test("Union accepts only the dated December lift and publishes no all-clear", async () => {
  const lift = await Bun.file(new URL("./fixtures/union-lift-2026-12-13.html", import.meta.url)).text();
  const now = new Date("2026-12-13T15:00Z");
  await expect(parseUnionStatus(lift, now)).resolves.toEqual([]);
  await expect(parseUnionStatus(lift, new Date("2027-01-07T15:00Z"))).rejects.toThrow("stale report");
  // The lift cannot take effect before its own date, and the weekday must agree with the date.
  await expect(parseUnionStatus(lift, captured)).rejects.toThrow("future or undated lift");
  await expect(parseUnionStatus(lift.replace("Monday", "Tuesday"), now)).rejects.toThrow("future or undated lift");
  for (const page of [
    lift.replace("<p>&nbsp;</p>", "<p>Outdoor burning is prohibited starting Friday.</p>"),
    lift.replace("has been lifted", "has not been lifted"),
    lift.replace("for Union County", "for part of Union County"),
    lift.replace("Please take", "A new burn ban starts Friday. Please take"),
    lift.replace("<p>&nbsp;</p>", "<p>Union County is under a burn ban.</p>"),
  ]) {
    await expect(parseUnionStatus(page, now)).rejects.toThrow("unrecognized or ambiguous");
  }
  // The earlier ban notice still reports a ban while it is current.
  await expect(parseUnionStatus(union, captured)).resolves.toMatchObject([{ status: "ban" }]);
});

test("Little River verifies the December repeal without publishing an all-clear", async () => {
  const fixture = (ext: string) => Bun.file(new URL(`./fixtures/little-river-lift-2026-12-13.${ext}`, import.meta.url));
  const lift = await fixture("html").text();
  const now = new Date("2026-12-13T07:30Z");
  const read = async (url: string) => {
    expect(url).toContain("CO-2026-65R");
    return manualPdf(new Response(await fixture("pdf").arrayBuffer()));
  };
  await expect(parseLittleRiverStatus(lift, now, read)).resolves.toEqual([]);
  await expect(parseLittleRiverStatus(lift, captured, read)).rejects.toThrow("unverified");
  await expect(parseLittleRiverStatus(lift, now, readLittleRiverOrder)).rejects.toThrow("PDF changed");
  for (const page of [littleRiver, lift.replace("December 7", "December 8"),
    lift.replace("While outdoor", "A new burn ban applies. While outdoor")]) {
    await expect(parseLittleRiverStatus(page, now, read)).rejects.toThrow("unverified");
  }
});
