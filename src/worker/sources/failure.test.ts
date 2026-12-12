// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import audit from "../../../docs/audits/failing-sources-2026-12-10T0209Z.json";
import { classifyFailure } from "./failure";
import { BlockedError, HttpError } from "./lib/http";
import { RuleChangedError } from "./statutory-fallback";

const expected = new Map(Object.entries({
  "parse": [
    "Alaska Forestry: stale or undated permit zone report (layer edit 2026-09-15T18:15:15.435Z). Check your area Forestry office.",
    "Bexar County: current Fire Marshal advisory or a newer order needs review",
    "Bowman County: review the changed burn restrictions notice",
    "CDPHE: invalid, future or expired Denver Metro forecast window",
    "Connecticut DEEP report unavailable after same-day retry (Error: Connecticut DEEP: expected one daily fire danger report cell; Error: Connecticut DEEP: expected one daily fire danger report cell)",
    "Expected one reviewed HTML rule region",
    "Expected one status section matching .content-col > .usn_cmp_alertbox",
    "Expected one status section matching article[data-history-node-id=\"244740\"]",
    "Expected one status section matching div[style=\"text-align: center\"]",
    "Fairbanks: expected one DEC air-quality relay",
    "Faulkner: unrecognized burn-ban decision",
    "Feather River: unrecognized decision or burn hours",
    "Grand Canyon fire bulletin: missing, future or stale update date",
    "Hamilton APCB: expected permitted burn hours and a permit requirement",
    "Hawaiʻi Clean Air Branch: unrecognized notice area \"MAUI COUNTY\"",
    "Juneau: stale or invalid wood-smoke decision time",
    "Kentucky Forestry: no county entries could be verified",
    "Little River: unverified burn-ban order",
    "Minnesota DNR: no mapped permit areas updated within 48 hours",
    "Montana permit service: missing current status for Anaconda-Deer Lodge",
    "Montana permit service: missing current status for Butte-Silver Bow",
    "Montana permit service: missing current status for Madison",
    "Montana permit service: missing current status for Mineral",
    "Montana permit service: missing current status for Missoula",
    "Montana permit service: missing current status for Ravalli",
    "Multnomah: missing or stale wood-burning advisory",
    "Nested status grid cells",
    "Portola: missing season or scope in curtailment notice",
    "Tehama: unrecognized daily decision",
    "Truckee Meadows: expected one daily pile-burning banner",
    "Umatilla: missing or stale dated burn day",
    "Union: unrecognized or ambiguous burn-ban notice",
    "ca-colusa-burn-day: no current dated decisions",
  ],
  "code": [
    "Invalid redirect value. Use \"follow\" or \"manual\". To use \"error\", enable the fetch_redirect_error compatibility flag.",
  ],
  "transport": [
    "The operation was aborted due to timeout",
    "https://bp.conwayarkansas.gov/logon.html -> HTTP 526",
    "https://gc.nh.gov/rsa/html/XIX-A/227-L/227-L-17.htm -> HTTP 520",
    "https://www.waycrossga.gov/Error.aspx?aspxerrorpath=/182/Fire-Safety -> HTTP 500",
  ],
  "rule-changed": [
    "ak-denali-park-winter-fires: reviewed local burning rule changed",
    "co-grand-slash: reviewed local burning rule changed",
    "mo-ozark-district-local-rule: reviewed local burning rule changed",
    "nj-union-county-parks: reviewed local burning rule changed",
    "wi-adams-recycling-rule: reviewed local burning rule changed",
  ],
  "blocked": [
    "https://cityofracine.legistar.com/View.ashx?GUID=12B3AB1C-73B5-414C-B3DD-36ED14A4F921&ID=14961848&M=F -> blocked (HTTP 403): Forbidden",
    "https://fayetteutah.gov/documents/1443/Burn_Ordinance_Fayette.docx.pdf -> blocked (HTTP 403): Cloudflare challenge",
    "https://hainesborough.borough.codes/HBC/15.08.080 -> blocked (HTTP 403): Cloudflare challenge",
    "https://hampton.legistar.com/View.ashx?GUID=CB8B5BBA-EFCA-43BC-96FA-C4399FCC3740&ID=13223138&M=F -> blocked (HTTP 403): Forbidden",
    "https://nafrs.org/burn-permit -> blocked (HTTP 403): Forbidden",
    "https://www.chenangocountyny.gov/DocumentCenter/View/317/Local-Law-No-1-of-2023---A-Local-Law-Providing-for-the-Administration-and-Enforcement-of-the-New-York-State-Uniform-Fire-Prevention-and-Build -> blocked (HTTP 403): Forbidden",
    "https://www.irvingtownship.org/burn-permits/ -> blocked (HTTP 403): Forbidden",
    "https://www.jccalert.org/2710/Permits -> blocked (HTTP 403): Forbidden",
    "https://www.lawtonmi.org/wp-content/uploads/2020/04/open-burning-ordinance.pdf -> blocked (HTTP 403): Forbidden",
    "https://www.miamidade.gov/global/permit.page?Mduid_permit=per1518193325458214 -> blocked (HTTP 403): Cloudflare challenge",
    "https://www.morgancountyutah.gov/additional-wildland-burn-permit -> blocked (HTTP 403): Forbidden",
    "https://www.roanokeva.gov/DocumentCenter/View/17223/FOBB---Open-Burning-and-Bonfire -> blocked (HTTP 403): Forbidden",
    "https://www.srca.nm.gov/parts/title20/20.002.0060.html -> blocked (HTTP 403): Forbidden",
    "https://www.srca.nm.gov/parts/title20/20.011.0021.html -> blocked (HTTP 403): Forbidden",
    "https://www.tn.gov/tnwildlandfire/prevention/safe-debris-burning/permits.html -> blocked (HTTP 403): Forbidden",
    "https://www.waynesboro.va.us/DocumentCenter/View/6766/Burn-Policy?bidId= -> blocked (HTTP 403): Forbidden",
  ],
  "gone": [
    "https://perryareafirerescue.com/burning-regulations/ -> HTTP 404",
    "https://www.siskiyoucounty.gov/airpollution/page/burn-day-information -> HTTP 404",
  ],
  "too-large": [
    "https://sbcfire.org/openburningstatus/ exceeded 2000000 bytes",
  ],
  "moved": [
    "https://wordpress.com/log-in?redirect_to=https%3A%2F%2Fopvpsite.wordpress.com%2Fwp-admin%2F -> blocked (HTTP 403): Forbidden",
  ],
  "stale-http": [
    "https://www.blm.gov/sites/default/files/docs/2026-10/FPO-SD-Stage1-Oct01-2026.pdf -> stale or undated HTTP response",
    "https://www.bonnevillecountyidaho.gov/page/resolutions -> stale or undated HTTP response",
    "https://www.co.cheyenne.co.us/assets/pdfs/Burn_Ban_Notice(3.31.26).pdf -> stale or undated HTTP response",
    "https://www.gemfire2.org/burnban -> stale or undated HTTP response",
    "https://www.lonokear.gov/data/burnban.json -> stale or undated HTTP response",
    "https://www.weberfiredistrict.com/burning-info -> stale or undated HTTP response",
  ],
  "roster": [
    "ia-cedar-ema: full source missing 98 counties",
    "ia-decatur-ema: full source missing 98 counties",
    "ia-mills-ema: full source missing 98 counties",
    "ia-pottawattamie-ema: full source missing 98 counties",
  ],
}).flatMap(([failure, messages]) => messages.map((message) => [message, failure])));

test("every distinct audit error has the expected failure class", () => {
  expect(new Set(audit.failing.map(({ error }) => error))).toEqual(new Set(expected.keys()));
  for (const source of audit.failing) {
    expect(classifyFailure(source.error, source)).toBe(expected.get(source.error));
  }
});

test("host comparison groups www and parent-child names but separates siblings", () => {
  const source = { sourceUrl: "https://www.county.example.co.uk/status" };
  for (const host of ["county.example.co.uk", "example.co.uk", "feeds.county.example.co.uk"]) {
    expect(classifyFailure(new HttpError(`https://${host}/feed`, 410), source)).toBe("gone");
  }
  for (const host of ["state.example.co.uk", "notcounty.example.co.uk"]) {
    expect(classifyFailure(new HttpError(`https://${host}/feed`, 410), source)).toBe("moved");
  }
});

test("cross-host HTTP failures distinguish moves from transport errors", () => {
  const source = { sourceUrl: "https://county.example.gov/status" };
  const target = "https://data.example.net/feed";
  const cases = [
    [302, "moved"], [404, "moved"], [304, "parse"],
    [408, "transport"], [429, "transport"], [503, "transport"],
  ];
  for (const [status, failure] of cases) {
    const error = new HttpError(target, status);
    expect(classifyFailure(error, source)).toBe(failure);
    expect(classifyFailure(error.message, source)).toBe(failure);
  }
});

test("typed errors distinguish publisher moves, outages and adapter failures", () => {
  const source = { sourceUrl: "https://county.example.co.uk/status" };
  expect(classifyFailure(new BlockedError("https://www.example.co.uk/status", 403, "Forbidden"), source)).toBe("blocked");
  expect(classifyFailure(new BlockedError("https://another.co.uk/status", 403, "Forbidden"), source)).toBe("moved");
  expect(classifyFailure(new HttpError("https://another.co.uk/status", 404), source)).toBe("moved");
  expect(classifyFailure(new HttpError(source.sourceUrl, 410), source)).toBe("gone");
  expect(classifyFailure(new HttpError(source.sourceUrl, 503), source)).toBe("transport");
  expect(classifyFailure(new DOMException("Timed out", "TimeoutError"), source)).toBe("transport");
  expect(classifyFailure(new TypeError("fetch failed"), source)).toBe("transport");
  expect(classifyFailure(new TypeError("reader.text is not a function"), source)).toBe("code");
  expect(classifyFailure(new RuleChangedError("Pinned region differs"), source)).toBe("rule-changed");
  expect(classifyFailure(new Error("unexpected or duplicate county"), source)).toBe("roster");
});

test("only a known expired publisher timestamp distinguishes stale data from parser failures", async () => {
  const { expiredReport } = await import("./lib/dates");
  const now = new Date("2026-12-11T12:00Z");
  for (const stamp of [null, "invalid", "2026-12-12T12:00Z", "2026-12-11T11:59:59.999Z", "2026-12-11T11:59:59Z"]) {
    const error = expiredReport(stamp, now, 1000, "unavailable");
    const expected = stamp === "2026-12-11T11:59:59Z" ? "stale-report" : "parse";
    for (const reason of [error, error.message]) expect(classifyFailure(reason, { sourceUrl: "https://example.com" })).toBe(expected);
  }
});
