import test from "node:test";
import assert from "node:assert/strict";
import { resolveEntry } from "../src/resolver.ts";
import { compare } from "../src/contracts.ts";
import { catalog } from "../src/catalog.ts";
import { finish, reviewProvider } from "../src/audit.ts";
import { jobs } from "../src/catalog.ts";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

function archive(version: string) {
  const manifest = {
    name: "redux",
    version,
    exports: { ".": { types: "./index.d.ts", import: "./index.mjs", require: "./index.cjs" } },
  };
  const files = new Map<string, Buffer>([["package.json", Buffer.from(JSON.stringify(manifest))]]);
  for (const path of ["index.mjs", "index.cjs", "index.d.ts"]) files.set(path, Buffer.from(""));
  return { files, manifest, integrity: "test" };
}
for (const [phase, path] of [
  ["import", "index.mjs"],
  ["require", "index.cjs"],
  ["types", "index.d.ts"],
] as const) {
  test(phase + " detects a dropped file in a conditional entry", () => {
    const pair = catalog.find((p) => p.name === "redux")!;
    const a = archive(pair.base.version),
      b = archive(pair.rc.version);
    assert.equal(resolveEntry("redux", ".", phase, a.files), path);
    b.files.delete(path);
    const finding = compare(pair, phase, a, b).find((f) => f.check === ".")!;
    assert.equal(finding.level, "review");
    assert.equal(finding.candidate, "missing");
    assert.equal(resolveEntry("redux", "./absent", phase, b.files), "missing");
  });
}

test("a model cannot clear a policy hold or inject free-form output", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rr-advice-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const job = jobs.find((j) => j.phase === "migration")!;
  const audit = { hold: true, findings: [{ check: "types", level: "review" }] };
  writeFileSync(join(dir, "probe.json"), JSON.stringify(audit));
  const answer = () => JSON.parse(readFileSync(join(dir, "result.json"), "utf8")).audit.advisory;
  const provider = reviewProvider(dir, true, 0);
  assert.equal(provider.id, "local-review");
  finish(dir, job, false, "{}");
  assert.match(answer().error, /Budget/);
  writeFileSync(join(dir, "requests.jsonl"), JSON.stringify({ kind: "success" }) + "\n");
  assert.equal(finish(dir, job, false, '{"action":"upgrade","priority":0}'), false);
  assert.equal(answer().action, "test");
  finish(dir, job, false, "arbitrary");
  assert.match(answer().error, /Invalid/);
});
