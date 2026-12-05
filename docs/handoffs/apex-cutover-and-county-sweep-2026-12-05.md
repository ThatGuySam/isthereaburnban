# Apex cutover and county sweep: where to pick up

This note is the place to start for the move of isthereaburnban.com to Cloudflare and the overnight county source pass that finished on 2026-11-26.

Parked: 2026-12-05

## Where things stand

As of 2026-11-26, the Worker serves `isthereaburnban.com`, `www` and `beta` as Workers Custom Domains, and `SITE_URL` is `https://isthereaburnban.com` (commit `7dc9893`, recorded in `35cc92c`). The two old Vercel CNAMEs (`alias.zeit.co`) were deleted with the `cf` CLI; a DNS backup from before is on Tiki at `~/.cache/itabb-jobs/dns-backup-2026-11-25.txt`. The county queue (every state through Connecticut) finished with 881 passing tests at deploy `763ed9f4` (`e6eda31`). Alert emails send through Cloudflare Email Service and landed in the inbox, not spam.

## Read next

- [`docs/launch.md`](../launch.md): domains, Vercel/ipstack/Google-key shutdown table, MCP Registry and IndexNow steps.
- [`docs/email-deliverability.md`](../email-deliverability.md) and [`docs/email-examples/`](../email-examples): email do's and don'ts and 12 sample renders.
- [`docs/audits/`](../audits): pipeline and accuracy audits.
- [`docs/fetchers-log.md`](../fetchers-log.md): per-state county passes.
- [`docs/handoffs/source-monitor-new-source-grace-2026-11-27.md`](source-monitor-new-source-grace-2026-11-27.md): the false SD alerts that followed.

## Threads

- **Is there a burn ban: Cloudflare cutover and county sweep** (Claude Code, `cd54fcef-78b6-4087-93d0-9bf723f6ead1`; `claude --resume cd54fcef-78b6-4087-93d0-9bf723f6ead1`): job tooling choices and the DNS cutover.

## Not written down elsewhere

- The county loop scripts live outside the repo in `~/.cache/itabb-jobs/` on Tiki (`county-loop.sh`, `finish-county.sh`, `needs-fix.txt`); the queue is empty.
- Known open test: `queue.test.ts` "oversized state rows split into byte-safe chunks" fails when the file runs alone and passes in the full suite (seen at `c6cace1`).
- Alert emails send one per late source; combining them per run was offered, not built.

## Next

1. Sam: edit the `_dmarc` TXT to `v=DMARC1; p=reject; rua=mailto:dmarc@isthereaburnban.com;` (the `dmarc@` forward exists).
2. Sam: add isthereaburnban.com in Google Postmaster Tools (optional) and submit `/sitemap.xml` in Search Console, then Bing.
3. After the new site has run a day or more: shut down Vercel, ipstack and the old Google key per `docs/launch.md`. Not done as of 2026-11-26.
4. Optional: `bun run indexnow --send`; MCP Registry listing needs a key only Sam creates.
