import { test } from "node:test";
import assert from "node:assert/strict";
import { elapsedMinutes } from "../sample/src/index.ts";
import { formatDuration } from "../sample/src/format.ts";

test("source imports work across midnight", () => {
  assert.equal(formatDuration(elapsedMinutes("2026-12-21T23:45Z", "2026-12-22T06:05Z")), "6h 20m");
  assert.equal(formatDuration(61), "1h 01m");
  assert.throws(() => formatDuration(-1), RangeError);
  assert.throws(() => elapsedMinutes("invalid", ""), RangeError);
});
