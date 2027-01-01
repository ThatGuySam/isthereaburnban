# Package security

`bun run audit:prod` fails on a high or critical advisory in anything under `dependencies`, including the packages Astro needs to build. `.github/workflows/package-audit.yml` runs it every Monday. `bun audit` also covers developer tools such as Wrangler.

GitHub's alerts can miss indirect packages in `bun.lock`, so a quiet alerts page doesn't mean the lockfile is clean.

`packageManager` in `package.json` records the Bun version. Bun doesn't enforce it, so check `bun --version` on any machine that installs or deploys.

## Overrides

Each override in `package.json` forces a version its parent package doesn't ask for yet. Remove it once the parent does, then run `bun install` and `bun audit`.

| Override | Why | Remove when |
| --- | --- | --- |
| `ws` ^8.23.4 | `miniflare` (through `wrangler`) pins an older exact version. The newest checked, 5.20261217.1, pins 8.23.1. Fixes need 8.23.4. | The `miniflare` that `wrangler` installs asks for `ws` 8.23.4 or newer |
| `css-select` ^7.0.0 | `svgo` 4.1.0 asks for version 6 and `node-html-parser` 6.1.13 for version 5. Both bring in `domutils` 3, which has no fixed release. | `svgo` asks for 7 or newer, and `vite-prerender-plugin` uses a `node-html-parser` that does too |
| `css-what` ^8.1.0 | `svgo` 4.1.0 asks for version 7, which has no fixed release. | `svgo` asks for 8.1.0 or newer |

`css-select` 7 and `css-what` 8 are ES modules only. `node-html-parser` loads `css-select` with `require()`, which needs Node 20.19 or newer, or Bun. Astro already needs a newer Node than that.

The `css-select` override also breaks `closest()` in `node-html-parser` 6.1.13 when the match is a parent element. Nothing here calls it: only `vite-prerender-plugin` uses that parser, it never calls `closest()`, and prerendering is off. Recheck this before turning on Preact prerendering.

## Advisories cleared on January 1, 2027

`bun audit` went from 17 (1 critical, 9 high, 7 moderate) to 0. None of these packages is in the Worker bundle.

| Package | Advisories | Pulled in by | Where it's used | Fix |
| --- | --- | --- | --- | --- |
| `cross-spawn` 7.0.6 | 1 critical, 2 high, all Windows only: [ghv9](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [m6qr](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [w3gc](https://github.com/advisories/GHSA-w3gc-668g-rf8f) | `agents` > `@modelcontextprotocol/client` | Installed, but not bundled | Lockfile update to 7.1.1, within the allowed range |
| `domutils` 3.2.2 | 2 high, 4 moderate: [42h4](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), [67qx](https://github.com/advisories/GHSA-67qx-9g9r-35qr), [qx47](https://github.com/advisories/GHSA-qx47-vpjg-465w), [f3vc](https://github.com/advisories/GHSA-f3vc-4w2g-4762), [5pwf](https://github.com/advisories/GHSA-5pwf-qwq7-cwxj), [pvqx](https://github.com/advisories/GHSA-pvqx-4ghw-x6gp) | `css-select`, through `svgo` (Astro) and `node-html-parser` (`@astrojs/preact`) | Build tools | 4.1.2, through the `css-select` override |
| `css-what` 7.0.0 and 6.2.2 | 3 moderate: [4x64](https://github.com/advisories/GHSA-4x64-245j-54h4), [2xp8](https://github.com/advisories/GHSA-2xp8-p559-r942), [9j36](https://github.com/advisories/GHSA-9j36-46c5-8qff) | `svgo` and `css-select` | Build tools | 8.1.0, by override |
| `ws` 8.21.0 | 5 high: [37g9](https://github.com/advisories/GHSA-37g9-w4hg-h9qr), [rx28](https://github.com/advisories/GHSA-rx28-c24h-x234), [w7p6](https://github.com/advisories/GHSA-w7p6-25gg-jppr), [8862](https://github.com/advisories/GHSA-8862-65x6-997w), [25qv](https://github.com/advisories/GHSA-25qv-j4h4-x525) | `wrangler` > `miniflare` | Developer tools (`wrangler dev`) | 8.23.4, by override |
