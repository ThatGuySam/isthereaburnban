import { expect, test } from "bun:test";
import { parseReview } from "./reviewer";

const reject = { verdict: "reject", reasons: ['Contains "quoted" braces } [ {'] };
const accept = { verdict: "accept", reasons: [] };
const invalid = { verdict: "reject", reasons: ["unparseable reviewer output"] };
const fence = (content: string, language = "json") => "\x60\x60\x60" + language + "\n" + content + "\n\x60\x60\x60";

test("the last fenced JSON block takes precedence over other objects", () => {
  expect(parseReview([fence(JSON.stringify(accept)), "Correction:", fence(JSON.stringify(reject)), JSON.stringify(accept)].join("\n")))
    .toEqual(reject);
  expect(parseReview([fence(JSON.stringify(accept)), fence("not JSON"), JSON.stringify(accept)].join("\n")))
    .toEqual(invalid);
});

test("an unlabeled fenced JSON block is also eligible as the last verdict", () => {
  expect(parseReview([fence(JSON.stringify(accept)), fence(JSON.stringify(reject), ""), JSON.stringify(accept)].join("\n")))
    .toEqual(reject);
});

test("the last top-level JSON object ignores nested objects and escaped braces", () => {
  const wrapped = JSON.stringify({ structured: accept });
  expect(parseReview([JSON.stringify(accept), wrapped, JSON.stringify(reject), JSON.stringify([accept])].join("\n")))
    .toEqual(reject);
  expect(parseReview([JSON.stringify(accept), wrapped].join("\n"))).toEqual(invalid);
  expect(parseReview(JSON.stringify({ ...reject, contentChanged: true }))).toEqual({ ...reject, contentChanged: true });
});

test.each(["", "{}", '{"verdict":"approved","reasons":[]}', '{"verdict":"accept","reasons":[null]}',
  '{"verdict":"accept","reasons":"ok"}', '{"verdict":"accept","reasons":[],"contentChanged":"yes"}'])
  ("invalid reviewer output is a rejection (%j)", (raw) => {
    expect(parseReview(raw)).toEqual(invalid);
  });
