import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { readJobStatus, waitForJob } from "./mq2";
import { BUILDER_MINUTES, GATE_MINUTES, PASS_LIMIT, REVIEWER_MINUTES } from "./pass";

const MINUTE = 60_000;

test("gate and service budgets cover all checks with margin", () => {
  // Count all three suite runs, two benches, typecheck, regression, two freshness checks and live check.
  const repairChecks = 3 * 5 + 2 * 5 + 5 + 2 + 2 + 1;
  expect(GATE_MINUTES).toBeGreaterThanOrEqual(repairChecks + 5);
  expect(PASS_LIMIT / MINUTE).toBeGreaterThanOrEqual(BUILDER_MINUTES + REVIEWER_MINUTES + GATE_MINUTES + 2);
  const unit = readFileSync(new URL("./itabb-repair.service", import.meta.url), "utf8");
  const serviceMinutes = Number(unit.match(/^TimeoutStartSec=(\d+)min$/m)?.[1]);
  expect(serviceMinutes).toBeGreaterThanOrEqual(PASS_LIMIT / MINUTE + 5);
});

test.each([BUILDER_MINUTES, REVIEWER_MINUTES, GATE_MINUTES])(
  "a job queued beyond its %s-minute runtime can start and finish",
  async (minutes) => {
    let now = 0;
    const start = (minutes + 1) * MINUTE;
    const finish = start + MINUTE;
    const result = await waitForJob({ submittedAt: 0, deadline: PASS_LIMIT, runtime: minutes * MINUTE }, {
      now: () => now,
      status: () => now < start ? { state: "queued" } :
        now < finish ? { state: "starting", startedAt: start } :
          { state: "done", startedAt: start, finishedAt: finish },
      cancel: () => { throw new Error("unexpected cancellation"); },
      sleep: async (ms) => { now += ms; },
    });
    expect(result).toMatchObject({ kind: "finished", state: "done", reason: undefined });
    expect(now).toBe(finish);
  },
);

test("the mq2 status row identifies the job and its metadata supplies dispatch time", () => {
  const output = "ID     STATE      CLASS   RESERVE AFTER SUBMITTED           NAME\n" +
    "q5622  running    codex      768M       2026-12-10 03:17:50 itabb-repair-builder\n";
  expect(readJobStatus("q5622", output, "submitted=1796894270\nstarted=1796897870\n")).toEqual({
    state: "running", submittedAt: 1796894270000, startedAt: 1796897870000, finishedAt: undefined,
  });
});

test("an adopted running job gets only the remaining runtime before cancellation", async () => {
  let now = 95 * MINUTE;
  const cancelled: number[] = [];
  const result = await waitForJob({ submittedAt: 0, deadline: 165 * MINUTE, runtime: 30 * MINUTE }, {
    now: () => now,
    status: () => ({ state: cancelled.length ? "cancelling" : "running", startedAt: 70 * MINUTE }),
    cancel: () => { cancelled.push(now); },
    sleep: async (ms) => { now += ms; },
  });
  expect(cancelled).toEqual([100 * MINUTE]);
  expect(now).toBe(100 * MINUTE + 30_000);
  expect(result).toEqual({ kind: "pending", state: "cancelling", reason: "time limit" });
});
