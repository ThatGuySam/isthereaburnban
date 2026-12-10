Items 1 and 2 are fixed and pushed, but **nothing has been tested or typechecked, so don't merge yet**. Item 3 isn't done.

**Blocked:** this session couldn't approve permission prompts. `bun test`, the Cloudflare docs fetch and the San Bernardino page fetch were all denied. I didn't try `tsc` or `bench:sources`.

**1. Redirects (`185da83`)**
- All five `redirect: "error"` calls now use `"manual"`, in `lib/aspnet.ts`, `ak/nixle-notices.ts`, `nh/municipal-status.ts` and `push.ts`.
- A 3xx is still not followed and still fails.
- `fetchSource`'s type in `lib/http.ts` no longer allows `"error"`.
- Tests are in the new `lib/redirect.test.ts` and in `notify.test.ts`. They fake the Workers behaviour, because Bun accepts `"error"`, which is why this slipped through.
- **Check push delivery:** `sendPush` used the same option, so production push has probably been failing with "Push request failed". I haven't confirmed that in logs.

**2. Iowa bulletins (`62f2aaf`)**
- The four sources in `ia/county-status.ts` now declare `expectedFips: [fips]`, as other single-county bulletins do. Ban rules are unchanged.
- The new assertion is in `county-status.test.ts`.

**3. San Bernardino body cap: unchanged**
I couldn't measure the page, so I didn't guess a new cap. The source keeps failing with its current clear error.

**Decision:** I chose `"manual"` over the `fetch_redirect_error` compatibility flag because it needs no configuration. I couldn't check the flag's documentation.

**To finish**, from a session that can run commands:
1. Run `bun test`, `bunx tsc --noEmit` and `bun run bench:sources`.
2. Confirm the new tests fail on `8119fe5`'s source files and pass now. I expect that from reading the code, but haven't seen it.
3. Measure the page, using the project User-Agent from `lib/http.ts`: `curl -sS -o "$TMPDIR/sbc.html" -w '%{http_code} %{size_download}\n' -A "<User-Agent>" https://sbcfire.org/openburningstatus/`
