import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { runSchedule, type Config, type Hooks } from "../src/scheduler.ts";

function createTmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "sched-test-"));
}

test("runSchedule basic flow, retry recovery, cache and budget", async () => {
  const dir = createTmpDir();
  let fakeTime = 1000000;
  let workerCalls = 0;
  let reviewCalls = 0;
  let reportCalls = 0;

  const config: Config = {
    id: "shift-1",
    offline: false,
    intervalMs: 1000,
    durationMs: 2000,
    scenarios: ["sc1"],
    budget: 5,
  };

  let failWorkerOnce = true;

  const hooks: Hooks = {
    now: () => fakeTime,
    sleep: async (ms) => {
      fakeTime += ms;
    },
    snapshot: (sc) => ({ fingerprint: fakeTime === 2001000 ? "fp2" : "fp1", revision: fakeTime > 1001000 ? "rev2" : "rev1" }),
    usage: () => 2,
    worker: async (input) => {
      workerCalls++;
      if (failWorkerOnce) {
        failWorkerOnce = false;
        throw new Error("Transient error");
      }
      return { outcome: "healthy", requests: 2 };
    },
    review: async (pass) => {
      reviewCalls++;
      return { gate: "gate-ok", pr: "PR-1" };
    },
    report: (passes) => {
      reportCalls++;
    },
  };

  await runSchedule(dir, config, hooks);

  const statePath = path.join(dir, "state.json");
  assert.ok(fs.existsSync(statePath));
  const jsonlPath = path.join(dir, "shift.jsonl");
  assert.ok(fs.existsSync(jsonlPath));

  const state = JSON.parse(fs.readFileSync(statePath, "utf-8"));
  assert.equal(state.passes.length, 3);
  assert.equal(state.passes[0].recovered, true);
  assert.equal(state.passes[1].reused, true);

  assert.equal(workerCalls, 2);
  assert.equal(reviewCalls, 3);
  assert.equal(state.passes[0].requests, 2);
  assert.ok(state.passes.every((p: any) => p.run === "shift-1-0-sc1"));
  assert.equal(state.finished, true);
  let resumedReportCalls = 0;
  await runSchedule(dir, config, {
    ...hooks,
    report: () => {
      resumedReportCalls++;
    },
  });
  assert.equal(resumedReportCalls, 1);

  await assert.rejects(
    async () => runSchedule(dir, { ...config, id: "mismatch" }, hooks),
    /Config mismatch/
  );

  fs.rmSync(dir, { recursive: true, force: true });
});

test("runSchedule budget exhaustion and failed job review handling", async () => {
  const dir = createTmpDir();
  let fakeTime = 2000000;

  const config: Config = {
    id: "shift-budget",
    offline: false,
    intervalMs: 1000,
    durationMs: 1000,
    scenarios: ["sc1"],
    budget: 2,
  };

  const hooks: Hooks = {
    now: () => fakeTime,
    sleep: async (ms) => {
      fakeTime += ms;
    },
    snapshot: () => ({ fingerprint: String(fakeTime), revision: "rev1" }),
    worker: async () => ({ outcome: "healthy", requests: 2 }),
    review: async () => ({ gate: "gate-1" }),
    report: () => {},
  };

  await runSchedule(dir, config, hooks);

  const state = JSON.parse(fs.readFileSync(path.join(dir, "state.json"), "utf-8"));
  assert.equal(state.passes[0].outcome, "healthy");
  assert.equal(state.passes[1].outcome, "blocked");
  assert.equal(state.passes[1].reason, "Budget exhausted");

  fs.rmSync(dir, { recursive: true, force: true });
});
