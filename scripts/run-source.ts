import { classifyFailure, type Failure } from "../ops/tiki/pass";
import { SOURCES } from "../src/worker/sources/registry";
import { sourceInputs } from "../src/worker/sources/state";
import { isActive } from "../src/worker/sources/types";
import type { CountyStatus, FireWeatherReport } from "../src/shared/types";

export type LocalRun =
  | { ok: true; rows: CountyStatus[] | FireWeatherReport[] }
  | { ok: false; error: string; failure: Failure };

export async function runSource(id: string, now = new Date()): Promise<LocalRun> {
  const source = SOURCES.find((entry) => entry.id === id);
  if (!source || !isActive(source)) {
    return { ok: false, error: source?.error ?? `Unknown source: ${id}`, failure: "parse" };
  }
  const [input] = await sourceInputs([source], null, now);
  return input.error
    ? { ok: false, error: input.error, failure: classifyFailure(input.error, source.sourceUrl) }
    : { ok: true, rows: input.fireWeather ?? input.rows.map((row) => ({ ...row, checked: input.checked })) };
}

console.log(JSON.stringify(await runSource(process.argv[2] ?? "")));
