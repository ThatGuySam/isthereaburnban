// @ts-nocheck -- Bun test globals
import { test, expect } from "bun:test";
import { miLocalRules } from "./local-rules";

test("Battle Creek ignores editor UUID and list spacing but requires the reviewed prohibition", async () => {
  const { parse, fixture } = miLocalRules.find(({ source }) => source.id === "mi-battle-creek-burning");
  const page = await Bun.file(new URL("./fixtures/local/" + fixture, import.meta.url)).text();
  const changed = page.replace(/divEditor[\da-f-]+/, "divEditorNew").replace("allowed.&nbsp;", "allowed.");
  const now = new Date("2026-12-11T17:00Z");
  expect(await parse(new Response(changed), now)).toMatchObject([{ status: "restricted", scope: "part" }]);
  await expect(parse(new Response(changed.replace("<strong>not</strong>", "")), now)).rejects.toThrow("rule changed");
});
