import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync,
  rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { allowedPath, checked, gitArgs } from "./gate";

const MAX_BYTES = 16 * 1024 * 1024;
const MAX_ENTRIES = 10_000;

export function exportTree(repo: string, tree: string, path: string) {
  const archive = `${path}.tar`;
  mkdirSync(path, { mode: 0o700 });
  try {
    checked(gitArgs("archive", "--format=tar", `--output=${archive}`, tree), repo);
    checked(["/usr/bin/tar", "-xf", archive, "-C", path], repo);
  } finally {
    rmSync(archive, { force: true });
  }
}

type FileHash = { hash: string; executable: boolean; size: number };

export class BuilderOutputError extends Error {}

export function builderFiles(root: string, dependencies?: string, visit?: (path: string, bytes: Buffer, file: FileHash) => void) {
  const files = new Map<string, FileHash>();
  let count = 0;
  let dependencyLink = false;
  const noFollow = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
  function entry(relative: string, read: () => void) {
    try {
      read();
    } catch (error) {
      if (error instanceof BuilderOutputError) throw error;
      throw new BuilderOutputError(`Cannot read builder entry: ${relative || "."}`, { cause: error });
    }
  }
  function readFile(path: string, relative: string) {
    const invalid = () => new BuilderOutputError(`Expected a regular file of at most 16 MiB: ${relative}`);
    const fd = openSync(path, noFollow);
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_BYTES) throw invalid();
      const bytes = readFileSync(fd);
      if (bytes.length > MAX_BYTES) throw invalid();
      const file = { hash: createHash("sha256").update(bytes).digest("hex"),
        executable: Boolean(stat.mode & 0o111), size: bytes.length };
      files.set(relative, file);
      visit?.(relative, bytes, file);
    } finally {
      closeSync(fd);
    }
  }
  function walk(path: string, directory: string) {
    const fd = openSync(path, noFollow | constants.O_DIRECTORY);
    try {
      // Linux exposes the already-open directory here, even if its old path is replaced.
      const opened = `/proc/self/fd/${fd}`;
      for (const item of readdirSync(opened, { withFileTypes: true })) {
        const relative = directory ? `${directory}/${item.name}` : item.name;
        if (++count > MAX_ENTRIES) throw new BuilderOutputError("Builder export contains too many entries");
        const child = join(opened, item.name);
        entry(relative, () => {
          if (relative === "node_modules" && dependencies && item.isSymbolicLink() && readlinkSync(child) === dependencies) {
            dependencyLink = true;
          } else if (item.isDirectory()) {
            walk(child, relative);
          } else if (item.isFile()) {
            readFile(child, relative);
          } else throw new BuilderOutputError(`Expected a regular file of at most 16 MiB: ${relative}`);
        });
      }
    } finally {
      closeSync(fd);
    }
  }
  entry("", () => walk(root, ""));
  if (dependencies && !dependencyLink) throw new BuilderOutputError("Builder removed or replaced the dependency link");
  return files;
}

export function importBuilderFiles(root: string, dependencies: string, base: Map<string, FileHash>, candidate: string) {
  const changes = new Map<string, Buffer | undefined>();
  let bytesChanged = 0;
  function change(path: string, bytes?: Buffer) {
    if (!allowedPath(path)) throw new BuilderOutputError(`Path outside the allowlist: ${path}`);
    bytesChanged += (bytes?.length ?? 0) + (base.get(path)?.size ?? 0);
    if (bytesChanged > MAX_BYTES) throw new BuilderOutputError("Builder changes exceed 16 MiB");
    changes.set(path, bytes);
  }
  const files = builderFiles(root, dependencies, (path, bytes, file) => {
    const before = base.get(path);
    if (file.hash === before?.hash && file.executable === before.executable) return;
    change(path, bytes);
    if (file.executable) throw new BuilderOutputError(`Unexpected executable file: ${path}`);
  });
  for (const path of base.keys()) if (!files.has(path)) change(path);
  // Delete first so a tracked file can be replaced by a directory of allowed files.
  for (const [path, bytes] of changes) if (bytes === undefined) rmSync(join(candidate, path));
  for (const [path, bytes] of changes) {
    if (bytes === undefined) continue;
    const target = join(candidate, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
  return [...changes.keys()];
}
