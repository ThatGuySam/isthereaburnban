// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { SPEED_LIMIT_MS } from "../../../../scripts/speed-limit";
import { readFileSync } from "node:fs";
import { ia, parse as parseState } from "../../adapters/ia";
import { statusFor } from "../../lookup";
import { civicPlusActiveAlerts } from "../lib/civicplus";
import { mergeSources } from "../merge";
import { SOURCES } from "../registry";
import { cedar, decatur, iaCountyBulletins, mills, pottawattamie } from "./county-status";

const now = new Date("2026-11-24T22:56:00Z");
const checked = now.toISOString();
const fixture = (county: string) => readFileSync(new URL(`./fixtures/${county}-2026-11-24.html`, import.meta.url), "utf8");
const evidence = new Map([
  [cedar, fixture("cedar")], [decatur, fixture("decatur")],
  [mills, fixture("mills")], [pottawattamie, fixture("pottawattamie")],
]);

test("Iowa's state layer requires a positive flag and never supplies an all-clear for null or missing counties", () => {
  const sample = JSON.parse(readFileSync(new URL("../../adapters/fixtures/ia.json", import.meta.url), "utf8"));
  sample.features.shift();
  const rows = parseState(sample, checked);
  const { snapshot } = mergeSources(null, [{ source: ia, rows, checked }], now);
  expect(ia.mode).toBe("positive-only");
  expect(snapshot.counties["19001"]).toBeUndefined();
  expect(snapshot.counties["19003"]?.status).toBe("unknown");
  expect(rows.every(({ status }) => status === "unknown")).toBe(true);
});

test("the four current county bulletins report explicit countywide negatives", async () => {
  for (const bulletin of iaCountyBulletins) {
    expect(SOURCES).toContain(bulletin.source);
    expect(bulletin.source.mode).toBe("full");
    const rows = await bulletin.parse(evidence.get(bulletin), now);
    // A full source without expectedFips is held to all 99 Iowa counties.
    expect(bulletin.source.expectedFips).toEqual(rows.map(({ fips }) => fips));
    expect(rows).toEqual([expect.objectContaining({
      state: "IA", scope: "county", status: "none", label: "No countywide burn ban reported", since: null,
      officialUrl: expect.stringContaining(new URL(bulletin.source.officialUrl).hostname),
    })]);
  }
});

test("Cedar requires a matching banner and an effective decision naming the county", async () => {
  const html = evidence.get(cedar);
  const order = html.replaceAll("No Burn Ban in Effect", "Burn Ban in Effect")
    .replace("there is no burn ban in place", "there is a burn ban in place");
  expect((await cedar.parse(order, now))[0]).toMatchObject({ status: "ban", since: "2026-03-06" });
  expect((await cedar.parse(order.replace("3/6/26", "12/6/26"), now))[0].status).toBe("unknown");
  expect((await cedar.parse(html.replace("there is no burn ban in place for Cedar County", "see your fire district"), now))[0].status).toBe("unknown");
  await expect(cedar.parse(html.replace('id="burnBanNotes"', 'id="rules"'), now)).rejects.toThrow("banner");
});

test("Decatur requires a countywide issuance or an explicit lift with valid chronology", async () => {
  const html = evidence.get(decatur);
  const withoutLift = html.replace("LIFTED:", "REMINDER:");
  expect((await decatur.parse(withoutLift, now))[0].status).toBe("unknown");
  expect((await decatur.parse(html.replace("3/3/2026", "1/3/2026"), now))[0].status).toBe("unknown");
  const issued = html.replace(/REQUESTED:.*?LIFTED: 3\/3\/2026(?:&nbsp;|\s)*2PM/s,
    "EFFECTIVE: 3/3/2026 2PM FOR ALL OF DECATUR COUNTY");
  expect((await decatur.parse(issued, now))[0]).toMatchObject({ status: "ban", since: "2026-03-03" });
  const added = issued.replace("DECATUR COUNTY</p>", "DECATUR COUNTY</p><p>Contact your local fire chief.</p>");
  expect(added).not.toBe(issued);
  expect((await decatur.parse(added, now))[0].status).toBe("ban");
});

test("CivicEngage reads the displayed posting time and archives leave Mills unconfirmed", async () => {
  const html = evidence.get(mills);
  expect(await civicPlusActiveAlerts(html, mills.source.sourceUrl)).toEqual([expect.objectContaining({
    title: "***Burn Ban Lifted***", published: "April 2, 2026 3:37 PM",
  })]);
  expect((await mills.parse(html, now))[0]).toMatchObject({
    fips: "19129", sourceUpdated: "2026-04-02T20:37:00.000Z",
    officialUrl: "https://www.millscountyiowa.gov/AlertCenter.aspx?AID=Burn-Ban-Lifted-49",
  });
  expect((await mills.parse(html.replace("alert on noBorder", "alert off noBorder"), now))[0].status).toBe("unknown");
  expect((await mills.parse(html.replace("April 2, 2026 3:37 PM", "April 2, 2027 3:37 PM"), now))[0].status).toBe("unknown");
});

test("Pottawattamie explicitly distinguishes countywide and partial coverage", async () => {
  const html = evidence.get(pottawattamie);
  const active = html.replace("There are currently no fire restrictions at this time.",
    "An open burning ban is in effect throughout Pottawattamie County.");
  expect((await pottawattamie.parse(active, now))[0].status).toBe("ban");
  expect((await pottawattamie.parse(active.replace("throughout Pottawattamie County", "for the Walnut Fire District"), now))[0].status).toBe("unknown");
  await expect(pottawattamie.parse(html + html, now)).rejects.toThrow("panel");
});

const warning = "Open burning is now prohibited throughout the county.";
const competing = [
  [cedar, evidence.get(cedar).replace("<p>IOWA CODE", `<p>${warning}</p><p>IOWA CODE`)],
  [decatur, evidence.get(decatur).replace("2PM</p>", `2PM</p><p>${warning}</p>`)],
  [pottawattamie, evidence.get(pottawattamie).replace("As a reminder", warning + " As a reminder")],
  [mills, evidence.get(mills).replace("</ol>", `
    <li><div class="alert on"><span class="date">April 3, 2026 3:37 PM</span>
      <h3><a href="/AlertCenter.aspx?AID=Emergency-50">Emergency order</a></h3>
      <p>${warning}</p></div></li></ol>`)],
];

for (const [bulletin, changed] of competing) {
  test(`${bulletin.source.id} withholds a countywide lift when another restriction appears`, async () => {
    const rows = await bulletin.parse(changed, now);
    const { snapshot } = mergeSources(null, [{ source: bulletin.source, rows, checked }], now);
    expect(statusFor(snapshot, rows[0].fips, +now).status).toBe("unknown");
  });
}

test("a second fire alert cannot hide an active Mills County ban", async () => {
  const active = evidence.get(mills).replace("***Burn Ban Lifted***", "Burn Ban")
    .replace(/Mills County has lifted the Open Burning Ban effective [^<]+/, "Open burning ban is in effect for all of Mills County effective April 2, 2026 3 PM.")
    .replace("</ol>", `<li><div class="alert on"><span class="date">April 3, 2026 3:37 PM</span>
      <h3><a href="/AlertCenter.aspx?AID=Red-Flag-50">Red Flag Warning</a></h3><p>Do not burn.</p></div></li></ol>`);
  expect((await mills.parse(active, now))[0].status).toBe("ban");
});

test("missing or stale Iowa bulletins cannot supply countywide all-clears", async () => {
  for (const [bulletin, html] of evidence) {
    await expect(bulletin.parse("<h1>Unavailable</h1>", now)).rejects.toThrow();
    const rows = await bulletin.parse(html, now);
    const { snapshot } = mergeSources(null, [{ source: bulletin.source, rows, checked }], now);
    expect(statusFor(snapshot, rows[0].fips, +now).status).toBe("none");
    expect(statusFor(snapshot, rows[0].fips, +now + 6 * 3_600_000).status).toBe("unknown");
    const later = new Date(+now + 900_000);
    const failed = { source: bulletin.source, rows, checked: later.toISOString(), lastGood: now.toISOString(),
      failedSince: later.toISOString(), error: "unreadable" };
    const result = statusFor(mergeSources(snapshot, [failed], later).snapshot, rows[0].fips, +later);
    expect(result.status).toBe("unknown");
    expect(result.note ?? "").not.toMatch(/lift|no active|no (?:countywide )?ban/i);
  }
});

test("Iowa county bulletin fixture parsers are well below the Worker CPU budget", async () => {
  for (const [bulletin, html] of evidence) {
    await bulletin.parse(html, now);
    const samples: number[] = [];
    for (let i = 0; i < 40; i++) {
      const start = process.cpuUsage();
      await bulletin.parse(html, now);
      const { user, system } = process.cpuUsage(start);
      samples.push((user + system) / 1_000);
    }
    samples.sort((a, b) => a - b);
    expect(samples[37]).toBeLessThan(SPEED_LIMIT_MS);
  }
});
