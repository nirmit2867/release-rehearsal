import { test } from "node:test";
import assert from "node:assert/strict";
import { gateFor } from "../src/gate.ts";

test("only the latest SonarCloud check for the exact commit can clear the gate", () => {
  const good = { id: 1, head_sha: "abc", app: {slug:"sonarcloud"}, name:"SonarQube Cloud",
    status:"completed", conclusion:"success" };
  assert.equal(gateFor([good], "abc").status, "passed");
  assert.equal(gateFor([good], "def").status, "pending");
  assert.equal(gateFor([{...good, app:{slug:"other"}}], "abc").status, "pending");
  assert.equal(gateFor([good, {...good, id:2, status:"queued"}], "abc").status, "pending");
  assert.equal(gateFor([good, {...good, id:2, conclusion:"failure"}], "abc").status, "blocked");
});
