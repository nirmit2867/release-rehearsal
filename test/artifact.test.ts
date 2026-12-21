import assert from "node:assert/strict";
import { test } from "node:test";
import { proposeFix, readCandidate, rehearse } from "../src/artifact.ts";

test("a clean install catches the missing subpath and validates the minimal fix", () => {
  const candidate = readCandidate();
  candidate.manifest.files = ["dist/index.js"];
  const before = rehearse(candidate);
  assert.equal(before.ok, false);
  assert.match(before.detail, /ERR_MODULE_NOT_FOUND/);
  assert.ok(!before.files.includes("dist/format.js"));
  const fixed = proposeFix(candidate, "dist/format.js");
  const after = rehearse(fixed);
  assert.equal(after.ok, true);
  assert.notEqual(before.integrity, after.integrity);
  assert.ok(after.files.includes("dist/format.js"));
  assert.throws(() => proposeFix(candidate, "**/*"), /exceeds/);
  assert.throws(() => proposeFix(fixed, "dist/format.js"), /exceeds/);
  fixed.sources.format = "export const formatDuration = () => 'wrong'";
  assert.equal(rehearse(fixed).ok, false);
});
