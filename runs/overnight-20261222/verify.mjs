// Tirion drafted the log checks. This version separates elapsed monitoring time from job time.
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), "utf8");
const jsonl = (file) => read(file).trim().split("\n").map((row) => JSON.parse(row));
const lines = jsonl("shift.jsonl");
const events = jsonl("events.jsonl");
const evidence = JSON.parse(read("evidence.json"));
assert.deepEqual(lines, evidence.log);
assert.equal(lines.length, 29);
assert.equal(new Set(lines.map((line) => line.fingerprint)).size, 29);

const start = Date.parse(lines[0].started);
let active = 0;
for (const [slot, line] of lines.entries()) {
  const from = Date.parse(line.started);
  const to = Date.parse(line.ended);
  assert.equal(line.slot, slot);
  assert.ok(Math.abs(from - start - slot * 900_000) < 5_000, "Off-schedule check");
  assert.ok(to >= from);
  assert.ok(["healthy", "verified", "blocked"].includes(line.outcome));
  assert.equal(line.reused, false);
  const history = events.filter(e => e.slot === slot);
  assert.equal(history.filter(e => e.event === "completed").length, 1);
  assert.equal(history.filter(e => e.event === "model.attempt").length, line.requests);
  assert.ok(history.every(e => from <= Date.parse(e.at) && Date.parse(e.at) <= to));
  active += to - from;
}
const span = Date.parse(lines.at(-1).ended) - start;
assert.ok(span >= 6 * 3_600_000);
assert.equal(evidence.summary.requests, lines.reduce((sum, line) => sum + line.requests, 0));
console.log(lines.length + " distinct checks | " + events.length + " workflow events");
console.log("Elapsed monitoring time   " + (span / 1000) + " seconds");
console.log("Time inside jobs          " + (active / 1000) + " seconds");
console.log("Verified cadence, outcomes, events and model attempt counts.");
