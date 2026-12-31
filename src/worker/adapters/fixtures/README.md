# County feed captures

[Texas A&M Forest Service](https://tfsfrp.tamu.edu/WILDFIRES/BURNBAN.txt) dated the saved UTF-16LE `tx.txt` edition “82 Texas Burn Bans - 11/23/2026 10:52:12 AM” Central time. It names 82 counties, starting with ARCHER. The other 172 have no entry. The [county layer](https://gis.tfs.tamu.edu/arcgis/rest/services/EOC/BurnBan/FeatureServer/0) in `tx.json` has an explicit Yes or No for all 254 counties.

The December 29, 2026 replay uses the original captures from `32b596b`. The zero-count header, missing entries and newer Travis order in the tests are simulated.

## Mississippi

The [Forestry Commission](https://www.mfc.ms.gov/burning-info/burn-bans/) publishes [table 1775](https://www.mfc.ms.gov/wp-admin/admin-ajax.php?action=wp_ajax_ninja_tables_public_action&table_id=1775&target_action=get-all-data). The November 23 `ms.json` capture (`32b596b`) and `ms-edition.html` row identifiers (`de0e731`) have 49 matching entries. The latest readable expiration is “12/30/26” for Humphreys. Lawrence shows “1214/26”.

The December 29 replay leaves that typo intact. The modified Lawrence date and future-only edition in the tests are simulated. The separate [December 13 empty-table verification](../../../docs/handoffs/secondary-sources-2026-12-13.md#mississippi) requires the permit system's explicit county flags.
