import { createHash, randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { mkdir, writeFile, readFile, rename, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import tar from "tar-stream";
import type { Pin } from "./catalog.ts";

export type Artifact = {
  manifest: Record<string, any>;
  files: Map<string, Buffer>;
  integrity: string;
};

export async function loadArtifact(
  name: string,
  pin: Pin,
  offline: boolean,
  cache: string = "runs/.archives",
): Promise<Artifact> {
  if (!/^[a-z][a-z0-9-]*$/.test(name) || !/^\d+\.\d+\.\d+(?:-rc\.\d+)?$/.test(pin.version))
    throw new Error("Invalid package name or version");
  const limit = 12 * 1024 * 1024;
  const url = `https://registry.npmjs.org/${name}/-/${name}-${pin.version}.tgz`;
  const cachePath = join(cache, `${name}-${pin.version}.tgz`);

  if (!existsSync(cachePath)) {
    if (offline) throw new Error(`Offline mode: ${cachePath} missing`);
    await mkdir(dirname(cachePath), { recursive: true });
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.statusText}`);
    if (!response.body) throw new Error("Missing archive");
    const reader = response.body.getReader();
    let total = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel();
        throw new Error("Archive too large");
      }
      chunks.push(value);
    }
    const buffer = Buffer.concat(chunks);
    const result = await unpack(buffer, name, pin);
    const tmp = cachePath + "." + randomUUID() + ".tmp";
    await writeFile(tmp, buffer, { flag: "wx" });
    await rename(tmp, cachePath);
    return result;
  }
  if ((await stat(cachePath)).size > limit) throw new Error("Archive too large");
  return unpack(await readFile(cachePath), name, pin);
}

export async function unpack(data: Buffer, name: string, pin: Pin): Promise<Artifact> {
  const hash = createHash("sha512").update(data).digest("base64");
  if ("sha512-" + hash !== pin.integrity) throw new Error("Integrity mismatch");
  const plain = gunzipSync(data, { maxOutputLength: 48 * 1024 * 1024 });

  const extract = tar.extract();
  const files = new Map<string, Buffer>();
  let manifest: Record<string, any> = {};

  return new Promise((resolve, reject) => {
    extract.on("entry", (header, stream, next) => {
      stream.on("error", reject);
      if (header.type === "directory") {
        stream.resume();
        next();
        return;
      }
      const relPath = header.name.slice("package/".length);
      if (
        header.type !== "file" ||
        !header.name.startsWith("package/") ||
        /[\\:\x00-\x1f]/.test(relPath) ||
        relPath.split("/").some((v) => !v || v === ".." || v === ".") ||
        files.size >= 15000 ||
        files.has(relPath)
      ) {
        next(new Error("Invalid archive entry"));
        return;
      }
      const chunks: Buffer[] = [];
      stream.on("data", (chunk) => chunks.push(chunk));
      stream.on("end", () => {
        files.set(relPath, Buffer.concat(chunks));
        next();
      });
      stream.resume();
    });

    extract.on("finish", () => {
      try {
        const pkg = files.get("package.json");
        if (!pkg || pkg.length > 524288) throw new Error("Invalid manifest");
        manifest = JSON.parse(pkg.toString("utf8"));
      } catch (error) {
        reject(error);
        return;
      }
      if (!manifest || manifest.name !== name || manifest.version !== pin.version) {
        reject(new Error("Manifest mismatch"));
      } else {
        resolve({ manifest, files, integrity: pin.integrity });
      }
    });

    extract.on("error", reject);
    extract.end(plain);
  });
}
