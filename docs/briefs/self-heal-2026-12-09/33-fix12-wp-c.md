# Brief: WP-C fix round 12 (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner`. Candidate `6c6edb7` was rejected with one blocking finding in the verdict parser. Read `/home/tiki/Code/isthereaburnban/docs/briefs/self-heal-2026-12-09/32-qa12-wp-c.out.md` and `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

The scanner has now been wrong twice. Orchestrator decision: stop scanning for verdicts and make acceptance strict.

1. **Accept only on an exact answer.** The result is `accept` only when the reviewer's entire final output, after trimming whitespace, is exactly one JSON object, or exactly one fenced code block (with an optional `json` tag) containing exactly one JSON object, with nothing before or after it; that object parses with `JSON.parse`, has `verdict` exactly `"accept"`, `reasons` an array of strings, no `contentChanged: true`, and no keys other than `verdict`, `reasons`, `contentChanged`. Every other output is a rejection. For a rejection, extract reasons on a best-effort basis for the record (a strictly parsed reject object's reasons if the output is in the strict form; otherwise the reason "reviewer output was not a single JSON verdict" plus the saved raw text). Delete the object scanner. Use the final agent message as mq2 writes it to the `--output` file, never the event log or `mq2 log`.
2. Update the reviewer prompt to say: the whole reply must be a single JSON object and nothing else, and an accept wrapped in any other text is treated as a rejection.
3. Tests: bare accept object accepts; one fenced accept with nothing else accepts; accept with any prose before or after rejects; two objects reject; the reviewer's scenario from the review (quoted accept fence, prose with an unmatched `{`, bare reject) rejects; unclosed `[` then bare reject rejects; accept with an extra key rejects; accept with `contentChanged: true` rejects; the saved live transcript (`docs/briefs/self-heal-2026-12-09/evidence/ct-review-2026-12-10.txt`: prose plus fenced reject) rejects with reasons recorded as best effort; empty output rejects.
4. Round 12 notes: `repair retry <id>` also clears the seat-limit retry count; document that builder and reviewer share the three free seat-limit retries; a `queue` hold clears on a clean pass in which nothing needed submitting for 24 hours.

Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 200 words: commit ids, one line per item with the test name, check summaries.
