import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gateScratch } from "./gate-sandbox";

test.each(["shared outside repair", "candidate only", "same source directory"])
  ("executed gate compares only unrelated repeat failures with the pristine base (%s)", (scenario) => {
    const root = mkdtempSync(join(tmpdir(), "itabb-gate-infrastructure-"));
    try {
      const candidate = join(root, "candidate");
      const base = join(root, "base");
      const dependencies = join(root, "dependencies");
      const scratch = gateScratch(root);
      const regression = "src/worker/sources/ia/repair.test.ts";
      const failure = scenario === "same source directory" ? "src/worker/sources/ia/budget.test.ts" : "scripts/budget.test.ts";
      const put = (checkout: string, path: string, content: string) => {
        const target = join(checkout, path);
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, content);
      };
      mkdirSync(dependencies);
      for (const checkout of [candidate, base]) {
        put(checkout, "src/worker/sources/registry.ts", "export const SOURCES = [];");
        put(checkout, "scripts/other.test.ts", `
          import { test } from "bun:test";
          test("other", () => console.log("OTHER " + process.cwd().split("/").at(-1)));
        `);
        put(checkout, "src/worker/sources/ia/value.ts", `export const value = ${Number(checkout === candidate)};`);
        put(checkout, failure, `
          import { test, expect } from "bun:test";
          import { existsSync } from "node:fs";
          test("budget", () => {
            if (process.cwd().endsWith("/base") && existsSync(${JSON.stringify(regression)})) throw new Error("BASE_HAS_REPAIR");
            console.log("BUDGET " + process.cwd().split("/").at(-1));
            expect(${scenario === "candidate only"} && process.cwd().endsWith("/base")).toBe(true);
          });
        `);
      }
      put(candidate, regression, 'import { test, expect } from "bun:test"; import { value } from "./value"; test("repair", () => expect(value).toBe(1));');
      const entry = fileURLToPath(new URL("./gate.ts", import.meta.url));
      const result = Bun.spawnSync([process.execPath, entry, candidate, base, scratch, dependencies, "ia-test", "source",
        regression, "--", "src/worker/sources/ia/value.ts", regression]);
      const log = result.stdout.toString() + result.stderr.toString();
      expect(result.exitCode).toBe(1);
      expect(log).toContain("BUDGET candidate");
      expect(log).not.toMatch(/^error: BASE_HAS_REPAIR$/m);
      expect(log.match(/^BUDGET base$/gm)?.length ?? 0).toBe(scenario === "same source directory" ? 0 : 1);
      expect(log.match(/^OTHER base$/gm)?.length ?? 0).toBe(scenario === "same source directory" ? 0 : 1);
      expect(log.match(/^OTHER candidate$/gm)).toHaveLength(2);
      expect(existsSync(join(scratch, "trusted/infrastructure"))).toBe(scenario === "shared outside repair");
      expect(existsSync(join(scratch, "result"))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
