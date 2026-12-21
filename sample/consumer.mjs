import assert from "node:assert/strict";
import { elapsedMinutes } from "@rehearsal/shift-clock";
import { formatDuration } from "@rehearsal/shift-clock/format";

assert.equal(formatDuration(elapsedMinutes("2026-12-21T23:45Z", "2026-12-22T06:05Z")), "6h 20m");
assert.equal(formatDuration(61), "1h 01m");
console.log("Consumer passed: 6h 20m");
