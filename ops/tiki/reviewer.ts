type Review = { verdict: "accept" | "reject"; reasons: string[]; contentChanged?: boolean };

function* topLevelObjects(output: string) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start: number | undefined;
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
        yield output.slice(start, index + 1);
        start = undefined;
      }
    }
  }
}

function parseVerdict(candidate: string): Review | undefined {
  try {
    const value: unknown = JSON.parse(candidate);
    if (value && typeof value === "object" && "verdict" in value && "reasons" in value &&
        (value.verdict === "accept" || value.verdict === "reject") &&
        Array.isArray(value.reasons) && value.reasons.every((reason: unknown) => typeof reason === "string") &&
        (!("contentChanged" in value) || typeof value.contentChanged === "boolean")) {
      return { verdict: value.verdict, reasons: value.reasons,
        ...("contentChanged" in value && typeof value.contentChanged === "boolean" ? { contentChanged: value.contentChanged } : {}) };
    }
  } catch {
    // This text does not contain a parseable verdict object.
  }
}

export function parseReview(output: string): Review {
  const reviews: Review[] = [];
  const collect = (section: string) => {
    for (const object of topLevelObjects(section)) {
      const review = parseVerdict(object);
      if (review) reviews.push(review);
    }
  };
  let cursor = 0;
  // Scan each fence separately so punctuation in a code example cannot hide a later verdict.
  for (const fence of output.matchAll(/^[ \t]*((`|~)\2{2,})[^\r\n]*\r?\n([\s\S]*?)^[ \t]*\1\2*[ \t]*\r?$/gm)) {
    collect(output.slice(cursor, fence.index));
    collect(fence[3]);
    cursor = fence.index + fence[0].length;
  }
  collect(output.slice(cursor));
  if (!reviews.length) return { verdict: "reject", reasons: ["unparseable reviewer output"] };
  const rejected = reviews.filter(({ verdict, contentChanged }) => verdict === "reject" || contentChanged === true);
  const contentChanged = reviews.some((review) => review.contentChanged === true) ? true
    : reviews.find((review) => review.contentChanged === false)?.contentChanged;
  return {
    verdict: rejected.length ? "reject" : "accept",
    reasons: [...new Set((rejected.length ? rejected : reviews).flatMap((review) => review.reasons))],
    ...(contentChanged === undefined ? {} : { contentChanged }),
  };
}
