type Review = { verdict: "accept" | "reject"; reasons: string[]; contentChanged?: boolean };

function parseVerdict(candidate: string): Review | undefined {
  let value: unknown;
  try {
    value = JSON.parse(candidate);
  } catch {
    return;
  }
  if (!value || typeof value !== "object" || !("verdict" in value) || !("reasons" in value)) return;
  if (Object.keys(value).some((key) => key !== "verdict" && key !== "reasons" && key !== "contentChanged")) return;

  const { verdict, reasons } = value;
  const contentChanged = "contentChanged" in value ? value.contentChanged : undefined;
  if ((verdict !== "accept" && verdict !== "reject") ||
      !Array.isArray(reasons) || !reasons.every((reason: unknown) => typeof reason === "string") ||
      (contentChanged !== undefined && typeof contentChanged !== "boolean")) return;
  return { verdict, reasons, ...(contentChanged === undefined ? {} : { contentChanged }) };
}

export function parseReview(output: string): Review {
  const answer = output.trim();
  const fence = /^((`|~)\2{2,})(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n[ \t]*\1\2*$/.exec(answer);
  const review = parseVerdict(fence ? fence[3].trim() : answer);
  if (review && (review.verdict === "reject" || review.contentChanged !== true)) return review;
  return {
    verdict: "reject",
    reasons: ["reviewer output was not a single JSON verdict"],
    ...(review?.contentChanged === true ? { contentChanged: true } : {}),
  };
}
