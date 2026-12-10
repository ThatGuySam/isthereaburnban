import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { allowedPath } from "./gate";
import { gateScratch } from "./gate-sandbox";

function withDeployGate(check: (put: (path: string, content: string) => void,
  run: () => { log: string; code: number; passed: boolean }) => void) {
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
    put("node_modules/.bin/tsc", "#!/bin/sh\necho TYPECHECK_RAN\n", 0o700);
    const entry = fileURLToPath(new URL("./gate.ts", import.meta.url));
    check(put, () => {
      const result = Bun.spawnSync([process.execPath, entry, "--deploy", checkout, scratch, dependencies]);
      return { log: result.stdout.toString() + result.stderr.toString(), code: result.exitCode,
        passed: result.success && readFileSync(join(scratch, "result"), "utf8") === "passed\n" };
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("allowlist rejects nested ops/tiki segments", () => {
  expect(allowedPath("src/worker/sources/ops/tiki/x.test.ts")).toBe(false);
  expect(allowedPath("src/worker/sources/ia/ops/tiki")).toBe(false);
  expect(allowedPath("src/worker/sources/ia/ops/tiki-data.ts")).toBe(true);
});

test("deploy gate runs project tests outside src and excludes ops/tiki", () => withDeployGate((put, run) => {
  put("scripts/project.test.ts", 'import { test } from "bun:test"; test("project test", () => console.log("PROJECT_TEST_RAN"));');
  put("ops/tiki/runner.test.ts", 'throw new Error("RUNNER_TEST_RAN");');
  const { log, passed } = run();
  expect(log).toContain("PROJECT_TEST_RAN");
  expect(log).not.toContain("RUNNER_TEST_RAN");
  expect(log).toContain("TYPECHECK_RAN");
  expect(passed).toBe(true);
}));

test.each(["flaky", "persistent", "load error"])("deploy gate reruns the full suite once (%s)", (kind) => withDeployGate((put, run) => {
  put("scripts/ok.test.ts", 'import { test } from "bun:test"; test("passes", () => console.log("OTHER_PROJECT_TEST"));');
  put("scripts/budget.test.ts", `
    import { test, expect } from "bun:test";
    import { existsSync, writeFileSync } from "node:fs";
    const marker = process.env.TMPDIR + "/rerun";
    const first = !existsSync(marker);
    writeFileSync(marker, "started");
    console.log("BUDGET_TEST_RUN");
    if (${kind === "load error"}) throw new Error("load failed");
    test("budget", () => expect(first || ${kind === "persistent"}).toBe(false));
  `);
  const { log, passed, code } = run();
  expect(log.match(/^BUDGET_TEST_RUN$/gm)).toHaveLength(2);
  expect(log.match(/^OTHER_PROJECT_TEST$/gm)).toHaveLength(2);
  expect(log.match(/^\$ bun test --path-ignore-patterns=ops\/tiki\/\*\*$/gm)).toHaveLength(2);
  expect(passed).toBe(kind === "flaky");
  expect(code).toBe(kind === "flaky" ? 0 : 1);
}));
