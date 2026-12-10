# Brief: triage every failing source (research, read-only on the repo)

Working directory: `/home/tiki/Code/isthereaburnban`. Do not edit tracked files. Write exactly two files: `docs/audits/source-failure-triage-2026-12-09.md` and `docs/audits/source-failure-triage-2026-12-09.json`. Do not commit. Do not launch a browser.

Read `docs/briefs/self-heal-2026-12-09/common.md` first and follow it.

## Inputs

- `docs/audits/failing-sources-2026-12-10T0209Z.json`: 95 failing automated sources from the production coverage API (id, URLs, last success, error).
- The source code for each id under `src/worker/sources/<st>/` (find it with grep) and its fixtures.
- Alert history to explain: `tx` "missed two scheduled source checks" detected 2026-12-10 00:22 UTC (healthy again by 02:07 UTC); `in` roster 91 of 92 on 2026-12-01 13:22 and 15:22 UTC, then missed two checks at 16:22 UTC; `sd-yankton-ema` missed two checks 2026-11-29 20:22 UTC and mapped 0 of 1 on 2026-11-30 06:22 UTC. Production D1 history is not available to you; reason from the code (`queue.ts`, `state.ts`, `schedule.ts`, `monitor.ts`, the adapters) and from live fetches of the publisher endpoints. Say what is proven and what is inference.

## Method

For each failing source: fetch the source URL once or twice, politely, with the project's User-Agent (see `src/worker/sources/lib/http.ts`), at most one request per host per two seconds. Compare what comes back with what the parser expects. Classify and name the smallest correct repair. Do not fix anything.

Classes (add one only if needed): `code-bug`, `transient` (works now; say why it failed), `slow-host` (needs a longer or retried timeout), `moved` (give the new official URL and the evidence), `layout-drift` (page changed shape; name what changed), `content-review` (the publisher changed the rule text; a reviewer must reread it), `seasonal-or-empty` (parser rejects a legitimate off-season or empty state), `stale-headers` (freshness check on HTTP headers is wrong for this host), `blocked` (reproducible 403 or challenge; name any other official endpoint), `gone`.

## Output

JSON: an array of `{ id, class, evidence, repair, confidence: "high"|"medium"|"low", autoHealable: boolean, autoHealRule }` where `autoHealRule` names a general rule the Worker could apply without a person or model (for example "retry timeouts once in the next slot before reporting failure"), or null.

Markdown, plain and short: a table of counts by class; the alert root causes for TX, IN and SD with evidence; the general self-healing rules the data supports, each with the number of sources it would have saved; the sources that need an agent or a person; anything you could not read.

Stop rule: if a host blocks you, record it and move on. Finish all 95. Final message: the count table and the three root causes, under 300 words.
