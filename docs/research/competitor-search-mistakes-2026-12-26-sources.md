# Sources read: competitor search and AI-slop mistakes, 2026-12-26

Questions: Q1 what official guidance says. Q2 what the podcast archive adds. Q3 what competitors get wrong. Q4 what our site gets wrong. Q5 how freshness and safety claims should be handled. Q6 what counter-evidence says.

| # | Kind | Status | Source | Question | What it gave |
| --- | --- | --- | --- | --- | --- |
| 1 | link | read | [Google: AI optimization guide, updated 2026-12-02](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide) | Q1 | AEO and GEO are "still SEO"; llms.txt, chunking, AI rewrites and special schema do nothing for Google; separate pages per query variation are scaled content abuse |
| 2 | link | read | [Google: generative AI content guidance, 2026-12-01](https://developers.google.com/search/docs/fundamentals/using-gen-ai-content) | Q1 | Fact-check automated text including titles, descriptions and markup; tell readers how automation was used |
| 3 | link | read | [Google: spam policies](https://developers.google.com/search/docs/essentials/spam-policies) | Q1 | Doorway and scaled-content examples cover near-identical regional pages and pages built from feeds with little value |
| 4 | link | read | [Google: helpful content, 2026-10-05](https://developers.google.com/search/docs/fundamentals/creating-helpful-content) | Q1 | Pages generated from feeds are "little to no effort"; attribution does not replace original work; safety topics need high accuracy; no fake freshness |
| 5 | link | read | [Google blog: succeeding in AI search, 2025-05-21](https://developers.google.com/search/blog/2025/05/succeeding-in-ai-search) | Q1 | Older post, now points to the guide; markup must match visible content |
| 6 | link | read | [Google: documentation update log](https://developers.google.com/search/updates) | Q1 | AI features page folded into the guide on Dec 2, 2026; attribution page added late November |
| 7 | link | read | [Google: attribution and factuality in AI features](https://developers.google.com/search/docs/fundamentals/gen-ai-attribution-factuality) | Q1 | Needs index and snippet eligibility plus inclusion in Search Console; put key facts in text, show sourcing and an About page |
| 8 | link | read | [Google: third-party SEO advice](https://developers.google.com/search/docs/fundamentals/third-party-seo) | Q1 | Check AEO and GEO tool claims against official guidance |
| 9 | link | read | [Google: generative AI controls](https://developers.google.com/search/docs/fundamentals/gen-ai-controls) | Q1 | Search AI display is a Search Console setting, separate from Google-Extended |
| 10 | link | thin | [OpenAI publisher FAQ](https://help.openai.com/en/articles/12627856) | Q1 | Link now redirects to the Atlas retirement page; the FAQ text was not there |
| 11 | link | read | [OpenAI: crawler overview](https://developers.openai.com/api/docs/bots.md) | Q1 | Allow OAI-SearchBot and its published addresses to be eligible; ChatGPT-User does not decide search inclusion |
| 12 | link | read | [Anthropic: crawlers and site owners](https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler.md) | Q1 | Blocking Claude-SearchBot or Claude-User may cut visibility; ClaudeBot is training only |
| 13 | link | blocked | [Bing Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a) | Q1 | Loaded without its text |
| 14 | link | read | [Microsoft: GEO in 2026, 2026-12-09](https://about.ads.microsoft.com/en/blog/post/december-2026/geo-in-2026-whats-changed-what-still-works) | Q1 | SEO basics still hold; the evidence and its conditions must be next to the claim; no answer is right when evidence is missing |
| 15 | link | read | [Microsoft: AI Performance report, 2026-02-10](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview) | Q1 | Bing shows cited pages and grounding queries; advises evidence, clear structure and fresh facts |
| 16 | link | read | [Perplexity: crawlers](https://docs.perplexity.ai/docs/resources/perplexity-crawlers) | Q1 | Allow PerplexityBot and its addresses; Cloudflare Bot Fight Mode can still challenge it |
| 17 | link | read | [Search Off the Record: SEO, AIO, GEO part 2, 2026-01-08](https://search-off-the-record.libsyn.com/seo-aio-geo-your-site-third-party-support-to-optimize-for-llms) | Q2 | Danny Sullivan: engineers do not want bite-sized chunks or a separate version for LLMs; gains from such tricks may not last |
| 18 | link | read | [Search Off the Record: How AI is changing Search, 2026-05-01](https://search-off-the-record.libsyn.com/how-ai-is-changing-google-search-and-seo) | Q2 | AI Overviews run on ordinary retrieval and ranking; restating a spec sheet adds nothing |
| 19 | link | read | [Search Off the Record: search result pages, 2026-07-30](https://search-off-the-record.libsyn.com/should-you-block-your-search-result-pages) | Q2 | Internal search pages waste crawling and invite spam; real category pages with context are better |
| 20 | link | read | [Burn Ban Finder: Tulsa County](https://burnbanfinder.com/oklahoma/tulsa-county/) | Q3 | Strongest page of the three; census and wildfire filler, three ad slots, markup date Nov 17 while the page says Dec 26 |
| 21 | link | read | [BurnBanCheck: Tulsa County](https://www.burnbancheck.com/counties/oklahoma/tulsa-county-burn-ban-status/) | Q3 | Says "currently" on a Nov 10 check, 46 days old; same sentence repeated; claims GovernmentService markup |
| 22 | link | read | [BurnOK: Tulsa County](https://burnok.com/oklahoma/tulsa-county/) | Q3 | Title and verdict say BURN OK though the page says it is not permission; three conditions load by script; affiliate product block |
| 23 | link | read | [BurnBanCheck: llms.txt](https://www.burnbancheck.com/llms.txt) | Q3 | Last updated Aug 30; lists query-variant pages as priorities |
| 24 | link | read | [BurnBanCheck: robots.txt](https://www.burnbancheck.com/robots.txt) | Q3 | Bots listed by name under a rule that already allows all |
| 25 | link | read | [BurnBanCheck: sitemap](https://www.burnbancheck.com/sitemap.xml) | Q3 | 1,113 URLs with about 20 top-level variants of one question, 201 state and 50 city pages |
| 26 | link | read | [BurnOK: sitemap](https://burnok.com/sitemap.xml) | Q3 | 417 URLs, daily changefreq on every page including privacy |
| 27 | link | read | [Burn Ban Finder: sitemap](https://burnbanfinder.com/sitemap.xml) | Q3 | 1,161 URLs, state files with separate change dates |
| 28 | link | read | [Our Tulsa County page](https://isthereaburnban.com/us/ok/tulsa-county/) | Q4 | Answer in served HTML; check time only relative; status inside the title; no modified date |
| 29 | link | read | [Our Adair County page](https://isthereaburnban.com/us/ok/adair-county/) | Q4 | Same text as Tulsa apart from names, cities and neighbors |
| 30 | link | read | [Our dataset page](https://isthereaburnban.com/data/) | Q4 | Good method and staleness rules, but not linked as an About page |
| 31 | link | read | [Our agent page](https://isthereaburnban.com/developers/) | Q4 | Clear definitions of ban, restricted, none, unknown |
| 32 | link | read | [Our llms.txt](https://isthereaburnban.com/llms.txt) | Q4 | Describes the API; useful for agents, no effect on Google |
| 33 | link | read | [Our sitemap index](https://isthereaburnban.com/sitemap.xml) | Q4 | About 9,500 URLs, most of them city pages |
| 34 | link | read | [Google: title links](https://developers.google.com/search/docs/appearance/title-link) | Q1 | Title changes can take "a few days to a few weeks" to show; long titles that differ by one item are discouraged |
| 35 | link | read | [Google: byline dates](https://developers.google.com/search/docs/appearance/publication-dates) | Q5 | Show a prominent labeled date and match it with dateModified |
| 36 | link | read | [Google: build a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) | Q5 | priority and changefreq ignored; lastmod used only if "consistently and verifiably" accurate |
| 37 | link | read | [Google: structured data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies) | Q1 | Markup must be visible, current and must not misrepresent affiliation |
| 38 | link | read | [Google: interstitials and dialogs](https://developers.google.com/search/docs/appearance/avoid-intrusive-interstitials) | Q1 | Overlays that cover content can hurt search and trust |
| 39 | link | read | [Google: page experience](https://developers.google.com/search/docs/appearance/page-experience) | Q1 | Asks whether ads interfere with main content and whether content is easy to tell apart |
| 40 | link | read | [Google: FAQ rich result removal](https://developers.google.com/search/docs/appearance/structured-data/faqpage) | Q1 | The FAQ page now redirects to the removal notice |
| 41 | link | read | [Google: site names](https://developers.google.com/search/docs/appearance/site-names) | Q1 | WebSite markup matters most; og:site_name is also considered |
| 42 | link | read | [Google: robots meta tag](https://developers.google.com/search/docs/crawling-indexing/robots-meta-tag) | Q5 | data-nosnippet can hold back part of a page from snippets |
| 43 | link | read | [Google: crawl budget](https://developers.google.com/crawling/docs/crawl-budget) | Q1 | Aimed at 10,000+ page sites that change daily, or many "Discovered" pages |
| 44 | link | read | [Google: snippets](https://developers.google.com/search/docs/appearance/snippet) | Q5 | Length limits and data-nosnippet are the supported snippet controls |
| 45 | link | read | [Google: canonical URLs](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) | Q4 | Redirect is the strongest signal, then rel=canonical |
| 46 | link | read | [Google: JavaScript SEO basics](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics) | Q4 | Google renders script; changing noindex by script is unreliable |
| 47 | link | read | [Google: ask for a recrawl](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl) | Q5 | Recrawl can take days to weeks and is not guaranteed |
| 48 | link | read | [Google: remove a page](https://developers.google.com/search/docs/crawling-indexing/remove-information) | Q5 | Removals tool works within a day and lasts about six months |
| 49 | link | read | [Google: SEO starter guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide) | Q1 | Duplicate content alone is not a spam violation; combine pages that say the same thing |
| 50 | link | read | [Google blog: March 2024 spam policies](https://developers.google.com/search/blog/2024/03/core-update-spam-policies) | Q1 | Sites that break spam policy may rank lower or not appear at all |
| 51 | link | read | [Google: Search quality rater guidelines, 2026-12-10](https://guidelines.raterhub.com/searchqualityevaluatorguidelines.pdf) | Q1 | Sections 4.6.5 and 4.6.6: feed-built pages with little added value rate Lowest even when credited |
| 52 | link | read | [Bing: duplicate content and AI visibility, 2025-12-19](https://blogs.bing.com/webmaster/2025/12/Does-Duplicate-Content-Hurt-SEO-and-AI-Search-Visibility/) | Q1 | Models group near-duplicates and may pick an outdated one; duplicates slow updates |
| 53 | link | read | [Bing: sitemaps in AI search, 2025-07](https://blogs.bing.com/webmaster/2025/7/Keeping-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search/) | Q5 | lastmod with date and time is a key signal for Bing |
| 54 | link | read | [Cloudflare: verified bots](https://developers.cloudflare.com/bots/concepts/bot/verified-bots/) | Q4 | Bots are sorted into Search, Agent and Training behaviors |
| 55 | link | read | [Cloudflare: AI crawler policies](https://developers.cloudflare.com/bots/additional-configurations/block-ai-bots/) | Q4 | Separate allow or block choices for Search, Agent and Training |
| 56 | link | read | [Cloudflare: AI Crawl Control](https://developers.cloudflare.com/ai-crawl-control/) | Q4 | Shows which AI crawlers reach a site, on every plan |
| 57 | link | read | [IndexNow: documentation](https://www.indexnow.org/documentation) | Q5 | One request can tell participating engines that URLs changed |
| 58 | link | read | [IndexNow: FAQ](https://www.indexnow.org/faq) | Q5 | Meant for real changes; submission does not guarantee indexing |
| 59 | link | read | [schema.org: GovernmentService](https://schema.org/GovernmentService) | Q3 | Defined as a service provided by a government organization |
| 60 | link | read | [schema.org: dateModified](https://schema.org/dateModified) | Q5 | Date the work itself was last modified |
| 61 | link | read | [web.dev: agent-friendly sites](https://web.dev/articles/ai-agent-site-ux) | Q1 | Agents use screenshots, raw HTML and the accessibility tree |
| 62 | link | read | [AdSense: ad placement](https://support.google.com/adsense/answer/1346295) | Q3 | Bars content formatted to look like ads and placements that invite accidental clicks |
| 63 | link | read | [Google publisher policies](https://support.google.com/adsense/answer/9335564) | Q3 | Breaking them can cost a site its ads |
| 64 | link | read | [Google publisher policy: low-value screens](https://support.google.com/publisherpolicies/answer/11112688) | Q3 | No Google ads on low-value screens or ones used for alerts |
| 65 | link | thin | [Search Off the Record: small businesses, 2025-07-10](https://search-off-the-record.libsyn.com/seo-for-small-businesses) | Q2 | The part read covers chatbots drawing on websites, not local pages |
| 66 | link | read | [Search Off the Record: duplicates, 2024-12-05](https://search-off-the-record.libsyn.com/handling-dupes-same-same-or-different) | Q2 | Pages that differ by one important token are hard to keep in separate groups |
| 67 | link | read | [Search Off the Record: web spam, 2021-07-06](https://search-off-the-record.libsyn.com/tackling-web-spam-search-quality-and-more) | Q2 | Machine learning handles most obvious spam |
| 68 | link | read | [Search Off the Record: where to focus, 2023-11-21](https://search-off-the-record.libsyn.com/which-aspect-of-my-site-should-i-focus-on) | Q2 | Check first whether the page is indexed, then technical trouble, then quality |
| 69 | link | read | [Search Off the Record: sitemaps, 2022-05-05](https://search-off-the-record.libsyn.com/lets-talk-sitemaps) | Q2 | Priority and change frequency were guesses, so they are not useful |
| 70 | link | thin | [Search Off the Record: structured data, 2022-04-07](https://search-off-the-record.libsyn.com/structured-data-whats-it-all-about) | Q2 | Only the definitions were read |
| 71 | link | read | [Search Off the Record: why not indexed, 2023-06-22](https://search-off-the-record.libsyn.com/why-is-my-site-not-indexed) | Q2 | Requesting indexing does not make weak pages stay |
| 72 | link | read | [Search Off the Record: effect of quality, 2023-09-19](https://search-off-the-record.libsyn.com/the-effect-of-quality-on-search) | Q2 | Quality affects "everything, quite literally", from sitemaps to ranking |
| 73 | link | read | [Search Off the Record: content decay, 2024-05-09](https://search-off-the-record.libsyn.com/what-is-content-decay) | Q2 | An updated date for a trivial fix can mislead readers |
| 74 | link | thin | [Search Off the Record: ranking updates, 2023-08-22](https://search-off-the-record.libsyn.com/help-the-algorithm-has-been-updated) | Q2 | Only background on what an update is |
| 75 | link | read | [Search Off the Record: indexing report, 2026-07-16](https://search-off-the-record.libsyn.com/how-to-read-the-indexing-report) | Q2 | Serious quality doubts lead Google to crawl and index fewer pages |
| 76 | link | read | [Search Off the Record: vibe coding, 2026-05-07](https://search-off-the-record.libsyn.com/vibe-coding-yay-or-nay) | Q2 | "Add some SEO" is not an instruction; name canonicals, sitemap and checks |
| 77 | link | read | [Search Off the Record: crawling challenges, 2026-02-03](https://search-off-the-record.libsyn.com/crawling-challenges-what-the-2025-year-end-report-tells-us) | Q2 | Machine-made URL variations cause much of the reported crawling trouble |
| 78 | link | read | [Search Off the Record: crawling smarter, 2024-08-08](https://search-off-the-record.libsyn.com/crawling-smarter-not-harder) | Q2 | Slowing crawl can be a sign of low-quality content |
| 79 | link | read | [Search Off the Record: SEO for developers, 2025-06-26](https://search-off-the-record.libsyn.com/demystifying-seo-for-developers) | Q2 | Script content is fine if the rendered HTML shows it; test with URL Inspection |
| 80 | link | thin | [Search Off the Record: starter guide rewrite, 2024-01-25](https://search-off-the-record.libsyn.com/rewriting-the-seo-starter-guide) | Q2 | The part read covers how site builders set titles |
| 81 | link | read | [Search Off the Record: Markdown, 2026-06-15](https://search-off-the-record.libsyn.com/should-i-use-markdown-for-my-site) | Q2 | Crawlers already handle HTML; Markdown copies lose links and structure |
| 82 | link | read | [Search Off the Record: need a website, 2026-02-12](https://search-off-the-record.libsyn.com/do-you-still-need-a-website-in-2026) | Q2 | Chatbots still draw their information from websites |
| 83 | link | read | [Burn Ban Finder: Comanche County, TX](https://burnbanfinder.com/texas/comanche-county/) | Q3 | Shows the ban that BurnBanCheck misses |
| 84 | link | read | [Burn Ban Finder: Lampasas County, TX](https://burnbanfinder.com/texas/lampasas-county/) | Q3 | Shows the ban that BurnBanCheck misses |
| 85 | link | read | [BurnBanCheck: Comanche County, TX](https://www.burnbancheck.com/counties/texas/comanche-county-burn-ban-status/) | Q3 | Says no ban as "exact current county status", checked Nov 10 |
| 86 | link | read | [BurnOK: Comanche County, TX](https://burnok.com/texas/comanche-county/) | Q3 | Correct ban, start date and official source |
| 87 | link | read | [Our Comanche County page](https://isthereaburnban.com/us/tx/comanche-county/) | Q4 | Correct answer; cities listed with thin text |
| 88 | link | read | [Burn Ban Finder: accuracy record](https://burnbanfinder.com/accuracy/) | Q3 | Publishes daily checks: 7,045 of 7,115 matched, 2 wrong statuses listed |
| 89 | link | read | [Burn Ban Finder: about](https://burnbanfinder.com/about/) | Q3 | Names method, funding and corrections address |
| 90 | link | read | [Burn Ban Finder: today](https://burnbanfinder.com/today/) | Q3 | National list of counties under a ban, in served HTML |
| 91 | link | read | [Burn Ban Finder: sources](https://burnbanfinder.com/sources/) | Q3 | States what each source covers, what to check locally and last success |
| 92 | link | read | [BurnOK: about](https://burnok.com/about/) | Q3 | Names its operator; says its county data comes from Burn Ban Today |
| 93 | link | read | [BurnBanCheck: methodology](https://www.burnbancheck.com/methodology/) | Q3 | Contradictory review dates, August and June 2026, on one page |
| 94 | link | read | [BurnBanCheck: in my area](https://www.burnbancheck.com/is-there-a-burn-ban-in-my-area/) | Q3 | Question page with no answer |
| 95 | link | read | [BurnBanCheck: near me](https://www.burnbancheck.com/burn-ban-near-me/) | Q3 | Same page with a reworded introduction |
| 96 | link | read | [Burn Ban Today: Tulsa County](https://burnbantoday.com/oklahoma/tulsa-county/) | Q3 | Puts the answer and date in the title; Amazon product list on the page |
| 97 | link | read | [Burn Ban Radar](https://burnbanradar.com/) | Q3 | Shows unverified states as Unconfirmed and says it will not carry yesterday forward |
| 98 | link | read | [BurnDates: about](https://burndates.com/about/) | Q3 | Names the agency behind each state |
| 99 | link | read | [Texas A&M Forest Service: burn bans](https://tfsweb.tamu.edu/burn-bans/) | Q5 | Counties make the orders; the state publishes the map |
| 100 | link | read | [Texas A&M Forest Service: county feed, queried 2026-12-26](https://gis.tfs.tamu.edu/arcgis/rest/services/EOC/BurnBan/FeatureServer/0/query?where=1%3D1&outFields=County%2CBurnBan%2CStartDate&returnGeometry=false&f=json) | Q5 | Lists active bans in all six Texas counties that BurnBanCheck shows as clear |
| 101 | link | thin | [Oklahoma Forestry Services](https://ag.ok.gov/divisions/forestry-services/) | Q5 | General page; no burn ban text |
| 102 | link | thin | [National Weather Service: wildfire safety](https://www.weather.gov/safety/wildfire) | Q5 | General resource page |
| 103 | link | read | [Our Tulsa city page](https://isthereaburnban.com/us/ok/city/tulsa/) | Q4 | Repeats four county answers; no Tulsa city rule |
| 104 | link | read | [Our home page](https://isthereaburnban.com/) | Q4 | About 165 characters of visible text in served HTML |
| 105 | link | read | [Our robots.txt](https://isthereaburnban.com/robots.txt) | Q4 | Search and assistant crawlers are welcome |
| 106 | link | read | [Ahrefs: AI Overview citations, 2026-03-02](https://ahrefs.com/blog/ai-overview-citations-top-10/) | Q6 | 38% of cited pages also rank in the top 10; vendor data |
| 107 | link | read | [Ahrefs: fresh content, 2025-07-28](https://ahrefs.com/blog/do-ai-assistants-prefer-to-cite-fresh-content/) | Q6 | Assistants cite pages 25.7% fresher; Google AI Overviews lean older |
| 108 | link | read | [SE Ranking: llms.txt](https://seranking.com/blog/llms-txt/) | Q6 | No link with citations across nearly 300,000 domains |
| 109 | link | read | [Ahrefs: llms.txt, 2026-06-15](https://ahrefs.com/blog/llmstxt-study/) | Q6 | 97% of files had no requests |
| 110 | link | read | [Ahrefs: schema and citations, 2026-05-11](https://ahrefs.com/blog/schema-ai-citations/) | Q6 | 1,885 pages added markup with no gain |
| 111 | link | read | [HistorySaid deindexing report, 2026-05-15](https://dev.to/kavelaltd/how-we-recovered-from-a-30000-to-5-google-deindex-on-a-programmatic-seo-site-40io) | Q6 | Owner's account: 30,000 indexed URLs fell to 5; cause is their inference |
| 112 | link | read | [Appycodes: programmatic pages, 2026](https://appycodes.com/blog/programmatic-seo-march-2026-update/) | Q6 | Agency panel: pages with live or licensed data mostly survived the March update |
| 113 | link | read | [Brightter: city pages](https://www.brightter.com/articles/programmatic-seo-city-pages-index-bloat) | Q6 | 192 of about 199 city pages earned no qualified traffic |
| 114 | link | read | [SEO Kreativ: programmatic SEO, 2026-09](https://www.seo-kreativ.de/en/blog/programmatic-seo/) | Q6 | Quotes Mueller; noindexing bulk pages had not brought that site's core pages back |
| 115 | link | thin | [GEO paper, 2023, revised 2024](https://arxiv.org/abs/2311.09735) | Q6 | Abstract only |
| 116 | link | read | [Search Engine Journal: Google's AI guide, 2026-05-15](https://www.searchenginejournal.com/googles-new-ai-search-guide-calls-aeo-and-geo-still-seo/575026/) | Q6 | Independent reading matches ours: AEO and GEO are SEO |
| 117 | link | read | [Nazmul Nikhil: Google's AI docs, 2026-12-04](https://nazmulnikhil.com/blog/google-ai-search-documentation-update/) | Q6 | Tracks the late-2026 rewrites and softer wording on llms.txt |
| 118 | link | blocked | [FTC: endorsement guides Q&A](https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking) | Q3 | Returned 404 |
| 119 | link | read | [Burn Ban Finder: Oklahoma](https://burnbanfinder.com/oklahoma/) | Q3 | Count, time and all 77 counties in served HTML |
| 120 | link | read | [BurnOK: Oklahoma](https://burnok.com/oklahoma/) | Q3 | Full county table in HTML; date but no time |
| 121 | link | read | [BurnOK: Texas](https://burnok.com/texas/) | Q3 | 80 counties with start dates in HTML |
| 122 | link | read | [Burn Ban Today: home](https://burnbantoday.com/) | Q3 | National counts by state in HTML |
| 123 | link | read | [BurnDates: home](https://burndates.com/) | Q3 | State counts in HTML; says when a source is between checks |
| 124 | link | read | [Our Oklahoma page](https://isthereaburnban.com/us/ok/) | Q4 | Served HTML says "Checking published reports…" with no count |
| 125 | link | read | [Our Texas page](https://isthereaburnban.com/us/tx/) | Q4 | Same gap while 80 Texas counties have bans |
