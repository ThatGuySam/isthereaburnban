// @ts-nocheck -- bun test types are not installed.
import { expect, spyOn, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { statusFor } from "../../lookup";
import { countiesInState } from "../../counties";
import { extractHtml } from "../lib/html";
import { mergeSources } from "../merge";
import {
  coArapahoeFire, coBoulderFire, coDouglasFire, coElPasoFire, coEstesFire, coLarimerFire,
  parseArapahoeFire, parseBoulderFire, parseDouglasFire, parseElPasoFire, parseEstesFire, parseLarimerFire,
} from "./county-status";
import { coDenverAir, parseDenverAir } from "./denver-air";

const fixture = (name, ext = "html") => readFileSync(new URL(`./fixtures/${name}-2026-11-24.${ext}`, import.meta.url), "utf8");
const douglas = fixture("douglas-status", "json");
const elPaso = fixture("el-paso-status", "json");
const boulder = fixture("boulder-status");
const arapahoe = fixture("arapahoe-status");
const estes = fixture("estes-status");
const larimer = fixture("larimer-aegis", "json");
const denver = fixture("denver-air");
const now = new Date("2026-11-24T07:07:00Z");
const checked = now.toISOString();
const fixtures = [
  [coDouglasFire, () => parseDouglasFire(JSON.parse(douglas), now)],
  [coElPasoFire, () => parseElPasoFire(JSON.parse(elPaso), now)],
  [coBoulderFire, async () => parseBoulderFire(await extractHtml(boulder), now)],
  [coArapahoeFire, async () => parseArapahoeFire(await extractHtml(arapahoe), now)],
  [coEstesFire, async () => parseEstesFire(await extractHtml(estes, { links: true }), now)],
  [coLarimerFire, () => parseLarimerFire(JSON.parse(larimer), now)],
  [coDenverAir, async () => parseDenverAir(await extractHtml(denver), now)],
];

test("Colorado's published decisions preserve municipal, district, and air-quality boundaries", async () => {
  const inputs = await Promise.all(fixtures.map(async ([source, parse]) => ({
    source, rows: await parse(), checked, staleMs: source.staleMs,
  })));
  const { counties } = mergeSources(null, inputs, now).snapshot;
  expect(Object.keys(counties)).toHaveLength(9);
  expect(countiesInState("CO").reduce((counts, { fips }) => {
    counts[counties[fips]?.status ?? "unknown"]++;
    return counts;
  }, { restricted: 0, unknown: 0, ban: 0, none: 0 })).toEqual({ restricted: 8, unknown: 56, ban: 0, none: 0 });
  expect(counties["08035"].orders).toEqual([
    expect.objectContaining({ status: "unknown", scopeNote: expect.stringContaining("Larkspur and Castle Pines") }),
    expect.objectContaining({ status: "restricted", scopeNote: expect.stringContaining("at or below 7,000 feet") }),
  ]);
  expect(counties["08041"]).toMatchObject({
    status: "unknown", orders: [{ status: "unknown", scopeNote: expect.stringContaining("unincorporated El Paso County") }],
  });
  expect(counties["08069"]).toMatchObject({
    status: "restricted", scopeNote: "Estes Valley Fire Protection District", validFrom: "2026-09-04T14:00:00.000Z",
    orders: [{ status: "restricted" }, { status: "unknown" }],
  });
  expect(counties["08031"]).toMatchObject({ status: "restricted", validUntil: "2026-11-24T23:00:00.000Z" });

  const end = mergeSources(null, inputs, new Date("2026-11-24T23:00:00Z")).snapshot.counties;
  expect(end["08031"]).toBeUndefined();
  expect(end["08013"].status).toBe("unknown");
  expect(end["08069"].status).toBe("restricted");
  const stale = mergeSources(null, inputs, new Date("2026-11-25T07:07:01Z")).snapshot.counties;
  expect(Object.values(stale).every(({ status }) => status === "unknown")).toBe(true);
});

test("failed sheriff and district checks retire negative claims without lifting a current fire restriction", async () => {
  const later = new Date(+now + 3_600_000);
  const expired = new Date(+now + 24 * 3_600_000);
  const districtClear = estes.replace(/Stage 1\s+Restrictions/, "No Current Restrictions");
  const reports = [
    ...fixtures.filter(([source]) => source !== coDenverAir),
    [coEstesFire, async () => parseEstesFire(await extractHtml(districtClear, { links: true }), now)],
  ];
  let negativeReports = 0;
  for (const [source, parse] of reports) {
    const rows = await parse();
    const { fips, status } = rows[0];
    const first = { source, rows, checked, staleMs: source.staleMs };
    const { snapshot } = mergeSources(null, [first], now);
    expect(statusFor(snapshot, fips, +now).orders[0].label).toBe(rows[0].label);
    const failed = { ...first, checked: later.toISOString(), lastGood: checked, failedSince: later.toISOString(), error: "unreadable" };
    const view = statusFor(mergeSources(snapshot, [failed], later).snapshot, fips, +later);
    if (status === "restricted") {
      expect(view.status).toBe("restricted");
      continue;
    }
    negativeReports++;
    for (const answer of [view, statusFor(snapshot, fips, +expired)]) {
      expect(answer.status).toBe("unknown");
      expect(answer.orders ?? []).toHaveLength(0);
      expect(answer.note ?? "").not.toMatch(/lifted|lists no/i);
    }
  }
  expect(negativeReports).toBe(6);
});

// Simulated additions to the saved current-status sections, separate from stage guides.
test("Douglas rejects a second order between the lift and the stage guide", async () => {
  const data = JSON.parse(douglas);
  data.content.rendered = data.content.rendered.replace("Castle Pines.</span></h2>",
    "Castle Pines.</span></h2><h2>Stage 2 Fire Restrictions Are in Effect for Unincorporated Douglas County, Colorado. This includes Larkspur and Castle Pines.</h2>");
  await expect(parseDouglasFire(data, now)).rejects.toThrow();
});

test("El Paso cannot clear a restriction in the status banner or the current section", async () => {
  const stage = "Stage II Fire Restrictions are in effect.";
  const text = "There are no fire restrictions at this time.";
  await expect(parseElPasoFire(JSON.parse(elPaso.replace(text, stage)), now)).rejects.toThrow();
  const data = JSON.parse(elPaso);
  data.content.rendered = data.content.rendered.replace(/<p>There are no fire restrictions[^<]*<\/p>/, `$&<p>${stage}</p>`);
  await expect(parseElPasoFire(data, now)).rejects.toThrow();
});

test("Boulder rejects an additional prohibition before the seasonal guidance", async () => {
  const changed = boulder.replace("unincorporated Boulder County.</p>",
    "unincorporated Boulder County.</p><p>Stage 2 fire restrictions are in effect throughout unincorporated Boulder County.</p>");
  const parts = await extractHtml(changed);
  expect(() => parseBoulderFire(parts, now)).toThrow();
});

test("Arapahoe rejects a competing burn status table", async () => {
  const changed = arapahoe.replace("</table>",
    "</table><table><tr><td>Stage 2 Burn Ban<br />Effective 11-23-2026</td></tr></table>");
  const parts = await extractHtml(changed);
  expect(() => parseArapahoeFire(parts, now)).toThrow();
});

test("Estes keeps an active stage beside a second district line and rejects a lift beside one", async () => {
  const changed = estes.replace("Restrictions</strong></p>",
    "Restrictions</strong></p><p>ESTES VALLEY FIRE PROTECTION DISTRICT: Stage 2 Restrictions</p>");
  expect(changed).not.toBe(estes);
  expect(parseEstesFire(await extractHtml(changed), now)[0].status).toBe("restricted");
  const lifted = await extractHtml(changed.replace(/Stage 1\s+Restrictions/, "No Restrictions"));
  expect(() => parseEstesFire(lifted, now)).toThrow("unrecognized");
});

test("Estes reads the stage from its reviewed December 30 order and rejects any other order or page edition", async () => {
  const page = readFileSync(new URL("./fixtures/estes-status-2026-12-31.html", import.meta.url), "utf8");
  const pdf = readFileSync(new URL("./fixtures/estes-order-2026-12-30.pdf", import.meta.url));
  const starts = "2027-01-01T15:00:00.000Z";
  const parse = async (html, at) => parseEstesFire(await extractHtml(html, { links: true }), new Date(at));

  // The September order bars pile burning until the new one starts.
  const [september, january, ...extra] = await parse(page, "2026-12-31T18:30:00Z");
  expect(extra).toEqual([]);
  expect(september).toMatchObject({ status: "restricted", validFrom: "2026-09-04T14:00:00.000Z", validUntil: starts,
    label: "Stage 1 outdoor fire restrictions" });
  expect(september.note).toContain("bars unenclosed wood fires, pile burning");
  expect(january).toMatchObject({ status: "restricted", validFrom: starts, since: "2027-01-01", sourceUpdated: "2026-12-30" });
  for (const phrase of ["permanent enclosure", "approved Larimer County burn permit", "3 inches of snow", "under 10 mph", "Short-term rentals can't"]) {
    expect(january.note).toContain(phrase);
  }
  expect(await parse(page, starts)).toEqual([{ ...january, checked: starts }]);

  // One answer shows at a time, and it never lapses at the change.
  const rows = [september, january];
  for (const [at, note] of [["2026-12-31T18:30:00Z", september.note], ["2027-01-01T14:59:59Z", september.note], [starts, january.note]]) {
    const { snapshot } = mergeSources(null, [{ source: coEstesFire, rows, checked: "2026-12-31T18:30:00.000Z", staleMs: coEstesFire.staleMs }], new Date(at));
    const view = statusFor(snapshot, "08069", Date.parse(at));
    expect(view, at).toMatchObject({ status: "restricted", note });
  }

  for (const [from, to] of [
    ["last updated December 30, 2026", "last updated December 31, 2026"],
    ["/files/8b929c406/2026.12.30+EVFPD+Burn+Restrictions+-+Signed.pdf", "/files/0c0c0c0c0/2026.12.30+EVFPD+Burn+Restrictions+-+Signed.pdf"],
    ["<p class=\"wysiwym-callout", "<p>Restrictions lifted.</p><p class=\"wysiwym-callout"],
    ["</main>", '<a href="https://www.estesvalleyfire.org/files/1a1a1a1a1/New+Order.pdf">New order</a></main>'],
    [/<a class="traction-file" href="\/files\/8b929c406.*?<\/a>/, ""],
  ]) {
    const changed = page.replace(from, to);
    expect(changed).not.toBe(page);
    await expect(parse(changed, "2026-12-31T18:30:00Z"), String(from)).rejects.toThrow("needs review");
  }

  let order = pdf;
  const network = spyOn(globalThis, "fetch").mockImplementation(async (url) => String(url).endsWith(".pdf")
    ? new Response(order, { headers: { "content-type": "application/pdf" } }) : new Response(page));
  try {
    const context = { now: new Date("2026-12-31T18:30:00Z") };
    expect((await coEstesFire.fetch(context)).rows).toHaveLength(2);
    order = Buffer.concat([pdf, Buffer.from("\n")]);
    await expect(coEstesFire.fetch(context)).rejects.toThrow("signed order file changed");
  } finally { network.mockRestore(); }
});

test("Larimer rejects a new prohibition below the old county overview", () => {
  const data = JSON.parse(larimer);
  data.widgets.widget_1190.config.text += "<p>Stage 2 restrictions now in effect throughout the county.</p>";
  expect(() => parseLarimerFire(data, now)).toThrow();
});

test("Douglas and El Paso require the current county block and reject misleading education text", async () => {
  await expect(parseDouglasFire(JSON.parse(douglas.replace("updated on 9/17/2026", "updated on 11/25/2026")), now))
    .rejects.toThrow("status date");
  await expect(parseDouglasFire(JSON.parse(douglas.replace("HAVE BEEN LIFTED", "MIGHT BE LIFTED")), now))
    .rejects.toThrow("unrecognized restriction");
  await expect(parseDouglasFire(JSON.parse(douglas.replace("This includes Larkspur and Castle Pines.", "This includes one fire district.")), now))
    .rejects.toThrow("scope");
  const stage = JSON.parse(douglas.replace("STAGE 1 FIRE RESTRICTIONS HAVE BEEN LIFTED", "STAGE 2 FIRE RESTRICTIONS ARE IN EFFECT"));
  expect((await parseDouglasFire(stage, now))[0]).toMatchObject({ status: "ban", scope: "part" });
  const note = html => html.replace("These are the two stages", "Read the full order. These are the two stages");
  expect((await parseDouglasFire(JSON.parse(note(JSON.stringify(stage))), now))[0].status).toBe("ban");
  await expect(parseDouglasFire(JSON.parse(note(douglas)), now)).rejects.toThrow("unrecognized restriction");
  await expect(parseElPasoFire(JSON.parse(elPaso.replace("Current Fire Restrictions", "Fire Restrictions Guide")), now))
    .rejects.toThrow("status heading");
  const active = JSON.parse(elPaso.replace("<p>There are no fire restrictions at this time.​</p>", "<p>Stage I Fire Restrictions are in effect.</p>"));
  expect((await parseElPasoFire(active, now))[0]).toMatchObject({ status: "restricted", scope: "part" });
  // An added line cannot cancel an active stage.
  const added = JSON.parse(elPaso.replace("<p>There are no fire restrictions at this time.​</p>", "<p>Stage II Fire Restrictions in effect.</p><p>Effective at noon.</p>"));
  expect((await parseElPasoFire(added, now))[0].status).toBe("ban");
});

test("Boulder distinguishes a seasonal lift from four whole-day weather prohibitions", async () => {
  const parse = async html => parseBoulderFire(await extractHtml(html), now);
  const [row] = await parse(boulder);
  expect(row.status).toBe("unknown");
  for (const alert of ["Red Flag Warning", "High Wind Warning", "High Wind Watch", "Fire Weather Watch"]) {
    expect(row.note).toContain(alert);
    await expect(parse(boulder.replace(`<strong>${alert}</strong>`, "<strong>Different alert</strong>"))).rejects.toThrow("weather");
  }
  expect(row.note).toContain("midnight to midnight");
  await expect(parse(boulder.replace("midnight to midnight", "noon to midnight"))).rejects.toThrow("weather");
  await expect(parse(boulder.replace("not allowed anywhere", "allowed anywhere"))).rejects.toThrow("weather");
  const stage = boulder.replace("There are currently <strong>no</strong> fire restrictions in place in unincorporated Boulder County.",
    "Stage 2 fire restrictions are in effect throughout unincorporated Boulder County.");
  expect((await parse(stage))[0]).toMatchObject({ status: "ban", scope: "part" });
});

test("Boulder and Arapahoe distinguish current status, split geography, and unknown stages", async () => {
  const split = boulder.replace("There are currently <strong>no</strong> fire restrictions in place in unincorporated Boulder County.",
    "Stage 2 fire restrictions apply in western Boulder County.");
  const awaitedSplit = await extractHtml(split);
  expect(() => parseBoulderFire(awaitedSplit, now)).toThrow("geographic split");
  const unknown = await extractHtml(arapahoe.replace("No Burn Ban<br />Effective", "Stage 7 Burn Ban<br />Effective"));
  expect(() => parseArapahoeFire(unknown, now)).toThrow("unrecognized burn status");
  const future = await extractHtml(arapahoe.replace("9-21-2026", "11-25-2026"));
  expect(() => parseArapahoeFire(future, now)).toThrow("effective date");
});

test("Larimer rejects conflicting elevation widgets and Estes only maps the named district", async () => {
  const conflict = JSON.parse(larimer);
  conflict.widgets.widget_1142.config.text = "<p>Stage 1 applies below 6,000 feet.</p>";
  expect(() => parseLarimerFire(conflict, now)).toThrow("elevation-zone status");
  const wrongDistrict = await extractHtml(estes.replace("ESTES VALLEY FIRE PROTECTION DISTRICT:", "ROCKY MOUNTAIN NATIONAL PARK:"));
  expect(() => parseEstesFire(wrongDistrict, now)).toThrow("district restrictions");
  const future = await extractHtml(estes.replace("last updated September 4, 2026", "last updated November 26, 2026"));
  expect(() => parseEstesFire(future, now)).toThrow("update date");
});

test("CDPHE rejects expired or unfamiliar advisories, and a fresh clear yields no row", async () => {
  const parts = await extractHtml(denver);
  expect(() => parseDenverAir(parts, new Date("2026-11-24T23:00:00Z"))).toThrow("expired");
  expect(() => parseDenverAir(parts, new Date("2026-11-23T22:59:59Z"))).toThrow("future");
  const unknown = await extractHtml(denver.replace("Indoor Burning Restrictions in Effect", "Winter Advisory"));
  expect(() => parseDenverAir(unknown, now)).toThrow("unrecognized");
  const wrongRegion = await extractHtml(denver.replace("seven-county Denver-Boulder metropolitan area", "Front Range Region"));
  expect(() => parseDenverAir(wrongRegion, now)).toThrow("region");
  const clear = await extractHtml(denver
    .replace("Action Day for Visibility<br />Indoor Burning Restrictions in Effect", "No Advisories in Effect<br />No Indoor Burning Restrictions")
    .replace(/<p>An Action Day for Visibility.*?<\/p>/,
      "<p>No Advisories are in effect for the seven-county Denver-Boulder metropolitan area until at least 4 PM Tuesday, November 24, 2026.</p>"));
  expect(parseDenverAir(clear, now)).toEqual([]);
});

for (const [source, parse] of fixtures) {
  test(`${source.id} parses its real fixture in under SPEED_LIMIT_MS p95`, async () => {
    for (let i = 0; i < 20; i++) await parse();
    const samples: number[] = [];
    for (let i = 0; i < 120; i++) {
      const started = performance.now();
      await parse();
      samples.push(performance.now() - started);
    }
    samples.sort((a, b) => a - b);
    expect(samples[113]).toBeLessThan(SPEED_LIMIT_MS);
  });
}
