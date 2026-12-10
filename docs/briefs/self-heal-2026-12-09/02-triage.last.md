Triaged all 95 sources in the [Markdown report](/home/tiki/Code/isthereaburnban/docs/audits/source-failure-triage-2026-12-09.md) and [per-source JSON](/home/tiki/Code/isthereaburnban/docs/audits/source-failure-triage-2026-12-09.json). Eight proposed Worker rules cover 36 cases.

| Class | Count |
|---|---:|
| Transient | 26 |
| Content review | 12 |
| Layout drift | 12 |
| Blocked | 11 |
| Code bug | 10 |
| Seasonal or empty | 9 |
| Stale publisher data | 6 |
| Stale headers | 5 |
| Gone | 2 |
| Slow host | 1 |
| TLS error | 1 |
| **Total** | **95** |

**TX.** ArcGIS timed out during the audit, while the official text fallback returned all 254 counties. The historical alert could reflect a fallback failure or delayed polling. The supplied history shows recovery by 02:07 UTC.

**IN.** A publisher export missing one county is the strongest explanation for the 91/92 alerts. Removing one county in replay reproduced the partial-edition error, and the live export mapped all 92. The historical county and the cause of the later missed checks remain unknown.

**SD Yankton.** The November 23 bulletin would have expired at 06:00 UTC on November 30, explaining the 06:22 roster drop if that was the retained edition. The live undated banner returned `unknown` in replay. The previous day’s missed checks remain unexplained.

All 885 tests, the TypeScript check, and the source benchmark passed.