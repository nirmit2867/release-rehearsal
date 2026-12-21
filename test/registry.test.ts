import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import tar from "tar-stream";
import { loadArtifact, unpack } from "../src/registry.ts";

const name = "mock";
async function pack(extra?: string, link = false) {
  const t = tar.pack();
  const body = JSON.stringify({ name, version: "1.0.0", scripts: { install: "never called" } });
  t.entry({ name: "package/package.json" }, body);
  t.entry({ name: "package/main.js" }, "throw Error('never executed')");
  if (extra)
    t.entry({ name: extra, type: link ? "symlink" : "file", linkname: link ? "path" : undefined }, "");
  t.finalize();
  const chunks: Buffer[] = [];
  for await (const chunk of t) chunks.push(chunk);
  const data = gzipSync(Buffer.concat(chunks));
  const pin = { version: "1.0.0", integrity: "sha512-" + createHash("sha512").update(data).digest("base64") };
  return { data, pin };
}
test("load only a verified pinned tarball from cache and refuse changed bytes", async (t) => {
  const cache = mkdtempSync(join(tmpdir(), "rc-test-"));
  t.after(() => rmSync(cache, { recursive: true, force: true }));
  const { data, pin } = await pack();
  await assert.rejects(loadArtifact(name, pin, true, cache), /Offline/);
  const file = join(cache, "mock-1.0.0.tgz");
  writeFileSync(file, data);
  const archive = await loadArtifact(name, pin, true, cache);
  assert.equal(archive.files.size, 2);
  assert.equal(archive.manifest.name, name);
  await assert.rejects(unpack(data, "bad", pin), /Manifest/);
  await assert.rejects(unpack(data, name, { ...pin, version: "2.0.0" }), /Manifest/);
  writeFileSync(file, Buffer.concat([data, Buffer.from("unexpected")]));
  await assert.rejects(loadArtifact(name, pin, true, cache), /Integrity/);
  await assert.rejects(loadArtifact("../mock", pin, true, cache), /Invalid/);
});
test("untrusted paths, duplicate files and links are rejected in memory", async () => {
  for (const file of ["package/../bad", "other/bad", "package/main.js", "package/link"]) {
    const { data, pin } = await pack(file, file === "package/link");
    await assert.rejects(unpack(data, name, pin), /Invalid archive/);
  }
});
