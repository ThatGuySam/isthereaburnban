/**
 * The clock and text behind the recorded fixtures, so a test can replay every parser on a later day or with a
 * notice reworded (`src/worker/sources/silent-clear.test.ts`). The benchmarks use them as captured.
 */
const clocks: { date: Date; captured: number }[] = [];
let shift = 0;
let reword: ((text: string, path: string) => string) | undefined;

/** A capture time that `shiftClocks` can move. */
export function capturedAt(iso: string): Date {
  const captured = Date.parse(iso);
  const date = new Date(captured + shift);
  clocks.push({ date, captured });
  return date;
}

export function shiftClocks(ms: number) {
  shift = ms;
  for (const { date, captured } of clocks) date.setTime(captured + ms);
}

/** Applies to fixtures read after this call. Import the fixture module again, with a new query string, to use it. */
export function rewordFixtures(change: typeof reword) {
  reword = change;
}

/** Binary captures (PDF, gzip) pass through unchanged. */
export function fixtureText(bytes: Buffer, path: string): Buffer {
  if (!reword || /\.(?:pdf|gz|kmz|xlsx)$/.test(path)) return bytes;
  const text = bytes.toString("latin1");
  const changed = reword(text, path);
  return changed === text ? bytes : Buffer.from(changed, "latin1");
}
