import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { catalog, jobFor, portfolio } from "../src/catalog.ts";
import { runSchedule, type Pass } from "../src/scheduler.ts";
import { summarize } from "../src/summary.ts";

test("rotation covers exactly one new job per interval and keeps checking after quota", async (t) => {
  let now = 1000;
  const folder = mkdtempSync(join(tmpdir(), "rc-schedule-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  let done: Pass[] = [];
  await runSchedule(
    folder,
    {
      id: "test",
      budget: 10,
      offline: false,
      portfolio: true,
      durationMs: 7 * 3600000,
      intervalMs: 900000,
      scenarios: portfolio,
    },
    {
      now: () => now,
      sleep: async (ms) => {
        now += ms;
      },
      snapshot: (s) => ({ fingerprint: jobFor(s)?.fingerprint ?? s, revision: "local" }),
      localProbe: (s) => !!jobFor(s),
      worker: async ({ scenario, remaining }) => {
        if (scenario === "sample") return { outcome: "blocked", requests: 1, reason: "Daily quota reached" };
        assert.equal(remaining, 0);
        return { outcome: "healthy", requests: 0 };
      },
      review: async () => ({ gate: "read-only" }),
      report: (passes) => {
        done = passes;
      },
    },
  );
  assert.equal(done.length, 29);
  assert.equal(done.filter((p) => p.outcome === "healthy").length, 28);
  assert.equal(new Set(done.map((p) => p.fingerprint)).size, 29);
  assert.equal(Date.parse(done.at(-1)!.started) - Date.parse(done[0].started), 7 * 3600000);
  for (const p of catalog)
    assert.equal(done.filter((x) => jobFor(x.scenario)?.pair.name === p.name).length, 4);
});
test("summaries count each risk once and preserve a recommendation at index zero", () => {
  const audit = {
    name: "mock",
    baseline: "1",
    candidate: "2",
    phase: "types",
    counts: [1, 2],
    hold: true,
    findings: [
      { check: "types · .", baseline: "index.d.ts", candidate: "missing", level: "review" as const },
    ],
  };
  const [item] = summarize([
    audit,
    { ...audit, phase: "migration", advisory: { priority: 0, action: "pin", source: "offline policy" } },
  ]);
  assert.equal(item.checked, 2);
  assert.equal(item.holds, 1);
  assert.match(item.recommendation, /pin/);
});
