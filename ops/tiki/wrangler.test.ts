import { expect, test } from "bun:test";
import { versionFromDeploy, wrangler } from "./wrangler";

const before = "11111111-1111-4111-8111-111111111111";
const after = "22222222-2222-4222-8222-222222222222";
const deploymentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const externalId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const entry = (id: string, version_id: string, date = 1) =>
  ({ id, created_on: `2026-12-0${date}T00:00:00Z`, versions: [{ percentage: 100, version_id }] });

test("Wrangler sorts deployment history and rolls back with --yes", () => {
  const calls: { argv: string[]; cwd: string }[] = [];
  const commands = wrangler((argv, cwd) => {
    calls.push({ argv, cwd });
    const deployed = entry(deploymentId, after, 2);
    return JSON.stringify(calls.length === 1
      ? [deployed, entry(externalId, before)]
      : [entry(externalId, before, 3), entry(externalId, before), deployed]);
  });
  const cwd = "/fresh-checkout";
  const list = ["bunx", "wrangler", "deployments", "list", "--json"];
  expect(commands.rollback(cwd, { id: deploymentId, version: after }, before, "repair regression")).toBe(true);
  expect(calls).toEqual([
    { argv: list, cwd },
    { argv: ["bunx", "wrangler", "rollback", before, "--message", "repair regression", "--yes"], cwd },
    { argv: list, cwd },
  ]);
});

test("Wrangler fails closed on ambiguous deployment timestamps", () => {
  const commands = wrangler(() => JSON.stringify([entry(deploymentId, after), entry(externalId, before)]));
  expect(() => commands.deployments("/fresh-checkout")).toThrow("ambiguous created_on");
});

test("Wrangler skips an external deployment of the same Worker version", () => {
  const calls: string[][] = [];
  const commands = wrangler((argv) => {
    calls.push(argv);
    return JSON.stringify([entry(externalId, after)]);
  });
  expect(commands.rollback("/fresh-checkout", { id: deploymentId, version: after }, before, "repair regression")).toBe(false);
  expect(calls).toEqual([["bunx", "wrangler", "deployments", "list", "--json"]]);
});

test("Wrangler requires confirmation of the rollback version in deployment history", () => {
  const commands = wrangler(() => JSON.stringify([entry(deploymentId, after)]));
  expect(() => commands.rollback("/fresh-checkout", { id: deploymentId, version: after }, before, "repair regression"))
    .toThrow("Wrangler did not confirm the rollback version is live");
});

test("only the deploy event supplies the Worker version receipt", () => {
  const session = { type: "wrangler-session", version_id: before };
  const deploy = { type: "deploy", version: 1, version_id: after };
  expect(versionFromDeploy([session, deploy].map((event) => JSON.stringify(event)).join("\n"))).toBe(after);
  expect(() => versionFromDeploy(JSON.stringify(session))).toThrow("version receipt is missing");
});
