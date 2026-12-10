import { expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { builderFiles, importBuilderFiles } from "./workspace";

test("unchanged tracked instructions pass import and edited instructions are rejected", () => {
  const root = mkdtempSync(join(tmpdir(), "itabb-import-"));
  try {
    const base = join(root, "base");
    const builder = join(root, "builder");
    const candidate = join(root, "candidate");
    mkdirSync(join(base, ".claude"), { recursive: true });
    mkdirSync(join(base, "docs"));
    writeFileSync(join(base, "AGENTS.md"), "Repository instructions\n");
    writeFileSync(join(base, ".claude", "guide.md"), "Repository guide\n");
    writeFileSync(join(base, "docs", "fetchers-log.md"), "Repairs\n");
    cpSync(base, builder, { recursive: true });
    cpSync(base, candidate, { recursive: true });
    symlinkSync(root, join(builder, "node_modules"));
    writeFileSync(join(builder, "docs", "fetchers-log.md"), "New repair\n");

    const baseline = builderFiles(base);
    expect(importBuilderFiles(builder, root, baseline, candidate)).toEqual(["docs/fetchers-log.md"]);
    expect(readFileSync(join(candidate, "docs", "fetchers-log.md"), "utf8")).toBe("New repair\n");
    writeFileSync(join(builder, ".claude", "guide.md"), "Changed instructions\n");
    expect(() => importBuilderFiles(builder, root, baseline, candidate)).toThrow("Agent instructions");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
