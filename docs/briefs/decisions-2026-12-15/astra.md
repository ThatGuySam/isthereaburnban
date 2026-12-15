# Decision brief — Is There a Burn Ban?

**December 15, 2026.** My recommendation is to improve coverage through publisher-supported access, independent official sources and automated review reminders. Keep the existing freshness and reporting limits.

I reviewed the repaired code at `origin/v2-cloudflare` (`d477d67`), because the local checkout (`d43e71a`) predates the repairs. No files changed, no browser launched, and no messages sent.

## 1. User-Agent and Legistar

**Recommendation — Keep the existing User-Agent and request publisher approval. Option C. Confidence high.**

`src/worker/sources/lib/http.ts` sets the shared User-Agent to `isthereaburnban.com status checker (+https://isthereaburnban.com/developers/)`.

A URL is optional under [HTTP semantics, RFC 9110 §10.1.5](https://www.rfc-editor.org/info/rfc9110/). A clearly identified URL-free bot would be reasonable etiquette in isolation. However, the December repair investigation identified a deliberate URL filter. Changing the header specifically to defeat that filter conflicts with the project's no-bypass principle.

Hampton also has a different failure pattern. Its PDF worked from tiki with the existing User-Agent, while the legislative detail page and API remained blocked. Removing the URL might accomplish nothing there.

**Implementation**

- Ask Granicus and both city clerks for approved automated access, a supported endpoint or an alternative ordinance copy.
- Retain Racine's verified fire FAQ and Hampton's dated review.
- If Granicus explicitly approves a URL-free identifier, implement an exact-host exception in `lib/http.ts`, with regression tests in `lib/helpers.test.ts`. Preserve explicit source-specific headers.

**Risk.** A global change exposes every publisher to a new client identity and could break currently functioning sources. A publisher-approved exception limits that risk.

## 2. Connecticut DEEP

**Recommendation — Contact DEEP and investigate its official email distribution. Accept unknown meanwhile. Confidence high.**

There is a promising alternative distribution channel. DEEP offers a [Forest Fire Danger ListServ](https://portal.ct.gov/DEEP/Forestry/Forest-Protection/Forest-Fire-Danger-ListServ) and publishes `deep.forestry@ct.gov` for assistance. Its [fire reporting page](https://portal.ct.gov/DEEP/Forestry/Forest-Fire/Fire-Danger-Weather-and-Reporting) also explains that publication frequency varies with conditions.

**Implementation**

- Ask DEEP for a public data endpoint, Worker access or permission to process its distributed reports.
- Determine whether listserv messages contain the actual dated county ratings or merely link to the blocked report. If they contain the ratings, investigate an authenticated inbound email route with strict sender validation, date checks and replay rejection.
- Reuse the rating and county validation in `src/worker/sources/ct/fire-danger.ts`. Preserve its 24-hour freshness limit and same-day requirement.

**Is a tiki relay legitimate?** A self-hosted collector can be legitimate with publisher approval. Here its specific purpose would be getting around differential gateway filtering. I would require DEEP's agreement before using it. A push endpoint also introduces authentication and operational dependencies that conflict with the current credential-free design.

**Risk.** NWS, WFAS and modeled fire-danger data answer related weather questions. They cannot establish DEEP's official determination. Keep them separate.

## 3. Montana county winter notices

**Recommendation — Add Missoula as a verified secondary and request portal corrections for all four counties. Confidence high.**

Missoula's [December 2 county announcement](https://www.missoulacounty.gov/news/outdoor-burning-in-missoula-county-closed-for-season) explicitly closes ordinary outdoor burning seasons and anticipates reopening March 1, 2027, weather permitting. I could read its indexed text, although direct retrieval failed.

[Montana DEQ's November 30 announcement](https://news.mt.gov/Department-of-Environmental-Quality/Winter-Burning-Starts-Tuesday) confirms a separate winter authorization process covering all four counties. [Madison's permit page](https://madisoncountymt.gov/193/Online-Burn-Permits) mentions March 1 without establishing the current winter's closure.

**Implementation**

- Extend `mt/permit-portal.ts` with an optional county secondary for missing or stale winter notices.
- Prefer a stable county status page. For Missoula, verify the dated announcement from Worker egress before enabling it.
- Report only the ordinary permit-season closure, preserve winter exceptions and expire the evidence by March 1 local time. Require fresh confirmation of reopening.
- Keep Deer Lodge, Madison and Mineral unknown until equivalent evidence exists. Send Tyler/NIC and county administrators one consolidated defect report.

**Risk.** A county permit closure could be misrepresented as a blanket fire ban. Avoid hardcoding an annually recurring closure from one winter's announcement.

## 4. Reviewed-backup expiries

**Recommendation — Automate review preparation and reminders. Require human approval for renewal. Retain the 180-day maximum. Confidence high.**

An unchanged PDF can remain publicly accessible after repeal. The Chenango repair demonstrates exactly why digest equality alone cannot establish continuing legal validity. Additionally, the handoff records that some New Mexico primaries are blocked even from tiki.

**Implementation**

- Extend `src/worker/sources/monitor.ts` with reminders at **60, 30, 14 and 7 days** before expiry. Include the reminder threshold in the digest hash so deduplication cannot suppress it.
- Inventory reviews independently of the existing seven-day failure filter, including off-season rules and review dates stored outside `lib/local-reviews.json`.
- Generate a review packet containing the original evidence, permitted live comparisons, changes and links to possible amendments. Never automatically advance `reviewedAt`.
- Keep `statutory-fallback.ts` and `shared/evidence.ts` aligned. Test expiry, changed documents and restoration.

Keep 180 days for stable standing rules. Use shorter, source-specific deadlines for temporary or season-dependent evidence where warranted. Schedule Fayette's review before June 1, despite its June 12 expiry.

**Risk.** Shortening everything to 90 days doubles review work while doing little to detect superseding legislation. Human review remains necessary, but gathering the evidence need not be manual.

## 5. Navajo Nation

**Recommendation — Preserve scoped unknown and seek an authoritative replacement index. Confidence high.**

I found no independently verifiable subsequent order. The Nation's main website has previously hosted a [signed 2025 rescission](https://www.navajo-nsn.gov/Portals/0/ANNOUNCEMENTS%20-%20SHORT%20TERM/Executive%20Order%2005-2025%20-%20Fire%20Restriction%20Lifting.pdf), making it a worthwhile alternate publication channel to investigate. The current presidential index and BIA record were inaccessible to my direct web checks.

**Implementation**

- Keep `az/navajo-nation.ts` polling daily with its existing 36-hour freshness limit and scoped unknown for the three counties.
- Ask Navajo Forestry, Fire & Rescue and BIA Navajo Region for a public current-orders register covering amendments and rescissions.
- Use official social posts and news as discovery leads. Require authoritative evidence before publishing a stage.
- Alert once when a new order, restored index or populated BIA stage appears for review.

**Risk.** Neither an old signed order nor an empty BIA field establishes today's restrictions. County and federal land restrictions cannot substitute for tribal authority.

## Ranked actions to take now

1. **Build expiry reminders and review packets.** Prevents predictable coverage losses across the entire inventory.
2. **Contact Connecticut DEEP.** Investigate the listserv and approved access for statewide coverage.
3. **Add the Missoula secondary and report Montana portal defects.** Immediate seasonal coverage opportunity.
4. **Request a Navajo Nation public orders source.** Preserve unknown until verified.
5. **Request Legistar access.** Keep the shared User-Agent unchanged while existing backups serve.