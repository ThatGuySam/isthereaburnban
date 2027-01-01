// @ts-nocheck
// Replays every recorded page with the current readers and with each other way to read a lift. Run: bun scripts/lift-check/replay.ts
if (process.env.LIFT_CHECK) {
  await import("./readers");
  const { jobs } = await import("../bench-sources");
  const { shiftClocks } = await import("../fixture-clock");
  const result = {};
  for (const days of [0, 1, 7, 31, 61, 121]) {
    shiftClocks(days * 86_400_000);
    for (const [name, run] of jobs) {
      let rows;
      try { rows = await run(); } catch { result[`${name} +${days}`] = "fails"; continue; }
      if (!Array.isArray(rows)) continue;
      result[`${name} +${days}`] = rows.map((row) => `${row?.fips}|${row?.scopeNote ?? ""}|${row?.withheld ? "unsure" : row?.status}|${row?.validFrom ?? ""}|${row?.validUntil ?? ""}`).sort().join("\n") || "nothing posted";
    }
  }
  await Bun.write(process.env.LIFT_OUT, JSON.stringify(result));
  process.exit(0);
}
const { tmpdir } = await import("node:os");
const run = async (which) => {
  const out = `${tmpdir()}/lift-replay-${process.pid}-${which}.json`;
  if (await Bun.spawn(["bun", import.meta.path], { env: { ...process.env, LIFT_CHECK: which, LIFT_OUT: out }, stdout: "ignore" }).exited) throw new Error(`replay failed: ${which}`);
  return Bun.file(out).json();
};
const [current, ...others] = await Promise.all(["current", "new", "text"].map(run));
for (const [index, next] of others.entries()) {
  const changed = Object.keys(current).filter((key) => current[key] !== next[key]);
  console.log(`${["New check", "Text rule"][index]}: ${Object.keys(current).length} readings, ${changed.length} changed`);
  for (const key of changed) console.log(`  ${key}: ${current[key].slice(0, 120)} -> ${next[key]?.slice(0, 120)}`);
}
