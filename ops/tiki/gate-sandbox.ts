import { mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";

export function gateSandbox(folder: string, checkout: string, worktrees: string[], dependencies: string, script?: string) {
  const scratch = mkdtempSync(join(folder, "gate-"));
  const home = join(scratch, "home");
  const temp = join(scratch, "tmp");
  mkdirSync(home, { mode: 0o700 });
  mkdirSync(temp, { mode: 0o700 });
  const bunBin = dirname(process.execPath);

  return {
    scratch,
    argv: [
      "/usr/bin/env", "-i", `HOME=${home}`, `PATH=${bunBin}:/usr/bin:/bin`, `TMPDIR=${temp}`,
      "/usr/bin/bwrap", "--die-with-parent", "--unshare-pid", "--ro-bind", "/", "/",
      "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/home", "--tmpfs", "/run/user", "--tmpfs", "/tmp",
      "--ro-bind", bunBin, bunBin, "--ro-bind", dependencies, dependencies,
      ...(script ? ["--ro-bind", script, script] : []),
      "--bind", scratch, scratch,
      ...worktrees.flatMap((worktree) => [
        "--bind", worktree, worktree,
        "--ro-bind", join(worktree, ".git"), join(worktree, ".git"),
      ]),
      "--chdir", checkout, "--",
    ],
  };
}
