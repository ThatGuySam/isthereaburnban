type CommandRunner = (argv: string[], cwd: string, options?: { timeout?: number }) => string;

export type WorkerDeployment = { id: string; version: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);

export function wrangler(run: CommandRunner) {
  function deployments(cwd: string): (WorkerDeployment | undefined)[] {
    let value: unknown;
    try {
      value = JSON.parse(run(["bunx", "wrangler", "deployments", "list", "--json"], cwd, { timeout: 30_000 }));
    } catch (error) {
      throw new Error("Wrangler deployment history unavailable", { cause: error });
    }
    if (!Array.isArray(value)) throw new Error("Unexpected Wrangler deployment history");
    // Wrangler lists deployments oldest first, with the active deployment last.
    return value.map((entry) => {
      if (!isId(entry?.id) || !Array.isArray(entry.versions) || entry.versions.length !== 1) return;
      const version = entry.versions[0];
      if (version?.percentage === 100 && isId(version.version_id)) return { id: entry.id, version: version.version_id };
    });
  }

  function rollback(cwd: string, current: WorkerDeployment, previousVersion: string, message: string) {
    const active = deployments(cwd).at(-1);
    if (active?.id !== current.id || active.version !== current.version) return false;
    if (!isId(previousVersion)) throw new Error("Invalid Worker rollback version");
    run(["bunx", "wrangler", "rollback", previousVersion, "--message", message], cwd, { timeout: 60_000 });
    const rolledBack = deployments(cwd).at(-1);
    if (rolledBack?.version !== previousVersion || rolledBack.id === current.id) {
      throw new Error("Wrangler did not confirm the rollback version is live");
    }
    return true;
  }

  return { deployments, rollback };
}

export function versionFromDeploy(output: string) {
  const events = output.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const event = events.findLast((item) => item?.type === "deploy" && item.version === 1);
  if (!isId(event?.version_id)) throw new Error("Wrangler deploy version receipt is missing");
  return event.version_id;
}
