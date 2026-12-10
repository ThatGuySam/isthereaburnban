import { mkdirSync, mkdtempSync } from "node:fs";
import { dirname, join } from "node:path";

export const gateFailureFile = (scratch: string) => join(scratch, "trusted", "failure");
export const gateInfrastructureFile = (scratch: string) => join(scratch, "trusted", "infrastructure");
export const gateInfrastructureResult = "shared-test-failure\n";

export function gateScratch(folder: string) {
  const scratch = mkdtempSync(join(folder, "gate-"));
  mkdirSync(join(scratch, "home"), { mode: 0o700 });
  mkdirSync(join(scratch, "tmp"), { mode: 0o700 });
  mkdirSync(dirname(gateFailureFile(scratch)), { mode: 0o700 });
  return scratch;
}

export function gateSandbox(scratch: string, checkout: string, dependencies: string, options?: { linked?: boolean; readOnly?: boolean }) {
  const home = join(scratch, "home");
  const temp = join(scratch, "tmp");
  const bunBin = dirname(process.execPath);

  return [
      "/usr/bin/env", "-i", `HOME=${home}`, `PATH=${bunBin}:/usr/bin:/bin`, `TMPDIR=${temp}`,
      "/usr/bin/bwrap", "--die-with-parent", "--unshare-pid", "--ro-bind", "/", "/",
      "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/home", "--tmpfs", "/run/user", "--tmpfs", "/tmp",
      "--ro-bind", bunBin, bunBin, "--ro-bind", dependencies, dependencies,
      "--bind", home, home, "--bind", temp, temp,
    "--perms", "0555", "--tmpfs", dirname(gateFailureFile(scratch)),
      options?.readOnly ? "--ro-bind" : "--bind", checkout, checkout,
      ...(options?.linked ? ["--ro-bind", join(checkout, ".git"), join(checkout, ".git")] : []),
      "--chdir", checkout, "--",
  ];
}
