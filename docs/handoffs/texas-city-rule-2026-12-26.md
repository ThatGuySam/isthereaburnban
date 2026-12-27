# Texas city rule: blocked, no rule added

- **Date:** work done December 27, 2026 (UTC)
- **Branch:** `search/texas-city-rule`, from `v2-cloudflare` at `36c3492765298f4d7c2872ad1ed9d1ae96e6c165`
- **Outcome:** this environment's network refused every official Texas source, so the rule text was not read. No rule, page text, test or data was changed. This file is the only change.

## Capability check

| Check | Result |
| --- | --- |
| `bun install --frozen-lockfile` | Works. 450 packages, bun 1.4.5 |
| `bun test --path-ignore-patterns='ops/tiki/**'` | 1,175 pass, 0 fail, 151 files |
| `bun run typecheck` | Passes |
| `bun run build` | Passes, 9,503 pages |
| Official Texas pages | Refused by network policy |
| Live site data | Refused by network policy |

The test, typecheck and build numbers are for the unchanged base commit.

Hosts refused (the proxy answered `403` to CONNECT and marked each `byPolicy`):

- `texreg.sos.state.tx.us`
- `texas-sos.appianportalsgov.com` (tried as the current Administrative Code site; that address is from memory)
- `www.sos.state.tx.us`
- `www.sos.texas.gov`
- `www.tceq.texas.gov`
- `statutes.capitol.texas.gov`
- `isthereaburnban.com`
- `www.law.cornell.edu` and `www.ecfr.gov` (checked in the same single pass)

Each was requested once. The brief said not to look for a way around a block, so no mirror, search result or other fetch tool was used to get the text.

## Rule passages relied on

None. The lead about 30 TAC 111.201 to 111.221 is still only a lead. Local Government Code 352.081 was not re-read either; the wording already on the site is unchanged.

## Before and after

Not run: the live data was unreachable and no page changed. From `src/data/places.json`, Texas has 495 places (467 cities, 27 towns, 1 village), and 72 of them span more than one county. `src/data/order-places.json` links no rule to any Texas place.

## What the next session needs to settle from the text

1. Which burning does the rule restrict inside city limits, and does that include household yard waste, brush or trash?
2. Does it depend on a city ordinance? If a city can permit the burning, the rule may not restrict it in every incorporated city, which is the test for leading as Limited.
3. What do the exceptions say about recreational and ceremonial fires, cooking and domestic waste?
4. Does "corporate limits" cover towns and villages too? 28 of our 495 places are not cities.
5. Does TCEQ's plain-language guide agree with the current rule text?

If the answer to 2 is no, show the sentence as supporting information and keep the answer Unsure.

## Code notes

From reading the code, not from a trial change:

- **Closest existing model:** `src/worker/sources/nm/open-burning.ts`. It hashes named rule sections, throws `RuleChangedError` when they change, and uses `statutoryFailover` with a dated review. Reviews expire after 180 days with a verified copy or 90 days without one (`reviewExpiry` in `src/shared/evidence.ts`). A new review must be declared for `src/worker/sources/review-inventory.ts`.
- **Main trap:** that model stores a row for every county, and those rows feed county decisions. Copying it for Texas would probably change county pages and the counties API, which this change must not do. The rule probably needs to be read only by `cityAnswer`, while still using the same change check and expiry.
- **Second trap:** in `src/worker/city-answer.ts`, any active "covers" rule can lead. If the rule is only supporting information, it needs to go in as an `others` line, not a covering report.
- **Keep working:** `reach` returns "outside" for Texas county orders, and `city-answer.test.ts` already has tests for El Paso under a county ban and for a statewide ban.

## To unblock

Allow these hosts in the environment's network settings, then rerun the same brief:

- `www.tceq.texas.gov`
- `statutes.capitol.texas.gov`
- the current Texas Administrative Code host (confirm its address first)
- `isthereaburnban.com`, for the before and after comparison

## Not verified or not done

- The Texas rule text, its exceptions and TCEQ's guide
- New tests, which depend on what the rule says
- The before and after comparison, and sample page text
