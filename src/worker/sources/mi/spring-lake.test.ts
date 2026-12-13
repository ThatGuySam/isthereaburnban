// @ts-nocheck -- Bun test globals
import { test, expect } from "bun:test";
import { miLocalRules } from "./local-rules";

test("Spring Lake survives a reissued editor UUID but still requires the full reviewed text", async () => {
  const { parse, fixture } = miLocalRules.find(({ source }) => source.id === "mi-spring-lake-brush-burning");
  const page = await Bun.file(new URL("./fixtures/local/" + fixture, import.meta.url)).text();
  const now = new Date("2026-12-13T17:00Z");
  expect(await parse(new Response(page), now)).toMatchObject([{ status: "restricted", scope: "part" }]);

  // December 13, 2026: the township's page served the same text under a new widget ID, with one space as &nbsp;.
  const reissued = page
    .replace("divEditorf5f2fd18-eb9a-41aa-8dcf-8f1fc79d1749", "divEditor7077d7f6-6129-4bc7-a957-c1250d7b205e")
    .replace("Find information on the<strong> <a", "Find information on the<strong>&nbsp;<a");
  expect(reissued).not.toBe(page);
  expect(reissued).toContain("divEditor7077d7f6");
  expect(await parse(new Response(reissued), now)).toMatchObject([{ status: "restricted", scope: "part" }]);

  // Any wording change in the reviewed region, a missing region or a second copy still fails closed.
  await expect(parse(new Response(reissued.replace("third Saturday", "first Saturday")), now)).rejects.toThrow();
  await expect(parse(new Response(reissued.replace("Leaves may not be burned. ", "")), now)).rejects.toThrow();
  await expect(parse(new Response(reissued.replace("There are several ways", "Here are several ways")), now)).rejects.toThrow();
  await expect(parse(new Response(reissued.replace('class="widget editor pageStyles narrow"', 'class="widget pageStyles narrow"')), now))
    .rejects.toThrow("Expected one reviewed HTML rule region");
});
