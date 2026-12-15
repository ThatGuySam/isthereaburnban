# New Hampshire source captures, November 24, 2026

All captures used the site's status-checker user agent and HTTP GET.

| Fixture | Request URL | Capture time (UTC) |
| --- | --- | --- |
| `rsa-227-l-17-2026-11-24.html` | https://gc.nh.gov/rsa/html/XIX-A/227-L/227-L-17.htm | 2026-11-24 16:19:47 |
| `usfs-alerts-2026-11-24.html` | https://www.fs.usda.gov/r09/whitemountain/alerts | 2026-11-24 16:19:49 |
| `usfs-town-hall-road-2026-11-24.html` | https://www.fs.usda.gov/r09/whitemountain/alerts/town-hall-road-camping-and-fire-restrictions | 2026-11-24 16:20:16 |

The statute is intact. The Forest Service HTML retains the Drupal alerts view and the complete order article, with the surrounding site layout removed.

The Town Hall Road alert shows a June 8, 2026 posting date. The signed order and its HTML transcription give June 1, 2026 as the effective date and June 1, 2031 as the expiration unless rescinded first. The copy was signed June 5. Its campfire provision applies to National Forest lands within a quarter mile of the mapped portions of Forest Roads 17 and 38 in Jackson and Chatham. Both towns are in Carroll County (33003). The separate Wild River Fire order closes access to an incident area through January 1, 2027 and specifies area, road and trail entry prohibitions. [Signed Town Hall Road order](https://www.fs.usda.gov/sites/nfs/files/r09/whitemountain/publication/alerts/Town%20Hall%20Road%20Camping%20and%20Fire%20Restrictions%20%E2%80%93%20Order.pdf) · [Order map](https://www.fs.usda.gov/media/269261) · [Census county map](https://www2.census.gov/geo/pvs/bas/bas24maps/st33_nh/cou/c33003_carroll/BAS24C23300300000.pdf) · [Wild River closure order](https://www.fs.usda.gov/media/276514)

## Inventory checks

Direct HTTP GET results on November 24.

| Publisher | Result |
| --- | --- |
| [Fremont](https://fremont.nh.gov/1284/Burning-Information-Fire-Permits) | 200. Town permit and category guidance with a link to the state application. |
| [Grantham](https://granthamnh.gov/index.asp?SEC=0EF32DE1-A056-4AD5-9505-6BC9FA7B1FC6) | 200. In-person permit hours and a fire-danger link. The legacy permit vendor host failed DNS. |
| [Greenland](https://greenland.nh.gov/1414/Burn-Permits) | 200. Same-day permits, permitted burn hours, no permits on Class 4 or 5 days, and discretionary issuance at Class 3. |
| [Hanover](https://hanovernh.org/274/Burning-Permit-Information) | 200. Standing permit instructions and an explanation of how a danger level can prompt a separate ban. |
| [Lebanon](https://lebanonnh.gov/324/Fire-Danger-Rating) | 200. Danger-rating guidance and possible suspension at Class 3 or higher. |
| [Concord](https://www.concordnh.gov/1110/Burn-Permits) | 200. Same-day permit instructions and daytime hour and rain rules. |
| [Dover lift](https://www.dover.nh.gov/services/online-services/news-events/news-2020/fire-restrictions-lifted-burn-permits-available.html) | 200. October 21, 2020 notice lifts restrictions and resumes permits. |
| [Dover restrictions](https://www.dover.nh.gov/services/online-services/news-events/news-2020/very-high-fire-danger-level-in-dover-today.html) | 200. September 22, 2020 notice describes a Red Flag Warning and permit restrictions. |
| [Forestry daily fire danger](https://www.nhdfl.dncr.nh.gov/forest-protection/daily-fire-danger) | Akamai 403. Forestry disseminates danger classes via email, social posts and the automated hotline. |
| [Forestry permit brochure](https://www.nhdfl.dncr.nh.gov/sites/g/files/ehbemt866/files/inline-documents/fire-law-brouchure.pdf) | Akamai 403 on direct GET. The indexed April 2023 brochure summarizes permit categories and cites the former rule numbering. |

The checked CivicPlus alert centers for Fremont, Greenland, Hanover, Lebanon and Concord had no current burn notices. The state permit portal answered, and its public application starts with personal identification fields. The NWS active New Hampshire response had zero features at approximately 16:21 UTC. These checks leave temporary municipal and statewide order status unconfirmed. [Permit portal](https://nh.burnsafeamerica.com/) · [NWS active alerts](https://api.weather.gov/alerts/active?area=NH)

The General Court's current rules describe permit suspension at Ncr 561.09, and permit hours at Ncr 561.04. The Governor can issue woodland fire proclamations with Executive Council approval under RSA 227-L:15. An apparent November 2026 press clipping repeated the October 29, 2025 rescission. Rochester's contemporaneous notice gives the effective date, and the November 2026 Council schedule lists November 10 as its meeting date. [Administrative rules](https://gc.nh.gov/rules/state_agencies/ncr520-590.html) · [RSA 227-L:15](https://gc.nh.gov/rsa/html/XIX-A/227-L/227-L-15.htm) · [Rochester's October 2025 confirmation](https://news.rochesternh.gov/statewide-burn-ban-lifted-rochester-fire-department-urges-caution/) · [Council schedule](https://www.sos.nh.gov/gc-schedule)

## County pass captures

The county-pass HTML captures retain the publisher's decision panel or reviewed rule text and its selector ancestors. The PDFs are byte-for-byte captures. All requests were public GETs using the project user agent on November 26, 2026. The times below are the HTTP Date values in UTC.

| Fixture | Request URL | Time |
| --- | --- | --- |
| `nashua-permit-status-2026-11-26.html` | https://nashuanh.burnpermits.com/ | 13:05:01 |
| `hudson-permit-status-2026-11-26.html` | https://hudsonnh.burnpermits.com/ | 13:05:30 |
| `laconia-permit-rule-2026-11-26.html` | https://www.laconianh.gov/709/Permits-and-Inspection-Guidelines | 13:07:07 |
| `madison-permit-rule-2026-11-26.html` | https://www.madison-nh.org/departments/firerescue-department/ | 13:10:29 |
| `sullivan-warden-rule-2026-11-26.pdf` | https://townofsullivannh.com/vertical/sites/%7B55112C42-38E1-4306-9104-21AA508BD373%7D/uploads/ANSWERS_-_Fire_Department.pdf | 13:12:44 |
| `gorham-permit-rule-2026-11-26.html` | https://www.gorhamnh.gov/pages/emergency-services | 13:12:45 |
| `hanover-snow-rule-2026-11-26.html` | https://hanovernh.org/274/Burning-Permit-Information | 13:07:08 |
| `nashua-permit-rule-2026-11-26.html` | https://nashuanh.gov/1364/Residential-Burning-Permits | 13:04:26 |
| `manchester-recreational-fire-rule-2026-11-26.html` | https://www.manchesternh.gov/Departments/Fire/Fire-Prevention/Safety-Compliance-Standards | 13:07:38 |
| `concord-setback-rule-2026-11-26.html` | https://www.concordnh.gov/1110/Burn-Permits | 13:05:00 |
| `portsmouth-streets-rule-2026-11-26.html` | https://www.portsmouthnh.gov/fire/online-burn-permitting | 13:04:26 |
| `somersworth-burn-rule-2026-11-26.pdf` | https://www.somersworthnh.gov/sites/g/files/vyhlif1226/f/uploads/fire_safety_and_emergency_tips.pdf | 13:10:29 |
| `claremont-burn-zone-rule-2026-11-26.html` | https://www.claremontnh.com/faq | 13:10:29 |
| `../../lib/fixtures/fluent-burn-permits-ban-2026-11-26.html` | https://yavco.burnpermits.com/ | 13:07:29 |

Nashua and Hudson were permissive under their existing permit terms. The Yavapai capture establishes the shared vendor's explicit ban banner. The county-pass tests also change the text and addresses in memory to check that ambiguous decisions and revised rules require review.

## December 14 DFL permit system capture

From a temporary Cloudflare Worker on 2026-12-15 near 05:00 UTC, `gc.nh.gov` and `www.gencourt.state.nh.us` returned Cloudflare HTTP 520, which production had logged since Nov 24. DNCR's `nhdfl.dncr.nh.gov` pages returned an Akamai "Access Denied" 403, and that host also refused a direct GET from tiki. `nhfirepermit.com` redirects to the Division of Forests and Lands' online fire permit system at `nh.burnsafeamerica.com`, which answered the Worker with HTTP 200. `dfl-permit-system-2026-12-14.html` is that page as read from tiki at 05:00 UTC, with the form's request-verification token replaced by `REDACTED`. Its FAQ restates RSA 227-L:17's permit requirement and its snow-cover exception. The adapter requires both answers verbatim.
