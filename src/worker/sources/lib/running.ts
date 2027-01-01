import type { CountyStatus } from "../../../shared/types";

/** For tests: the rows already in effect, without an opening that parsers publish up to two days ahead. */
export function running<T extends Pick<CountyStatus, "validFrom">>(rows: readonly T[], at: Date | string): T[] {
  return rows.filter(({ validFrom }) => !validFrom || Date.parse(validFrom) <= new Date(at).getTime());
}
