import { test } from "node:test";
import assert from "node:assert/strict";
import { replyObject } from "../src/model.ts";

test("accepts JSON replies but fails closed on unstructured output", () => {
  assert.deepEqual(replyObject('{"addFile":null}'), { addFile: null });
  assert.deepEqual(replyObject('```json\n{"addFile":"dist/format.js"}\n```'), { addFile:"dist/format.js" });
  for (const text of ["[]", "null", "failed", '{"ok":true} extras']) assert.throws(() => replyObject(text));
});
