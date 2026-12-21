import { describe, it } from "node:test";
import assert from "node:assert";
import { resolveEntry } from "../src/resolver.ts";

describe("resolver", () => {
  it("resolves virtual module paths", () => {
    const files = new Map<string, Buffer>([
      ["index.js", Buffer.from("export const x = 1;")],
      ["package.json", Buffer.from(JSON.stringify({ name: "test", exports: { ".": "./index.js" } }))],
    ]);
    const res = resolveEntry("test", ".", "import", files);
    assert.strictEqual(res, "index.js");
  });

  it("handles missing exports", () => {
    const files = new Map<string, Buffer>([["package.json", Buffer.from(JSON.stringify({ name: "test" }))]]);
    const res = resolveEntry("test", ".", "import", files);
    assert.strictEqual(res, "missing");
  });
});
import { compare } from "../src/contracts.ts";
import { catalog } from "../src/catalog.ts";
import { type Artifact } from "../src/registry.ts";
import { test } from "node:test";

test("migration flags tighter peer ranges and a removed subpath", () => {
  const pair = catalog[0];
  const artifact = (version: string, peer: string, keys: string[]): Artifact => ({
    files: new Map(),
    integrity: "fixture",
    manifest: {
      version,
      peerDependencies: { example: peer },
      exports: Object.fromEntries(keys.map((k) => [k, "./index.js"])),
    },
  });
  const a = artifact(pair.base.version, "^4 || ^5", [".", "./legacy"]);
  const b = artifact(pair.rc.version, "^5", [".", "./new"]);
  const risk = compare(pair, "migration", a, b);
  assert.equal(risk.filter((r) => r.level === "review").length, 2);
  assert.ok(risk.some((r) => r.baseline.includes("./legacy")));
  assert.ok(risk.some((r) => r.candidate.includes("./new")));
});
