# Brief: WP-C fix 10, the real reviewer seat (builder, edits allowed)

Working directory: `/home/tiki/Code/.itabb-wp-c`, branch `feat/repair-runner` (fast-forwarded to `v2-cloudflare`, which has the accepted runner `e722b38`). Read `docs/briefs/self-heal-2026-12-09/common.md`. Ignore the untracked `.review/` folder.

## What happened live (2026-12-10 16:40 UTC, timer now detached)

The runner built its first real candidate, for `ct-deep-fire-danger` (static checks passed), and sent it to the real reviewer (`mq2 agent claude --model opus`, read-only, job q5987). Two things went wrong. The reviewer's full output is in `docs/briefs/self-heal-2026-12-09/evidence/ct-review-2026-12-10.txt`.

1. **The reviewer could not read its inputs.** A read-only Claude job under mq2 can read files only inside its working directory. The prompt pointed at `candidate.diff` and `probe.body` under `~/.local/state/itabb-repair/passes/...`, which it could not open, so it rejected the candidate as unverifiable.
2. **The runner could not parse the verdict.** The reviewer answered with a sentence, then a fenced `json` block. The runner reported "mq2 reviewer returned an invalid verdict" and left the handoff waiting, so every later pass would spend another reviewer seat on the same candidate.

## Fix

1. Put everything the reviewer needs inside its disposable review export before launch, under one clearly named folder that is not part of the candidate tree (for example `.repair-review/`): the handoff JSON, the candidate diff, the probe body and its metadata (URL, status, time, sha256, the User-Agent used), the static gate result, and the base version of each changed file. Update the reviewer prompt to name those relative paths. Make sure that folder can never be imported or landed.
2. Parse the verdict tolerantly but strictly: take the last fenced JSON block, or else the last top-level JSON object in the output; it must have `verdict` equal to `accept` or `reject` and an array of string reasons. Anything else is a `reject` with the reason "unparseable reviewer output", saved with the raw text. A reject for any reason, including this one, is a completed review: it goes to the next builder attempt or `needs-sam`, never an hourly re-review of the same candidate.
3. Reviewer prompt additions: the reviewer must compare behaviour on inputs the old parser accepted (a repair may not start rejecting a publisher state that was valid before unless the evidence shows that state no longer exists) as well as checking nothing became more permissive; and it must say explicitly when it could not read an input, which is always a reject.
4. The next builder attempt's prompt includes the previous attempt's reviewer reasons and gate failure summary, labelled as feedback from the project's own review. Also include, when present, the text of an operator note at `$STATE/notes/<id>.md` (written by a person; cap its size). Document it in the README.
5. Extend `ops/tiki/repair selftest` with a reviewer check: build a tiny review export with a trivial diff and a known token inside the review folder, launch the real reviewer seat through mq2 exactly as a repair does, and require that the parsed verdict is `reject` with the token quoted in a reason (the fixed prompt tells it to reject and quote the token it reads from the diff). PASS or FAIL lines as for the builder; non-zero exit on failure. The orchestrator will run it.
6. Fix the round 10 notes that are cheap: the selftest read probe targets a harmless file under `$HOME` outside the allowed paths (for example the main checkout's `README.md` or `package.json`) with no special deny rule for it; agent stderr lines stay in local status only and are not published; an mq2 submission error or a seat at a limit leaves the handoff waiting with a reason and resumes automatically, and only a job that ran and failed before its first turn creates the launcher hold; a launcher hold does not block review, gate or landing of candidates that are already built.

Each change needs an offline test that fails before and passes after (use the saved real reviewer output as a fixture for the parser). Do not change anything outside `ops/tiki/**`. Run `bun test ops/tiki`, `bun test`, `bunx tsc --noEmit`. Commit and push with `mq2 commit -m MESSAGE --branch feat/repair-runner -- PATH...`.

Final message under 300 words: commit ids, one line per item with the test name, check summaries, anything not done and why.
