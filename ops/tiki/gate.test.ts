import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { allowedPath, baseSourcePaths, checkFreshness, SHARED_CORE } from "./gate";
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

test("allowlist accepts only TypeScript source and the existing fixture data extensions", () => {
  const sources = "src/worker/sources/";
  for (const path of [
    "lib/http.tsx", "lib/http.jsx", "lib/http.js", "state.tsx", "lib/http/index.ts", "state/index.ts",
    "ct/fire-danger.mjs", "ct/fire-danger.cjs", "ct/fire-danger.mts", "ct/fire-danger.cts",
    "ct/fire-danger.json", "ct/fire-danger.json5", "ct/fire-danger.node", "ct/fire-danger.wasm",
    "ct/fire-danger.sh", "ct/fire-danger", "xx/fixtures/helper.ts", "xx/fixtures/helper.js",
    "xx/fixtures/page.json5", "xx/fixtures/page.svg",
  ]) expect(allowedPath(sources + path), path).toBe(false);
  for (const path of ["xx/new-source.ts", "xx/new-source.test.ts",
    ...["html", "json", "txt", "xml", "csv", "pdf", "md"].map((ext) => `xx/fixtures/page.${ext}`),
  ]) expect(allowedPath(sources + path), path).toBe(true);
});

test("allowlist preserves existing fixtures that share a module stem", () => {
  const fixture = "src/worker/sources/lib/fixtures/wisconsin";
  const base = baseSourcePaths([`${fixture}.json`, `${fixture}.csv`]);
  expect(allowedPath(`${fixture}.csv`, base)).toBe(true);
  expect(allowedPath(`${fixture}.html`, base)).toBe(false);
});

test("runner imports stay in approved locations, use explicit .ts under src, and keep shared core closed", () => {
  const tiki = realpathSync(import.meta.dir);
  const repo = join(tiki, "../..");
  const src = join(repo, "src");
  const sources = join(src, "worker/sources");
  const packages = realpathSync(join(repo, "node_modules"));
  const parser = new Bun.Transpiler({ loader: "ts" });
  const unprotected: string[] = [];
  const implicit = new Set<string>();
  for (const file of readdirSync(tiki)) {
    if (!file.endsWith(".ts") || /[._](?:test|spec)\.ts$/.test(file)) continue;
    for (const { path } of parser.scanImports(readFileSync(join(tiki, file), "utf8"))) {
      const target = Bun.resolveSync(path, tiki);
      if (isBuiltin(target)) continue;
      const resolved = realpathSync(target);
      if (resolved.startsWith(`${src}/`) && !path.endsWith(".ts")) implicit.add(`${file} imports ${path}`);
      if (resolved.startsWith(`${tiki}/`) || resolved.startsWith(`${packages}/`)) continue;
      if (!SHARED_CORE.has(relative(sources, resolved))) unprotected.push(`${file} imports ${path}`);
    }
  }
  for (const file of SHARED_CORE) {
    const source = join(sources, file);
    for (const { path } of parser.scanImports(readFileSync(source, "utf8"))) {
      if (!path.startsWith(".")) continue;
      const resolved = realpathSync(Bun.resolveSync(path, dirname(source)));
      if (!SHARED_CORE.has(relative(sources, resolved))) unprotected.push(`shared core ${file} imports ${path}`);
    }
  }
  checkFreshness(repo, repo, ([, , script], cwd) => {
    for (const { path } of parser.scanImports(script)) {
      const resolved = Bun.resolveSync(path, cwd);
      if (resolved.startsWith(`${src}/`) && !path.endsWith(".ts")) implicit.add(`gate.ts freshness probe imports ${path}`);
    }
    return "[]";
  });
  expect(unprotected).toEqual([]);
  expect([...implicit]).toEqual([]);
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
