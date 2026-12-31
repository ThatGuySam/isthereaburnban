/**
 * Publisher sites that refuse our automated checks. `fetchSource` never contacts a host listed here:
 * no retry, no other route into the same site. The sources stay registered. They read a verified copy
 * on another official host, or serve a dated review until it expires, then fail and read "Unsure".
 *
 * Deleting a line resumes checks. Do that when the publisher tells us how it wants to be read, or lets
 * us in. An outage does not belong here: www.srca.nm.gov also answers 403, but with a server error page,
 * so it is still checked.
 *
 * `since` is the UTC date of the first refused check. `note` is what we know about how the site might
 * like to be reached. Match is on the exact hostname.
 */
export type BlockedHost = { since: string; note: string };

// One vendor rule reached all of these sites on the same day.
const CIVICPLUS: BlockedHost = {
  since: "2026-12-20",
  note: "CivicPlus Anubis browser check for our Worker's network. robots.txt allows general crawlers with a 10-second crawl delay. One plain request from another network was answered on December 31.",
};

export const BLOCKED_HOSTS: Record<string, BlockedHost> = {
  "www.fs.usda.gov": { since: "2026-12-22", note: "Azure refuses every request, robots.txt included, from any network we tried. Covers all our Forest Service sources." },

  // A browser check, also from another network.
  "www.iowadnr.gov": { since: "2026-12-31", note: "Cloudflare browser check from any network we tried." },
  "www.davenportiowa.com": { since: "2026-12-30", note: "Cloudflare browser check from any network we tried. robots.txt allows search use." },
  "www.miamidade.gov": { since: "2026-11-26", note: "Cloudflare browser check from any network we tried." },
  "midlandcountymi.gov": { since: "2026-12-16", note: "Cloudflare browser check from any network we tried." },
  "fire.slc.gov": { since: "2026-12-15", note: "Cloudflare browser check from any network we tried. robots.txt allows search use." },
  "www.jccalert.org": { since: "2026-11-24", note: "Cloudflare browser check from any network we tried." },
  "hainesborough.borough.codes": { since: "2026-11-26", note: "Cloudflare browser check. robots.txt allows search use." },

  // A flat refusal, also from another network.
  "cityofracine.legistar.com": { since: "2026-12-07", note: "Akamai refuses every request." },
  "hampton.legistar.com": { since: "2026-12-07", note: "Akamai refuses every request." },
  "www.roanokeva.gov": { since: "2026-11-24", note: "Cloudflare refuses every request." },
  "www.waynesboro.va.us": { since: "2026-11-24", note: "Cloudflare refuses every request." },

  "coralville.org": CIVICPLUS,
  "www.saginaw-mi.com": CIVICPLUS,
  "www.sibleycounty.gov": CIVICPLUS,
  "www.cityofdouglasga.gov": CIVICPLUS,
  "www.jesupga.gov": CIVICPLUS,
  "gunnisoncounty.org": CIVICPLUS,
  "co.routt.co.us": CIVICPLUS,
  "www.co.routt.co.us": CIVICPLUS,
  "www.valdezak.gov": CIVICPLUS,
  "www.whitepinecounty.net": CIVICPLUS,
  "www.cityofchesapeake.net": CIVICPLUS,

  // Refuses our Worker's network, but answered one plain request from another on December 31.
  "fayetteutah.gov": { since: "2026-11-26", note: "Browser check for our Worker's network only. robots.txt asks for a 5-second crawl delay." },
  "www.cityofelynv.gov": { since: "2026-12-30", note: "Refuses our Worker's network only." },
  "fabiustownship.org": { since: "2026-12-30", note: "Refuses our Worker's network only." },
  "www.depdata.ct.gov": { since: "2026-11-24", note: "The gateway sends our Worker's network a Page Not Found page. DEEP's email list is the other official route." },
};

/** The entry for a URL's exact host, or undefined when we may read it. */
export function blockedHost(url: string | undefined): BlockedHost | undefined {
  const host = url && URL.canParse(url) ? new URL(url).hostname : "";
  return Object.hasOwn(BLOCKED_HOSTS, host) ? BLOCKED_HOSTS[host] : undefined;
}

/**
 * A source we are deliberately not checking: its publisher is listed and the last result was that
 * block. A changed rule or any other failure is still a live problem.
 */
export const isHeld = (sourceUrl: string | undefined, failure: string | null | undefined) =>
  failure === "blocked" && blockedHost(sourceUrl) !== undefined;
