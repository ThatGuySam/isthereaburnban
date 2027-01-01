import { spawnSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gateFailureFile, gateInfrastructureFile, gateInfrastructureResult, gateSandbox, gateScratch } from "./gate-sandbox";

export function command(argv: string[], cwd: string, options: { input?: string; timeout?: number } = {}) {
  const [program, ...args] = argv;
  const result = spawnSync(program, args, {
    cwd, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: options.timeout ?? 60_000,
    input: options.input, killSignal: "SIGKILL",
  });
  return {
    ok: result.status === 0, code: result.status, output: result.stdout ?? "",
    error: (result.stderr || result.error?.message || "").trim(),
  };
}

export function checked(argv: string[], cwd: string, options?: Parameters<typeof command>[2]) {
  const result = command(argv, cwd, options);
  return checkResult(argv, result);
}

function checkResult(argv: string[], result: ReturnType<typeof command>) {
  if (!result.ok) throw new Error(`${argv.slice(0, 2).join(" ")}: ${result.error || result.output.trim() || result.code}`);
  return result.output;
}

export const gitArgs = (...args: string[]) =>
  ["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", ...args];
const git = (cwd: string, ...args: string[]) => checked(gitArgs(...args), cwd);
const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames"];
const VALIDATION = /throw\s+new|rejects\.toThrow|maxResponseAgeMs|expectedFips|reportingFips/;
const USER_AGENT = /\bUSER_AGENT\b|user-agent/i;
const FIXTURE = /\/fixtures\//;
const FIXTURE_DATA = /\.(?:html|json|txt|xml|csv|pdf|md)$/i;
const TEST = /\.test\.ts$/;
const projectTests = ["bun", "test", "--path-ignore-patterns=ops/tiki/**"];
const typecheck = ["bunx", "--bun", "--no-install", "tsc", "--noEmit"];

function failingTestFiles(result: ReturnType<typeof command>) {
  if (result.code !== 1 || !/^Ran \d+ tests? across \d+ files?\./m.test(result.error)) return [];
  const files = new Set<string>();
  let file: string | undefined;
  for (const line of result.error.split(/\r?\n/)) {
    // The summary repeats failure names without their file headings.
    if (/^\s*(?:\d+ tests? failed:|\d+ pass\b)/.test(line)) break;
    const header = line.match(/^([^\s/].*[._](?:test|spec)\.[cm]?[jt]sx?):$/)?.[1];
    if (header) {
      file = header.replace(/^\.\//, "");
      if (file.split("/").some((part) => part === ".." || !part)) return [];
    }
    if (line.startsWith("(fail) ") || line === "# Unhandled error between tests") {
      if (!file) return [];
      files.add(file);
    }
  }
  return [...files];
}

function logTestRun(run: typeof command, cwd: string, argv: string[], timeout: number) {
  console.log(`$ ${argv.join(" ")}`);
  const result = run(argv, cwd, { timeout });
  console.log(result.output);
  console.log(result.error);
  return result;
}

const testFiles = (files: string[]) => ["bun", "test", ...files.map((path) => `./${path}`)];

function runProjectTests(run: typeof command, cwd: string, timeout: number) {
  const first = logTestRun(run, cwd, projectTests, timeout);
  if (first.ok) return { ok: true } as const;
  const files = failingTestFiles(first);
  console.log(`Retrying the full project test suite once (initial failures: ${files.join(", ") || "files unidentified"})`);
  const retry = logTestRun(run, cwd, projectTests, timeout);
  if (retry.ok) return { ok: true } as const;
  const failedAgain = failingTestFiles(retry);
  return { ok: false, files: failedAgain, reason: failedAgain.length
    ? `Project tests failed after retry: ${failedAgain.join(", ")}`
    : "Project test retry failed without identifiable test files" } as const;
}

function outsideChangedPaths(files: string[], paths: string[]) {
  if (!files.length || !paths.length) return false;
  const directories = paths.map((path) => path.match(/^src\/worker\/sources\/[^/]+\//)?.[0] ?? `${dirname(path)}/`);
  return files.every((file) => !paths.includes(file) && !directories.some((directory) => file.startsWith(directory)));
}

export const SHARED_CORE = new Set(["lib/http.ts", "lib/blocked-hosts.ts"]);
const PROTECTED_SOURCE_FILES = new Set([...SHARED_CORE, "state.ts", "queue.ts", "schedule.ts", "monitor.ts",
  "types.ts", "failure.ts", "merge.ts"]);
const SOURCE_DIRECTORY = "src/worker/sources/";
const MODULE_EXTENSION = /\.(?:[cm]?[jt]sx?|json5?|node|wasm)$/i;
const NEW_CODE = /^([a-z0-9][a-z0-9-]*)(?:\.test)?\.ts$/;
const FIXTURE_PART = /^[a-z0-9][a-z0-9._-]*$/;
const FIXTURE_CONFIG = new Set(["package.json", "tsconfig.json", "jsconfig.json", "bunfig.toml"]);
const stem = (path: string) => path.slice(0, path.length - extname(path).length);

export function baseSourcePaths(paths: Iterable<string>) {
  const files = new Set<string>();
  const directories = new Set<string>();
  for (const path of paths) {
    if (!path.startsWith(SOURCE_DIRECTORY)) continue;
    const relative = path.slice(SOURCE_DIRECTORY.length);
    files.add(relative);
    for (let directory = dirname(relative); directory !== "." && !directories.has(directory); directory = dirname(directory)) {
      directories.add(directory);
    }
  }
  const stems = new Set([...PROTECTED_SOURCE_FILES, ...files].filter((path) => MODULE_EXTENSION.test(path)).map(stem));
  return { files, directories, stems };
}

const protectedSourcePaths = baseSourcePaths([]);

const AGENT_INSTRUCTIONS = new Set(["claude.md", "agents.md", "gemini.md", ".claude", ".codex", ".agents"]);
export function agentInstructionPath(path: string) {
  return path.toLowerCase().split("/").some((part) => AGENT_INSTRUCTIONS.has(part) || part.startsWith(".cursor"));
}

export function allowedPath(path: string, base = protectedSourcePaths) {
  if (path.split("/").includes("node_modules") || agentInstructionPath(path) || /(?:^|\/)ops\/tiki(?:\/|$)/.test(path)) return false;
  if (path === "src/data/states.json" || path === "docs/fetchers-log.md") return true;
  if (!path.startsWith(SOURCE_DIRECTORY)) return false;
  const relative = path.slice(SOURCE_DIRECTORY.length);
  const parts = relative.split("/");
  if (!/^[a-zA-Z0-9._/-]+$/.test(relative) || parts.some((part) => !part || part.startsWith(".") || part.startsWith("-"))) return false;
  const fixture = FIXTURE.test(path);
  if (fixture ? !FIXTURE_DATA.test(path) : !path.endsWith(".ts")) return false;
  if (PROTECTED_SOURCE_FILES.has(relative) || base.directories.has(relative)) return false;
  for (let directory = dirname(relative); directory !== "."; directory = dirname(directory)) {
    if (base.stems.has(directory) || base.files.has(directory)) return false;
  }
  if (base.files.has(relative)) return true;
  if (base.stems.has(stem(relative))) return false;

  const name = parts[parts.length - 1];
  if (fixture) {
    return parts.length >= 3 && parts[1] === "fixtures" && base.directories.has(parts[0]) &&
      !FIXTURE_CONFIG.has(name) && parts.slice(2).every((part) => FIXTURE_PART.test(part) && !part.includes(".."));
  }
  const code = NEW_CODE.exec(name);
  return code !== null && code[1] !== "index" && (parts.length === 1 || base.directories.has(dirname(relative)));
}

function changedLines(diff: string, prefix: string) {
  return diff.split("\n").filter((line) => line.startsWith(prefix) && !line.startsWith(prefix.repeat(3)))
    .map((line) => line.slice(1));
}

const FRESHNESS = /\b(?:maxResponseAgeMs|staleMs)\b/;
const ARITHMETIC = /^[\w.$+*/()\s-]+$/;
const identifiers = (text: string) => text.match(/\b[A-Za-z_]\w*\b/g) ?? [];

// Guard edited text without trying to evaluate arbitrary adapter expressions.
function touchesFreshness(source: string, changed: string[]) {
  if (changed.some((line) => FRESHNESS.test(line))) return true;
  const references = new Set<string>();
  const fields = source.matchAll(/\b(?:maxResponseAgeMs|staleMs)\b([^,;}]*)/g);
  for (const [, field] of fields) {
    const expression = field.match(/^["']?\s*:\s*(.+)/s)?.[1].trim();
    if (!expression || !ARITHMETIC.test(expression) || expression.includes("\n")) return true;
    identifiers(expression).forEach((name) => references.add(name));
  }
  for (const name of references) {
    const declarations = [...source.matchAll(new RegExp(`\\bconst ${name}\\s*=([^;]+);`, "g"))];
    if (declarations.length !== 1 || !ARITHMETIC.test(declarations[0][1])) return true;
    identifiers(declarations[0][1]).forEach((dependency) => references.add(dependency));
    if (declarations[0][1].includes("\n") &&
        declarations[0][1].split("\n").some((line) => changed.some((edit) => line.trim() === edit.trim()))) return true;
  }
  return changed.some((line) => identifiers(line).some((name) => references.has(name)));
}

export type StaticGate =
  | { ok: true; paths: string[]; tests: string[]; fixtures: string[]; diff: string; lesson: string }
  | { ok: false; reason: string; needsSam?: true };

export function staticGate(cwd: string, base: string, candidate: string, id: string, readGit = git): StaticGate {
  const raw = readGit(cwd, ...DIFF, "--raw", "-z", base, candidate).split("\0").filter(Boolean);
  const basePaths = baseSourcePaths(readGit(cwd, "ls-tree", "-r", "--name-only", "-z", base, "--", SOURCE_DIRECTORY).split("\0"));
  const paths: string[] = [];
  const tests: string[] = [];
  const fixtures: string[] = [];
  const newFixtures: string[] = [];
  const fixtureNotes: string[] = [];
  for (let index = 0; index < raw.length; index += 2) {
    const header = raw[index];
    const path = raw[index + 1];
    if (!path || !allowedPath(path, basePaths)) {
      const reason = path && FIXTURE.test(path) && !FIXTURE_DATA.test(path) ? "Fixture needs a data extension" : "Path outside the allowlist";
      return { ok: false, reason: `${reason}: ${path}`, needsSam: true };
    }
    const modes = header.slice(1).split(" ").slice(0, 2);
    if (modes.some((mode) => mode !== "000000" && mode !== "100644")) {
      return { ok: false, reason: `Unexpected file mode: ${path}` };
    }
    const state = header.split(" ").at(-1);
    paths.push(path);
    if (TEST.test(path)) {
      if (state === "D") return { ok: false, reason: `Deleted test: ${path}` };
      tests.push(path);
    }
    if (state !== "D" && FIXTURE.test(path) && /\/readme\.md$/i.test(path)) fixtureNotes.push(path);
    if (state !== "D" && FIXTURE.test(path)) {
      fixtures.push(path);
      if (state === "A" && !/\/readme\.md$/i.test(path)) newFixtures.push(path);
    }
    if (FIXTURE.test(path)) continue;
    const diff = readGit(cwd, ...DIFF, "--unified=0", base, candidate, "--", path);
    if (/^Binary files .* differ$/m.test(diff)) return { ok: false, reason: `Binary change outside fixtures: ${path}` };
    const added = changedLines(diff, "+");
    const removed = changedLines(diff, "-");
    if (modes.some((mode, index) => mode !== "000000" && touchesFreshness(
      readGit(cwd, "show", `${index === 0 ? base : candidate}:${path}`), index === 0 ? removed : added))) {
      return { ok: false, needsSam: true, reason: `Review freshness changes (maxResponseAgeMs or staleMs): ${path}` };
    }
    if ([...added, ...removed].some((line) => USER_AGENT.test(line))) {
      return { ok: false, reason: `Changed User-Agent handling: ${path}` };
    }
    const validations = (lines: string[]) => lines.filter((line) =>
      !/^\s*(?:\/\/|\/\*|\*)/.test(line) && VALIDATION.test(line)).length;
    if (validations(removed) > validations(added)) {
      return { ok: false, reason: `Removed validation: ${path}` };
    }
  }
  if (!tests.length || !newFixtures.length || !fixtureNotes.some((path) => {
    const additions = changedLines(readGit(cwd, ...DIFF, "--unified=0", base, candidate, "--", path), "+").join("\n");
    return newFixtures.some((fixture) => dirname(path) === dirname(fixture)) &&
      /\b\d{4}-\d{2}-\d{2}\b/.test(additions) && /https?:\/\//.test(additions);
  })) return { ok: false, reason: "Add a dated fixture, its URL and capture date in the fixture README, and a test" };
  const log = changedLines(readGit(cwd, ...DIFF, "--unified=0", base, candidate, "--", "docs/fetchers-log.md"), "+");
  const repair = log.find((line) => /^- \d{4}-\d{2}-\d{2} /.test(line) && line.includes(` ${id}:`));
  const lesson = repair?.match(/lesson: (timeout|selector-drift|date-format|off-season|moved|pinned-region|roster|body-size|other)\s*$/)?.[1];
  if (!lesson) return { ok: false, reason: "Missing dated repair entry with an allowed lesson tag" };
  return { ok: true, paths, tests, fixtures, lesson,
    diff: readGit(cwd, ...DIFF, base, candidate) };
}

function timings(output: string) {
  const measurements = output.split("\n").flatMap((line) => {
    const match = line.match(/^(.+?)\s+p50 [\d.]+\s+p95 ([\d.]+)/);
    return match ? [{ label: match[1].replace(/\([A-Z]{2}, max p95\)/, "(max p95)"), p95: Number(match[2]) }] : [];
  });
  if (!measurements.length) throw new Error("Source benchmark reported no p95 measurements");
  return measurements;
}

export function checkFreshness(base: string, candidate: string, run = checked, demoted?: string) {
  const snapshot = (cwd: string) => JSON.parse(run(["bun", "-e", `
    import { SOURCES } from "./src/worker/sources/registry.ts";
    console.log(JSON.stringify(SOURCES.map(({ id, staleMs }) => [id, staleMs])));
  `], cwd)) as [string, number | null][];
  const before = snapshot(base);
  const after = new Map(snapshot(candidate));
  for (const [id, staleMs] of before) {
    if (staleMs === null || id === demoted) continue;
    const next = after.get(id);
    if (next == null || next > staleMs) throw new Error(`Source ${id} lost or increased staleMs`);
  }
}

function testGate(cwd: string, base: string, scratch: string, dependencies: string, id: string, kind: string,
  files: Pick<Extract<StaticGate, { ok: true }>, "tests" | "fixtures" | "paths">) {
  if (kind !== "source" && kind !== "manual" && kind !== "promotion" && kind !== "selftest") {
    throw new Error("Invalid repair gate kind");
  }
  const selftest = kind === "selftest";
  const promotion = kind === "promotion";
  const manual = kind === "manual";
  const sandbox = (directory: string): typeof command => (argv, checkout, options) =>
    command([...gateSandbox(directory, checkout, dependencies), ...argv], directory, options);
  const sandboxed = sandbox(scratch);
  const run: typeof checked = (argv, checkout, options) => checkResult(argv, sandboxed(argv, checkout, options));
  const bench = ["bun", "run", "bench:sources"];
  const baseline = promotion ? timings(checked([...gateSandbox(scratch, base, dependencies, { readOnly: true }), ...bench],
    scratch, { timeout: 300_000 })) : [];
  if (!selftest) checkFreshness(base, cwd, run, manual ? id : undefined);
  const suite = runProjectTests(sandboxed, cwd, 300_000);
  if (!suite.ok) {
    if (!selftest && outsideChangedPaths(suite.files, files.paths)) {
      console.log("Checking repeated failures on the unmodified base");
      const result = logTestRun(sandbox(gateScratch(scratch)), base, projectTests, 300_000);
      const baseFailures = failingTestFiles(result);
      if (baseFailures.length === suite.files.length && suite.files.every((file) => baseFailures.includes(file))) {
        writeFileSync(gateInfrastructureFile(scratch), gateInfrastructureResult, { flag: "wx", mode: 0o600 });
        throw new Error(`Infrastructure failure on the unmodified base: ${suite.files.join(", ")}`);
      }
    }
    throw new Error(suite.reason);
  }
  if (!selftest) {
    for (const path of [...files.tests, ...files.fixtures]) {
      const target = join(base, path);
      if (!lstatSync(join(cwd, path)).isFile()) throw new Error(`Invalid regression input: ${path}`);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(cwd, path), target);
    }
    const regression = logTestRun(sandboxed, base, testFiles(files.tests), 120_000);
    if (regression.code !== 1 || !/\b[1-9]\d* fail\b/.test(regression.error)) {
      throw new Error("The repair tests did not fail on the unmodified adapters");
    }
  }
  console.log(`$ ${typecheck.join(" ")}`);
  console.log(run(typecheck, cwd, { timeout: 300_000 }));
  const report = run(bench, cwd, { timeout: 300_000 });
  console.log(report);
  if (promotion) {
    const candidate = timings(report);
    if (baseline.length !== candidate.length || baseline.some(({ label, p95 }, i) =>
      label !== candidate[i].label || candidate[i].p95 > p95)) {
      throw new Error("Shared helper promotion showed a p95 regression");
    }
  }
  if (!manual && !selftest) {
    const result: unknown = JSON.parse(run(["bun", "scripts/run-source.ts", id], cwd));
    if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true) {
      throw new Error(`Live source failed: ${JSON.stringify(result)}`);
    }
  }
  writeFileSync(join(scratch, "result"), selftest ? "passed\n" : manual ? "manual\n" : "live\n", { flag: "wx", mode: 0o600 });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--deploy") {
    const [, , , checkout, scratch, dependencies] = process.argv;
    const sandbox = gateSandbox(scratch, checkout, dependencies, { linked: true });
    const run: typeof command = (argv, _, options) => command([...sandbox, ...argv], scratch, options);
    // Leave time for two full suite runs and typecheck within the deploy gate's job limit.
    const timeout = 10 * 60_000;
    const suite = runProjectTests(run, checkout, timeout);
    if (!suite.ok) throw new Error(suite.reason);
    console.log(`$ ${typecheck.join(" ")}`);
    console.log(checkResult(typecheck, run(typecheck, checkout, { timeout })));
    writeFileSync(join(scratch, "result"), "passed\n", { flag: "wx", mode: 0o600 });
    process.exit(0);
  }
  const [, , cwd, base, scratch, dependencies, id, kind, ...inputs]: string[] = process.argv;
  const separator = inputs.indexOf("--");
  const regressionInputs = separator === -1 ? inputs : inputs.slice(0, separator);
  const paths = separator === -1 ? [] : inputs.slice(separator + 1);
  const failure = gateFailureFile(scratch);
  mkdirSync(dirname(failure), { recursive: true, mode: 0o700 });
  try {
    testGate(cwd, base, scratch, dependencies, id, kind, {
      tests: regressionInputs.filter((path) => TEST.test(path)),
      fixtures: regressionInputs.filter((path) => !TEST.test(path)),
      paths,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    writeFileSync(failure, reason.split(/\r?\n/, 1)[0].slice(0, 1_024), { flag: "wx", mode: 0o600 });
    throw error;
  }
}
