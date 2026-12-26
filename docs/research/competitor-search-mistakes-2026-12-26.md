# Search and AI-slop mistakes on burn ban sites, and what to fix on ours

What three competitors get wrong, checked against official search guidance and the Search Off the Record podcast archive, and where our site makes the same mistakes.

- **Date:** December 26, 2026
- **Scope:** burnbanfinder.com, burnbancheck.com, burnok.com and isthereaburnban.com. Research only. Nothing on our site was changed.
- **Earlier work:** [November revival research](burn-ban-revival-2026-11-23.md), which already warned about thin city pages
- **Every source read:** [source log](competitor-search-mistakes-2026-12-26-sources.md)

## Short answer

We share three of their mistakes.

1. Our page titles state the live answer. Google can take weeks to refresh a title, so a search result could say "No burn ban" after a ban starts.
2. About 6,300 of our 9,500 pages are city pages that mostly repeat the county's answer. Google's spam rules describe pages like that.
3. Our state pages send search engines "Checking published reports…" and no list of bans.

Fix the titles and state pages first. Before cutting city pages, look at Search Console, because some may already bring visitors.

The main unknown is how Google treats our site today. Search Console isn't signed in on Tiki, so I couldn't check.

## What the official guidance says

**There is no separate AI trick.** Google says optimizing for its AI features [is still SEO](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide). It says llms.txt files, splitting text into chunks and special markup aren't needed. Microsoft also says [the SEO basics still hold](https://about.ads.microsoft.com/en/blog/post/december-2026/geo-in-2026-whats-changed-what-still-works), and adds that evidence and its context belong beside the claim.

**Don't make a page for every wording of a question.** The same Google guide ties that habit to its scaled content abuse policy.

**Pages built from a data feed need something more.** Google's [helpful content page](https://developers.google.com/search/docs/fundamentals/creating-helpful-content) says credit to a source "doesn't replace the need for original effort." Its [rater guidelines](https://guidelines.raterhub.com/searchqualityevaluatorguidelines.pdf), sections 4.6.5 and 4.6.6, give the lowest rating to auto-generated pages with little added value, even when they name the source. Raters don't set rankings directly.

**OpenAI, Anthropic and Perplexity mostly publish access rules.** I found no ranking advice from them. [OpenAI](https://developers.openai.com/api/docs/bots.md), [Anthropic](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler.md) and [Perplexity](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) each name the search crawler to allow. Ours are allowed in robots.txt.

## What the podcast archive adds

- Google's Danny Sullivan said its engineers [don't want bite-sized chunks](https://search-off-the-record.libsyn.com/seo-aio-geo-your-site-third-party-support-to-optimize-for-llms) or a second version written for AI.
- Quality affects ["everything, quite literally"](https://search-off-the-record.libsyn.com/the-effect-of-quality-on-search), from sitemaps to ranking.
- When Google seriously doubts a site's quality, it [crawls and indexes fewer of its pages](https://search-off-the-record.libsyn.com/how-to-read-the-indexing-report).
- Pages that differ by one important word are [hard for Google to keep apart](https://search-off-the-record.libsyn.com/handling-dupes-same-same-or-different). Our county and city pages are close to that.

## What the competitors get wrong

### BurnBanCheck: old answers presented as current

This is the most serious problem I found. All 435 county pages I checked in Texas, Oklahoma, Arkansas and Indiana were last checked on **November 10**. The ones I read still say "current official county status."

Six Texas pages say there is no ban while the [state's own feed](https://gis.tfs.tamu.edu/arcgis/rest/services/EOC/BurnBan/FeatureServer/0/query?where=1%3D1&outFields=County%2CBurnBan%2CStartDate&returnGeometry=false&f=json) lists one today: Comanche, Delta, Franklin, Hemphill, Lampasas and Lipscomb. [Comanche](https://www.burnbancheck.com/counties/texas/comanche-county-burn-ban-status/) is an easy one to check.

It also has:

- 17 near-identical pages for rewordings of one question, such as [near me](https://www.burnbancheck.com/burn-ban-near-me/) and [in my area](https://www.burnbancheck.com/is-there-a-burn-ban-in-my-area/). The two I read in full don't give an answer.
- The same status sentence repeated several times on one page.
- Markup describing a [GovernmentService](https://schema.org/GovernmentService) run by the state agency, on a private site's page. It names the agency correctly, but Google warns against markup that [misrepresents affiliation](https://developers.google.com/search/docs/appearance/structured-data/sd-policies), so we shouldn't copy it.

### BurnOK: "no ban found" becomes "BURN OK"

- The title and the large verdict say [BURN OK](https://burnok.com/oklahoma/tulsa-county/). The text below says it isn't permission to burn.
- Drought, humidity and rain say "Checking…" until a script runs.
- It gives a check date with no time.
- Its [about page](https://burnok.com/about/) says county status comes from Burn Ban Today, another independent site. An error there would carry over.
- In 14 Oklahoma county pages, the text was essentially identical once place names and numbers were removed.

### Burn Ban Finder: the strongest of the three, weighed down by ads and filler

- It has three ad slots plus a bar fixed to the bottom of the screen. In Sam's screenshot, an ad with an "Open" button sits near the official source button. Google asks whether ads [interfere with the main content](https://developers.google.com/search/docs/appearance/page-experience).
- Census and wildfire facts are repeated in the questions section. One "100%" figure rests on five fires.
- The page showed a December 26 check while its markup said November 17.

## What they do better than us

Burn Ban Finder is worth learning from:

- It shows the exact check time **and** when the state last edited the record.
- It publishes an [accuracy record](https://burnbanfinder.com/accuracy/): 7,045 of 7,115 daily comparisons matched, with both wrong answers listed. These are its own figures.
- Its [Oklahoma page](https://burnbanfinder.com/oklahoma/) and [national page](https://burnbanfinder.com/today/) include the full lists in the page itself.
- County pages have a local phone number, order details and ban history.

[Burn Ban Radar](https://burnbanradar.com/) marks states it can't verify as "Unconfirmed" and says it won't carry yesterday's status forward. We already follow a similar rule.

## What to fix on our site, in order

### 1. Take the live answer out of titles

- **Now:** "Is there a burn ban in Tulsa County, OK? No burn ban reported"
- **Change to:** "Tulsa County, OK burn ban status"

Google says title changes can take ["a few days to a few weeks"](https://developers.google.com/search/docs/appearance/title-link) to appear. Do the same for the sharing title. In the description, either drop the status or include the date.

This is a safety judgment. I found no test showing how it affects clicks, and an answer in the title may well earn more of them. If that matters, adding the date, as [Burn Ban Today](https://burnbantoday.com/oklahoma/tulsa-county/) does, at least makes an old answer visible.

### 2. Put real answers in the state pages

Our [Texas page](https://isthereaburnban.com/us/tx/) sends no count or list while 80 Texas counties have bans. Google can run scripts, but not every AI crawler or assistant does. Send the count, check time and county list in the page itself. Then add one national "burn bans today" page. Burn Ban Finder and BurnOK already do this for states.

### 3. Show exact dates, and make them agree

- Visitors see only "checked 1 min ago." Add the date, time and time zone.
- Show when the state last edited its record. For Tulsa County that is September 29. We have it in our API and don't show it.
- The sitemap gives September 29 as the page's last change, but we first recorded that page on November 25. Google uses that date only when it is ["consistently and verifiably"](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) accurate. Use the last time our answer or page text changed. Don't update it for every check.

### 4. Cut back the city pages, after checking Search Console

There are 6,295 city pages in our sitemap, and only two cities have a sourced local rule. Google's [spam policy](https://developers.google.com/search/docs/essentials/spam-policies) lists pages aimed at cities that funnel people elsewhere, and "substantially similar pages." I can't say Google has judged ours that way.

Keep a city page in search if it meets one of these tests:

- It has a sourced city rule.
- The city spans several counties, so the page settles a real question. [Tulsa](https://isthereaburnban.com/us/ok/city/tulsa/) covers four.
- Search Console shows people finding it.

Mark the rest `noindex` and remove them from the sitemap. They can still work for visitors who use our search box.

County pages also say each city page explains how city rules relate to the county's. With two sourced rules, that promises too much. Reword it.

### 5. Give county pages something the feed doesn't

Our Oklahoma county pages are more alike than Burn Ban Finder's in a rough text comparison. Useful additions are the local fire phone number, a link to the actual order, what it bans, past bans, and the status of neighboring counties. Skip census facts and generic fire tips.

### 6. Say who runs the site and how it is checked

Add an About page with the method, a corrections address and, later, our own accuracy record. The [data page](https://isthereaburnban.com/data/) already explains most of the method.

### 7. Check two settings

- **Search Console:** confirm the site is [included in Google's AI features](https://developers.google.com/search/docs/fundamentals/gen-ai-controls). Google requires it for AI results.
- **Cloudflare:** confirm the [AI crawler settings](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/) allow Search and Agent traffic. Requests using five crawler names loaded normally, but they came from Tiki, so they don't prove the real crawlers get through.

## What to avoid

- **Question-variant pages** such as "burn ban near me."
- **FAQ markup.** Google [removed that search feature](https://developers.google.com/search/updates#removing-faq-rich-result) this year.
- **More llms.txt work for ranking.** Ahrefs found [97% of the files got no requests](https://ahrefs.com/blog/llmstxt-study/). Ours is fine for people building on the API.
- **Extra markup to win AI citations.** An Ahrefs study of [1,885 pages](https://ahrefs.com/blog/schema-ai-citations/) found no gain.
- **"OK to burn" wording.** Keep "No ban reported" and "Unsure."
- **Ads near the answer.**

## Evidence that could change this advice

- **Generated pages can work.** One agency's [study of 1,842 pages](https://appycodes.com/blog/programmatic-seo-march-2026-update/) found that most pages built on live or licensed data survived Google's March update. It covers the agency's own clients, so treat it as a hint. We do have live data, which is why I'd trim city pages and keep the county ones.
- **Removing thin pages may not bring a quick recovery.** In a [September case](https://www.seo-kreativ.de/en/blog/programmatic-seo/), an owner had already hidden the bulk pages and the main pages still hadn't returned. Google's John Mueller said its systems had "possibly lost faith" in that site. That favors acting before there is a problem.
- **Search Console could reverse step 4.** If city pages are indexed and bring steady visits, improve the busiest ones and leave them in search.

## How the checks were done

- **Stale pages:** I read the check date on all 435 BurnBanCheck county pages in four states and compared their answers with our live data. I then confirmed the six Texas counties against the state feed. Another 65 pages show a ban where our data shows none. I haven't confirmed those, and some may be differences in how a restriction is labeled.
- **Similar text:** I compared 14 pages per group using four-word phrases after removing place names and numbers. It is a rough measure and not one Google uses.
- **AI answers:** I didn't test whether AI assistants give wrong burn ban answers, and found no study of it.

## Research receipt

- **Links read:** 115, across 30 sites. Google's developer site supplied 23%
- **Code files read for the count:** none. This is mainly a search and content question. I did read our own page code to explain our behavior: `src/worker/pages.ts`, `src/shared/render.ts`, `src/shared/city-rules.ts`, `src/pages/us/[st]/index.astro`, `src/pages/us/[st]/city/[city]/index.astro` and `src/layouts/Base.astro`.
- **Sources cited here:** 38 links in the log
- **Category:** search visibility and content quality
- **Research date:** December 26, 2026
- **Run ID:** unavailable
- **Skill file hash:** 14a1b078fcb5 (first 12 characters)
- **Couldn't open:** Bing's webmaster guidelines loaded without text, OpenAI's publisher FAQ now redirects elsewhere, and the FTC endorsement page returned an error. Part 1 of the podcast's AI search episode isn't in our archive.
- **Still to check:** Search Console indexing and AI setting, Bing Webmaster Tools, and Cloudflare crawler settings.
