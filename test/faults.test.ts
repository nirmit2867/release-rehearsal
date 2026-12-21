import test from "node:test";
import assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { runSchedule, type Config, type Hooks, type Pass } from "../src/scheduler.ts";

test("scheduler 29 fake-clock checks 7 hours plan", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sched-test-"));
  try {
    let now = 1000000;
    const intervalMs = 900000;
    const durationMs = 7 * 3600000;
    const config: Config = {
      id: "test-sched",
      offline: true,
      intervalMs,
      durationMs,
      scenarios: ["smoke"],
      budget: 10,
    };

    const passes: Pass[] = [];
    const hooks: Hooks = {
      snapshot: () => ({ fingerprint: "fp1", revision: "rev1" }),
      worker: async ({ run }) => ({ outcome: "verified", requests: 1 }),
      review: async () => ({ gate: "passed" }),
      report: (p) => {
        passes.length = 0;
        passes.push(...p);
      },
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
    };

    await runSchedule(tmp, config, hooks);
    assert.equal(passes.length,29);
    assert.equal(passes.filter(p=>p.reused).length,28);
    assert.equal(Date.parse(passes[28].started)-Date.parse(passes[0].started),durationMs);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("changed fingerprint", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sched-test-"));
  try {
    let now = 1000000;
    let callCount = 0;
    const config: Config = {
      id: "test-fp",
      offline: true,
      intervalMs: 1000,
      durationMs: 2000,
      scenarios: ["smoke"],
      budget: 10,
    };

    const passes: Pass[] = [];
    const hooks: Hooks = {
      snapshot: () => ({
        fingerprint: callCount++ === 0 ? "fp1" : "fp2",
        revision: "rev1",
      }),
      worker: async () => ({ outcome: "verified", requests: 1 }),
      review: async () => ({ gate: "passed" }),
      report: (p) => {
        passes.length = 0;
        passes.push(...p);
      },
      now: () => now,
      sleep: async (ms) => { now += ms; },
    };

    await runSchedule(tmp, config, hooks);
    // Since fingerprint changes, caching won't reuse previous pass
    assert.equal(passes.filter(p => !p.reused).length, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("daily quota", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sched-test-"));
  try {
    let now = 1000000;
    const config: Config = {
      id: "test-quota",
      offline: false,
      intervalMs: 1000,
      durationMs: 2000,
      scenarios: ["smoke", "full"],
      budget: 10,
    };

    const passes: Pass[] = [];
    const hooks: Hooks = {
      snapshot: () => ({ fingerprint: "fp1", revision: "rev1" }),
      worker: async ({ run }) => {
        if (run.includes("smoke")) {
          return { outcome: "blocked", requests: 1, reason: "Daily quota reached" };
        }
        return { outcome: "verified", requests: 1 };
      },
      review: async () => ({ gate: "passed" }),
      report: (p) => {
        passes.length = 0;
        passes.push(...p);
      },
      now: () => now,
      sleep: async (ms) => { now += ms; },
    };

    // Populate a pass with Daily quota reached reason
    await runSchedule(tmp, config, hooks);
    assert.ok(passes.every(p => p.reason === "Daily quota reached"));
    assert.equal(passes.reduce((n,p)=>n+p.requests,0),1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("forced failure", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sched-test-"));
  try {
    let now = 1000000;
    const config: Config = {
      id: "test-fail",
      offline: true,
      intervalMs: 1000,
      durationMs: 1000,
      scenarios: ["smoke"],
      budget: 10,
    };

    const passes: Pass[] = [];
    const hooks: Hooks = {
      snapshot: () => ({ fingerprint: "fp1", revision: "rev1" }),
      worker: async () => { throw new Error("boom"); },
      review: async () => ({ gate: "passed" }),
      report: (p) => {
        passes.length = 0;
        passes.push(...p);
      },
      now: () => now,
      sleep: async (ms) => { now += ms; },
    };

    await runSchedule(tmp, config, hooks);
    assert.ok(passes.some(p => p.outcome === "failed"));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("gate unavailable", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sched-test-"));
  try {
    let now = 1000000;
    const config: Config = {
      id: "test-gate",
      offline: true,
      intervalMs: 1000,
      durationMs: 1000,
      scenarios: ["smoke"],
      budget: 10,
    };

    const passes: Pass[] = [];
    const hooks: Hooks = {
      snapshot: () => ({ fingerprint: "fp1", revision: "rev1" }),
      worker: async () => ({ outcome: "verified", requests: 1 }),
      review: async () => { throw new Error("gate down"); },
      report: (p) => {
        passes.length = 0;
        passes.push(...p);
      },
      now: () => now,
      sleep: async (ms) => { now += ms; },
    };

    await runSchedule(tmp, config, hooks);
    assert.equal(passes[0].gate, "unavailable");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("inFlight resume", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sched-test-"));
  try {
    let now = 1000000;
    const config: Config = {
      id: "test-resume",
      offline: true,
      intervalMs: 1000,
      durationMs: 1000,
      scenarios: ["smoke"],
      budget: 10,
    };

    // Pre-create state with an inFlightKey to simulate a crash/resume
    const stateData = {
      config,
      originalStart: now,
      inFlightSlot: 0,
      passes: [],
      inFlightKey: "test-resume-0-smoke",
    };
    fs.writeFileSync(path.join(tmp, "state.json"), JSON.stringify(stateData));

    let resumedFlag = false;
    const hooks: Hooks = {
      snapshot: () => ({ fingerprint: "fp1", revision: "rev1" }),
      worker: async ({ resume }) => {
        resumedFlag = resume;
        return { outcome: "verified", requests: 1 };
      },
      review: async () => ({ gate: "passed" }),
      report: () => {},
      now: () => now,
      sleep: async (ms) => { now += ms; },
    };

    await runSchedule(tmp, config, hooks);
    assert.equal(resumedFlag, true);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
