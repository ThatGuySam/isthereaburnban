// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { HttpError } from "../lib/http";
import {
  orSouthwestOdfDistrict, parseSouthwestPage, readSouthwest, southwestFallbackRows, southwestFeedEvidence, southwestRows,
} from "./southwest";

const PAGE = "https://swofire.com/public-fire-restrictions/";
const FEED = "https://swofire.com/feed/";

// Extracted from the 2026-12-14 01:57 UTC capture of the status page.
const page = (body: string) => `<html><head><link rel="canonical" href="${PAGE}" /></head><body>
<article id="post-2721"><h1 class="entry-title main_title">Public Fire Restrictions</h1>
<div class="entry-content">
<blockquote>${body}</blockquote>
<p><iframe src="https://gisapps.odf.oregon.gov/firerestrictions/PFR.html"></iframe></p>
</div>
</article></body></html>`;
const ENDED = page(`<h1 data-pm-slice="1 1 []">As of 12:01 a.m. on Wednesday, October 28, 2026, fire season has officially ended on Oregon Department of Forestry (ODF) Southwest Oregon District-protected lands in Jackson and Josephine counties.</h1>
<p>All public fire restrictions under the regulated use closure have been lifted, and Industrial Fire Precaution Levels (IFPL) are no longer in effect.</p>
<p>Outdoor debris burning, including burn piles and burn barrels, is now allowed under ODF regulations. However, local fire department restrictions and permit requirements may still apply.</p>
<p>The burning of slash resulting from forest harvesting operations continues to require a permit year-round.</p>`);
// Synthetic in-season page using the district's own restriction wording (Oct 26 2026 post).
const ACTIVE = page(`<h1>Fire season is in effect on ODF Southwest Oregon District-protected lands in Jackson and Josephine counties.</h1>
<ul><li>Debris burning, including burn piles and burn barrels, remains prohibited.</li>
<li>Fireworks are prohibited on or within 1/8 of a mile of ODF-protected land.</li></ul>`);

const item = (title: string, pubDate: string, body: string, slug = title.toLowerCase().replace(/\W+/g, "-")) => `<item>
<title>${title}</title>
<link>https://swofire.com/2026/${slug}/</link>
<pubDate>${pubDate}</pubDate>
<guid isPermaLink="false">https://swofire.com/?p=${slug.length}</guid>
<description><![CDATA[JACKSON &#38; JOSEPHINE COUNTIES, Ore. [&#8230;]]]></description>
<content:encoded><![CDATA[${body}]]></content:encoded>
</item>`;
const feed = (...items: string[]) => `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
	<title>SWO Fire</title>
	<atom:link href="https://swofire.com/feed/" rel="self" type="application/rss+xml" />
	<link>https://swofire.com</link>
	<description>Official Blog of Southwest Oregon District, Oregon Dept. of Forestry</description>
${items.join("\n")}
</channel>
</rss>
`;
// Extracted sentences from the captured Oct 26, Oct 27 and Nov 16 2026 posts.
const RESTRICT = item("Fire danger drops to low as fall weather settles into Southwest Oregon", "Mon, 26 Oct 2026 15:59:41 +0000",
  `<div>JACKSON &amp; JOSEPHINE COUNTIES, Ore. (Oct. 26, 2026) &#8211; The Oregon Department of Forestry (ODF) Southwest Oregon District is decreasing the fire danger level. These changes affect forestlands in Jackson and Josephine counties.</div>
<div>Despite the decrease in fire danger, fire season is not over, and debris burning remains prohibited.</div>
<ul><li>Debris burning, including burn piles and burn barrels, remains prohibited.</li></ul>`);
const LIFT = item("Fire season ends in ODF Southwest Oregon District following widespread rainfall", "Tue, 27 Oct 2026 19:51:46 +0000",
  `<p>JACKSON &amp; JOSEPHINE COUNTIES, Ore. (Oct. 27, 2026) &#8211; After 166 days, the Oregon Department of Forestry (ODF) Southwest Oregon District is officially declaring an end to the 2026 fire season in Jackson and Josephine counties, effective Wednesday, October 28, 2026, at 12:01 a.m. At this time, industrial slash burning remains prohibited.</p>`);
const SLASH = item("Industrial slash burning to open in Jackson and Josephine counties", "Mon, 16 Nov 2026 17:44:48 +0000",
  `<div>Industrial slash burning regulations are separate from general public debris burning requirements.</div>`);
const FIRE = item("Continued mop-up brings West Fork Evans Creek Fire to 55% containment", "Wed, 21 Oct 2026 02:25:52 +0000", "<div>Mop-up.</div>");
const NEW_RESTRICT = item("Fire season begins in Southwest Oregon District", "Fri, 14 May 2027 17:00:00 +0000",
  `<p>The ODF Southwest Oregon District declares fire season in Jackson and Josephine counties. Debris burning is now prohibited.</p>`);

const now = new Date("2026-12-14T01:57:00Z");
const may = new Date("2027-05-16T18:00:00Z");

test("captured ended-season page and feed yield no rows and no clearance", () => {
  expect(parseSouthwestPage(ENDED)).toEqual({ state: "ended", effective: "2026-10-28T07:01:00.000Z" });
  const evidence = southwestFeedEvidence(feed(SLASH, LIFT, RESTRICT, FIRE), now);
  expect(evidence).toMatchObject({ kind: "lift", published: "2026-10-27T19:51:46.000Z" });
  expect(southwestRows(parseSouthwestPage(ENDED), evidence, now)).toEqual([]);
});

test("active page reports a scoped debris-burning ban in both counties", () => {
  const rows = southwestRows(parseSouthwestPage(ACTIVE), southwestFeedEvidence(feed(NEW_RESTRICT, LIFT), may), may);
  expect(rows.map(({ fips }) => fips)).toEqual(["41029", "41033"]);
  expect(rows[0]).toMatchObject({
    status: "restricted", scope: "part", sourceId: "or-southwest-odf-district",
    scopeNote: "ODF Southwest Oregon District-protected land in Jackson and Josephine counties",
    sourceUpdated: "2027-05-14T17:00:00.000Z", checked: may.toISOString(),
  });
  expect(rows.every(({ status }) => status === "restricted")).toBe(true);
});

test("newer contradictory feed evidence fails closed in both directions", () => {
  expect(() => southwestRows(parseSouthwestPage(ACTIVE), southwestFeedEvidence(feed(LIFT, RESTRICT), now), now))
    .toThrow("lifts restrictions");
  expect(() => southwestRows(parseSouthwestPage(ENDED), southwestFeedEvidence(feed(NEW_RESTRICT, LIFT), may), may))
    .toThrow("contradicts the ended-season page");
});

test("page drift, missing scope and mixed signals throw", () => {
  expect(() => parseSouthwestPage(ENDED.replace("Public Fire Restrictions</h1>", "Restrictions</h1>"))).toThrow("identity");
  expect(() => parseSouthwestPage(ACTIVE.replaceAll("Jackson and Josephine counties", "the district"))).toThrow("scope");
  expect(() => parseSouthwestPage(ENDED.replace("is now allowed", "remains prohibited"))).toThrow("contradictory");
  expect(() => parseSouthwestPage(page("<p>Southwest Oregon District, Jackson and Josephine counties: see map.</p>"))).toThrow("unrecognized");
  const mixed = item("Debris burning update", "Tue, 27 Oct 2026 20:00:00 +0000",
    "<p>Southwest Oregon District, Jackson and Josephine counties. Fire season has ended. Debris burning remains prohibited.</p>");
  expect(() => southwestFeedEvidence(feed(mixed), now)).toThrow("mixed");
  expect(() => southwestFeedEvidence(feed(LIFT).replace("</rss>", ""), now)).toThrow("truncated");
  expect(() => southwestFeedEvidence(feed(NEW_RESTRICT), now)).toThrow("invalid feed item date");
});

test("fallback uses only a fresh scoped restriction post during a page outage", async () => {
  const outage = (feedXml: string) => async (url: string) => {
    if (url === PAGE) throw new HttpError(PAGE, 503);
    if (url === FEED) return feedXml;
    throw new Error(`unexpected ${url}`);
  };
  const routes = [];
  const result = await readSouthwest(may, outage(feed(NEW_RESTRICT)), (r) => routes.push(r));
  expect(result.rows).toHaveLength(2);
  expect(result.rows[0]).toMatchObject({ status: "restricted", validUntil: "2027-05-24T17:00:00.000Z", sourceUrl: expect.stringContaining("swofire.com/2026/") });
  expect(result.routes).toEqual([{ id: "page", status: "unavailable" }, { id: "feed", status: "ok" }]);
  expect(routes[0]).toBe(result.routes);
  // Lift posts and stale restrictions never substitute for the page.
  await expect(readSouthwest(now, outage(feed(LIFT, RESTRICT)))).rejects.toThrow("503");
  await expect(readSouthwest(new Date("2027-06-30T00:00:00Z"), outage(feed(NEW_RESTRICT)))).rejects.toThrow("503");
  expect(southwestFallbackRows(null, now)).toBeNull();
});

test("feed outage leaves the page authoritative; feed drift or page drift fail closed", async () => {
  const reader = (pageHtml: string, feedReply: () => string) => async (url: string) => url === PAGE ? pageHtml : feedReply();
  const down = () => { throw new TypeError("fetch failed"); };
  const ok = await readSouthwest(may, reader(ACTIVE, down));
  expect(ok.rows).toHaveLength(2);
  expect(ok.routes).toEqual([{ id: "page", status: "ok" }, { id: "feed", status: "unavailable" }]);
  await expect(readSouthwest(now, reader(ENDED, () => "<html>moved</html>"))).rejects.toThrow("unexpected or truncated feed");
  await expect(readSouthwest(now, reader("<html></html>", () => feed(LIFT)))).rejects.toThrow("identity");
});

test("source metadata stays positive-only and scoped to Jackson and Josephine", () => {
  expect(orSouthwestOdfDistrict).toMatchObject({
    mode: "positive-only", scope: "part", coverage: "restrictions", reportingFips: ["41029", "41033"],
  });
});

test("a future end does not retire an active restriction", () => {
  expect(() => southwestRows(parseSouthwestPage(ENDED), null, new Date("2026-10-27T22:00Z"))).toThrow("future season end");
});
