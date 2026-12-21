import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateChecks, reconcile } from "../src/automation.ts";

describe("evaluateChecks offline decision tests", () => {
  const sha = "a".repeat(40);

  it("returns passed when both official Sonar and GitHub Actions test checks are successful", () => {
    const checks = [
      {
        id: 1,
        head_sha: sha,
        name: "SonarQube Code Analysis",
        status: "completed",
        conclusion: "success",
        app: { id: 12526, slug: "sonarcloud" }
      },
      {
        id: 2,
        head_sha: sha,
        name: "test",
        status: "completed",
        conclusion: "success",
        app: { id: 15368, slug: "github-actions" }
      }
    ];
    assert.equal(evaluateChecks(checks, sha), "passed");
    assert.equal(evaluateChecks([checks[0],{...checks[1],head_sha:"old"}],sha),"pending");
    assert.equal(evaluateChecks([checks[0],{...checks[1],app:{id:0,slug:"github-actions"}}],sha),"pending");
    assert.equal(evaluateChecks([...checks,{...checks[1],id:3,status:"queued"}],sha),"pending");
  });

  it("returns pending when Sonar or Test check is missing or incomplete", () => {
    const checks = [
      {
        id: 1,
        head_sha: sha,
        name: "SonarQube Code Analysis",
        status: "in_progress",
        conclusion: null,
        app: { id: 12526, slug: "sonarcloud" }
      }
    ];
    assert.equal(evaluateChecks(checks, sha), "pending");
  });

  it("returns blocked when GitHub Actions test or Sonar fails", () => {
    const checks = [
      {
        id: 1,
        head_sha: sha,
        name: "SonarQube Code Analysis",
        status: "completed",
        conclusion: "success",
        app: { id: 12526, slug: "sonarcloud" }
      },
      {
        id: 2,
        head_sha: sha,
        name: "test",
        status: "completed",
        conclusion: "failure",
        app: { id: 15368, slug: "github-actions" }
      }
    ];
    assert.equal(evaluateChecks(checks, sha), "blocked");
  });
});

describe("reconcile validation tests", () => {
  it("rejects invalid run IDs", () => {
    assert.throws(() => reconcile("../../invalid", false), /Invalid run ID/);
  });
});
