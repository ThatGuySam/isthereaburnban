I stopped the repair at `712d1c7` on `fix/ms-empty-edition`. The adapter still throws `MS: rendered table does not confirm an empty edition`.

At 08:45 UTC, both publisher URLs returned HTTP 200. The feed was `[]`. The page had exactly one table and one style block for 1775, zero row markers, and “There are no current burn bans.” in both configuration fields. The historical fixtures had 49 feed rows and 49 matching page markers. [Official burn-ban page](https://www.mfc.ms.gov/burning-info/burn-bans/)

Ninja Tables reads both the feed and the CSS markers from the same stored rows. Its replacement import deletes old rows before inserting new ones, so a failed replacement can produce every observed signal while the saved empty message stays in place. The evidence cannot distinguish that failure from a genuine empty edition. [Ninja Tables 5.5.3 source archive](https://downloads.wordpress.org/plugin/ninja-tables.5.5.3.zip)

`bun test` passed all 910 tests on retry after an initial Texas snapshot timing failure. All four existing Mississippi tests passed, including `MS rejects an empty, renamed, or duplicate list`. `bunx tsc --noEmit` passed. `bun run bench:sources` completed with 10 CPU-budget review flags.

The safety stop left the worktree clean, with no new acceptance rule, fixtures, tests, repair-log entry, commit, or push.