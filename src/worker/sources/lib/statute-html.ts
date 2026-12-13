import type { CountyStatus, RouteHealth } from "../../../shared/types";
import { RuleChangedError, statutoryFailover } from "../statutory-fallback";
import { getText } from "./http";

/** Both URLs belong to the same issuer. Require identical reviewed clauses on either path. */
export function statuteHtml({
  now, monitorRoutes, reviewedAt, primary, alternate, archive, maxBytes, parse, rows,
}: {
  now: Date;
  monitorRoutes?: (routes: RouteHealth[]) => void;
  reviewedAt: string;
  primary: { id: string; url: string };
  alternate: { id: string; url: string };
  archive: string;
  maxBytes: number;
  parse: (html: string) => Promise<CountyStatus[]>;
  rows: () => CountyStatus[];
}) {
  const options = { headers: { accept: "text/html" }, maxBytes };
  return statutoryFailover({
    now, monitorRoutes, reviewedAt,
    primary: { id: primary.id, fetch: () => getText(primary.url, options), parse },
    secondary: {
      id: alternate.id, identity: alternate.url,
      changedMessage: alternate.id + ": reviewed statute changed or missing",
      async verify(signal) {
        const html = await getText(alternate.url, {
          ...options, redirect: "manual", attempts: 1, signal: signal ?? AbortSignal.timeout(4000),
        });
        try {
          await parse(html);
          return "match";
        } catch (cause) {
          if (cause instanceof RuleChangedError) return "differs";
          throw new RuleChangedError(alternate.id + ": cannot verify statutory text", { cause });
        }
      },
    },
    tertiary: { id: archive, identity: primary.url },
    reviewedRows: identity => rows().map(row => ({ ...row, officialUrl: identity, sourceUrl: identity })),
  });
}
