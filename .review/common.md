## Shared context (read first)

Project: isthereaburnban.com. Astro static site plus one Cloudflare Worker. An hourly cron enqueues one queue message per due source; each source's `fetch()` returns county rows or throws; D1 keeps a head per source (last attempt, last good, error); a merge publishes state shards to KV. Read `docs/fetchers.md` (architecture, helper table, safety rules) and `src/worker/sources/{types,queue,state,monitor,schedule,registry}.ts`.

Safety rules that outrank everything else:
- This site tells people whether they may burn. A parser must never turn missing, changed or unreadable evidence into "no ban" or permission to burn. When in doubt the status is unknown and the source reports an error.
- Do not weaken or delete validation to make a failing source pass. A fix reads the publisher's current page correctly, or the source stays failing or becomes manual.
- Identify honestly: keep the project's User-Agent. Do not evade access blocks (no spoofed browsers, proxies or challenge solving). A reproducible block makes the source manual, or moves it to another official endpoint.
- Sam's rule for the core: "ultra, ultra simple". Prefer the smallest change. No new dependencies without a strong reason.

Machine rules (Tiki): no containers, no sudo, no browser launch. Scratch files go in `$TMPDIR`, never a literal `/tmp`. Use `~/.local/share/mise/installs/bun/latest/bin/bun` if `bun` is missing. Do not run `wrangler deploy`, remote D1 commands, or anything that changes production. Do not read `.dev.vars` or print secrets. Never run `git stash`.

Checks: `bun test`, `bunx tsc --noEmit`, `bun run bench:sources`. Known flake: `queue.test.ts` "oversized state rows split into byte-safe chunks" can fail when that file runs alone.

If blocked, report the block and stop that part. Do not substitute a different approach silently. Decide small inferable questions yourself and list them as decisions in your report.
