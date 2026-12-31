// @ts-nocheck -- bun test types are not installed; this file runs under Bun.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { FOREST_ALERT_CONFIGS, forestAlerts, isWatched, readForestAlertIndex, reviewForestAlerts } from "./forest-alerts";
import { liftBlocks } from "./lift-blocks";

// Replays captures from publishers on the blocked list.
let restoreBlocks;
beforeAll(() => { restoreBlocks = liftBlocks(); });
afterAll(() => restoreBlocks());

// Minimal markup copied from the 2026-12-14 01:57 UTC captures of the five alert indexes.
const card = ({ level, href, title, teaser, start, order }) => `
<li class="usa-card usa-card--flag wfs-alert-flag ${level}">
  <div class="usa-card__container">
    <header class="usa-card__header">
      <h3 class="alert_level--${level}">
        <a href="${href}">
<span>${title}</span>
        </a>
      </h3>
    </header>
    <div class="usa-card__body">
      ${teaser}
    </div>
    <footer class="usa-card__footer">
      <div class="grid-row">
        <div class="tablet:grid-col">
          <strong>Alert Start Date:</strong> ${start}
        </div>
        ${order ? `<div class="tablet:grid-col">
          <strong>Forest Order:</strong> ${order}
        </div>` : ""}
      </div>
    </footer>
  </div>
</li>`;

const legend = ["critical", "fire-restriction", "caution", "information"].map((level) => `
<li class="usa-card usa-card--flag wfs-alert-flag ${level}">
  <div class="usa-card__container">
    <header class="usa-card__header"><h3 class="alert_level--${level}"><span aria-hidden="true">${level}</span></h3></header>
    <div class="usa-card__body">Alert key text.</div>
  </div>
</li>`).join("");

const page = ({ forest, region = "", extra = "", options = true }) => `<html><body><main>
<div class="views-element-container">
<div class="js-view-dom-id-1 view__alerts view__alerts__alert_page">
  <h1 class="text-primary-dark margin-top-0">Alerts</h1>
  <div class="view__override-text margin-bottom-3"><p>Please be aware of these alerts.</p></div>
  <header>
    <div class="usa-accordion js-view-dom-id-2 view__alert-types view__alert-types__alert_types_embed">
      <h3 class="usa-accordion__heading"><button type="button">Alerts Key</button></h3>
      <div class="alerts-accordion usa-accordion__content" hidden><div class="alerts-accordion-inner"><ul class="usa-card-group">${legend}</ul></div></div>
      <h3 class="usa-accordion__heading"><button type="button">Region Alerts</button></h3>
      <div class="alerts-accordion usa-accordion__content" hidden><div class="alerts-accordion-inner"><ul class="usa-card-group flex-column">
        <div class="views-element-container"><div class="js-view-dom-id-3 view__alerts view__alerts__region_alerts_all">${region}</div></div>
        <div class="views-element-container"><div class="js-view-dom-id-4 view__alerts view__alerts__region_alerts_specific"></div></div>
      </ul></div></div>
    </div>
  </header>
  <h2>Forest Alerts</h2>
  <form class="views-exposed-form" action="/r01/nezperce-clearwater/alerts" method="get">
    <select name="field_alert_type_target_id" class="form-select usa-select">
      <option value="All" selected="selected">- Any -</option>
      <option value="55">Critical</option>
      ${options ? '<option value="56">Fire Restriction</option>' : ""}
    </select>
  </form>
  <div class="rows__container">
    <ul class="usa-card-group" style="padding: 0 .5rem;">${forest}</ul>
  </div>
  ${extra}
</div>
</div>
</main></body></html>`;

const nezPerce = FOREST_ALERT_CONFIGS.find(({ slug }) => slug === "nezperce-clearwater");
const okanogan = FOREST_ALERT_CONFIGS.find(({ slug }) => slug === "okanogan-wenatchee");
const losPadres = FOREST_ALERT_CONFIGS.find(({ slug }) => slug === "lospadres");

const mooseMountain = card({
  level: "critical", href: "/r01/nezperce-clearwater/alerts/moose-mountain-fire-area-closure",
  title: "Moose Mountain Fire Area Closure", teaser: "Numerous roads and trails are closed due to the Moose Mountain Fire",
  start: "September 11, 2026", order: "#01-17-53-26-008",
});
const whitePine = card({
  level: "caution", href: "/r01/nezperce-clearwater/alerts/white-pine-fire-scar-closure",
  title: "White Pine Fire Scar Closure", teaser: "This order is to protect public safety as the forest remediates the impact of the white pine fire",
  start: "June 5, 2026", order: "# 01-17-52-26-002 ",
});
const roadClosure = card({
  level: "critical", href: "/r01/nezperce-clearwater/alerts/road-100-closure", title: "Road 100 Closure",
  teaser: "Road 100 is closed for public safety.", start: "September 8, 2026", order: "# 01-17-55-26-004  ",
});
const regionCamping = card({
  level: "information", href: "/r01/alerts/northern-region-camping-target-restrictions-pallet-prohibition",
  title: "Northern Region Camping &amp; Target Restrictions, Pallet Prohibition",
  teaser: "This order defines the maximum length of occupation at a single location.", start: "August 1, 2025", order: "#R1-2025-01",
});
const stageOne = card({
  level: "fire-restriction", href: "/r01/nezperce-clearwater/alerts/stage-1-fire-restrictions",
  title: "Stage 1 Fire Restrictions", teaser: "Building, maintaining, or using a fire is prohibited except within developed sites.",
  start: "July 10, 2027", order: "#01-17-00-27-001",
});
const healthy = page({ forest: mooseMountain + roadClosure + whitePine, region: regionCamping });
const ok = (html) => new Response(html, { headers: { date: new Date().toUTCString(), "content-type": "text/html" } });

test("reads forest and region cards with normalized orders and dates", async () => {
  const cards = await readForestAlertIndex(healthy, nezPerce);
  expect(cards).toHaveLength(4);
  expect(cards.find(({ path }) => path.endsWith("white-pine-fire-scar-closure"))).toEqual({
    section: "forest", level: "caution", path: "/r01/nezperce-clearwater/alerts/white-pine-fire-scar-closure",
    title: "White Pine Fire Scar Closure", teaser: expect.stringContaining("white pine fire"),
    start: "2026-06-05", order: "01-17-52-26-002",
  });
  expect(cards.find(({ section }) => section === "region")).toMatchObject({
    title: "Northern Region Camping & Target Restrictions, Pallet Prohibition", order: "R1-2025-01",
  });
});

test("a reviewed wildfire-closure set is a no-positive baseline and never a county status", async () => {
  const cards = await readForestAlertIndex(healthy, nezPerce);
  expect(cards.filter(isWatched).map(({ path }) => path.split("/").pop()))
    .toEqual(["moose-mountain-fire-area-closure", "white-pine-fire-scar-closure"]);
  expect(reviewForestAlerts(nezPerce, cards)).toEqual([]);
});

test("a new restriction or termination is held for review with its alert URL", async () => {
  const added = await readForestAlertIndex(page({ forest: stageOne + mooseMountain, region: regionCamping }), nezPerce);
  expect(reviewForestAlerts(nezPerce, added).join(" ")).toContain("https://www.fs.usda.gov/r01/nezperce-clearwater/alerts/stage-1-fire-restrictions (new: Stage 1 Fire Restrictions, order 01-17-00-27-001)");

  // Use orders are watched even when their level and teaser avoid fire words.
  const useOrder = card({ level: "information", href: "/r01/nezperce-clearwater/alerts/area-use-restriction",
    title: "Area Use Restriction", teaser: "The acts listed in the full order are prohibited.", start: "May 1, 2027", order: "#01-17-00-27-002" });
  const listed = await readForestAlertIndex(page({ forest: useOrder + mooseMountain }), nezPerce);
  expect(reviewForestAlerts(nezPerce, listed).join(" ")).toContain("area-use-restriction (new");

  const termination = card({ level: "information", href: "/r01/nezperce-clearwater/alerts/termination-stage-1",
    title: "Termination of Stage 1", teaser: "Stage 1 is rescinded.", start: "September 20, 2027" });
  const ended = await readForestAlertIndex(page({ forest: termination + mooseMountain }), nezPerce);
  expect(reviewForestAlerts(nezPerce, ended).join(" ")).toContain("termination-stage-1 (new");
});

test("a reviewed alert whose order, date, level or title changes is held for review", async () => {
  for (const changed of [
    mooseMountain.replace("01-17-53-26-008", "01-17-53-26-018"),
    mooseMountain.replace("September 11, 2026", "July 2, 2027"),
    mooseMountain.replace(/critical/g, "fire-restriction"),
    mooseMountain.replace("<span>Moose Mountain Fire Area Closure", "<span>Moose Mountain Fire Area Closure and Campfire Ban"),
  ]) {
    const cards = await readForestAlertIndex(page({ forest: changed }), nezPerce);
    expect(reviewForestAlerts(nezPerce, cards).join(" ")).toContain("moose-mountain-fire-area-closure (changed since review)");
  }
});

test("real Okanogan termination is reviewed against its order identity", async () => {
  const termination = card({
    level: "fire-restriction", href: "/r06/okanogan-wenatchee/alerts/termination-stage-1-public-use-restrictions-and-campfire-ban",
    title: "Termination of Stage 1 Public Use Restrictions and Campfire Ban",
    teaser: "The Okanogan-Wenatchee National Forest is rescinding all Public Use Restrictions regarding the use of fire across the forest as September 18,  2026.",
    start: "June 19, 2026", order: "#06-17-00-2026-16",
  });
  const fireworks = card({ level: "fire-restriction", href: "/r06/alerts/fireworks-and-explosives-are-always-prohibited",
    title: "Fireworks and Explosives are always Prohibited", teaser: "Fireworks and explosives are always prohibited.", start: "March 23, 2026" });
  const html = page({ forest: termination, region: fireworks }).replace("/r01/nezperce-clearwater/alerts", "/r06/okanogan-wenatchee/alerts");
  expect(reviewForestAlerts(okanogan, await readForestAlertIndex(html, okanogan))).toEqual([]);
  const reissued = await readForestAlertIndex(html.replace("06-17-00-2026-16", "06-17-00-2027-09"), okanogan);
  expect(reviewForestAlerts(okanogan, reissued).join(" ")).toContain("(changed since review)");
});

test("real Los Padres campfire order with unmapped geography stays in review", async () => {
  const westCuesta = card({
    level: "fire-restriction", href: "/r05/lospadres/alerts/west-cuesta-fire-use-restrictions",
    title: "West Cuesta Fire Use Restrictions",
    teaser: "Prohibits building, maintaining, attending, or using a wood or charcoal campfire, or cooking fire, on National Forest System lands within the West Cuesta Fire Use Restriction Area.",
    start: "December 3, 2026", order: "#05-07-53-26-13",
  });
  const cards = await readForestAlertIndex(page({ forest: westCuesta }), losPadres);
  expect(reviewForestAlerts(losPadres, cards).join(" ")).toContain("https://www.fs.usda.gov/r05/lospadres/alerts/west-cuesta-fire-use-restrictions (new");
});

test("template drift, pagination and foreign links fail closed", async () => {
  const drifted = [
    healthy.replace('class="rows__container"', 'class="rows"'),
    page({ forest: mooseMountain, extra: '<ul class="js-pager__items"><li><a href="?page=1">Load more</a></li></ul>' }),
    page({ forest: mooseMountain, extra: '<nav class="usa-pagination"><a href="/r01/nezperce-clearwater/alerts?page=1">2</a></nav>' }),
    page({ forest: mooseMountain, options: false }),
    page({ forest: mooseMountain.replace("wfs-alert-flag critical", "wfs-alert-flag severe") }),
    page({ forest: mooseMountain.replace("Alert Start Date:", "Posted:") }),
    page({ forest: mooseMountain.replace("September 11, 2026", "Soon") }),
    page({ forest: mooseMountain.replace("/r01/nezperce-clearwater/alerts/", "/r01/clearwater/alerts/") }),
    page({ forest: mooseMountain + mooseMountain }),
    page({ forest: "" }),
    page({ forest: mooseMountain, extra: `<ul>${roadClosure}</ul>` }),
    "<html><body><h1>Alerts</h1></body></html>",
  ];
  for (const html of drifted) await expect(readForestAlertIndex(html, nezPerce)).rejects.toThrow("Nez Perce-Clearwater");
});

test("sources recover on the next healthy index and never emit rows from an accepted baseline", async () => {
  const source = forestAlerts.find(({ id }) => id === "id-usfs-nez-perce-clearwater-alerts");
  const fetch = globalThis.fetch;
  const replies = [ok(healthy.replace('class="rows__container"', 'class="rows"')), ok(healthy)];
  globalThis.fetch = async () => replies.shift();
  try {
    await expect(source.fetch({ now: new Date() })).rejects.toThrow("alerts index changed");
    expect(await source.fetch({ now: new Date() })).toEqual({ rows: [] });
  } finally {
    globalThis.fetch = fetch;
  }
});

test("exports the five reviewed candidate indexes as positive-only, part-scope sources", () => {
  expect(forestAlerts.map(({ sourceUrl }) => sourceUrl)).toEqual([
    "https://www.fs.usda.gov/r06/okanogan-wenatchee/alerts",
    "https://www.fs.usda.gov/r05/lospadres/alerts",
    "https://www.fs.usda.gov/r01/nezperce-clearwater/alerts",
    "https://www.fs.usda.gov/r05/klamath/alerts",
    "https://www.fs.usda.gov/r05/tahoe/alerts",
  ]);
  expect(new Set(forestAlerts.map(({ id }) => id)).size).toBe(5);
  for (const source of forestAlerts) {
    expect(source).toMatchObject({ mode: "positive-only", coverage: "restrictions", scope: "part" });
    expect(source.expectedFips).toBeUndefined();
    expect(source.reportingFips).toBeUndefined();
  }
});

test("a valid new order creates a review keyed to the evidence without publishing a ban", async () => {
  const source = forestAlerts.find(s => s.id === nezPerce.id);
  const original = globalThis.fetch;
  const read = async forest => {
    globalThis.fetch = async () => ok(page({forest}));
    const result = await source.fetch({now: new Date()});
    expect(result.rows).toEqual([]);
    expect(result.pendingReview.detail).toContain("stage-1-fire-restrictions");
    return result.pendingReview.key;
  };
  try {
    const key = await read(stageOne + mooseMountain);
    expect(await read(mooseMountain + stageOne)).toBe(key);
    expect(await read(stageOne.replace("developed sites", "designated campsites") + mooseMountain)).not.toBe(key);
  } finally {
    globalThis.fetch = original;
  }
});
