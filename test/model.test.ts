import { test } from "node:test";
import assert from "node:assert/strict";
import { failureHint, replyObject } from "../src/model.ts";

test("accepts JSON replies but fails closed on unstructured output", () => {
  assert.deepEqual(replyObject('{"addFile":null}'), { addFile: null });
  assert.deepEqual(replyObject('```json\n{"addFile":"dist/format.js"}\n```'), { addFile:"dist/format.js" });
  for (const text of ["[]", "null", "failed", '{"ok":true} extras']) assert.throws(() => replyObject(text));
});

test("diagnose access and quota failures without echoing provider output", () => {
  const hint = failureHint({stderr:"401 invalid API key: test-secret"});
  assert.match(hint, /auth login/);
  assert.doesNotMatch(hint, /test-secret/);
  assert.match(failureHint({stderr:"429 RESOURCE_EXHAUSTED"}), /quota/);
  assert.match(failureHint(new SyntaxError("unexpected input")), /invalid JSON/);
});

test("fenced JSON tolerates long whitespace without scanning backwards", () => {
  const fence = "```";
  const body = '{"ready":true}' + " ".repeat(100_000);
  assert.deepEqual(replyObject(fence + "JSON\r\n" + body + fence), {ready:true});
  assert.throws(() => replyObject(fence + body + "invalid"), SyntaxError);
});
