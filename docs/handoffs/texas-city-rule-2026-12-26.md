# Texas city rule: added as supporting information

- **Date:** December 28, 2026 (UTC)
- **Branch:** `search/texas-city-rule`, with `v2-cloudflare` merged at `364e9cd`
- **Code commit:** `64db4309a89a6498d00c621ee2384e08dee5a675`
- **State:** pushed, not reviewed, merged or deployed. A person still needs to check the rule.

## Outcome

The rule doesn't say what the lead suggested. Texas has no single yard-waste ban inside every city, so every Texas city stays Unsure. All 495 Texas city pages gain one line:

> **State rule** · Texas doesn't allow burning household trash where the city provides or authorizes home trash pickup.

## What the rule says

Read on the Secretary of State's Administrative Code site on December 28, 2026.

| Section | Passage | Meaning |
| --- | --- | --- |
| [111.201](https://texas-sos.appianportalsgov.com/rules-and-meetings?interface=VIEW_TAC_SUMMARY&recordId=2863) | "No person may cause, suffer, allow, or permit any outdoor burning within the State of Texas, except as provided by this subchapter or by orders or permits of the commission." | Banned unless an exception fits |
| [111.209(1)](https://texas-sos.appianportalsgov.com/rules-and-meetings?interface=VIEW_TAC_SUMMARY&recordId=201639) | "domestic waste burning at a property designed for and used exclusively as a private residence, housing not more than three families, when collection of domestic waste is not provided or authorized by the local governmental entity having jurisdiction, and when the waste is generated only from that property." | **The passage relied on.** No trash exception where pickup is provided or authorized |
| 111.209(4)(A) | "in a county that is part of a designated nonattainment area or that contains any part of a municipality that extends into a designated nonattainment area; if the plant growth was generated as a result of right-of-way maintenance, landclearing operations, and maintenance along water canals when no practical alternative to burning exists." | In these counties all of 111.219 applies, including the city-limits condition |
| 111.209(4)(B) | "Such burning is subject to local ordinances that prohibit burning inside the corporate limits of a city or town" | In every other county, yard waste is left to city ordinances |
| [111.219(2)](https://texas-sos.appianportalsgov.com/rules-and-meetings?interface=VIEW_TAC_SUMMARY&recordId=16456) | "Burning must be outside the corporate limits of a city or town except where the incorporated city or town has enacted ordinances which permit burning" | The lead. It applies only "when specified in any section", and 111.209(4)(B) doesn't list it |
| [111.207](https://texas-sos.appianportalsgov.com/rules-and-meetings?interface=VIEW_TAC_SUMMARY&recordId=16443) | "fires used solely for recreational or ceremonial purposes, or in the noncommercial preparation of food" | Separate exception, no city-limits condition |

[TCEQ's guide RG-049](https://www.tceq.texas.gov/downloads/publications/rg/outdoor-burning-in-texas-rg-49.pdf) (revised October 2025) agrees: "If such waste collection is available, then it cannot be burned under the domestic-waste exception." One page of it lists the city-limits condition as a general requirement, but its yard-waste section and its reprint of the rule match the reading above.

[Local Government Code 352.081(c)](https://statutes.capitol.texas.gov/Docs/LG/htm/LG.352.htm) was re-read: county orders cover "all or part of the unincorporated area of the county". The wording already on the site stands.

**Why not Limited:** the trash rule depends on whether a city provides or authorizes pickup, and we haven't checked that for each city.

## What changed

- `src/worker/sources/tx/city-rule.ts` holds the sentence, links, quoted passages, review date and SHA-256.
- `src/worker/sources/tx/fixtures/` holds the full text of the five sections read.
- `src/worker/city-answer.ts` adds the line after the answer is settled, so it can't change it. A city under a statewide or city ban doesn't show it.
- The review is counted down in the daily digest and dashboard. The line disappears on March 28, 2027 unless a person renews it.
- The city status API gains a `state rule` item in `others`. `public/openapi.json` and `docs/fetchers.md` describe it.

## Before and after

Live data generated 2026-12-28T15:12Z, run through the old and new code. The public bans API lists only the 78 counties with a ban, so 174 "no ban" counties were filled in from the public map feed. The other 2 of 254 had no matching report.

| Texas city pages | Before | After |
| --- | --- | --- |
| Unsure | 495 | 495 |
| Main sentence changed | | 0 |
| Show the state rule | 0 | 495 |
| Any other difference | | 0 |

All 254 Texas county decisions and all 5,756 places outside Texas are identical. 72 Texas cities span more than one county, and each shows the line once.

## Sample page text

**El Paso** (county ban): Unsure. El Paso County has a burn ban that normally applies only outside city limits. We haven't confirmed El Paso's own rule. *State rule · Texas doesn't allow burning household trash where the city provides or authorizes home trash pickup.*

**Dallas** (several counties): Unsure. We haven't confirmed Dallas's own rule. One line for each county, then the same state rule line.

## Checks

| Check | Result |
| --- | --- |
| `bun install --frozen-lockfile` | Works |
| Tests, without `ops/tiki` | 1,196 pass, 0 fail, in three parallel parts |
| New tests | 12. With the new line switched off, 7 fail |
| `bun run typecheck` | Passes |
| `bun run build` | Passes, 9,503 pages |

At first the network refused all official Texas hosts and the live site. The owner approved adding them to the Default environment: `www.tceq.texas.gov`, `statutes.capitol.texas.gov`, `texreg.sos.state.tx.us`, `texas-sos.appianportalsgov.com`, `www.sos.texas.gov`, `www.sos.state.tx.us`, `isthereaburnban.com`, `texas-sos.appianportalsgov-dynamic.com` and `tcss.legis.texas.gov`. The last two serve the text for the official sites. `texreg.sos.state.tx.us` is approved but failed with a 502.

## Not verified

- **No automatic change check.** The official site needs a browser and refused a plain request. The fingerprint covers the saved text, and nothing polls the live page. That is why the 90-day limit applies.
- **No city ordinance or trash service** was checked.
- **The page was not opened in a browser** with the new line. Tests check its HTML.
- **30 TAC 101.1**, which defines domestic waste, was read only through TCEQ's guide.

## For the reviewer

- Check the sentence against 111.209(1), especially "provides or authorizes" and "home trash pickup".
- **Possible next step:** a stronger yard-waste line for cities in nonattainment counties, under 111.209(4)(A). It needs a reviewed county list, so it isn't in this change.
