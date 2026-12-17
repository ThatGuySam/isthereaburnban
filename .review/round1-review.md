VERDICT: REJECT

Commit `697d614`.

**Blocking findings**

1. **R7 backoff makes failing sources look resolved** (`src/worker/sources/monitor.ts:95-104`, with `schedule.ts:13-14`).
   - **Cause:** once a source is backed off, it is polled once a day. For most hours `head.slot < overdue[1]` and `isDue(...)` is false. That path adds neither `stalled` nor `overdue/<id>`, so the existing issue is deleted while the source is still failing.
   - **Blocked sources:** they drop off the dashboard for most of each day, although the alerts rule and `docs/fetchers.md` say they stay visible. If the source was alerted earlier under another class, such as `transport`, the next notice falsely lists it under "Resolved issues".
   - **Cross-host blocks:** class `moved` is not muted, but `head.blocked` still triggers backoff. The issue is deleted and listed as resolved if a notice goes out. After the next daily poll it returns with a new `openedAt` and pages as a new issue. This can repeat daily.
   - **Smallest fix:**
     ```ts
     if ((head?.slot ?? -1) < overdue[1] && isDue(source, overdue[1], head, clock)) {
       // existing stalled pushes
     } else if ((head?.slot ?? -1) >= overdue[1] || head?.error) {
       // existing addIssue(`overdue/...`)
     }
     ```
   - **Test gap:** "blocked and rule-changed sources stay visible" stops at hour 4, long before backoff starts. Extend a case past 72 h, check between daily polls that the issue and its `openedAt` are unchanged, and cover a `moved` block with no false resolve or second page.

**Non-blocking notes**

- **R2:** I found no way for deferral to skip head writes under normal delivery. The retry carries `retry: 1`, including through dead-letter replay, and group members retry singly. If a retry is lost, the head keeps its old state for that slot. A full source that keeps losing retries should then surface as `stalled`. Non-full sources would not.
- **`moved` on data hosts:** any HTTP or block error from a domain other than `sourceUrl`'s is `moved`, including a 503 from a legitimate secondary API host. It would get no R2 retry, and a block there would page. This follows the spec's wording, but consider requiring a blocked or 4xx response for `moved`.
- **429:** it counts as `transport`, so it is retried after 240 s even if the publisher's `Retry-After` is longer. Consider excluding it from the deferral.
- **R7 with one daily slot:** `checked` falls slightly after the slot, so the 24-hour test pushes each poll an hour later, and sometimes skips a day. Comparing against `head.slot` would avoid this.
- **R5:** it is bounded to one revalidation, keeps the User-Agent and still rejects stale responses.
- **`tldts`:** acceptable. Handling suffixes such as `co.us` correctly takes more than a few lines. It does add a suffix list to the Worker bundle for what is only a label. If bundle size or the dependency rule matters more, compare hostnames (equal or subdomain, ignoring `www.`) and accept that some sibling subdomains will read as `moved`.
- **Publication and alerts:** I found no change that makes a published status more permissive or extends evidence life. One notice per slot, the digest's changed-list check and the email rendering looked sound on reading.
