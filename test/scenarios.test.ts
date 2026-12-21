import { test } from "node:test";
import assert from "node:assert/strict";
import { scenarios, scenarioCandidate, rehearse, repairPlan, proposeFix } from "../src/artifact.ts";

test("each isolated scenario exercises an installed npm package", () => {
  for (const name of scenarios.slice(1)) {
    const c = scenarioCandidate(name);
    const plan = repairPlan(c);
    assert.equal(rehearse(c).ok, name === "healthy", name);
    if (["behavior","ambiguous","healthy"].includes(name)) {
      assert.equal(plan,null);
      assert.throws(() => proposeFix(c,"dist/format.js"));
    } else {
      assert.ok(plan);
      const fixed = proposeFix(c,plan.addFile);
      assert.equal(repairPlan(fixed),null);
      assert.ok(rehearse(fixed).ok,name);
    }
  }
  assert.throws(()=>scenarioCandidate("unknown"));
});
