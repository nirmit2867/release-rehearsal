import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { createDashboard } from "../src/dashboard.ts";

function request(url: string, headers: Record<string, string> = {}): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method: "GET",
      headers
    }, (res) => {
      let body = "";
      res.on("data", (chunk) => { body += chunk; });
      res.on("end", () => {
        resolve({ status: res.statusCode || 0, headers: res.headers, body });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

test("dashboard host validation, path traversal, and data redaction", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-test-"));
  const runsDir = path.join(tmpDir, "runs", "run1");
  fs.mkdirSync(runsDir, { recursive: true });

  fs.writeFileSync(path.join(runsDir, "run.json"), JSON.stringify({
    scenario: "sample",
    start: new Date().toISOString(),
    end: new Date().toISOString(),
    offline: true,
    secret_key: "SUPER_SECRET_TOKEN"
  }));
  fs.writeFileSync(path.join(runsDir, "gate.json"), JSON.stringify({
    status: "verified",
    gate: "main",
    pr: "123",
    internal_checkpoint: "/path/to/checkpoint"
  }));
  fs.writeFileSync(path.join(runsDir, "events.jsonl"), '{"at":"2026-01-01T00:00:00Z","event":"start","agent":"agent1","model_response":"raw model text"}\n');
  fs.writeFileSync(path.join(runsDir, "requests.jsonl"), '{"at":"2026-01-01T00:00:00Z","kind":"attempt","agent":"agent1"}\n');
  fs.writeFileSync(path.join(runsDir, "report.html"), "<h1>Report</h1><script>alert(1)</script>");
  fs.writeFileSync(path.join(tmpDir, "secret.txt"), "CONFIDENTIAL");

  const server = createDashboard(tmpDir);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  t.after(() => {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  await t.test("rejects invalid Host header", async () => {
    const res = await request(`${baseUrl}/api/runs`, { Host: "evil.com" });
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.body, "Forbidden Host");
  });

  await t.test("serves /api/runs with redacted/allowlisted summary fields", async () => {
    const res = await request(`${baseUrl}/api/runs`, { Host: `127.0.0.1:${addr.port}` });
    assert.strictEqual(res.status, 200);
    const data = JSON.parse(res.body);
    assert.strictEqual(data.runs.length, 1);
    const r = data.runs[0];
    assert.strictEqual(r.id, "run1");
    assert.strictEqual(r.status, "running");
    assert.strictEqual(r.requests, 1);
    assert.strictEqual(r.events[0].event, "start");
    assert.strictEqual((r as any).secret_key, undefined);
    assert.strictEqual((r.events[0] as any).model_response, undefined);
  });

  await t.test("blocks path traversal in evidence endpoint", async () => {
    const res1 = await request(`${baseUrl}/evidence/../secret.txt`, { Host: `127.0.0.1:${addr.port}` });
    assert.strictEqual(res1.status, 404);
    const res2 = await request(`${baseUrl}/evidence/run1/../../secret.txt`, { Host: `127.0.0.1:${addr.port}` });
    assert.strictEqual(res2.status, 404);
  });

  await t.test("serves evidence files with proper CSP for report.html", async () => {
    const res = await request(`${baseUrl}/evidence/run1/report.html`, { Host: `127.0.0.1:${addr.port}` });
    assert.strictEqual(res.status, 200);
    assert.ok(res.headers["content-security-policy"]?.includes("script-src 'none'"));
  });
});
