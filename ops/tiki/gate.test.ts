import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gateScratch } from "./gate-sandbox";

test("deploy gate runs project tests outside src and excludes ops/tiki", () => {
  const root = mkdtempSync(join(tmpdir(), "itabb-gate-test-"));
  try {
    const checkout = join(root, "checkout");
    const dependencies = join(checkout, "node_modules");
    const scratch = gateScratch(root);
    const put = (path: string, content: string, mode?: number) => {
      const target = join(checkout, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, content, { mode });
    };
    put(".git", "deploy gate fixture\n");
    put("scripts/project.test.ts", 'import { test } from "bun:test"; test("project test", () => console.log("PROJECT_TEST_RAN"));');
    put("ops/tiki/runner.test.ts", 'throw new Error("RUNNER_TEST_RAN");');
    put("node_modules/.bin/tsc", "#!/bin/sh\necho TYPECHECK_RAN\n", 0o700);
    const entry = fileURLToPath(new URL("./gate.ts", import.meta.url));
    const result = Bun.spawnSync([process.execPath, entry, "--deploy", checkout, scratch, dependencies]);
    const log = result.stdout.toString() + result.stderr.toString();
    expect(log).toContain("PROJECT_TEST_RAN");
    expect(log).not.toContain("RUNNER_TEST_RAN");
    expect(log).toContain("TYPECHECK_RAN");
    expect(result.exitCode).toBe(0);
    expect(readFileSync(join(scratch, "result"), "utf8")).toBe("passed\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
