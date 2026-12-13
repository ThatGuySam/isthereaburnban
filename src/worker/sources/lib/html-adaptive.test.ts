// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { blockAfterHeading, extractHtml, parseHtml, statusTableRows } from "./html";

const CHANGED = "Missing or changed HTML status table";
const schema = { id: "gvConditions", heading: "County Burn Status", columns: ["County", "Condition"] };
const real = readFileSync(new URL("../sd/fixtures/pile-burning-2026-11-24.html", import.meta.url)).toString();
const realTable = real.match(/<table\b[^>]*\bid="gvConditions"[\s\S]*?<\/table>/)?.[0];
const swap = (html, from, to) => {
  if (!html.includes(from)) throw new Error(`Fixture no longer contains ${from}`);
  return html.replace(from, () => to);
};
const withId = (id) => swap(real, 'id="gvConditions"', `id="${id}"`);
const read = (html) => statusTableRows(parseHtml(html), schema);

test("the real WebForms status table reads the same under a master-page naming container", async () => {
  expect(realTable).toBeTruthy();
  const rows = read(real);
  expect(rows.length).toBeGreaterThan(1);
  expect(rows.every((row) => row.length === 2 && row.every(Boolean))).toBe(true);
  expect(rows[0][0]).toBe("Custer");

  // Same grid after a move under a master page, with the inline header wrappers replaced.
  const moved = swap(
    swap(withId("ctl00_MainContent_gvConditions"), '<font color="White"><b>County</b></font>', "<span><strong>County</strong></span>"),
    "<u>County Burn Status</u>", "<span>County Burn Status</span>",
  );
  for (const parts of [parseHtml(moved), await extractHtml(moved)]) {
    expect(statusTableRows(parts, schema)).toEqual(rows);
  }
  expect(read(withId("MainContent_gvConditions"))).toEqual(rows);
});

test("only an exact container-qualified ID is accepted in place of the reviewed table ID", () => {
  for (const id of [
    "Archive_gvConditions", "ctl01_Sidebar_gvConditions", "gvArchive", "gvConditionsArchive", "oldgvConditions", "gvConditions_Archive", "gvConditions2",
    "ctl00-gvConditions", "ctl00$gvConditions", "_gvConditions", "ctl00__gvConditions", "1_gvConditions",
    "ctl00_gvconditions", "ctl00 gvConditions",
  ]) {
    expect(() => read(withId(id))).toThrow(CHANGED);
  }
  expect(() => read(swap(real, ' id="gvConditions"', ""))).toThrow(CHANGED);
  expect(() => read(swap(real, realTable, ""))).toThrow(CHANGED);

  // IDs that are not plain control names never gain a qualified form.
  const hyphenated = '<h2>Orders</h2><table id="page_table-orders-3"><tr><th>Area</th></tr><tr><td>North</td></tr></table>';
  const orders = { id: "table-orders-3", heading: "Orders", columns: ["Area"] };
  expect(() => statusTableRows(parseHtml(hyphenated), orders)).toThrow(CHANGED);
  expect(statusTableRows(parseHtml(hyphenated.replace("page_table", "table")), orders)).toEqual([["North"]]);
});

test("a container-qualified table still needs the reviewed heading, columns and complete rows", () => {
  const moved = withId("ctl00_MainContent_gvConditions");
  expect(read(moved).length).toBeGreaterThan(1);
  for (const changed of [
    swap(moved, "County Burn Status", "Archived County Burn Status"),
    swap(moved, "<b>Condition</b>", "<b>History</b>"),
    swap(moved, '<td><font color="#333333">Custer</font></td>', ""),
    swap(moved, '<font color="#333333">Custer</font>', ""),
    swap(moved, realTable.replace('id="gvConditions"', 'id="ctl00_MainContent_gvConditions"'),
      realTable.slice(0, realTable.indexOf("</tr>") + 5).replace('id="gvConditions"', 'id="ctl00_MainContent_gvConditions"') + "</table>"),
  ]) {
    expect(() => read(changed)).toThrow(CHANGED);
  }
});

test("duplicate, conflicting and leftover copies of the status table are rejected", () => {
  const qualified = realTable.replace('id="gvConditions"', 'id="ctl00_MainContent_gvConditions"');
  const other = realTable.replace('id="gvConditions"', 'id="ctl01_Sidebar_gvConditions"');
  const conflicting = qualified.replace("2 inches of snow required", "4 inches of snow required");
  const leftover = '<table id="gvConditions"><tr><th>County</th><th>Condition</th></tr></table>';
  expect(conflicting).not.toBe(qualified);
  for (const extra of [realTable, qualified, conflicting, leftover]) {
    expect(() => read(swap(real, realTable, realTable + extra))).toThrow(CHANGED);
    expect(() => read(swap(real, realTable, extra + realTable))).toThrow(CHANGED);
  }
  // Two qualified copies, and a current qualified table beside an emptied original.
  expect(() => read(swap(real, realTable, qualified + other))).toThrow(CHANGED);
  expect(() => read(swap(real, realTable, leftover + qualified))).toThrow(CHANGED);
  // A leftover original alone is stale evidence, not a fallback to nothing.
  expect(() => read(swap(real, realTable, leftover))).toThrow(CHANGED);
});

test("unique literal headings accept typography changes but reject a matching archive or a second panel", () => {
  for (const [file, heading] of [["../nd/fixtures/county-pass/morton-fire.html","Current Morton County Burn Status"],
      ["../or/fixtures/county/multnomah-2026-11-25.html","Can I Burn Today?"]]) {
    const html = readFileSync(new URL(file, import.meta.url), "utf8");
    const read = input => blockAfterHeading(parseHtml(input).blocks, heading, {requireUnique:true});
    const original = read(html);
    expect(original.length).toBeGreaterThan(0);
    const changed = heading.toUpperCase() + ":";
    expect(read(html.replaceAll(heading, changed))).toEqual(original);
    expect(read(html.replaceAll(heading, "Archived " + heading))).toEqual([]);
    expect(read(html + "<h2>" + changed + "</h2>")).toEqual([]);
  }
});
