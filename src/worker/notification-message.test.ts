// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { pipelineNotice } from "./notification-message";

test("combined pipeline notifications keep the push body short even when email has many details", () => {
  const opened = Array.from({ length: 14 }, (_, i) => `source-${i} failed two scheduled checks: parse: ${"x".repeat(300)}`);
  const notice = pipelineNotice({ opened, resolved: ["One incident cleared"],
    digest: { count: 20, sources: Array.from({ length: 15 }, (_, i) => `local-${i} (parse)`) },
  });
  expect(notice).toMatchObject({ kind: "ops", fips: "", title: "Burn ban pipeline alert", url: "/api/v1/coverage",
    body: "14 new source pipeline issues. 1 resolved. 20 non-full sources failing for more than 7 days.",
    pipeline: { opened },
  });
});
