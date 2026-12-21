import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import tar from "tar-stream";
import { gzipSync } from "node:zlib";
import { inspect } from "../src/inspection.ts";
import { loadArtifact } from "../src/registry.ts";
import { morning } from "../src/morning.ts";
import type { Job } from "../src/catalog.ts";

async function makeArchive(version: string, drop = false) {
  const archive = tar.pack();
  archive.entry(
    { name: "package/package.json" },
    JSON.stringify({
      name: "fixture",
      version,
      exports: { ".": { types: "./index.d.ts", default: "./index.js" } },
      peerDependencies: { library: drop ? "^2" : "^1" },
    }),
  );
  if (!drop) archive.entry({ name: "package/index.d.ts" }, "export const x:number;");
  archive.entry({ name: "package/index.js" }, "throw new Error('This package must never execute')");
  archive.finalize();
  const chunks: Buffer[] = [];
  for await (const chunk of archive) chunks.push(chunk);
  const data = gzipSync(Buffer.concat(chunks));
  const pin = { version, integrity: "sha512-" + createHash("sha512").update(data).digest("base64") };
  return { pin, data };
}

test("a real Omega migration workflow holds a dropped declaration and exports a grouped report", async (t) => {
  // Node's test runner isolates this file in its own process.
  const cwd = process.cwd(),
    tmp = mkdtempSync(join(tmpdir(), "rr-omega-"));
  process.chdir(tmp);
  t.after(() => {
    process.chdir(cwd);
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  });
  const a = await makeArchive("1.0.0"),
    b = await makeArchive("2.0.0-rc.1", true);
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.ok(url.startsWith("https://registry.npmjs.org/fixture/-/fixture-"));
    calls++;
    return new Response(Uint8Array.from(url.endsWith("1.0.0.tgz") ? a.data : b.data));
  });
  for (const { pin } of [a, b]) await loadArtifact("fixture", pin, false);
  const job: Job = {
    scenario: "fixture-migration",
    phase: "migration",
    fingerprint: "fixture",
    pair: { name: "fixture", paths: ["."], base: a.pin, rc: b.pin },
  };
  const folder = join("runs", "test-inspect"),
    report = join("runs", "test-group");
  mkdirSync(folder);
  mkdirSync(report);
  await inspect(folder, job, true, false, 0);
  await inspect(folder, job, true, false, 0);
  assert.equal(calls, 2);
  const result = JSON.parse(readFileSync(join(folder, "result.json"), "utf8"));
  assert.equal(result.audit.hold, true);
  assert.equal(result.audit.advisory.action, "pin");
  assert.equal(result.readyForMerge, false);
  const events = readFileSync(join(folder, "events.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((e) => JSON.parse(e));
  assert.equal(events.filter((e) => e.event === "audit.probed").length, 1);
  assert.ok(events.some((e) => e.next?.includes("review")));
  const at = new Date().toISOString();
  morning(
    report,
    {
      id: "test-group",
      offline: true,
      portfolio: true,
      scenarios: [job.scenario],
      durationMs: 0,
      intervalMs: 1000,
      budget: 0,
    },
    [
      {
        started: at,
        ended: at,
        scenario: job.scenario,
        run: "test-inspect",
        outcome: "blocked",
        fingerprint: job.fingerprint,
        gate: "read-only",
        revision: "fixture",
        slot: 0,
        requests: 0,
        recovered: false,
        reused: false,
      },
    ],
    Date.now(),
    true,
  );
  const evidence = JSON.parse(readFileSync(join(report, "evidence.json"), "utf8"));
  assert.equal(evidence.packages[0].holds, 2);
  assert.match(readFileSync(join(report, "morning.html"), "utf8"), /2.0.0-rc.1/);
  assert.equal(JSON.stringify(evidence).includes(tmp), false);
});
