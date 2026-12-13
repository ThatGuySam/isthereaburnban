# December 13 source review

At 14:40 UTC, 66 automated sources were failing. These are investigation results and planned checks. See the [release record](secondary-sources-2026-12-13.md) for verification. Local reads can differ from Worker responses.

| Source and issuer | Worker failure | Action | Local fetch |
| --- | --- | --- | --- |
| [ak-dnr-permit-zones](https://dnr.alaska.gov/burn/fireareas) | stale-report | Confirm a new Forestry layer edition | Failed |
| [ak-fairbanks-air-alert](https://forecast.weather.gov/product.php?issuedby=AFG&product=AQA&site=NWS) | parse | NWS has no recent relay. Need a dated DEC decision | Failed |
| [ak-haines-fire-service-permit](https://hainesborough.borough.codes/HBC/15.08.080) | blocked | Cloudflare challenge. Verify current HBC 15.08.080 text and effective date | Failed |
| [ak-hoonah-outdoor-waste](https://hoonah-ak.elaws.us/code/coor_title13_ch13.08_sec13.08.050) | transport | Retry from Worker and compare origin availability | Failed |
| [ar-faulkner-county-conway-daily-permits](https://bp.conwayarkansas.gov/logon.html) | transport | Origin certificate failed. Wait for publisher repair | Failed |
| [ar-little-river-county-burn-status](https://lrcounty.org/) | parse | Restore signed order verification | Passed |
| [ar-lonoke-county-burn-status](https://www.lonokear.gov/fire.html) | stale-http | Stale county mirror. Keep two-hour limit | Failed |
| [ar-rogers-permit](https://ar-rogers.civicplus.com/542/Burn-Permit) | parse | Permit instructions replaced by undated temporary banner. Confirm with city | Failed |
| [ar-union-county-burn-status](https://www.unioncountyar.gov/) | parse | Accept one explicit dated lift within the 30-day window | Passed |
| [az-maricopa-no-burn-day](https://www.maricopa.gov/1244/Air-Quality) | parse | December 11 widget expired | Failed |
| [az-navajo-dispatch-notification](https://extend.navajocountyaz.gov/EmergencyManagement/BurnPermit) | transport | Retry from Worker and compare origin availability | Failed |
| [az-navajo-nation-stage](https://opvp.navajo-nsn.gov/executive-orders/) | moved | WordPress login. Seek public executive order index | Failed |
| [az-nps-grand-canyon](https://www.nps.gov/grca/learn/management/fireinformation.htm) | stale-report | November 4 update expired | Failed |
| [ca-colusa-burn-day](https://countyofcolusaca.gov/461/Air-Pollution-Control-District) | parse | Recognize suspension wording. December 12 expired | Expired |
| [ca-feather-river-burn-day](https://www.fraqmdca.gov/burn-day-status) | parse | December 12 edition. Await current table | Failed |
| [ca-imperial-burn-day](https://apcd.imperialcounty.org/) | parse | December 12 edition. Await current table | Failed |
| [ca-mendocino-burn-day](https://mcaqmd.org/mendocino-county-burn-day-status/) | parse | December 13 edition appeared after midnight. Check next poll | Passed |
| [ca-portola-wood-curtailment](https://www.nsaqmdca.gov/greater-portola-area-hub) | parse | Require matching dates and Rule 231 for the shortened notice | Passed |
| [ca-siskiyou-local-permits](https://www.siskiyoucounty.gov/airpollution/page/burn-day-information) | gone | Find new issuer URL and compare policy | Failed |
| [ca-south-coast-wood-burning](https://www.aqmd.gov/home/programs/community/community-detail?title=check-before-you-burn) | parse | Current forecast appeared after midnight. Check next poll | Passed |
| [ca-tehama-burn-day](https://www.tehcoapcd.net/todays-burn-day-decision/) | parse | No decision outside posted hours | Failed |
| [ca-ventura-ag-burn-day](https://www.vcapcd.org/Forecast.aspx) | parse | Validate short date ranges and all region codes | Passed |
| [ca-yolo-solano-burn-day](https://www.ysaqmd.org/) | parse | Only tentative outlook. Await confirmed edition | Failed |
| [co-adams-current](https://adamscountyco.gov/our-county/office-of-emergency-management/fire-restrictions/) | stale-http | Compare Date and Age from Worker with publisher response | Failed |
| [co-fremont-current](https://fremontcountyco.gov/) | parse | December 12 notice. Check for current edition | Failed |
| [co-grand-slash](https://www.co.grand.co.us/142/Open-Burning) | rule-changed | Correct pile size to 3 by 3 by 2 feet | Passed |
| [ct-deep-fire-danger](https://portal.ct.gov/deep/forestry/forest-fire/forest-fire-danger-report) | parse | Diagnose gateway-only replies. Confirm actual Worker response | Passed |
| [fl-miami-dade-residential-burning](https://www.miamidade.gov/global/permit.page?Mduid_permit=per1518193325458214) | blocked | Cloudflare challenge. Verify residential exceptions and ordinance link. The [commercial form](https://www.miamidade.gov/resources/fire/documents/open-burn-permit-application.pdf) cannot establish them | Failed |
| [ga-gwinnett-daily](https://www.gwinnettcounty.com/government/departments/fire-emergency/outdoor-burning-information) | parse | Use the explicit Sunday restriction with the prior Saturday heading | Passed |
| [ia-rule-area-air-code](https://www.legis.iowa.gov/docs/iac/chapter/567.23.pdf#page=19) | rule-changed | Reviewed both editions. Seven scopes preserved on page 20 | Passed |
| [id-bonneville-county-orders](https://www.bonnevillecountyidaho.gov/page/resolutions) | stale-http | Compare Date and Age from Worker with publisher response | Failed |
| [id-coeur-dalene-fire-status](https://www.cdaid.org/government/departments/fire/) | parse | Check for competing alerts alongside the fire statement | Passed |
| [id-kootenai-air](https://kootenaifire.com/burn-permits/) | parse | Forecast updated December 11. Require fresh issue | Failed |
| [il-cook-open-burning-permits](https://www.cookcountyil.gov/service/open-burning-permit) | stale-http | Compare Date and Age from Worker with publisher response | Failed |
| [mi-spring-lake-brush-burning](https://www.springlaketwp.org/9/How-Do-I) | parse | Locate the reviewed text after the editor ID changed | Passed |
| [mi-ssesa-open-burning](https://perryareafirerescue.com/burning-regulations/) | gone | Find new issuer URL and compare policy | Failed |
| [mn-wright-buffalo-local-rule](https://www.ci.buffalo.mn.us/200/Recreational-Fires-Fire-Pits-Burn-Bans) | gone | Find new issuer URL and compare policy | Failed |
| [ms](https://www.mfc.ms.gov/burning-info/burn-bans/) | parse | Restore cross-check of all 82 permit records | Passed |
| [mt-permit-deer-lodge](https://www.adlc.us/) | parse | Closure and reopening years conflict | Failed |
| [mt-permit-madison](https://www.madisoncountymt.gov/) | parse | Winter notice still references 2025 | Failed |
| [mt-permit-mineral](https://co.mineral.mt.us/departments/disaster-emergency/) | parse | Menu gives no decision | Failed |
| [mt-permit-missoula](https://www.missoulacounty.gov/9652) | parse | Closure and reopening years conflict | Failed |
| [nd-bottineau-renville-orders](https://www.bottineauco.com/fire) | stale-http | Compare Date and Age from Worker with publisher response | Failed |
| [nh-open-burning-permits](https://gc.nh.gov/rsa/html/XIX-A/227-L/227-L-17.htm) | transport | Retry from Worker and compare origin availability | Passed |
| [nj-union-county-parks](https://ucnj.org/commissioners/wp-content/uploads/sites/29/2026/04/Laws-of-Union-County-2026.pdf#page=227) | rule-changed | Verify PDF bytes for section 115-7 instead of relying on HEAD | Passed |
| [nm-bernalillo-open-burning](https://www.cabq.gov/airquality/air-quality-permits/open-burn-program) | blocked | City copies conflict with the reviewed code | Failed |
| [nm-nmed-open-burning](https://www.env.nm.gov/air-quality/burn-smoke-summaries/) | blocked | Primary blocked. Agency PDF fallback returned 32 scoped records excluding Bernalillo | Fallback only |
| [nv-tmfpd-pile-burning](https://tmfpd.us/outdoor-burning/?burn-status-check=1) | parse | Verify the rebuilt banner with its permit season and date | Passed |
| [ny-chenango-permits](https://www.chenangocountyny.gov/DocumentCenter/View/317#page=19) | blocked | Verify public equivalent or request issuer document | Passed |
| [or-umatilla-burn-day](https://umatillacounty.gov/departments/community-development/agricultural-and-residential-burning) | parse | Recheck the next production bulletin | Passed |
| [pa-carbon-municipal-burn-status](https://carbongis.maps.arcgis.com/apps/webappviewer/index.html?id=b59aeef167da47e8884609b2ee6c926d) | transport | Retry from Worker and compare origin availability | Failed |
| [tn-seasonal-burn-permits](https://www.tn.gov/tnwildlandfire/prevention/safe-debris-burning/permits.html) | blocked | Restore bounded statutory backup | Passed |
| [tx-bexar-county-issuer](https://www.bexar.org/630/Fire-Marshal) | parse | Accept cutoff times in dated advice alongside the county lift | Passed |
| [ut-daq-local-open-burn-permits](https://air.utah.gov/OpenBurning/form/index.php?e=application) | parse | Current dates now visible. Check next scheduled run | Passed |
| [ut-fayette-residential-burning-season](https://fayetteutah.gov/council-ordinances) | blocked | Verify public equivalent or request issuer document | Passed |
| [ut-weber-fire-district-open-burn](https://www.weberfiredistrict.com/burning-info) | stale-http | Compare Date and Age from Worker with publisher response | Failed |
| [va-hampton-local-rule](https://hampton.legistar.com/LegislationDetail.aspx?GUID=2E61CEBC-5FC8-4513-9FD3-8EB3A3A7C04C&ID=6824825&Options=&Search=) | blocked | Verify public equivalent or request issuer document | Failed |
| [va-james-city-local-rule](https://www.jccalert.org/2710/Permits) | blocked | Cloudflare challenge. Verify the current open-burning permit section and linked order | Failed |
| [va-roanoke-city-local-rule](https://www.roanokeva.gov/DocumentCenter/View/17223/FOBB---Open-Burning-and-Bonfire) | blocked | Cloudflare challenge. Request the dated city open-burning and bonfire document | Failed |
| [va-waynesboro-local-rule](https://www.waynesboro.va.us/DocumentCenter/View/6766/Burn-Policy?bidId=) | blocked | Cloudflare challenge. Request the dated city burn policy | Failed |
| [vt-open-burning-permits](https://legislature.vermont.gov/statutes/section/10/083/02645) | transport | Mark temporary statutory fallback with original review deadline | Passed |
| [wa-yakima-air](https://www.yakimacleanair.org/) | parse | Separate air status from seasonal announcements | Passed |
| [wi-adams-recycling-rule](https://ecode360.com/36178521#36178582) | rule-changed | Verified unchanged burning text after new littering subsection | Passed |
| [wi-appleton-fireplace-permit](https://applications.appleton.org/departments/fire/onlinepermits/firepermit.aspx) | transport | Retry from Worker and compare origin availability | Failed |
| [wi-dnr-burn-permits](https://apps.dnr.wi.gov/forestryapps/burnrestriction) | parse | December 9 latest observed. Keep same-day requirement | Failed |
| [wi-racine-city-burning-rule](https://cityofracine.legistar.com/View.ashx?GUID=12B3AB1C-73B5-414C-B3DD-36ED14A4F921&ID=14961848&M=F) | blocked | Verify public equivalent or request issuer document | Failed |
