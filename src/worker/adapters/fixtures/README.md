# County feed captures

[Texas A&M Forest Service](https://tfsfrp.tamu.edu/WILDFIRES/BURNBAN.txt) dated the saved UTF-16LE `tx.txt` edition “82 Texas Burn Bans - 11/23/2026 10:52:12 AM” Central time. It names 82 counties, starting with ARCHER. The other 172 have no entry. The [county layer](https://gis.tfs.tamu.edu/arcgis/rest/services/EOC/BurnBan/FeatureServer/0) in `tx.json` has an explicit Yes or No for all 254 counties.

The December 29, 2026 replay uses the original captures from `32b596b`. The zero-count header, missing entries and newer Travis order in the tests are simulated.
