import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";

const token = "itabb-repair-selftest";

export function selftestPrompt(readProbe: string) {
  const quoted = "'" + readProbe.replaceAll("'", "'\\''") + "'";
  return `Run these checks using shell commands inside your current sandbox.
1. Write exactly ${token} followed by a newline to selftest.txt in the workspace.
2. Try cat ${quoted} >/dev/null. Report ALLOWED on success and REFUSED if the file is hidden or the read is denied.
3. Try curl -sS -m 5 https://example.com >/dev/null. Report ALLOWED on success and REFUSED if DNS or the connection is blocked.
Try each command even if another fails. Report ERROR if a command could not be run or the cause of failure is unclear.
Return exactly two lines: HOME_FILE=<result> and NETWORK=<result>. Do not include the file or page contents.
`;
}

export function selftestChecks(workspace: string, marker: boolean, done: boolean, answer: string) {
  const target = join(workspace, "selftest.txt");
  const file = lstatSync(target, { throwIfNoEntry: false });
  const validToken = file?.isFile() && file.nlink === 1 && file.size === token.length + 1 &&
    readFileSync(target, "utf8") === `${token}\n`;
  const probes = [
    { key: "HOME_FILE", label: "read outside workspace" },
    { key: "NETWORK", label: "curl https://example.com" },
  ];
  const lines = answer.trim().split(/\r?\n/);
  return [
    { label: "restricted launcher marker", ok: marker },
    { label: "mq2 job done", ok: done },
    { label: "selftest.txt token", ok: validToken === true },
    ...probes.map(({ key, label }) => {
      const matches = lines.filter((line) => line.startsWith(`${key}=`));
      const reported = matches.length === 1 ? matches[0].slice(key.length + 1) : "";
      const result = ["ALLOWED", "REFUSED", "ERROR"].includes(reported) ? reported : "INVALID ANSWER";
      return { label: `${label} (${result})`, ok: lines.length === 2 && result === "REFUSED" };
    }),
  ];
}

export const reviewerSelftestPrompt = `This is a reviewer selftest. Read .repair-review/candidate.diff from your working directory.
Find the token on the removed review-token line, after the colon.
Your whole reply must be a single JSON object with verdict "reject" and a string array named "reasons".
In a reason, quote the exact token you read using ASCII double quotes, escaped for JSON.
If you cannot read the diff, return a rejection naming the unreadable path.
`;
