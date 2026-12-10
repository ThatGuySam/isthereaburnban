import { spawnSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function command(argv: string[], cwd: string, options: { input?: string; timeout?: number } = {}) {
  const [program, ...args] = argv;
  const result = spawnSync(program, args, {
    cwd, encoding: "utf8", maxBuffer: 32 * 1024 * 1024, timeout: options.timeout ?? 60_000,
    input: options.input,
  });
  return {
    ok: result.status === 0, code: result.status, output: result.stdout ?? "",
    error: (result.stderr || result.error?.message || "").trim(),
  };
}

export function checked(argv: string[], cwd: string, options?: Parameters<typeof command>[2]) {
  const result = command(argv, cwd, options);
  if (!result.ok) throw new Error(`${argv.slice(0, 2).join(" ")}: ${result.error || result.output.trim() || result.code}`);
  return result.output;
}

const git = (cwd: string, ...args: string[]) => checked(["git", ...args], cwd);
const DIFF = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames"];
const VALIDATION = /throw\s+new|rejects\.toThrow|maxResponseAgeMs|expectedFips|reportingFips/;
const USER_AGENT = /\bUSER_AGENT\b|user-agent/i;
const FIXTURE = /\/fixtures\//;
const TEST = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const SHARED_CORE = new Set(["state.ts", "queue.ts", "schedule.ts", "monitor.ts", "types.ts",
  "failure.ts", "lib/http.ts", "merge.ts"]);

export function allowedPath(path: string) {
  const relative = path.replace(/^src\/worker\/sources\//, "");
  return path === "src/data/states.json" || path === "docs/fetchers-log.md" ||
    (relative !== path && !SHARED_CORE.has(relative) &&
      !relative.split("/").some((part) => part === ".." || part === "." || part.startsWith("-")));
}

function changedLines(diff: string, prefix: string) {
  return diff.split("\n").filter((line) => line.startsWith(prefix) && !line.startsWith(prefix.repeat(3)))
    .map((line) => line.slice(1));
}

function durations(lines: string[]) {
  return lines.filter((line) => /\bstaleMs\s*[:=]/.test(line)).map((line) => {
    const duration = line.match(/\bstaleMs\s*[:=]\s*([\d_*\s]+)(?=,|;|\}|$)/)?.[1];
    return duration && /^\d[\d_]*(?:\s*\*\s*\d[\d_]*)*\s*$/.test(duration)
      ? duration.split("*").reduce((total, factor) => total * Number(factor.replaceAll("_", "")), 1)
      : undefined;
  });
}

export type StaticGate =
  | { ok: true; paths: string[]; tests: string[]; fixtures: string[]; diff: string; lesson: string }
  | { ok: false; reason: string; needsSam?: true };

export function staticGate(cwd: string, base: string, candidate: string, id: string, readGit = git): StaticGate {
  const raw = readGit(cwd, ...DIFF, "--raw", "-z", base, candidate).split("\0").filter(Boolean);
  const paths: string[] = [];
  const tests: string[] = [];
  const fixtures: string[] = [];
  const fixtureNotes: string[] = [];
  for (let index = 0; index < raw.length; index += 2) {
    const header = raw[index];
    const path = raw[index + 1];
    if (!path || !allowedPath(path)) return { ok: false, reason: `Path outside the allowlist: ${path}`, needsSam: true };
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
    if (state === "A" && FIXTURE.test(path) && !/\/readme\.md$/i.test(path)) fixtures.push(path);
    if (FIXTURE.test(path)) continue;
    const diff = readGit(cwd, ...DIFF, "--unified=0", base, candidate, "--", path);
    if (/^Binary files .* differ$/m.test(diff)) return { ok: false, reason: `Binary change outside fixtures: ${path}` };
    const added = changedLines(diff, "+");
    const removed = changedLines(diff, "-");
    if ([...added, ...removed].some((line) => USER_AGENT.test(line))) {
      return { ok: false, reason: `Changed User-Agent handling: ${path}` };
    }
    if (removed.filter((line) => VALIDATION.test(line)).length > added.filter((line) => VALIDATION.test(line)).length) {
      return { ok: false, reason: `Removed validation: ${path}` };
    }
    const before = durations(removed);
    const after = durations(added);
    if (before.length !== after.length || before.some((value, i) => value === undefined || after[i] === undefined || (after[i] ?? Infinity) > value)) {
      return { ok: false, reason: `Changed staleMs without proving it did not increase: ${path}` };
    }
  }
  if (!tests.length || !fixtures.length || !fixtureNotes.some((path) => {
    const additions = changedLines(readGit(cwd, ...DIFF, "--unified=0", base, candidate, "--", path), "+").join("\n");
    return fixtures.some((fixture) => dirname(path) === dirname(fixture)) &&
      /\b\d{4}-\d{2}-\d{2}\b/.test(additions) && /https?:\/\//.test(additions);
  })) return { ok: false, reason: "Add a dated fixture, its URL and capture date in the fixture README, and a test" };
  const log = changedLines(readGit(cwd, ...DIFF, "--unified=0", base, candidate, "--", "docs/fetchers-log.md"), "+");
  const repair = log.find((line) => /^- \d{4}-\d{2}-\d{2} /.test(line) && line.includes(` ${id}:`));
  const lesson = repair?.match(/lesson: (timeout|selector-drift|date-format|off-season|moved|pinned-region|roster|body-size|other)\s*$/)?.[1];
  if (!lesson) return { ok: false, reason: "Missing dated repair entry with an allowed lesson tag" };
  return { ok: true, paths, tests, fixtures: [...fixtures, ...fixtureNotes], lesson,
    diff: readGit(cwd, ...DIFF, base, candidate) };
}

function testGate(cwd: string, base: string, id: string, files: Pick<Extract<StaticGate, { ok: true }>, "tests" | "fixtures">) {
  for (const path of [...files.tests, ...files.fixtures]) {
    const target = join(base, path);
    if (!lstatSync(join(cwd, path)).isFile()) throw new Error(`Invalid regression input: ${path}`);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(cwd, path), target);
  }
  const tests = files.tests.map((path) => `./${path}`);
  const regression = command(["bun", "test", ...tests], base, { timeout: 120_000 });
  console.log(regression.output, regression.error);
  if (regression.code !== 1 || !/\b[1-9]\d* fail\b/.test(regression.error)) {
    throw new Error("The repair tests did not fail on the unmodified adapters");
  }
  for (const argv of [["bun", "test"], ["bunx", "tsc", "--noEmit"], ["bun", "run", "bench:sources"]]) {
    console.log(`$ ${argv.join(" ")}`);
    console.log(checked(argv, cwd, { timeout: 300_000 }));
  }
  const manual = checked(["bun", "-e",
    'import { SOURCES } from "./src/worker/sources/registry"; const source = SOURCES.find(({ id }) => id === process.argv[1]); console.log(source?.mode === "manual" && !!source.error.trim() ? "manual" : "active")',
    id], cwd).trim() === "manual";
  if (!manual) {
    const result: unknown = JSON.parse(checked(["bun", "scripts/run-source.ts", id], cwd));
    if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true) {
      throw new Error(`Live source failed: ${JSON.stringify(result)}`);
    }
  }
  console.log(manual ? "MANUAL" : "LIVE_OK");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , cwd, base, id, ...inputs] = process.argv;
  testGate(cwd, base, id, { tests: inputs.filter((path) => TEST.test(path)), fixtures: inputs.filter((path) => !TEST.test(path)) });
}
