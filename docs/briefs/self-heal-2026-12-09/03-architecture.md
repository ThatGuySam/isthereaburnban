# Brief: architecture spec for self-healing and the local repair agent (design, read-only)

Working directory: `/home/tiki/Code/isthereaburnban`. Read-only. Your final message IS the spec (Markdown); the orchestrator saves it as `docs/self-heal-spec.md`. Do not launch a browser.

Read `docs/briefs/self-heal-2026-12-09/common.md` first and follow it. Then read the pipeline code it names, `src/worker/sources/lib/http.ts`, `src/worker/ops/api.ts`, `docs/ops-dashboard.md`, `docs/handoffs/*.md`, and the failure list `docs/audits/failing-sources-2026-12-10T0209Z.json`.

Reference implementation of the pattern Sam means by "local agent that gets handoffs": the Tulsa Ecosystem Map updater. Read `/home/tiki/Code/ecosystem/updater/tiki/repair`, its `.service` and `.timer`, `/home/tiki/Code/ecosystem/updater/README.md`, and `/home/tiki/Code/ecosystem/updater/scripts/heal.ts` (skim). Reuse its shape where it fits: a systemd user timer on Tiki, one pass at a time behind a lock, passes submitted through `mq2`, a bounded budget per pass, triage without a model before any model call, state under `~/.local/state/`, `repair run|attach|detach|status`.

## What Sam asked for (his words, dictated)

"fix the adapter so that way the updating system can automatically adapt to like these changes and self-heal, and that we have also a local agent system like what we've been doing with the other projects that gets handoffs for like when stuff breaks and then the code just doesn't know how to fix it. So a local agent hands it off to a local agent, and then the local agent can patch it up and adjust it and adapt it so it doesn't break again."

## Decisions already locked by the orchestrator

1. Two layers. Layer 1: the Worker heals what code can heal with no model. Layer 2: failures that persist become handoffs for a local agent on Tiki, which patches the adapter code, adds a fixture and regression test, and records the lesson.
2. The handoff feed must not require the ops dashboard token, and agents never see secrets. The public `/api/v1/coverage` already lists each source's `ok`, `error`, last attempt and last success. Prefer deriving handoffs from public data (extend the public payload with a failure class and first-failed time if needed) over a new authenticated endpoint. Justify any departure.
3. The repair agent works in its own git worktree, may edit only `src/worker/sources/**`, fixtures, tests, `src/data/states.json` and `docs/fetchers-log.md`, and must pass `bun test`, `tsc` and the bench before anything is committed. A second, independent read-only reviewer seat must accept each patch against the safety rules before it lands on `v2-cloudflare`.
4. No stream of pull requests for Sam and no per-failure emails. One digest at most per day, only when something needs him.
5. Production effects (deploy, remote D1 migration) are a separate, explicit switch that is off by default, because agent sessions on Tiki are currently not permitted to touch production. Design the runner so accepted repairs accumulate on the branch and the digest says a deploy is ready; and so that Sam can later turn on automatic deploy with one setting. Say what verification follows a deploy (the repaired source reports `ok` on the live coverage API) and what happens when it does not.
6. Alerts: today each late `full` source sends its own email and the 1,164 non-full sources never alert. Propose the smallest change that makes alerts match reality (combine per run; include long-failing non-full sources in a daily digest; auto-resolve).
7. Keep the core "ultra, ultra simple": few new tables, few new concepts, no new runtime dependencies. Stay within the queue's one-at-a-time consumer and the CPU and KV write budgets in `docs/fetchers.md`.

## What the spec must contain

- **Layer 1 rules**, each with: trigger, action, safety argument, where it lives in the code, and how it is tested. Consider at least: a failure class recorded on the source head; timeouts and 5xx retried later in the same slot before counting as a failure; a "missed two checks" alert that distinguishes "queue never ran the job" from "publisher failed"; same-host redirect following for moved pages versus cross-host moves; freshness checks that misfire on hosts without `Last-Modified`; pinned-hash "reviewed rule changed" sources; reproducible blocks being demoted without alert noise; an off-season or empty page that a parser wrongly rejects. Reject any rule that could publish a wrong permissive status and say so.
- **Handoff contract**: the exact JSON for one handoff, how a handoff is deduplicated (source id plus error fingerprint), when it opens (how many failed slots or hours, per cadence), attempt limits and backoff, and terminal states (repaired, made manual with reason, needs Sam).
- **Runner on Tiki**: files and paths in this repo (for example `ops/tiki/repair`), state layout, lock, budget, model seats per step (triage without a model; builder; independent reviewer), the agent prompt template, the gate, commit path (`mq2 commit`), the deploy switch, post-deploy verification, and the digest. Name exact commands.
- **"So it doesn't break again"**: how each repair leaves the system stronger (fixture, regression test, a line in `docs/fetchers-log.md`, and promotion of a repeated repair into a Layer 1 rule or shared helper).
- **Data model changes**: migrations, if any, in order, each safe to apply before the Worker deploy.
- **Build plan**: independent work packages with file ownership so two or three builders can work in separate worktrees without touching the same files, each with acceptance tests. Mark the order.
- **Open decisions for Sam**: only ones the context cannot answer. Expect one: whether to turn on automatic deploy.

Keep it under 2,500 words. Plain headings, no filler. Where you choose between options, state the choice and one sentence of reason.
