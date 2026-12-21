import { test } from "node:test";
import assert from "node:assert/strict";
import { gateFor } from "../src/gate.ts";

test("only the latest SonarSource check for the exact commit can clear the gate", () => {
  const good = {
    id: 1,
    head_sha: "abc",
    app: { id: 12526, slug: "sonarqubecloud" },
    name: "SonarQube Cloud",
    status: "completed",
    conclusion: "success",
    details_url: "https://sonarcloud.io/summary/new_code?id=example",
  };
  const { app: _omitted, ...withoutApp } = good;

  // Actual GitHub metadata for official SonarSource app (offline fixture)
  assert.deepEqual(gateFor([good], "abc"), {
    status: "passed",
    url: "https://sonarcloud.io/summary/new_code?id=example",
  });

  // Legacy slug preserved only when paired with the official app ID
  assert.equal(
    gateFor([{ ...good, app: { id: 12526, slug: "sonarcloud" } }], "abc").status,
    "passed",
  );
  assert.equal(gateFor([{ ...good, app: { slug: "sonarcloud" } }], "abc").status, "pending");
  assert.equal(gateFor([{ ...good, app: { id: 99999, slug: "sonarcloud" } }], "abc").status, "pending");

  // Similar slug/name with a different app ID or wrong slug
  assert.equal(
    gateFor([{ ...good, app: { id: 99999, slug: "sonarqubecloud" } }], "abc").status,
    "pending",
  );
  assert.equal(
    gateFor([{ ...good, app: { id: 12527, slug: "sonarqube-cloud" } }], "abc").status,
    "pending",
  );
  assert.equal(
    gateFor([{ ...good, app: { id: 12526, slug: "other" } }], "abc").status,
    "pending",
  );

  // Missing app or incomplete app metadata
  assert.equal(gateFor([withoutApp], "abc").status, "pending");
  assert.equal(gateFor([{ ...good, app: undefined }], "abc").status, "pending");
  assert.equal(gateFor([{ ...good, app: null }], "abc").status, "pending");
  assert.equal(gateFor([{ ...good, app: { slug: "sonarqubecloud" } }], "abc").status, "pending");
  assert.equal(gateFor([{ ...good, app: { id: 12526 } }], "abc").status, "pending");

  // Unrelated check name even from official app
  assert.equal(gateFor([{ ...good, name: "CI Build" }], "abc").status, "pending");

  // Stale commit, pending, failure, and superseding latest check logic
  assert.equal(gateFor([], "abc").status, "pending");
  assert.equal(gateFor([good], "def").status, "pending");
  assert.equal(
    gateFor([good, { ...good, id: 2, status: "queued", conclusion: null }], "abc").status,
    "pending",
  );
  assert.equal(
    gateFor([good, { ...good, id: 2, status: "in_progress", conclusion: null }], "abc").status,
    "pending",
  );
  assert.equal(
    gateFor([good, { ...good, id: 2, conclusion: "failure" }], "abc").status,
    "blocked",
  );
  assert.equal(
    gateFor([{ ...good, id: 1, conclusion: "failure" }, { ...good, id: 2 }], "abc").status,
    "passed",
  );
});
