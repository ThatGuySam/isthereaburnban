# Brief: WP-A fix round 1 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-a`, branch `feat/self-heal-worker`, candidate `697d614` was rejected by QA. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/06-qa-wp-a.out.md` (the review) and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder and never commit it.

Fix, each with a test that fails before and passes after:

1. **Blocking finding 1 (R7 backoff hides failing sources).** Apply the reviewer's fix or a better one. Add the tests it names: a blocked source past 72 hours keeps its issue and `openedAt` between daily polls; a cross-host block (`moved`) neither lists as resolved nor pages twice.
2. **Remove the `tldts` dependency** (orchestrator decision: the project rule is no new runtime dependency, and this is only a label). Restore `package.json` and `bun.lock`. Compare hostnames instead: same host, or one is a subdomain of the other, ignoring a leading `www.`. Accept that sibling subdomains read as `moved`.
3. **`moved` only for a block, a redirect or a 4xx from another host.** A 5xx, 408 or timeout from a legitimate secondary host is `transport` and keeps its R2 retry.
4. **R7 compares against `head.slot`, not `head.checked`,** so a once-daily source is not pushed an hour later each day.
5. **429 is not deferred for the 240-second retry** (it still classifies as `transport`); the next normal slot is the retry.

Do not change anything else. Run `bun test`, `bunx tsc --noEmit`, `bun run bench:sources`. Commit and push with `mq2 commit -m MESSAGE --branch feat/self-heal-worker -- PATH...`.

Final message under 250 words: commit ids, one line per item with the test name, check summaries, anything not done and why.
