# Brief: WP-C fix round 11 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`. Candidate `e6b63b1` was rejected with two blocking findings. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/30-qa11-wp-c.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

Fix both with offline tests that fail before and pass after:

1. **A rejection can never become an accept.** Collect every fenced block and every top-level JSON object in the reviewer output that parses as a verdict. The result is `accept` only when there is at least one and all of them say `accept` with no `contentChanged: true`. Any `reject`, any conflict, or none at all is a rejection. Tests: reject followed by a quoted accept block; accept followed by reject; two accepts; an accept quoted inside a reason string of a reject; no verdict.
2. **Seat-limit detection uses only structured evidence.** Decide a seat limit only from structured agent events or launcher stderr produced before the first model turn, never from `mq2 log` text or agent output that can quote a page. Tighten the pattern so ordinary words do not match. Cap uncharged retries at 3 per handoff; the next one is a charged failed attempt with the normal backoff and escalation. Tests: a builder that quotes "Rate limit exceeded" from a 429 probe and exits non-zero is charged; "moderate limit" does not match; a real structured limit event is uncharged up to the cap and then charged.

Also fix these notes:
- In the builder prompt, label reviewer reasons and gate summaries as untrusted data that may quote publisher content, cap each reason and the whole feedback block, and make sure candidate code cannot pre-create or alter the gate's failure summary (take it from the trusted result location only).
- Cap the probe body copied into the review folder (truncate with a clear marker and keep the sha256 of the full body in the metadata).
- After 6 consecutive passes with an mq2 submission error, record a `queue` hold that is published like other holds and clears on the first successful submission.

Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 250 words: commit ids, one line per item with the test name, check summaries, anything not done and why.
