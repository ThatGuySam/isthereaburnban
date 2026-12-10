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
    const sorted = value.map((entry: unknown) => {
      if (typeof entry !== "object" || entry === null || !("created_on" in entry) ||
          typeof entry.created_on !== "string" || !Number.isFinite(Date.parse(entry.created_on))) {
        throw new Error("Wrangler deployment history is missing a valid created_on timestamp");
      }
      return { at: Date.parse(entry.created_on), entry };
    }).sort((left, right) => left.at - right.at);
    if (sorted.some(({ at }, index) => at === sorted[index - 1]?.at)) {
      throw new Error("Wrangler deployment history has ambiguous created_on timestamps");
    }
    return sorted.map(({ entry }) => {
      if (!("id" in entry) || !isId(entry.id) || !("versions" in entry) ||
          !Array.isArray(entry.versions) || entry.versions.length !== 1) return;
      const [version]: unknown[] = entry.versions;
      if (typeof version === "object" && version !== null && "percentage" in version && version.percentage === 100 &&
          "version_id" in version && isId(version.version_id)) return { id: entry.id, version: version.version_id };
    });
  }

  function rollback(cwd: string, current: WorkerDeployment, previousVersion: string, message: string) {
    const active = deployments(cwd).at(-1);
    if (active?.id !== current.id || active.version !== current.version) return false;
    if (!isId(previousVersion)) throw new Error("Invalid Worker rollback version");
    run(["bunx", "wrangler", "rollback", previousVersion, "--message", message, "--yes"], cwd, { timeout: 60_000 });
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
