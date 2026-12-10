type Review = { verdict: "accept" | "reject"; reasons: string[]; contentChanged?: boolean };

function lastTopLevelObject(output: string) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start: number | undefined;
  let last: string | undefined;
  for (let index = 0; index < output.length; index++) {
    const char = output[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
    } else if (depth && char === '"') {
      inString = true;
    } else if (char === "{" || char === "[") {
      if (depth === 0 && char === "{") start = index;
      depth++;
    } else if (depth && (char === "}" || char === "]")) {
      if (--depth === 0 && start !== undefined) {
        last = output.slice(start, index + 1);
        start = undefined;
      }
    }
  }
  return start === undefined ? last : undefined;
}

export function parseReview(output: string): Review {
  const fenced = [...output.matchAll(/^[ \t]*```json[ \t]*\r?\n([\s\S]*?)^[ \t]*```[ \t]*\r?$/gim)].at(-1);
  const candidate = fenced ? fenced[1] : lastTopLevelObject(output);
  if (candidate !== undefined) {
    try {
      const value: unknown = JSON.parse(candidate);
      if (value && typeof value === "object" && "verdict" in value && "reasons" in value &&
          (value.verdict === "accept" || value.verdict === "reject") &&
          Array.isArray(value.reasons) && value.reasons.every((reason: unknown) => typeof reason === "string") &&
          (!("contentChanged" in value) || typeof value.contentChanged === "boolean")) {
        return { verdict: value.verdict, reasons: value.reasons,
          ...("contentChanged" in value ? { contentChanged: value.contentChanged } : {}) };
      }
    } catch {
      // A malformed verdict is a completed rejection.
    }
  }
  return { verdict: "reject", reasons: ["unparseable reviewer output"] };
}
