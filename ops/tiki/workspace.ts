import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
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
  if (!lstatSync(root).isDirectory()) throw new BuilderOutputError("Builder export is no longer a directory");
  const files = new Map<string, FileHash>();
  let count = 0;
  function walk(directory: string) {
    for (const name of readdirSync(join(root, directory))) {
      const relative = directory ? `${directory}/${name}` : name;
      if (++count > MAX_ENTRIES) throw new BuilderOutputError("Builder export contains too many entries");
      const path = join(root, relative);
      const stat = lstatSync(path);
      if (relative === "node_modules" && dependencies && stat.isSymbolicLink() && readlinkSync(path) === dependencies) continue;
      if (stat.isDirectory()) {
        walk(relative);
        continue;
      }
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > MAX_BYTES) {
        throw new BuilderOutputError(`Expected a regular file of at most 16 MiB: ${relative}`);
      }
      const bytes = readFileSync(path);
      const file = { hash: createHash("sha256").update(bytes).digest("hex"), executable: Boolean(stat.mode & 0o111), size: bytes.length };
      files.set(relative, file);
      visit?.(relative, bytes, file);
    }
  }
  walk("");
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
  if (!lstatSync(join(root, "node_modules"), { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new BuilderOutputError("Builder removed or replaced the dependency link");
  }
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
