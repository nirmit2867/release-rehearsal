import { readCandidate, proposeFix, rehearse } from "../src/artifact.ts";
import {randomUUID} from "node:crypto";
import { test } from "node:test";
import assert from "node:assert";
import { reconcile, type CommandRunner } from "../src/automation.ts";
import { mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";

test("reconcile throws on invalid run ID", () => {
  assert.throws(() => reconcile("invalid/run"), /Invalid run ID/);
});

test("reconcile handles stale/pending/draft states correctly with mock runner", () => {
  const runId = "test-"+randomUUID();
  const c = readCandidate();
  const fixed = proposeFix(c,"dist/format.js");
  const after = rehearse(fixed);
  const commit = "a".repeat(40), base = "b".repeat(40);
  let stale = false, pushed = 0, created = 0;
  const runDir = join("runs", runId);
  mkdirSync(runDir, { recursive: true });

  const cleanup = () => {
    if (existsSync(runDir)) rmSync(runDir, { recursive: true, force: true });
  };

  try {
    writeFileSync(join(runDir, "result.json"), JSON.stringify({
      mode: "live",
      before: { ok: false },
      after: { ok: true, integrity: "sha256-mock" },
      fingerprint: "0000000000000000000000000000000000000000000000000000000000000000"
    }));

    const branch = "rehearsal/live-"+c.fingerprint.slice(0,12);
    const mockRunner: CommandRunner = (cmd, args) => {
      if (args.includes("remote.origin.url")) {
        return "https://github.com/nirmit2867/release-rehearsal.git";
      }
      if (args.includes("pr") && args.includes("list")) {
        return JSON.stringify(created?[{headRefName:branch,isCrossRepository:false,number:42}]:[]);
      }
      if (args.includes("pr") && args.includes("create")) {
        assert.ok(args.includes("--draft"));
        created++;
        return "https://github.com/nirmit2867/release-rehearsal/pull/42";
      }
      if (args.includes("pr") && args.includes("view")) {
        return JSON.stringify({
          url: "https://github.com/nirmit2867/release-rehearsal/pull/42",
          headRefName: branch,
          headRefOid: "0123456789abcdef0123456789abcdef01234567",
          baseRefName: "main",
          state: "OPEN",
          isCrossRepository: false
        });
      }
      if (args.includes("cat-file") || args.includes("fetch")) {
        return "";
      }
      if (args[0]==="rev-parse") return base;
      if (args[0]==="push") pushed++;
      if (cmd===process.execPath) writeFileSync(join(runDir,"branch.json"), JSON.stringify({base,commit}));
      if (args[0]==="show") {
        if (args[1].endsWith("package.json")) return JSON.stringify(fixed.manifest);
        if (args[1].endsWith("index.ts")) return c.sources.index.trim();
        if (args[1].endsWith("format.ts")) return c.sources.format.trim();
        return c.consumer.trim();
      }
      if (args.includes("merge-base")) {
        return "0123456789abcdef0123456789abcdef01234567";
      }
      if (args.includes("diff")) {
        return "sample/package.json";
      }
      if (args.includes("api")) {
        const ok={status:"completed",head_sha:stale?base:"0123456789abcdef0123456789abcdef01234567",conclusion:"success"};
        return JSON.stringify({check_runs:[
          {...ok,name:"test",id:1,app:{id:15368,slug:"github-actions"}},
          {...ok,name:"SonarCloud Code Analysis",id:2,app:{id:12526,slug:"sonarqubecloud"}}
        ]});
      }
      return "";
    };

    assert.throws(() => reconcile(runId, false, mockRunner), /Candidate fingerprint mismatch/);
    writeFileSync(join(runDir,"result.json"),JSON.stringify({mode:"live",before:{ok:false},after,fingerprint:c.fingerprint}));
    assert.equal(reconcile(runId,false,mockRunner).gate,"pending");
    assert.equal(reconcile(runId,true,mockRunner).gate,"passed");
    stale=true;
    assert.equal(reconcile(runId,true,mockRunner).gate,"pending");
    assert.equal(pushed,1);
    assert.equal(created,1);
  } finally {
    cleanup();
  }
});
