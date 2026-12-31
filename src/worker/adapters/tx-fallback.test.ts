// @ts-nocheck -- Bun supplies the test module at runtime.
import { expect, spyOn, test } from "bun:test";
import { statusFor } from "../lookup";
import { mergeSources } from "../sources/merge";
import { SOURCES } from "../sources/registry";
import { sourceInputs } from "../sources/state";
import { parseTxt } from "./tx";

const bulletin = await Bun.file(import.meta.dir + "/fixtures/tx.txt").arrayBuffer();
const now = new Date("2026-11-23T19:07:00Z");
const checked = now.toISOString();
const source = SOURCES.find(({ id }) => id === "tx");

test("Texas text identifies 82 bans and gives no decision for the other 172 counties", () => {
  const rows = parseTxt(bulletin, checked);
  expect(rows.filter(row => row.status === "unknown")).toHaveLength(172);
  expect(rows.some(row => row.status === "none")).toBe(false);
  const { snapshot } = mergeSources(null, [{ source, rows, checked }], now);
  expect(statusFor(snapshot, "48009", +now).status).toBe("ban");
  expect(statusFor(snapshot, "48453", +now).status).toBe("unknown");
});

test("Texas rejects empty, incomplete and unreadable text editions even with a fresh timestamp", () => {
  const header = " Texas Burn Bans - 11/23/2026 10:52:12 AM";
  for (const text of ["", "0" + header, "2" + header + "\nARCHER", "1" + header + "\nmissing county"]) {
    expect(() => parseTxt(Buffer.from(text, "utf16le"), checked)).toThrow();
  }
});

test("an older Texas backup cannot replace a newer ban or announce a lift", async () => {
  // Simulate a Travis order reported after the captured 10:52:12 Central bulletin.
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async url =>
    String(url).endsWith("/BURNBAN.txt") ? new Response(bulletin) : new Response("Unavailable", { status: 403 }));
  try {
    for (const lastGood of ["2026-11-23T16:52:12.000Z", "2026-11-23T17:07:00.000Z"]) {
      const previous = {
        generated: lastGood, sources: [{ id: "tx", ok: true, lastSuccessfulAt: lastGood }],
        counties: { "48453": { fips: "48453", county: "Travis County", state: "TX", scope: "county",
          status: "ban", sourceId: "tx", label: "County burn ban", checked: lastGood } },
      };
      const [input] = await sourceInputs([source], previous, now);
      expect(input.error).toContain("does not postdate");
      expect(input.lastGood).toBe(lastGood);
      const { snapshot, transitions } = mergeSources(previous, [input], now);
      expect(statusFor(snapshot, "48453", +now).status).toBe("ban");
      expect(transitions).toEqual([]);
    }
    const newer = await source.fetch({ now, lastSuccessfulAt: "2026-11-23T16:52:11Z" });
    expect(newer.rows.find(row => row.fips === "48453").status).toBe("unknown");
    expect(newer.rows.find(row => row.fips === "48009").status).toBe("ban");
  } finally {
    fetch.mockRestore();
  }
});
