import type { RouteHealth, CountyStatus, Coverage, FireWeatherReport, RuleReview, SourceHealth } from "../../shared/types";
import type { Validators } from "./lib/http";

export type Cadence =
  | { kind: "hourly" }
  | { kind: "daily"; zone: string; hours: readonly [number, ...number[]] };

type Metadata = {
  id: string;
  state: string;
  scope: NonNullable<CountyStatus["scope"]>;
  stack: string;
  officialUrl: string;
  sourceUrl: string;
  sourceName: string;
  keepRowLinks?: boolean;
  product?: SourceHealth["product"];
  /** Recurring statutory/calendar rule (e.g. daily burning hours). Its scheduled on/off flips never alert and never count as a status change. */
  recurring?: boolean;
};

export type SourceResult =
  | { rows: CountyStatus[]; pendingReview?: { key: string; detail: string }; routes?: RouteHealth[]; validators?: Validators; fallback?: RuleReview & { reason: string } }
  | { fireWeather: FireWeatherReport[]; validators?: Validators }
  | { notModified: true; validators: Validators };

export type ActiveSource = Metadata & {
  mode: Exclude<SourceHealth["mode"], "manual">;
  coverage: Exclude<Coverage, "directory">;
  cadence: Cadence;
  /** Co-schedule small publishers with the same cadence in one queue message. */
  pollGroup?: string;
  /** One early recovery check after a transient failure on a daily feed. */
  recoveryCheck?: true;
  /** Full sources cover the state roster unless the publisher defines a smaller one. */
  expectedFips?: readonly string[];
  /** County footprints of a positive-only check, even when no restrictions were published. */
  reportingFips?: readonly string[];
  /** Default 48 hours. Use a shorter window and row validity for daily permit decisions. */
  staleMs?: number;
  /** Public reporting cutoff after the last successful check. Default 14 days, capped at the 180-day review limit. */
  dropAfterMs?: number;
  fetch(context: { now: Date; /** Worker KV, for a source's mailed second route. */ kv?: KVNamespace; monitorRoutes?: (routes: RouteHealth[]) => void; validators?: Validators; lastSuccessfulAt?: string }): Promise<SourceResult>;
};

export type ManualSource = Metadata & {
  mode: "manual";
  cadence: null;
  error: string;
};

export type Source = ActiveSource | ManualSource;
export const isActive = (source: Source): source is ActiveSource => source.mode !== "manual";
