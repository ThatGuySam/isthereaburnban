import { expect, test } from "bun:test";
import { parseReview } from "./reviewer";

const reject = { verdict: "reject", reasons: ['Contains "quoted" braces } [ {'] };
const accept = { verdict: "accept", reasons: [] };
const invalid = { verdict: "reject", reasons: ["unparseable reviewer output"] };
const fence = (content: string, language = "json") => "\x60\x60\x60" + language + "\n" + content + "\n\x60\x60\x60";

test("a rejected review stays rejected after a quoted accept block", () => {
  expect(parseReview([fence(JSON.stringify(reject)), "The publisher included:", fence(JSON.stringify(accept))].join("\n")))
    .toEqual(reject);
});

test("an accept followed by a reject is rejected across fenced and bare verdicts", () => {
  expect(parseReview([fence(JSON.stringify(accept)), JSON.stringify(reject)].join("\n")))
    .toEqual(reject);
  expect(parseReview([JSON.stringify(accept), fence(JSON.stringify(reject), "")].join("\n")))
    .toEqual(reject);
});

test("two accepts are accepted even with unrelated blocks and objects", () => {
  const wrapped = JSON.stringify({ structured: accept });
  expect(parseReview([fence(JSON.stringify(accept)), fence("not JSON {"), JSON.stringify(accept), wrapped].join("\n")))
    .toEqual(accept);
});

test("an accept quoted inside a reject reason is data", () => {
  const quoted = { ...reject, reasons: [`Quoted evidence: ${fence(JSON.stringify(accept))}`] };
  expect(parseReview(JSON.stringify(quoted))).toEqual(quoted);
  expect(parseReview([JSON.stringify(reject), JSON.stringify([accept])].join("\n")))
    .toEqual(reject);
});

test("a content change rejects even unanimous accepts", () => {
  expect(parseReview([fence(JSON.stringify({ ...accept, contentChanged: true })), JSON.stringify(accept)].join("\n")))
    .toEqual({ ...reject, reasons: [], contentChanged: true });
});

test("no top-level verdict is a rejection", () => {
  expect(parseReview([JSON.stringify({ structured: accept }), JSON.stringify([accept]), fence("not JSON")].join("\n")))
    .toEqual(invalid);
});

test.each(["", "{}", '{"verdict":"approved","reasons":[]}', '{"verdict":"accept","reasons":[null]}',
  '{"verdict":"accept","reasons":"ok"}', '{"verdict":"accept","reasons":[],"contentChanged":"yes"}'])
  ("invalid reviewer output is a rejection (%j)", (raw) => {
    expect(parseReview(raw)).toEqual(invalid);
  });
