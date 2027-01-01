// @ts-nocheck
// Replays every recorded page on six days, without and with the rule. Run: bun scripts/lift-text-rule/replay.ts
import { both } from "./with-rule";

if (process.env.RULE) {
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
  await Bun.write(Bun.stdout, `\n${JSON.stringify(result)}\n`);
  process.exit(0);
}
const [now, ruled] = await both(import.meta.path);
const changed = Object.keys(now).filter((key) => now[key] !== ruled[key]);
console.log(`${Object.keys(now).length} readings, ${changed.length} changed, ${changed.filter((key) => ruled[key] === "nothing posted").length} turned to "nothing posted"`);
for (const key of changed) console.log(`${key}: ${now[key].slice(0, 120)} -> ${ruled[key]?.slice(0, 120)}`);
