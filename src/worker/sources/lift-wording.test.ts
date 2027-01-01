// @ts-nocheck -- bun test types aren't installed.
// Posts a made-up notice through each real reader, above an older one. A ban nobody fully ended must never read as "nothing posted".
import { expect, test } from "bun:test";
import { parseGarlandAlerts, parseHotSpringsAlerts, parseNashvilleAlerts } from "./ar/county-alerts";
import { parseCrawfordCountyOrders } from "./il/crawford";
import { extractHtml } from "./lib/html";
import { limitsLift } from "./lib/withheld";
import { miCivicPlusNotices } from "./mi/civicplus-notices";
import { parseEastLansingFireNotices } from "./mi/east-lansing-news";
import { parseLaketownNotices, parseSolonNotices } from "./mi/local-notices";
import { miTownshipBulletins } from "./mi/township-bulletins";
import { parseOlmstedOrders } from "./mn/olmsted";
import { parseMountainViewAlerts } from "./mo/mountain-view";
import { parseNmStateParks } from "./nm/state-parks";
import { parseCarrollValley } from "./pa/carroll-valley";
import { tnGatlinburgPermitNotices } from "./tn/gatlinburg";
import { parseBrunswickNotices } from "./va/brunswick";
import { parseNottowayNews } from "./va/nottoway";
import { parseFranklinBurning } from "./vt/franklin";
import { waIslandFire } from "./wa/county-status";
import { parseMenomoneeNotices, parseVernonNotices } from "./wi/local-notices";

const NOW = new Date("2026-11-20T18:00:00Z");
type Post = { title: string; body: string; age: number };
const at = (age: number) => new Date(NOW.getTime() - age * 86400000 - 3600000);
const iso = (age: number) => at(age).toISOString().slice(0, 19);
const local = (age: number, tz = "America/New_York") => new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "long", day: "numeric" }).format(at(age));
const us = (age: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).format(at(age));
const e = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const wp = (site: string, posts: Post[], dated = false) => posts.map((p, i) => ({ id: 900 - i, date_gmt: iso(p.age), modified_gmt: iso(p.age), link: dated ? `${site}${at(p.age).toISOString().slice(0, 10).replaceAll("-", "/")}/p${i}/` : `${site}p${i}/`, title: { rendered: p.title }, content: { rendered: `<p>${e(p.body)}</p>` } }));
const rss = (title: string, origin: string, posts: Post[]) => `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title>${posts.map((p, i) => `<item><title>${e(p.title)}</title><link>${origin}/CivicAlerts.aspx?aid=${900 - i}</link><pubDate>${at(p.age).toUTCString()}</pubDate><description>${e(p.body)}</description></item>`).join("")}</channel></rss>`;
const article = (cat: string, p: Post, tz?: string) => `<html><body><div id="main-wrapper"><div class="article-header-content"><h1 class="article-header-title">${e(p.title)}</h1></div><span id="article-header-tag">${cat}</span><span id="article-header-date">Posted on ${local(p.age, tz)}</span><div class="article-content redesign-text">${e(p.body)}</div></div></body></html>`;
const byUrl = (posts: Post[], url: string) => posts[900 - Number(/(\d+)$/.exec(url)![1])];
const alerts = (url: string, posts: Post[]) => `<div id="x_divAlertCenterHeader"><h1>Alert Center</h1></div><div id="y_categoriesUpdatePanel"><ol class="alerts-list">${posts.map((p, i) => `<li><div class="alert on"><span class="date">${local(p.age, "America/Chicago")} 9:00 AM</span><h3><a href="/AlertCenter.aspx?AID=${900 - i}">${e(p.title)}</a></h3><p>${e(p.body)}</p></div></li>`).join("")}</ol></div>`;
const single = (p: Post) => `<div class="singleAlert"><div class="alert on"><span class="date">${local(p.age, "America/Chicago")} 9:00 AM</span><h3>${e(p.title)}</h3><p>${e(p.body)}</p></div></div>`;
type Reader = { run(posts: Post[], now?: Date): Promise<any[]>; ban: Omit<Post, "age">; lift: Omit<Post, "age">; body?: boolean };
const READERS: Record<string, Reader> = {
  solon: { run: async (p, now = NOW) => parseSolonNotices(wp("https://solonfire.org/", p), now), ban: { title: "Burn Ban in effect", body: "Due to the very dry weather, a burn ban is in effect. NO outdoor burning is allowed." }, lift: { title: "Burn Ban Lifted", body: "The burn ban has been lifted by the Fire Chief." } },
  laketown: { run: async (p, now = NOW) => parseLaketownNotices(wp("https://laketowntwp.org/", p), now), ban: { title: "Burn ban remains in effect, few chances of rain", body: "A burn ban remains in effect for Laketown Township and the area of Fillmore Township covered by the Graafschap Fire Department." }, lift: { title: "Burn ban lifted", body: "The burn ban has been lifted." } },
  crawford: { run: async (p, now = NOW) => parseCrawfordCountyOrders(wp("https://www.wtyefm.com/", p.map((x) => ({ ...x, body: `${x.body} Crawford County, Illinois.` })), true), now), ban: { title: "Countywide Burn Ban Now in Effect", body: "Crawford County authorities have issued a countywide burn ban. Crawford County Sheriff Bill Rutan says the ban does not include enclosed fires for cooking such as grills." }, lift: { title: "Countywide Burn Ban Lifted", body: "Crawford County authorities have lifted the recent burn ban. According to Crawford County Sheriff, Bill Rutan, rain fell." } },
  nashville: { run: async (p, now = NOW) => parseNashvilleAlerts({ live_feeds: p.map((x, i) => ({ id: 900 - i, author_name: "City of Nashville", publishing_at: at(x.age).toISOString(), status: [x.title, x.body].filter(Boolean).join(" ") })), meta: { sections: [{ id: 526976 }] } }, now), ban: { title: "The City of Nashville is under a burn ban.", body: "" }, lift: { title: "The burn ban has been lifted.", body: "" } },
  gatlinburg: { run: async (p, now = NOW) => {
      const list = `<div id="news-list">${p.map((x, i) => `<div class="page-container-item"><div class="article-info"><div class="title"><a href="/article/${900 - i}">${e(x.title)}</a></div></div><div class="article-date">${us(x.age)}</div></div>`).join("")}</div>`;
      const art = (x: Post) => `<div id="news-article"><div class="page-container-item"><div class="article-info"><h2>${e(x.title)}</h2><p>City of Gatlinburg</p><p>${us(x.age)}</p></div><div class="article-content"><p>${e(x.body || "x")}</p></div></div></div>`;
      const old = globalThis.fetch;
      globalThis.fetch = (async (u: any) => { const url = String(u.url ?? u); const r = new Response(url.includes("/article/") ? art(byUrl(p, url.replace(/\/$/, ""))) : list, { headers: { "content-type": "text/html", date: now.toUTCString() } }); return r; }) as any;
      const st = globalThis.setTimeout; (globalThis as any).setTimeout = (f: any, _ms: number, ...a: any[]) => st(f, 0, ...a); try { return (await tnGatlinburgPermitNotices.fetch({ now })).rows; } finally { globalThis.fetch = old; globalThis.setTimeout = st; } },
    ban: { title: "GFD suspends burn permits", body: "Burn permits will not be issued by the Gatlinburg Fire Department through Sunday, November 29." }, lift: { title: "GFD lifts burn ban", body: "Burn permits are available." } },
  olmsted: { run: async (p, now = NOW) => {
      const u = "/government/county-departments/sheriffs-office/sheriffs-office-news";
      const head = `<div class="page-content"><div class="node-header"><h1 class="title">`;
      const list = `${head}Sheriff's Office News</h1></div>${p.map((x, i) => `<article class="node--teaser"><a class="redirect" rel="bookmark" href="${u}/n-${900 - i}">${e(x.title)}</a><ul class="node-metadata"><li class="authored-on">${local(x.age, "America/Chicago")}</li></ul></article>`).join("")}</div>`;
      return parseOlmstedOrders(list, now, async (url: string) => { const x = byUrl(p, url); return `${head}${e(x.title)}</h1></div><div class="node-content"><ul><li class="authored-on">${local(x.age, "America/Chicago")}</li></ul><p>${e(x.body)}</p>${/has issued a burn ban/.test(x.body) ? "<ul><li>No open burning.</li><li>No recreational fires.</li></ul>" : ""}</div></div>`; }); },
    ban: { title: "Burn ban issued for Olmsted County", body: "Olmsted County Sheriff Kevin Torgerson has issued a burn ban for all of Olmsted County. The burn ban takes effect immediately and will remain in effect until further notice." },
    lift: { title: "Burn ban lifted", body: "Olmsted County Sheriff Kevin Torgerson has lifted the burn ban in Olmsted County at 8:00 a.m. on Thursday, November 19, 2026." } },
  carroll: { run: async (p, now = NOW) => parseCarrollValley(`<div id="articles-category-5-header"><h2>Borough News &amp; Announcement</h2><span class="category-count">${p.length} news items</span></div><ul id="list-articles-category-5">${p.map((x) => `<li><div class="article-list-header">${e(x.title)}</div><div class="article-preview">${e(x.body || "x")}</div><div class="article-list-footer"><span class="fst-italic">Posted on ${local(x.age)}</span></div></li>`).join("")}</ul>`, now),
    ban: { title: "Ban on Open Burning now in Effect", body: "An outdoor open burning ban is now in effect due to drought until further notice." }, lift: { title: "Burn Ban Lifted", body: "The burn ban has been lifted." } },
  battlecreek: { run: async (p, now = NOW) => miCivicPlusNotices[0].parse(rss("Battle Creek, MI - News Flash - Fire Department News", "https://www.battlecreekmi.gov", p), now, async (u: string) => article("Fire Department News", byUrl(p, u))), ban: { title: "Open burn ban in Battle Creek", body: "The City of Battle Creek has entered an open burn ban status." }, lift: { title: "Burn ban lifted", body: "The burn ban has been lifted." } },
  grandledge: { run: async (p, now = NOW) => miCivicPlusNotices[1].parse(rss("Grand Ledge, MI - News Flash - *Public Notices", "https://www.cityofgrandledge.com", p), now, async (u: string) => article("*Public Notices", byUrl(p, u))), ban: { title: "No burn permits", body: "The Grand Ledge Area Fire Dept. will not issue burn permits to City of Grand Ledge residents." }, lift: { title: "Burn ban lifted", body: "The burn ban has been lifted." } },
  menomonee: { run: async (p, now = NOW) => parseMenomoneeNotices(rss("Village of Menomonee Falls - News Flash - Safety Strategies", "https://www.menomoneefalls.gov", p), now, async (u: string) => article("Safety Strategies", byUrl(p, u), "America/Chicago")), ban: { title: "Burn Ban in Effect", body: "A burn ban is in place for the Village of Menomonee Falls. The Fire Chief has instituted a burn ban for the Village of Menomonee Falls until further notice." }, lift: { title: "Burn Ban Lifted", body: "The burn ban has been lifted." } },
  eastlansing: { run: async (p, now = NOW) => parseEastLansingFireNotices(rss("East Lansing, MI - News Flash -  News Releases", "https://www.cityofeastlansing.com", p), now, async (u: string) => article("News Releases", byUrl(p, u))), ban: { title: "ELFD Issues Open Burning Ban", body: "The Fire Department issued a ban on open burning. The ban is in effect until further notice for all property within the City of East Lansing, including recreational fires." }, lift: { title: "ELFD Lifts Burn Ban", body: "The ban was lifted." } },
  spencer: { run: async (p, now = NOW) => { const m = JSON.stringify; const html = `<div data-elementor-type="wp-page" data-elementor-id="319" class="elementor elementor-319"><h2>BURN PERMITS</h2>${p.map((x) => `<div class="elementor-widget-text-editor"><p>${e([x.title, x.body].filter(Boolean).join(" "))}</p></div>`).join("")}</div>`; return miTownshipBulletins[0].parse(html, now); }, ban: { title: "Burn ban in effect starting November 1, 2026 until further notice. No burn permits will be issued.", body: "" }, lift: { title: "Burn ban lifted.", body: "" } },
  garland: { run: async (p, now = NOW) => parseGarlandAlerts(alerts("", p), now, async (u: string) => single(byUrl(p, u))), ban: { title: "Garland County Burn Ban in Effect", body: "GARLAND COUNTY EXECUTIVE ORDER CC-26-11 whereas beginning this 1st day of November 2026, and ending upon authorization. A burn ban is hereby issued for all unincorporated areas of Garland County. BE IT SO ORDERED." }, lift: { title: "Garland County Burn Ban Lifted", body: "x" } },
  hotsprings: { run: async (p, now = NOW) => parseHotSpringsAlerts(alerts("", p), now, async (u: string) => single(byUrl(p, u))), ban: { title: "Burn Ban in Effect for the City of Hot Springs", body: "Beginning Thursday, November 5 at 8:00 a.m., a burn ban is in effect for the City of Hot Springs. The burn ban prohibits all controlled burning within city limits. The burn ban will be in effect as long as these conditions are present." }, lift: { title: "Burn Ban Lifted for the City of Hot Springs", body: "x" } },
  nmparks: { run: async (p, now = NOW) => parseNmStateParks(`<div id="page-title-container"><div class="PageTitle"><span>State Park Restrictions</span></div></div><div id="mainContentContainer"><main><table><tr><td class="bold"><a href="/SPD/ParksReportingPublicDisplay/WebDisplay/Detail/9">Coyote Creek</a></td></tr>${p.map((x) => `<tr><td style="text-align:left;"><span>${e([x.title, x.body].filter(Boolean).join(" "))}</span><span>Posting Dates: ${us(x.age)} - ongoing</span></td></tr>`).join("")}</table></main></div>`, now), ban: { title: "Stage II Fire Restrictions.", body: "All campfire use is prohibited." }, lift: { title: "Fire restrictions have been lifted.", body: "" } },
  nottoway: { run: async (p, now = NOW) => parseNottowayNews(`<div id="news-heading"><h2>COUNTY NEWS</h2></div><div id="news-tiny-carousel"><ul>${p.map((x) => `<li><span class="news-date">${us(x.age)}</span><span class="news-text">${e(x.title)}</span></li>`).join("")}</ul></div>`, now), ban: { title: "Burn Ban In Effect Until Further Notice", body: "" }, lift: { title: "Burn Ban Lifted", body: "" } },
  brunswick: { run: async (p, now = NOW) => parseBrunswickNotices(`<h2>PUBLIC NOTICES</h2>${p.map((x) => x.body ? `<h3>${e(x.title)}</h3><p>${e(x.body)}</p>` : `<p>${e(x.title)}</p>`).join("")}`, now), ban: { title: "🔥 COUNTY-WIDE BURN BAN — BRUNSWICK COUNTY 🔥", body: "Effective Thursday, November 5, 2026, at 12:00 noon, a county-wide burn ban will be in effect for Brunswick County. Dry conditions and wind can cause fires to spread quickly, putting homes, property, and lives at risk. Please do your part to keep our community safe by following the burn ban and helping spread the word. Thank you for helping protect our community and the first responders who serve you!" }, lift: { title: "The burn ban has been lifted.", body: "" } },
  franklin: { run: async (p, now = NOW) => parseFranklinBurning(await extractHtml(`<h1>Town of Franklin</h1>${p.map((x) => `<p>${e([x.title, x.body].filter(Boolean).join(" "))}</p>`).join("")}`), now), ban: { title: "A burn ban is in effect for the town of Franklin until further notice.", body: "" }, lift: { title: "The burn ban has been lifted.", body: "" } },
  mountainview: { run: async (p, now = NOW) => parseMountainViewAlerts(alerts("", p), now), ban: { title: "Burn Ban in Effect", body: "As of 11-5-2026 a burn ban is in effect until further notice." }, lift: { title: "Burn Ban Lifted", body: "x" } },
  island: { run: async (p, now = NOW) => waIslandFire.parse(new Response(rss("Island County, WA - News Flash - Burn Bans", "https://www.islandcountywa.gov", p)), now), ban: { title: "Level 2 Burn Ban", body: "Level 2 burn ban effective November 1, 2026" }, lift: { title: "Burn Ban Lifted - November 19, 2026", body: "" } },
};

function outcome(rows, now = NOW) {
  const live = rows.filter((row) => !(row.validFrom && row.validFrom > now.toISOString()) && !(row.validUntil && row.validUntil <= now.toISOString()));
  if (live.some(({ status }) => status === "ban" || status === "restricted")) return "ban";
  return live.some(({ withheld }) => withheld) ? "unsure" : "clear";
}
const outcomeAt = (rows, now) => rows ? outcome(rows, now) : "fails";
/** What the reader says: "ban", "unsure", "clear" (nothing posted), or "fails". */
async function read(name, posts, now = NOW) {
  let rows;
  try { rows = await READERS[name].run(posts, now); } catch { return "fails"; }
  return outcome(rows, now);
}
const NAMES = Object.keys(READERS);
/** Nottoway shows headlines only, and a reading of Franklin, Spencer, Brunswick or Nashville has no title apart from its text. */
const WITH_BODY = NAMES.filter((name) => !["nottoway", "franklin", "spencer", "brunswick", "nashville", "nmparks", "mountainview", "island"].includes(name));
/** New Mexico's parks list stage notices, and their own wording is tested below. */
const WITH_TITLE = NAMES.filter((name) => name !== "nmparks");

/** An undated page that shows a ban and a lift together can't be put in order. */
/** Mountain View takes its ban alert down when it ends, so an alert that is still up counts. */
const ONE_PAGE = { spencer: "fails", brunswick: "fails", franklin: "fails", nmparks: "unsure" };

const NOT_A_LIFT = [
  "Burn ban lifted for recreational fires only", "Burn ban partially lifted", "Burn Ban Lifted, except for open burning of brush",
  "Burn ban lifted for campfires. Open burning remains prohibited", "Burn ban lifted in the north district", "State burn ban lifted",
  "Burn ban lifted in neighboring county", "Statewide burn ban has been lifted; local ban remains in effect", "DNR lifts burn ban",
  "Burn ban has not been lifted", "Burn ban will not be lifted this week", "Chief declines to lift burn ban", "Burn ban not lifted despite rain",
  "Officials consider lifting burn ban", "Burn ban may be lifted Friday", "Burn ban to be lifted November 30", "Burn ban will be lifted soon",
  "When will the burn ban be lifted?", "Burn ban lifted?", "Is the burn ban lifted", "Burn ban temporarily lifted", "Burn ban lifted for the weekend",
  "Burn ban lifted until Sunday", "Burn ban suspended for Thanksgiving day", "Burn ban reinstated after being lifted", "Burn ban back in effect",
  "Burn ban lifted in error, still in effect", "Burn ban lift rescinded", "New burn ban replaces one lifted Monday", "Burn ban reduced to Stage 1",
  "Burn ban was lifted zone 3", "Burn ban ended December 1, 2026", "Burn ban has been lifted Monday, November 30, 2026",
];
const NEW_BAN = [
  "Burn ban until further notice", "No burning until further notice", "Open burning prohibited until further notice", "All outdoor burning is prohibited",
  "Outdoor burning banned", "Ban on open burning", "Burning ban issued", "Burn permits suspended", "Burning permits are suspended until further notice",
  "No burn permits will be issued", "No open burning allowed until further notice", "Open burning not allowed", "Campfires and open burning are not permitted",
  "Fire ban in effect", "Fire restrictions in effect", "Burn ban extended", "Burn ban remains in place until lifted", "Chief bans all outdoor burning",
  "Emergency order prohibits open burning", "Do not burn: extreme fire danger", "No campfires until further notice",
  "Burn-ban in effect", "Burnban in effect", "No recreational fires", "Burn permits on hold", "Burn permits unavailable", "Outdoor burning halted",
  "Open burning closed", "Burning moratorium in effect", "Moratorium on open burning", "No-burn order issued", "County no longer allows burning",
];
const LIMITED_BODY = [
  "The burn ban has been lifted for recreational fires only. Open burning is still prohibited.",
  "The burn ban has been lifted for campfires. All other burning remains banned until further notice.",
  "The statewide burn ban has been lifted. Our local burn ban remains in effect.",
  "The burn ban will be lifted Monday, November 30, 2026.",
  "The burn ban has been lifted until Sunday, when it will resume.",
  "The burn ban is lifted as of Monday, November 30, 2026.", "The burn ban will expire at midnight Friday, November 27.",
  "The burn ban will be lifted 8 a.m. Monday.", "The burn ban will be lifted as of December 1.",
  "The burn ban has been lifted for backyard fire pits.", "The burn ban has been lifted for residents inside city limits.",
  "The burn ban has been lifted in Zone 3.", "The burn ban has been lifted with the following restrictions: no brush piles.",
  "The burn ban has been lifted. Stage 1 fire restrictions now apply.", "The burn ban has been lifted. Permits for brush piles remain suspended.",
  "The burn ban has been lifted overnight and resumes tomorrow.", "The burn ban has been lifted from 5 p.m. to midnight.",
  "The county has lifted its burn ban. The city ban continues.", "The State of Michigan has lifted its burn ban.",
  "The forest service has lifted its burn ban.",
  // The same sentence lifts the ban and keeps part of it.
  "The burn ban has been lifted, but brush burning is not allowed.", "The burn ban has been lifted, but open burning is prohibited.",
  "The burn ban has been lifted, but this does not include open burning.", "The burn ban has been lifted, however residents may not burn brush.",
  "The burn ban has been lifted, but burn permits are not being issued.", "The burn ban has been lifted for the county, but does not apply to the city.",
  "The burn ban has been lifted but may return Monday.", "The burn ban has been lifted if you have a permit.",
  "If you have a burn permit, the burn ban has been lifted.",
  "The burn ban has been lifted on private property.", "The burn ban has been lifted within city limits.", "The burn ban has been lifted at campgrounds.",
  "The burn ban has been lifted to allow campfires.", "The burn ban has been lifted through Sunday.", "The burn ban has been lifted during daylight hours.",
  "The burn ban has been lifted in Ottawa County.", "The burn ban has been lifted; however, residents may not burn brush.",
  "The burn ban has been lifted. Stage 1 restrictions are in effect.", "The burn ban has been lifted. We are now in Stage 1.",
  "The burn ban has been lifted. No permits will be issued.", "The burn ban has been lifted in the city. County residents are still under a ban.",
  "The burn ban has been lifted for city residents.", "The burn ban has been lifted for county parks.", "The burn ban has been lifted in city parks.",
  "The burn ban has been lifted for the town of Smithville.", "The burn ban has been lifted for the season in Nelson Township.",
  "The burn ban has been lifted. The seasonal ban remains.", "The burn ban has been lifted. The regular ban continues.",
  "The burn ban has been lifted. A new ban starts Saturday.", "The burn ban has been lifted. Another burn ban begins Saturday.",
  "The burn ban has been lifted and permits may be obtained at the fire hall for campfires.",
  "If you have questions about the brush burning that is still banned call us, the burn ban has been lifted.",
  // Not yet.
  "The order is lifted effective December 1, 2026.", "The burning order will be lifted December 1, 2026.", "The suspension of burn permits will be lifted on December 1.",
  "The burn permit suspension ends December 1, 2026.", "The burn ban is lifted effective March 1.", "The burn ban has been lifted as of February 1.",
  "The burn ban hasn't been lifted.", "The burn ban has yet to be lifted.", "The burn ban was never lifted.", "The board rejected a request to lift the burn ban.",
  "The burn ban has not officially been lifted.", "The burn ban is not fully lifted.", "The board did not vote to lift the burn ban.",
  "The chief does not plan to lift the burn ban.", "The burn ban could soon be fully lifted.",
  "The burn ban will be lifted Monday, according to a November 18 release.", "The burn ban will be lifted this weekend (posted November 19).",
  "The burn ban is lifted effective Dec. 1, 2026.", "The burn ban will be lifted Dec. 1.", "The chief has lifted the burn ban effective December 1, 2026.",
  "The burn ban is lifted effective November 30th, 2026.", "The burn ban is lifted (effective November 30, 2026).", "Effective November 30, 2026, the burn ban is lifted.",
  "The burn ban is lifted effective 11/30.", "The burn ban is lifted effective Monday.", "The burn ban is lifted effective tomorrow.", "The burn ban ends Monday.",
  "The burn ban will be lifted by Monday.", "The burn ban will be lifted June 1.",
  "The burn ban is lifted beginning the 30th of November.", "Effective 30 November 2026, the burn ban is lifted.", "As of this coming Saturday, the burn ban is lifted.",
  "The Board will vote on lifting the burn ban at its next meeting.", "The lifting of the burn ban has been postponed.",
  // A sentence of its own keeps some burning closed.
  "The burn ban has been lifted; however, open burning is prohibited whenever humidity is below 30 percent.",
  "The burn ban has been lifted. Large brush piles may not be burned until further notice.", "The burn ban has been lifted. No open burning is allowed on weekdays.",
  "The burn ban has been lifted. Burn piles are not permitted at this time.", "The burn ban has been lifted. Fireworks and brush fires continue to be prohibited.",
  "The burn ban has been lifted. We are still not issuing burn permits.", "The burn ban has been lifted. All open burning other than campfires is suspended.",
  "The burn ban has been lifted. Open burning is not recommended and no permits are being issued.", "The burn ban has been lifted. Burning season is closed until March 15.",
  "The burn ban has been lifted. The winter air quality no-burn season is in effect through February.", "The burn ban has been lifted. Open burning season doesn't start until December 1.",
  "Effective immediately, no open burning. The earlier ban was lifted on November 3.", "The burn ban has been lifted. No burning of trash, leaves or brush is allowed.",
  "The burn ban has been eased. Residents may use fire pits.", "The burn ban has been lifted everywhere but the lakefront.",
  // The ban came back.
  "The burn ban has been lifted. UPDATE: The burn ban is back on.", "Burn ban lifted Monday. Burn ban reissued Tuesday.",
  "After being lifted on November 5, the burn ban has been put back in place.", "The burn ban has been lifted, then re-established because of high winds.",
  "The ban lifted earlier this week is once again active.",
  "The burn ban was lifted November 2. It has been reinstated and may last several weeks.",
  "The burn ban was lifted November 2. The ban is back on, so if you see a fire call 911.",
  "The burn ban was lifted November 2. The chief has put the ban back into place.",
  "The burn ban lifted last week is once again in force.",
  "The burn ban was lifted November 2. The Fire Chief has reissued the burn ban due to dry conditions.", "The burn ban has been lifted. Debris burning is postponed until conditions improve.",
  "The burn ban has been lifted. Please wait to burn brush until after Thursday's rain.", "The ban on campfires has been lifted.",
  "The burn ban has been lifted. Propane fire pits and grills are the only fires allowed.", "The burn ban will be lifted after this weekend's rain.",
  "The burn ban is expected to be lifted following rain on Friday.",
  "Starting November 30, the burn ban is no longer in effect.",
  "The burn ban is no longer in effect as of November 30, 2026.",
  "The burn ban will be over on November 30.",
  "The burn ban has been lifted by the Fire Chief effective 6 p.m. Saturday.",
  "The Fire Chief will lift the burn ban at 8 a.m. Friday.",
  "The burn ban has been lifted effective the first Monday in January.",
  "The burn ban has been lifted. Burn permits will be issued beginning Monday, November 30.",
  "The burn ban has been lifted. Residents may begin burning on Saturday, November 28.",
  "The burn ban has been lifted. Burning may resume Saturday.",
  "The burn ban has been lifted. Burn permits will be available again next week.",
  "The burn ban has been lifted and burn permits may be obtained at Station 2 Monday.",
  "The burn ban has been lifted. Due to windy conditions, no burning is allowed today.",
  "The burn ban has been lifted. Burning of trash, limbs and stumps is prohibited until further notice.",
  "The burn ban has been lifted. Burn permits are suspended through Friday due to windy weather.",
  "The burn ban has been lifted. Only campfires and recreational fires are allowed at this time.",
  "The burn ban has been lifted. At this time burning is limited to campfires and cooking fires.",
  "The burn ban has been lifted. Campfires are allowed but all other fires are illegal.",
  "The burn ban has been lifted. Open burning is still restricted.",
  "The burn ban has been lifted. Please refrain from burning brush piles until we receive more rain.",
  "The burn ban has been lifted. Please don't burn brush or leaves until further notice.",
  "The burn ban has been lifted. Residents are asked not to burn leaves this week.",
  "The burn ban has been lifted. The ban is still on for brush piles.",
  "The burn ban has been lifted. This does not include the lake area.",
  "The ban on recreational fires has been lifted.",
  "The burn ban has been lifted and replaced with a restriction on brush burning.",
  "Burn ban level 2 has been lifted. Level 1 is in effect.",
  "Newaygo County commissioners have lifted the burn ban.",
  "The burn ban in Newaygo County has been lifted.",
  "The Tennessee Department of Agriculture has lifted the burn ban.",
  "We are working with the Fire Chief to get the burn ban lifted.",
  "We anticipate the burn ban being lifted later this week.",
  "Reports that the burn ban has been lifted are false.",
  "The Fire Chief has asked the Board to lift the burn ban.",
  "The Board tabled the motion to lift the burn ban.",
  "The Fire Chief intends to lift the burn ban Friday.",
  "The Fire Chief has recommended lifting the burn ban.",
  "The burn ban was lifted Monday. Because wind could spread a fire, the burn ban has been reinstated.",
];
/** Ordinary sentences that publishers add to a real, full lift. */
const PLAIN_BODY = [
  "The burn ban has been lifted, but residents should still use caution.", "The burn ban has been lifted and burn permits may now be obtained at Town Hall.",
  "The burn ban has been lifted. If you have questions about the burn ban being lifted, call the fire department.",
  "The burn ban has been lifted. Thank you to everyone who followed it. You should call before you burn.",
  "The burn ban has been lifted effective November 10, 2026. Normal permit rules remain in effect.",
  "The burn ban has been lifted with the recent rain, and permits are available through December 31.",
  "The burn ban has been lifted for all residents.", "The burn ban has been lifted. Burn permits expire December 31, 2026.",
  "The burn ban has been lifted. The open burning season ends on November 30.", "The burn ban has been lifted. Normal burning restrictions apply.",
  "The burn ban was lifted May 15.", "The burn ban has been lifted. Please do not burn trash.", "The burn ban has been lifted. You may not burn trash or plastics.",
  "The burn ban has been lifted. As always, do not burn on windy days.", "The burn ban has been lifted. Burn permits are not required for campfires.",
  "Due to the weekend rain, the burn ban has been lifted.", "The burn ban has been lifted thanks to rain this weekend.", "The burn ban has been lifted and residents may burn again.",
  "The burn ban has been lifted by the Fire Chief, and residents may resume burning with a permit.", "The burn ban has been lifted and leaf pickup continues through December 4.",
  "The burn ban has been lifted in the area.",
  "The Fire Chief has lifted the burn ban.", "Due to recent rain, the Fire Department has lifted the burn ban.", "Drought conditions have eased and the burn ban has been lifted.",
  "As of November 9, 2026 the temporary burn ban has been officially lifted.", "The burn ban has been lifted for all outdoor burning, including campfires and burn barrels.",
  "The seasonal burn ban has been lifted for the year.", "The burn ban has been lifted. The ban may be reinstated if dry conditions return.",
  "The burn ban has been lifted. Burning trash, tires or treated lumber is never allowed.", "The burn ban has been lifted. Fires may not be left unattended.",
  "The burn ban has been lifted. Permits that were suspended are valid again.", "The burn ban has been lifted. No permits are required for campfires.",
  "The burn ban has been lifted. Burn permits are no longer suspended.", "The burn ban has been lifted. Should the ban be reinstated, we will post it here.",
  "The burn ban has been lifted. The ban will be put back in place if it gets dry.",
  "The burn ban has been lifted. Open burning without a permit is prohibited.",
  "The burn ban has been lifted. Permits suspended during the ban are now active.",
  "The burn ban has been lifted. Burning is no longer prohibited.",
  "The burn ban has been lifted. No fires were reported over the weekend.",
  "The burn ban has been lifted. Another burn ban could be issued if conditions become dry again.",
  "The burn ban that prohibited all outdoor burning has been lifted.",
  "The burn ban has been lifted and normal burning rules are back in effect.",
  "The burn ban has been lifted for all types of burning.",
  "The burn ban in place since June 15 has been lifted.",
  "The burn ban reinstated on October 19 has been lifted.",
];
/** Every place each reader wrongly says nothing is posted. */
async function wrongClears(names, texts, posts) {
  const wrong = [];
  for (const name of names) for (const age of [1, 20, 40]) for (const text of texts) {
    if (await read(name, posts(READERS[name], text, age)) === "clear") wrong.push(`${name}, ${age} days: ${text}`);
  }
  return wrong;
}

test.each(NAMES)("%s: its own ban shows, and its own plain lift ends it", async (name) => {
  const { ban, lift } = READERS[name];
  expect([name, await read(name, [{ ...ban, age: 1 }, { ...lift, age: 4 }])]).toEqual([name, ONE_PAGE[name] ?? "ban"]);
  expect([name, await read(name, [{ ...lift, age: 1 }, { ...ban, age: 4 }])]).toEqual([name, ONE_PAGE[name] ?? (name === "mountainview" ? "ban" : "clear")]);
  expect([name, await read(name, [{ ...lift, age: 1 }])]).toEqual([name, "clear"]);
});
test("a title that is no full lift never clears an older ban", async () => {
  expect(await wrongClears(WITH_TITLE, NOT_A_LIFT, ({ ban }, title, age) => [{ title, body: `${title}.`, age }, { ...ban, age: age + 3 }])).toEqual([]);
});
test("a ban in any common wording never reads as nothing posted, alone or above an older lift", async () => {
  expect(await wrongClears(WITH_TITLE, NEW_BAN, ({ lift }, title, age) => [{ title, body: `${title}.`, age }, { ...lift, age: age + 3 }])).toEqual([]);
  expect(await wrongClears(WITH_TITLE, NEW_BAN, (_, title, age) => [{ title, body: `${title}.`, age }])).toEqual([]);
});
test("a plain lift title never clears a ban its own text keeps", async () => {
  expect(await wrongClears(WITH_BODY, LIMITED_BODY, ({ ban, lift }, body, age) => [{ title: lift.title, body, age }, { ...ban, age: age + 3 }])).toEqual([]);
});

/** These publish one block of text with no title of its own, so the text alone must prove the lift. */
const ONE_TEXT = ["nashville", "spencer"];
test("a limited lift with no title never reads as nothing posted", async () => {
  const wrong = [];
  for (const name of ONE_TEXT) for (const text of [...LIMITED_BODY.filter((text) => /burn|fire/i.test(text)), "Stage 2 fire restrictions have been lifted. Stage 1 restrictions remain in effect.",
    "The governor has lifted the statewide burn ban.", "The Newaygo County burn ban has been lifted.", "Newaygo County's burn ban has been lifted.",
    "The Board voted to lift the burn ban effective November 30.", "The chief expects to lift the burn ban soon.", "Starting next Monday the burn ban is lifted."]) {
    if (await read(name, [{ title: text, body: "", age: 1 }]) === "clear") wrong.push(`${name}: ${text}`);
  }
  expect(wrong).toEqual([]);
});
test("a full lift with no title ends the ban when every other sentence is a known courtesy", async () => {
  const kept = [];
  for (const name of ONE_TEXT) for (const text of ["The burn ban has been lifted. Thank you for your patience.", "Due to recent rain, the Fire Chief has lifted the burn ban. Please burn responsibly.",
    "The burn ban has been lifted. Burn permits are now available. Stay safe!", "The burn ban has been lifted. Burn permits are still required.", "The Fire Chief has lifted the burn ban.",
    "The burn ban has been lifted by the Fire Chief. Burn permits are now available.", "The burn ban has been lifted. For more information, please call City Hall at 555-0100.", "The burn ban has been lifted effective November 18.", "The burn ban has been lifted due to recent rain.",
    "Thanks to recent rain, the burn ban has been lifted."]) {
    const answer = await read(name, [{ title: text, body: "", age: 1 }]);
    if (answer !== "clear") kept.push(`${name} ${answer}: ${text}`);
  }
  expect(kept).toEqual([]);
});
test("a city's reader never takes the county's lift for its own", async () => {
  const wrong = [];
  for (const text of ["The county burn ban has been lifted.", "The county's burn ban has been lifted.", "The County Judge has lifted the burn ban for the county."]) {
    for (const name of ["solon", "battlecreek", "eastlansing", "gatlinburg", "hotsprings", "nashville", "spencer"]) {
      const post = ONE_TEXT.includes(name) ? { title: text, body: "" } : { title: READERS[name].lift.title, body: text };
      if (await read(name, [{ ...post, age: 1 }]) === "clear") wrong.push(`${name}: ${text}`);
    }
  }
  expect(wrong).toEqual([]);
});
test("a long notice is read quickly", () => {
  const start = performance.now();
  limitsLift("The burn ban has been lifted for all outdoor burning, including agricultural burning and campfires and brush and leaves and recreational fires (permits required).", NOW);
  expect(performance.now() - start).toBeLessThan(200);
});

test("a full lift still ends the ban when its text adds ordinary advice", async () => {
  const kept = [];
  for (const name of WITH_BODY) for (const text of PLAIN_BODY) {
    const { ban, lift } = READERS[name];
    // Crawford, Olmsted and Menomonee must name the place or the official, as their recorded lifts do.
    const body = ["crawford", "olmsted", "menomonee", "garland", "hotsprings"].includes(name) ? `${lift.body} ${text}` : text;
    const answer = await read(name, [{ title: lift.title, body, age: 1 }, { ...ban, age: 4 }]);
    if (answer !== "clear") kept.push(`${name} ${answer}: ${text}`);
  }
  expect(kept).toEqual([]);
});

const LAST_LIFT = READERS.olmsted.lift;
/** Single notices and sequences that read as "nothing posted" before, each with the answer it should give. */
test.each([
  ["nmparks", "unsure", ["Fire restrictions have been lifted for charcoal grills only."]],
  ["nmparks", "unsure", ["Fire restrictions lifted in the day-use area. Campfires are still prohibited."]],
  ["nmparks", "unsure", ["Fire restrictions lifted until Memorial Day"]],
  ["nmparks", "unsure", ["No fire restrictions have been lifted."]],
  ["nmparks", "clear", ["No fire restrictions are in effect."]],
  ["gatlinburg", "unsure", ["GFD lifts burn ban for recreational fires only"]],
  ["gatlinburg", "unsure", ["GFD resumes burn permits Monday"]],
  ["gatlinburg", "unsure", ["GFD lifts burn ban temporarily"]],
  ["gatlinburg", "unsure", ["City of Gatlinburg bans outdoor burning"]],
  ["gatlinburg", "clear", ["GFD lifts burn ban following rainfall"]],
  ["gatlinburg", "unsure", ["GFD lifts burn ban", "Campfires are allowed. Open burning is still prohibited."]],
  ["nashville", "unsure", ["UPDATE: BURN BAN LIFTED AS OF 12/5/2026. *****BURN BAN***** A burn ban has been issued."]],
  ["nashville", "unsure", ["UPDATE: BURN BAN LIFTED AS OF 11/10/2026. Campfires only, open burning is still prohibited."]],
  ["nashville", "unsure", ["UPDATE: BURN BAN LIFTED AS OF 11/10/2026. The City of Nashville is under a burn ban."]],
  ["nashville", "clear", ["The burn ban has been lifted. Thank you for your patience."]],
  ["nashville", "clear", ["Due to recent rain, the Fire Chief has lifted the burn ban. Please burn responsibly."]],
  ["nashville", "unsure", ["The burn ban has been lifted. Brush piles may not be burned until further notice."]],
  ["nashville", "unsure", ["The Howard County burn ban has been lifted. Stay safe!"]],
  ["nashville", "unsure", ["The burn ban has been lifted for Howard County. Please burn responsibly."]],
  ["nashville", "clear", ["UPDATE: BURN BAN LIFTED AS OF 11/10/2026. *****BURN BAN***** A burn ban has been issued until further notice."]],
  ["island", "fails", ["Burn Ban Lifted - Level 2 only, Level 1 remains"]],
  ["island", "fails", ["Burn Ban Lift - December 1, 2026"]],
  ["crawford", "unsure", ["Countywide Burn Ban Reinstated", "Crawford County Sheriff, Bill Rutan, decided to reinstate a countywide burn ban, days after Crawford County authorities have lifted the recent burn ban."]],
  ["crawford", "unsure", ["Lawrence County Issues Burn Ban", "Lawrence County has joined in. Crawford County remains under a burn ban."]],
  ["spencer", "fails", ["Burn ban lifted for recreational fires only."]],
  ["gatlinburg", "clear", ["GFD resumes issuing burn permits after significant rainfall"]],
  ["gatlinburg", "clear", ["GFD lifts burn ban effective immediately"]],
  ["gatlinburg", "clear", ["GFD lifts burn ban; permits available online"]],
  ["gatlinburg", "clear", ["GFD lifts the burn ban, urges caution"]],
  ["gatlinburg", "clear", ["Gatlinburg Fire Department resumes issuing burn permits Thursday, November 19"]],
  ["gatlinburg", "unsure", ["GFD resumes issuing burn permits Monday, November 30"]],
  ["mountainview", "clear", ["Citywide Burn Ban Lifted", "x"]],
  ["mountainview", "clear", ["City Burn Ban Lifted", "x"]],
  ["mountainview", "clear", ["Burn Ban No Longer in Effect", "x"]],
  ["mountainview", "clear", ["Burn Ban Lifted - Thank You", "x"]],
  ["mountainview", "clear", ["Burn Ban Lifted as of 11-19-2026", "x"]],
  ["mountainview", "clear", ["Burn Ban Cancelled 11-19-26", "x"]],
  ["mountainview", "fails", ["Burn Ban Lifted as of 12-19-2026", "x"]],
  ["brunswick", "clear", ["The burn ban for Brunswick County has been lifted. The 4 p.m. burning law remains in effect."]],
  ["brunswick", "clear", ["The burn ban has been lifted, but residents should use caution."]],
  ["brunswick", "clear", ["The county-wide burn ban has been lifted and permits may be issued again."]],
  ["island", "clear", ["Burn Ban Lifted - Effective November 19, 2026"]],
  ["island", "clear", ["Burn Ban Lifted - November 19, 2026 at 8 a.m."]],
  ["island", "fails", ["Burn Ban Lifted - Effective December 1, 2026"]],
  ["garland", "unsure", ["Garland County Burn Ban in Effect", READERS.garland.ban.body.replace("November", "July"), 130]],
])("%s reads %s: %j", async (name, answer, [title, body = "", age = 20]) => {
  expect(await read(name, [{ title, body, age }])).toBe(answer);
});

test("a hold for a day or two never hides an older ban that is still open", async () => {
  expect(await read("solon", [{ title: "Red Flag day", body: "No burning is allowed today.", age: 2 }, { ...READERS.solon.ban, age: 4 }])).toBe("ban");
  const hold = "No burn permits will be issued today, Monday, Nov. 16, 2026, or Tuesday, Nov. 17, in Laketown Township until the township receives rain.";
  expect(await read("laketown", [{ title: "No burn permits until rain arrives", body: hold, age: 4 }, { ...READERS.laketown.ban, age: 6 }])).toBe("ban");
});

const GFD_LIMITS = [
  "Dec. 1", "effective Dec. 1", "starting Dec. 1", "effective December 1st", "effective 11/30", "on 12/1", "Mon., Nov. 30", "Sat.", "by November 30", "in December", "in two weeks",
  "soon", "later this month", "this weekend", "tonight", "through Sunday, November 22", "November 19-22", "after 6 p.m.", "at campgrounds", "on private property",
  "within city limits", "to allow campfires", "in downtown area", "pending rain", "on limited basis", "if you have a permit", "after the next rain",
];
test("only a plain ending lets a Gatlinburg or East Lansing headline end a ban", async () => {
  const wrong = [];
  for (const end of [...GFD_LIMITS, "; permits still suspended", "; no permits this week", "; new ban begins Nov. 22", "then reinstates it", "but brush burning not allowed"]) {
    for (const [name, start] of [["gatlinburg", "GFD lifts burn ban"], ["gatlinburg", "GFD resumes burn permits"], ["eastlansing", "ELFD Lifts Burn Ban"]]) {
      const title = `${start} ${end}`.replace(" ;", ";");
      if (await read(name, [{ title, body: "x", age: 1 }, { ...READERS[name].ban, age: 4 }]) === "clear") wrong.push(title);
    }
  }
  expect(wrong).toEqual([]);
});

test("a limit in any one-page reader or title keeps its doubt", async () => {
  const wrong = [];
  for (const [name, title, body = ""] of [
    ["nmparks", "Fire restrictions have been lifted, but campfires are not permitted at primitive sites."],
    ["nmparks", "Fire restrictions have been lifted if you have a propane stove."],
    ["brunswick", "The burn ban has been lifted, but brush burning is not allowed."],
    ["brunswick", "The burn ban for the county is lifted effective December 1st, 2026."],
    ["spencer", "Burn ban lifted for the township, but open burning is not allowed."],
    ["garland", "Garland County Burn Ban Lifted", "The burn ban has been lifted, but controlled burns are not allowed."],
    ["hotsprings", "Burn Ban Lifted for the City of Hot Springs", "The burn ban has been lifted, but controlled burns are not allowed."],
    ["island", "Burn Ban Lifted - November 19, 2026", "The burn ban has been lifted, but brush piles are not allowed."],
    ["mountainview", "City Burn Ban Lifted", "Lifted for campfires only. Open burning is still prohibited."],
  ]) if (await read(name, [{ title, body, age: 1 }]) === "clear") wrong.push(`${name}: ${title} ${body}`);
  expect(wrong).toEqual([]);
  expect(await read("garland", [{ title: "Garland County Burn Ban Lifted", body: "The burn ban has been lifted for all unincorporated areas of Garland County.", age: 1 }])).toBe("clear");
  expect(await read("solon", [{ title: "Burn Ban Lifted", body: "The burn ban has been lifted for Solon Township.", age: 1 }])).toBe("clear");
  expect(await read("eastlansing", [{ title: "ELFD Lifts Burn Ban", body: "The burn ban has been lifted for East Lansing.", age: 1 }])).toBe("clear");
});

test("a lift with no year in its date stays a lift as it ages", async () => {
  const wrong = [];
  for (const name of ["solon", "laketown", "gatlinburg", "battlecreek", "grandledge", "menomonee", "carroll"]) for (const days of [1, 40, 100, 200, 300, 340]) {
    const notices = [{ ...READERS[name].lift, body: "The burn ban has been lifted. The burn ban is lifted effective November 18.", age: 1 }, { ...READERS[name].ban, age: 4 }];
    const now = new Date(NOW.getTime() + days * 86400000);
    const answer = outcomeAt(await READERS[name].run(notices, now).catch(() => null), now);
    if (answer !== "clear") wrong.push(`${name} ${days}: ${answer}`);
  }
  expect(wrong).toEqual([]);
});

test("another agency's lift doesn't touch Gatlinburg's own notices", async () => {
  const { ban, lift } = READERS.gatlinburg;
  for (const title of ["Tennessee Division of Forestry resumes issuing burn permits", "Sevier County resumes burn permits"]) {
    expect(await read("gatlinburg", [{ title, body: "x", age: 1 }, { ...ban, age: 4 }])).toBe("ban");
    expect(await read("gatlinburg", [{ title, body: "x", age: 1 }, { ...lift, age: 4 }])).toBe("clear");
  }
});

test("a stage that starts later doesn't hide the stage in effect now", async () => {
  const next = { title: "Level 2 Burn Ban", body: "Level 2 burn ban effective December 1, 2026", age: 1 };
  const current = { title: "Level 1 Burn Ban", body: "Level 1 burn ban effective November 1, 2026", age: 10 };
  expect(await read("island", [next, current])).toBe("ban");
  expect(await read("island", [next])).toBe("clear");
  expect(await read("island", [next, { ...READERS.island.lift, age: 2 }, current])).toBe("clear");
  // Two notices can share a title.
  expect(await read("island", [{ ...next, title: current.title, body: next.body.replace("2 burn", "1 burn") }, current])).toBe("ban");
});

test("a ban and a lift from one day are read in order, or not at all", async () => {
  const lift = { ...LAST_LIFT, age: 1 };
  expect(await read("olmsted", [{ ...READERS.olmsted.ban, age: 1 }, lift])).toBe("ban");
  expect(await read("olmsted", [lift, { ...READERS.olmsted.ban, age: 1 }])).toBe("clear");
  expect(await read("nottoway", [{ ...READERS.nottoway.ban, age: 1 }, { ...READERS.nottoway.lift, age: 1 }])).toBe("fails");
  expect(await read("nottoway", [{ ...READERS.nottoway.lift, age: 1 }, { ...READERS.nottoway.ban, age: 1 }])).toBe("fails");
});

test("an old Vernon County notice nobody can read leaves the county unconfirmed", () => {
  const post = { id: 7, date_gmt: "2026-10-01T12:00:00", link: "https://tn.clinton.wi.gov/p/", title: { rendered: "Burn ban extended" }, content: { rendered: "<p>Vernon County</p>" } };
  expect(outcome(parseVernonNotices(JSON.stringify([post]), NOW))).toBe("unsure");
  for (const title of ["Burn Ban Lifted", "Statewide burn ban lifted"]) {
    expect(outcome(parseVernonNotices(JSON.stringify([{ ...post, title: { rendered: title } }]), NOW))).toBe("clear");
  }
  expect(() => parseVernonNotices(JSON.stringify([{ ...post, date_gmt: "2026-11-18T12:00:00" }]), NOW)).toThrow("unrecognized");
});

test.each([
  "The burn ban has been lifted for recreational fires only.", "The burn ban will be lifted on Monday.", "The ban is lifted. Open burning is still prohibited.",
  "The State has lifted its burn ban.", "Burn ban lifted? Not yet.", "Burn ban lifted until Sunday",
])("limitsLift doubts: %s", (text) => expect(limitsLift(text, NOW)).toBe(true));
// Recorded wording of real lifts.
test.each([
  "So for now the burn ban will be lifted", "Due to the rain on 6/16, the burn ban has been lifted and the burn permit system has been re-enabled.",
  "Olmsted County Sheriff Kevin Torgerson, in consultation with the Minnesota Department of Natural Resources (DNR) Forestry Division, has removed the burn ban in Olmsted County at 8:00 am on Thursday, September 7, 2023.",
  "Sheriff Torgerson extends his appreciation for complying with the burn ban and keeping Olmsted County safe.",
  "The red flag warning has expired and the Fire Chief has lifted the ban.", "The burn ban is no longer in effect.", "The burn ban is not in effect.",
])("limitsLift accepts: %s", (text) => expect(limitsLift(text, NOW, "Olmsted County")).toBe(false));

// Recorded from WTYE. The station misspelled "burn" in the title of its lift.
const wtye = (id: number, date: string, title: string, body: string) => ({
  id, date_gmt: date, modified_gmt: date, link: `https://www.wtyefm.com/${date.slice(0, 10).replaceAll("-", "/")}/post/`,
  title: { rendered: title }, content: { rendered: `<p>${body}</p>` },
});
const WTYE_BAN = wtye(257114, "2026-11-20T11:36:59", "Countywide Burn Ban Now in Effect", "(Undated) — Crawford County authorities have issued a countywide burn ban. He says the ban does not include enclosed fires for the cooking such as grills. Rutan says they will alert the public, via social media and here are Classic Hits, WTYE when the ban has been lifted.");
const WTYE_LIFT = "(Undated) — Crawford County authorities have lifted the burn ban. According to Crawford County Sheriff, Bill Rutan, after consulting with fire chiefs in the county, it has been determined that we have received enough rain to lift the fire ban issued last week. He says authorities want to thank everyone for their cooperation. He also reminds the public to keep the open fires manageable and under constant supervision.";

test("Crawford County reads a lift whose title misspells burn ban", () => {
  const now = new Date("2027-01-01T12:00:00Z");
  const lift = (body: string) => wtye(258445, "2026-11-27T12:59:31", "Bun Ban Lifted Following Thanksgiving Rain", body);
  expect(parseCrawfordCountyOrders([lift(WTYE_LIFT), WTYE_BAN], now)).toEqual([]);
  // The same title over a limited lift keeps the doubt.
  expect(parseCrawfordCountyOrders([lift(`${WTYE_LIFT} Brush burning is still prohibited.`), WTYE_BAN], now)).toMatchObject([{ withheld: true }]);
});

test("Crawford County notices a new ban whose title misspells burn ban", () => {
  const ban = wtye(260001, "2026-12-30T12:00:00", "Countywide Bun Ban Now in Effect", "Crawford County authorities have issued a countywide burn ban.");
  expect(() => parseCrawfordCountyOrders([ban], new Date("2027-01-01T12:00:00Z"))).toThrow("unrecognized");
});
