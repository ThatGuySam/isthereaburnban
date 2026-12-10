# Brief: pipeline quick fixes (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-quickfix` (git worktree, branch `fix/pipeline-quickfixes`). Edit only this worktree. `node_modules` there is a symlink; never commit it.

Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/common.md` first and follow it.

## Goal

Fix three confirmed code defects with the smallest change each, with a regression test for each.

1. **Invalid `redirect: "error"`.** In production four sources fail with `Invalid redirect value. Use "follow" or "manual". To use "error", enable the fetch_redirect_error compatibility flag.`: `ak-haines-borough-nixle`, `ak-skagway-nixle` (`src/worker/sources/ak/nixle-notices.ts`), `nh-nashua-burn-status`, `nh-hudson-burn-status` (`src/worker/sources/nh/municipal-status.ts`). `src/worker/sources/lib/aspnet.ts` and `src/worker/push.ts` use the same option. Decide between adding the `fetch_redirect_error` compatibility flag in `wrangler.jsonc` and using `redirect: "manual"` with an explicit rejection of 3xx responses in the shared HTTP helper. Check the current Cloudflare Workers documentation for that flag before choosing (compatibility date here is 2026-11-01). The intent of the original code (a redirect is a failure, never followed) must be preserved, and tests run in Bun must still pass. State why the tests did not catch this and close that gap if it is cheap.
2. **Iowa county bulletins registered as statewide.** `ia-cedar-ema`, `ia-decatur-ema`, `ia-mills-ema`, `ia-pottawattamie-ema` (`src/worker/sources/ia/county-status.ts`) report "full source missing 98 counties" and opened five roster alerts. They are single-county publishers. Find how other single-county bulletins (for example the SD county EMA sources) declare their roster (`expectedFips` or mode) and make the Iowa ones consistent, so they report healthy when their one county parses and the monitor expects one county. Do not change what counts as a ban.
3. **Body cap.** `ca-san-bernardino-fire-divisions` fails with `https://sbcfire.org/openburningstatus/ exceeded 2000000 bytes`. Fetch the page (project User-Agent, see `src/worker/sources/lib/http.ts`), measure it, and decide: a per-source higher cap, a streamed read that stops after the needed region, or leave it failing with a clear reason if the page is unreasonably large for a Worker. Update the fixture and test if the page changed.

## Done means

- `bun test`, `bunx tsc --noEmit` and `bun run bench:sources` pass (paste the summary lines).
- Each fix has a test that fails before and passes after (say how you confirmed).
- Committed on `fix/pipeline-quickfixes` in small commits with `mq2 commit -m MESSAGE --branch fix/pipeline-quickfixes -- PATH...` (or plain `git add -- paths && git commit` if mq2 commit is unavailable; then `git push -u origin fix/pipeline-quickfixes`).
- Final message: what changed per item, file paths, test evidence, decisions you made, anything not fixed and why. Under 400 words.
