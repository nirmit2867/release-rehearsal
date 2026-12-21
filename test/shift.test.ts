import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createDashboard } from "../src/dashboard.ts";

test("shift integration test with offline mode", async () => {
  const id = "test-" + Date.now().toString(36);

  // 1. Exercise npm run shift equivalent with process.execPath
  execFileSync(process.execPath, ["src/shift.ts", "shift", id, "--offline", "--short", "--drill"], {
    windowsHide: true,
    timeout: 180000,
    stdio: "inherit"
  });

  const folder = join("runs", id);

  // 2. Check runs/id/state.json has 2 passes recovery first, cache second
  const statePath = join(folder, "state.json");
  assert.ok(existsSync(statePath), "state.json must exist");
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  assert.ok(state.passes, "state should have passes");

  assert.equal(state.passes.length,2);
  assert.equal(state.passes[0].recovered,true);
  assert.equal(state.passes[1].reused,true);
  assert.equal(state.passes[0].outcome,"verified");
  // 3. CLI --resume no duplicate ledger
  const ledgerBefore = readFileSync(join(folder, "shift.jsonl"), "utf8");
  execFileSync(process.execPath, ["src/shift.ts", "shift", id, "--resume"], {
    windowsHide: true,
    timeout: 180000,
    stdio: "inherit"
  });
  const ledgerAfter = readFileSync(join(folder, "shift.jsonl"), "utf8");
  assert.equal(ledgerBefore, ledgerAfter, "CLI --resume should not produce duplicate ledger entries");

  // 4. Morning report exists and evidence.json summary
  const morningHtml = join(folder, "morning.html");
  const morningMd = join(folder, "morning.md");
  const evidenceJson = join(folder, "evidence.json");
  assert.ok(existsSync(morningHtml), "morning.html must exist");
  assert.ok(existsSync(morningMd), "morning.md must exist");
  assert.ok(existsSync(evidenceJson), "evidence.json must exist");

  const evidence = JSON.parse(readFileSync(evidenceJson, "utf8"));
  assert.ok(evidence.summary, "evidence.json must contain summary");
  assert.equal(evidence.summary.id, id);

  // 5. Test served dashboard via createDashboard(process.cwd()) on ephemeral port loopback
  const server = createDashboard(process.cwd());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;

  try {
    const fetchUrl = async (path: string) => {
      const res = await fetch(`http://127.0.0.1:${port}${path}`);
      return {
        status: res.status,
        text: await res.text()
      };
    };

    const rootRes = await fetchUrl("/");
    assert.equal(rootRes.status, 200);

    const cssRes = await fetchUrl("/style.css");
    assert.equal(cssRes.status, 200);

    const uiRes = await fetchUrl("/ui.js");
    assert.equal(uiRes.status, 200);

    const apiRunsRes = await fetchUrl("/api/runs");
    assert.equal(apiRunsRes.status, 200);

    const morningReportRes = await fetchUrl(`/evidence/${id}/morning.html`);
    assert.equal(morningReportRes.status, 200);

    assert.ok(JSON.parse(apiRunsRes.text).shifts.some((s:any)=>s.id===id&&s.finished));
    assert.equal((await fetchUrl("/evidence/"+state.passes[0].run+"/checkpoint.json")).status,404);
    const absenceRes = await fetchUrl("/evidence/nonexistent-run-id/morning.html");
    assert.equal(absenceRes.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
});
