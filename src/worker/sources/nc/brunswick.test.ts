// @ts-nocheck -- bun test types aren't installed.
import { expect, test } from "bun:test";
import { brunswick, classifyBrunswickNotice, parseBrunswickCountyNews, parseBrunswickStatusPage } from "./brunswick";

const now = new Date("2026-12-14T01:57:00Z");
const LIFT_TITLE = "Local Burn Ban Lifted for Brunswick County as of December 4, 2026 ";
const LIFT_DESC = "The Fire Marshal’s Office has lifted a ban on all open burning within 100 feet of an occupied structure for the unincorporated areas within Brunswick County effective at noon on Friday, Dec. 4.";
const BAN_TITLE = "Burn Ban Issued for Brunswick County effective Monday, June 8";
const BAN_DESC = "The Brunswick County Fire Marshal is issuing a burn ban for the unincorporated areas within Brunswick County that will go into effect at 5 pm. Monday, June 8, 2026.";

// Reduced from https://www.brunswickcountync.gov/323/Burn-Ban-Open-Burning as served December 14, 2026 01:57 UTC.
const widget = (aid: string, title: string, desc: string, header = "Latest News: Fire Marhsal's Office") => `
<section class="widget widgetNewsFlash skin43"><header class="widgetHeader"><div><h3><a href="/CivicAlerts.aspx?CID=14">${header}</a></h3></div></header>
<div class="widgetBody"><ol class="semanticList"><li class="widgetItem" data-news-i-d="${aid}"><div class="text">
<h4 class="widgetTitle">	<a href="/CivicAlerts.aspx?AID=${aid}" target="_self">${title}</a>
</h4><div class="widgetDesc">
${desc}				<a href="/CivicAlerts.aspx?AID=${aid}" class="readOn">Read on...</a>
</div></div></li></ol></div></section>`;
const page = (body: string, archive = "Brunswick County Burn Ban Issued - June 8, 2026 at 5 p.m.") => `
<h1 id="versionHeadLine" class="headline">
Burn Ban / Open Burning		</h1>${body}
<h3 class="subhead2">2026 Burn Ban Notices</h3><ul><li><a href="https://www.brunswickcountync.gov/m/newsflash/Archive/Item/806?arcId=2263">${archive}</a></li></ul>
<ul><li>The <a href="/296/Fire-Marshal">Brunswick County Fire Marshal&apos;s Office</a> <strong>regulates</strong> all open burning activities <strong>within</strong> 100 feet of an occupied dwelling in the <strong>unincorporated areas</strong> of the county.</li></ul>`;

test("Brunswick's December 4 lift notice returns no rows", async () => {
  const html = page(widget("884", LIFT_TITLE, LIFT_DESC) + widget("884", LIFT_TITLE, LIFT_DESC, "News Flash"));
  expect(await parseBrunswickStatusPage(html, now)).toEqual([]);
});

test("Brunswick's raised widget headings read the same as the older ones", async () => {
  const raised = (html) => html.replace(/<h3><a([^]*?)<\/a><\/h3>/, '<h2 class="headerTitle"><a$1</a></h2>')
    .replace('<h4 class="widgetTitle">', '<h3 id="newsFlashItemHeader" class="widgetTitle">').replace("</h4>", "</h3>");
  expect(raised(widget("884", LIFT_TITLE, LIFT_DESC))).not.toContain("<h4");
  expect(await parseBrunswickStatusPage(page(raised(widget("884", LIFT_TITLE, LIFT_DESC))), now)).toEqual([]);
  expect(await parseBrunswickStatusPage(page(raised(widget("806", BAN_TITLE, BAN_DESC))), now)).toMatchObject([{ status: "ban", scope: "part", since: "2026-06-08" }]);
  await expect(parseBrunswickStatusPage(page(raised(widget("806", BAN_TITLE, BAN_DESC)).replace("AID=806", "AID=x")), now)).rejects.toThrow("news link");
});

test("Brunswick reports a scoped ban, never a countywide one", async () => {
  const [row, ...extra] = await parseBrunswickStatusPage(page(widget("806", BAN_TITLE, BAN_DESC)), now);
  expect(extra).toEqual([]);
  expect(row).toMatchObject({
    fips: "37019", status: "ban", scope: "part", since: "2026-06-08", documentId: "806",
    scopeNote: "Unincorporated areas, within 100 feet of an occupied structure",
    officialUrl: "https://www.brunswickcountync.gov/CivicAlerts.aspx?AID=806", sourceId: brunswick.id,
  });
});

test("Brunswick fails closed on drift, conflicts and stale or future notices", async () => {
  const lift = widget("884", LIFT_TITLE, LIFT_DESC);
  await expect(parseBrunswickStatusPage(page(lift, "Brunswick County Burn Ban Issued - Dec. 10, 2026 at 5 p.m."), now)).rejects.toThrow("conflicts");
  await expect(parseBrunswickStatusPage(page(lift + widget("884", LIFT_TITLE, "Different summary.", "News Flash")), now)).rejects.toThrow("disagree");
  await expect(parseBrunswickStatusPage(page(widget("884", LIFT_TITLE, LIFT_DESC.replace("within 100 feet of an occupied structure ", ""))), now)).rejects.toThrow("scope changed");
  await expect(parseBrunswickStatusPage(page(widget("901", "Fireworks safety", "Use caution.")), now)).rejects.toThrow("no Fire Marshal burn ban notice");
  await expect(parseBrunswickStatusPage(page(lift).replace("100 feet of an occupied dwelling", "the county"), now)).rejects.toThrow("scope changed");
  await expect(parseBrunswickStatusPage(page(widget("990", "Burn Ban Issued for Brunswick County", "A burn ban covers the county. Dec. 20, 2026.")), now)).rejects.toThrow("scope requires review");
  await expect(parseBrunswickStatusPage(page(widget("990", "Burn Ban Issued for Brunswick County", "Burn ban for the unincorporated areas effective Dec. 20, 2026."), ""), now)).rejects.toThrow("future-dated");
  await expect(parseBrunswickStatusPage(page(widget("400", "Burn Ban Issued", "Unincorporated areas, Feb. 27, 2025."), ""), now)).rejects.toThrow("too old");
});

test("Notice classification rejects ambiguous titles", () => {
  expect(() => classifyBrunswickNotice("Burn Ban Issued, then Burn Ban Lifted", LIFT_DESC)).toThrow("unrecognized");
  expect(() => classifyBrunswickNotice("Burn ban questions answered", "")).toThrow("unrecognized");
  // The county's own ban notices promise a later lift notice; that is not a lift.
  expect(classifyBrunswickNotice(BAN_TITLE, BAN_DESC + " Brunswick County will send out a notice when it is lifted.").kind).toBe("ban");
});

// Reduced from https://www.brunswickcountync.gov/CivicAlerts.aspx?CID=1 (redesigned News Flash) as served December 14, 2026.
const news = (title: string, preview: string, footer: string) => `
<div id="articles-category-1-header"><div class="col-8"><h2 class="fs-2">County News</h2></div>
<div class="col text-end category-count">2 <span>news items</span></div></div>
<ul id="list-articles-category-1">
<li id="list-articles-category-1-969"><h3 class="article-list-header"><a href="/m/newsflash/Home/Detail/969">Coastal Storm Update</a></h3>
<div class="article-preview"><p>Severe weather expected.</p></div>
<div class="article-list-footer"><div class="badge">County News</div><div class="fst-italic">Posted on December 13, 2026 </div></div></li>
<li id="list-articles-category-1-884"><h3 class="article-list-header"><a href="/m/newsflash/Home/Detail/884">${title}</a></h3>
<div class="article-preview"><p>${preview}</p></div>
<div class="article-list-footer"><div class="badge">County News</div><div class="fst-italic">${footer}</div></div></li></ul>`;
const LIFT_ARTICLE = `<h2 class="subhead1">Local Burn Ban Lifted for Brunswick County as of December 4, 2026</h2><p>PUBLIC NOTICE | Posted Dec. 4, 2026</p><p>BOLIVIA, N.C. &ndash; The Brunswick County Fire Marshal&rsquo;s Office has lifted a ban on all open burning within 100 feet of an occupied structure for the unincorporated areas within Brunswick County effective at noon on Friday, Dec. 4, 2026.</p><hr><h2 class="subhead1">Burn Ban Issued for Brunswick County effective Monday, June 8</h2><p>PUBLIC NOTICE | Posted June 8, 2026</p><p><strong>All burning within 100 feet of any structure is banned within the unincorporated areas of Brunswick County.</strong></p>`;

test("Brunswick's County News backup reads only the newest stacked update", async () => {
  const html = news("Local Burn Ban Lifted for Brunswick County as of December 4, 2026", LIFT_ARTICLE,
    "Posted on June 08, 2026 | Last Updated on December 04, 2026");
  expect(await parseBrunswickCountyNews(html, now)).toEqual([]);
  const ban = `<h2>${BAN_TITLE}</h2><p>PUBLIC NOTICE | Posted June 8, 2026</p><p>All burning within 100 feet of any structure is banned within the unincorporated areas of Brunswick County. Brunswick County will send out a notice when it is lifted.</p>`;
  expect((await parseBrunswickCountyNews(news(BAN_TITLE, ban, "Posted on June 08, 2026"), new Date("2026-06-09T12:00:00Z")))[0])
    .toMatchObject({ status: "ban", scope: "part", since: "2026-06-08", sourceUrl: "https://www.brunswickcountync.gov/CivicAlerts.aspx?CID=1" });
  await expect(parseBrunswickCountyNews(news("Local Burn Ban Lifted as of December 4, 2026", LIFT_ARTICLE,
    "Posted on June 08, 2026 | Last Updated on December 04, 2026"), now)).rejects.toThrow("does not match its title");
});

test("Brunswick polls the status page first and the County News page as a transport backup", () => {
  expect(brunswick).toMatchObject({ mode: "positive-only", scope: "part", reportingFips: ["37019"] });
});

test("an old backup cannot reinstate a past ban or act before the announced time", async () => {
  const ban = `<h2>${BAN_TITLE}</h2><p>PUBLIC NOTICE | Posted June 8, 2026</p><p>All burning within 100 feet of any structure is banned within the unincorporated areas of Brunswick County.</p>`;
  await expect(parseBrunswickCountyNews(news(BAN_TITLE, ban, "Posted on June 08, 2026"), now)).rejects.toThrow("recent confirmation");
  await expect(parseBrunswickStatusPage(page(widget("806", BAN_TITLE, BAN_DESC)), new Date("2026-06-08T11:00Z"))).rejects.toThrow("time review");
});
