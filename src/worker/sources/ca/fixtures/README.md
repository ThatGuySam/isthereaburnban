# CARB PFIRS fixture

`pfirs.html` is the public [CARB basin overview](https://ssl.arb.ca.gov/pfirs/cb3/cb3.php) captured November 24, 2026 at 04:18 UTC. The 24-hour column displays Tuesday, November 24. The file preserves the publisher's table markup with normalized line endings and trailing whitespace removed.

The December 29 review used this saved November 24 capture. It shows “Burn”, “Burn (Fair)” and “Burn (Good)” with distinct county lists and elevations. Changes to the dates, qualifiers, counties, duplicate columns and conflicting decisions in the tests are simulated. The original table remains unchanged.

The separately verified [CAL FIRE page](https://burnpermit.fire.ca.gov/current-burn-status/) returned HTTP 403 with an Akamai Access Denied page. That response is in the shared HTTP fixtures.
