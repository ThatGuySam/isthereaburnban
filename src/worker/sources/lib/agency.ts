import type { CountyStatus, RouteHealth } from "../../../shared/types";
import { getText, isSourceUnavailable } from "./http";

type AgencyPath = {
  id: string;
  url: string;
  parse: (text: string, now: Date) => Promise<CountyStatus[]>;
  maxBytes?: number;
};

// Prefer the primary on every poll. Only transport failures can select another
// route. Never turn a changed or ambiguous decision into an older backup result.
export async function readAgency(
  now: Date,
  monitorRoutes: ((routes: RouteHealth[]) => void) | undefined,
  paths: readonly AgencyPath[],
) {
  const routes: RouteHealth[] = [];
  monitorRoutes?.(routes);
  for (const [index, path] of paths.entries()) {
    let text: string;
    try {
      text = await getText(path.url, {
        headers: { accept: "text/html" }, maxBytes: path.maxBytes ?? 1_500_000,
        maxResponseAgeMs: 6 * 3_600_000, timeoutMs: 8000, attempts: 1,
      });
    } catch (error) {
      const unavailable = isSourceUnavailable(error);
      routes.push({ id: path.id, status: unavailable ? "unavailable" : "invalid" });
      if (unavailable && index + 1 < paths.length) continue;
      throw error;
    }
    try {
      const rows = await path.parse(text, now);
      if (index > 0 && !rows.length) throw new Error(path.id + ": alternate lacks positive evidence");
      if (rows.some(row => row.status !== "restricted" && row.status !== "ban")) {
        throw new Error(path.id + ": unexpected non-restriction");
      }
      routes.push({ id: path.id, status: "ok" });
      return { rows, routes };
    } catch (error) {
      routes.push({ id: path.id, status: "invalid" });
      throw error;
    }
  }
  throw new Error("Missing agency routes");
}
