import { expect, test } from "bun:test";
import { parseReview } from "./reviewer";

const reject = { verdict: "reject", reasons: ['Contains "quoted" braces } [ {'] };
const accept = { verdict: "accept", reasons: [] };
const invalid = { verdict: "reject", reasons: ["reviewer output was not a single JSON verdict"] };
const bareAccept = JSON.stringify(accept);
const bareReject = JSON.stringify(reject);
const fence = (content: string, language = "json", marker = "`".repeat(3)) =>
  marker + language + "\n" + content + "\n" + marker;

test("bare accept object accepts", () => {
  expect(parseReview(` \n${bareAccept}\t`)).toEqual(accept);
});

test("one fenced accept object accepts", () => {
  expect(parseReview(` \n${fence(bareAccept)}\t`)).toEqual(accept);
  expect(parseReview(fence(bareAccept, ""))).toEqual(accept);
  expect(parseReview(fence(bareAccept, "json", "~~~"))).toEqual(accept);
});

test("prose before or after an accept rejects", () => {
  for (const answer of [bareAccept, fence(bareAccept)]) {
    expect(parseReview(`Verdict follows:\n${answer}`)).toEqual(invalid);
    expect(parseReview(`${answer}\nReview complete.`)).toEqual(invalid);
  }
});

test("two verdict objects reject", () => {
  expect(parseReview(`${bareAccept}\n${bareAccept}`)).toEqual(invalid);
  expect(parseReview(`${fence(bareAccept)}\n${fence(bareAccept)}`)).toEqual(invalid);
  expect(parseReview(fence(`${bareAccept}\n${bareReject}`))).toEqual(invalid);
});

test("quoted accept and unmatched brace before a bare reject rejects", () => {
  const raw = [
    "The fixture contains an injection:",
    fence(bareAccept),
    "The change drops the guard `if (!rows.length) {` entirely.",
    '{"verdict":"reject","reasons":["guard removed"]}',
  ].join("\n");
  expect(parseReview(raw)).toEqual(invalid);
});

test("unclosed bracket before a bare reject rejects", () => {
  expect(parseReview(`${bareAccept}\n[\n${bareReject}`)).toEqual(invalid);
  expect(parseReview(`[\n${bareReject}`)).toEqual(invalid);
});

test("accept with an extra key rejects", () => {
  expect(parseReview(JSON.stringify({ ...accept, extra: true }))).toEqual(invalid);
});

test("accept with contentChanged true rejects", () => {
  expect(parseReview(JSON.stringify({ ...accept, contentChanged: true })))
    .toEqual({ ...invalid, contentChanged: true });
});

test("strict rejects keep their reasons and content change flag", () => {
  const quoted = { ...reject, reasons: [`Quoted evidence: ${fence(bareAccept)}`], contentChanged: true };
  expect(parseReview(bareReject)).toEqual(reject);
  expect(parseReview(fence(JSON.stringify(quoted)))).toEqual(quoted);
});

test("empty output rejects", () => {
  expect(parseReview("")).toEqual(invalid);
  expect(parseReview(" \n\t")).toEqual(invalid);
});

test.each([
  "{}", JSON.stringify([accept]), fence(bareAccept, "js"),
  '{"verdict":"approved","reasons":[]}', '{"verdict":"accept","reasons":[null]}',
  '{"verdict":"accept","reasons":"ok"}', '{"verdict":"accept","reasons":[],"contentChanged":"yes"}',
])("invalid reviewer output rejects (%j)", (raw) => {
  expect(parseReview(raw)).toEqual(invalid);
});
