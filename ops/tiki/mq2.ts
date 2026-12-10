const SECOND = 1_000;
export const QUEUE_LIMIT = 24 * 60 * 60 * SECOND;
const activeStates = ["queued", "paused", "starting", "running", "cancelling"] as const;
const finishedStates = ["done", "failed", "cancelled", "dep-failed", "lost"] as const;
type ActiveState = typeof activeStates[number];
type FinishedState = typeof finishedStates[number];
export type JobStatus = {
  state: ActiveState | FinishedState;
  submittedAt?: number;
  startedAt?: number;
  finishedAt?: number;
};

export function isActive(state: JobStatus["state"]): state is ActiveState {
  return activeStates.some((active) => active === state);
}

export function readJobStatus(job: string, output: string, metadata: string): JobStatus {
  const row = output.split("\n")[1]?.trim() ?? "";
  const [id, label] = row.split(/\s+/);
  const state = [...activeStates, ...finishedStates].find((value) => value === label);
  if (id !== job || !state) throw new Error(`mq2 returned no valid state for ${job}`);

  // The status table shows SUBMITTED. The job's meta file supplies dispatch and completion times.
  const epoch = (field: string) => {
    const value = metadata.match(new RegExp(`^${field}=(\\d+)$`, "m"))?.[1];
    return value === undefined ? undefined : Number(value) * SECOND;
  };
  const submitted = Date.parse(row.match(/\b\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\b/)?.[0] ?? "");
  return {
    state, submittedAt: epoch("submitted") ?? (Number.isFinite(submitted) ? submitted : undefined),
    startedAt: epoch("started"), finishedAt: epoch("finished"),
  };
}

export type StopReason = "time limit" | "queued for 24 hours" | "pass time limit" | "export size limit";
type WaitResult =
  | { kind: "pending"; state: ActiveState; reason?: StopReason }
  | { kind: "finished"; state: FinishedState; reason?: StopReason };

export async function waitForJob(options: {
  deadline: number; waitingDeadline?: number; runtime: number; submittedAt: number;
  stopReason?: StopReason; stopAtDeadline?: boolean;
}, effects: {
  now(): number;
  status(): JobStatus;
  cancel(reason: StopReason): void;
  sleep(ms: number): Promise<unknown>;
  oversized?(): boolean;
}): Promise<WaitResult> {
  let reason = options.stopReason;
  let cancellingUntil: number | undefined;
  let observedStart: number | undefined;
  while (true) {
    const { state, submittedAt = options.submittedAt, startedAt, finishedAt } = effects.status();
    const now = effects.now();
    const running = state === "starting" || state === "running";
    if (running) observedStart ??= now;
    const start = startedAt ?? observedStart;
    const runtimeDeadline = start === undefined ? Infinity : start + options.runtime;
    if (!isActive(state)) {
      if (!reason && (finishedAt ?? now) >= runtimeDeadline) reason = "time limit";
      return { kind: "finished", state, reason };
    }
    if (state === "paused") return { kind: "pending", state };

    const queueDeadline = state === "queued" ? submittedAt + QUEUE_LIMIT : Infinity;
    if (cancellingUntil === undefined) {
      if (now >= queueDeadline) reason ??= "queued for 24 hours";
      if (running && now >= runtimeDeadline) reason ??= "time limit";
      if (running && effects.oversized?.()) reason ??= "export size limit";
      if (options.stopAtDeadline && now >= options.deadline) reason ??= "pass time limit";
      if (reason) {
        cancellingUntil = now + 30 * SECOND;
        if (state !== "cancelling") effects.cancel(reason);
      }
    }
    const waitingDeadline = state === "queued" ? options.waitingDeadline ?? Infinity : Infinity;
    const deadline = cancellingUntil ?? Math.min(options.deadline, waitingDeadline);
    if (now >= deadline) return { kind: "pending", state, reason };
    const nextPoll = cancellingUntil === undefined
      ? Math.min(deadline, queueDeadline, running ? runtimeDeadline : Infinity) : deadline;
    await effects.sleep(Math.max(0, Math.min(10 * SECOND, nextPoll - effects.now())));
  }
}
