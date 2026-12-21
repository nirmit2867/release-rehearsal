import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import ts from "typescript";

const npm = process.env.npm_execpath ?? join(dirname(process.execPath),
  process.platform === "win32" ? "node_modules" : "../lib/node_modules", "npm/bin/npm-cli.js");

export function readCandidate(folder = "sample") {
  const read = (name: string) => readFileSync(resolve(folder, name), "utf8").replaceAll("\r\n", "\n");
  const manifest = JSON.parse(read("package.json"));
  const sources = { index: read("src/index.ts"), format: read("src/format.ts") };
  const consumer = read("consumer.mjs");
  if (manifest.name !== "@rehearsal/shift-clock" || !Array.isArray(manifest.files)
    || ["dependencies", "optionalDependencies", "peerDependencies", "devDependencies", "scripts", "bin"]
      .some(key => Object.hasOwn(manifest, key))) throw new Error("Only the dependency-free Shift Clock sample is supported.");
  const fingerprint = createHash("sha256").update(JSON.stringify({ manifest, sources, consumer })).digest("hex");
  return { manifest, sources, consumer, fingerprint };
}
export type Candidate = ReturnType<typeof readCandidate>;

export function proposeFix(candidate: Candidate, file: string) {
  const { manifest } = candidate;
  if (file !== "dist/format.js" || manifest.exports?.["./format"] !== "./" + file
    || manifest.files.includes(file)) throw new Error("Repair exceeds the allowed manifest change");
  return { ...candidate, manifest: { ...manifest, files: [...manifest.files, file] } };
}

function npmRun(cwd: string, args: string[]) {
  if (!existsSync(npm)) throw new Error("Start with npm start so the npm CLI path is available");
  return execFileSync(process.execPath, [npm, ...args, "--ignore-scripts", "--offline", "--no-audit", "--no-fund"],
    { cwd, encoding: "utf8", windowsHide: true, timeout: 45_000, stdio: "pipe" });
}

export function rehearse(candidate: Candidate) {
  const scratch = mkdtempSync(join(tmpdir(), "release-rehearsal-"));
  const library = join(scratch, "library");
  const client = join(scratch, "consumer");
  try {
    mkdirSync(join(library, "dist"), { recursive: true });
    mkdirSync(client);
    writeFileSync(join(library, "package.json"), JSON.stringify(candidate.manifest, null, 2) + "\n");
    for (const [name, source] of Object.entries(candidate.sources)) {
      const result = ts.transpileModule(source, { compilerOptions: {
        target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext
      } });
      writeFileSync(join(library, "dist", name + ".js"), result.outputText);
    }
    const [packed] = JSON.parse(npmRun(library, ["pack", "--json"]));
    const files: string[] = packed.files.map((item: {path: string}) => item.path);
    writeFileSync(join(client, "package.json"), '{"private":true}');
    writeFileSync(join(client, "check.mjs"), candidate.consumer);
    npmRun(client, ["install", "--no-save", join(library, packed.filename)]);
    const evidence = { files, integrity: String(packed.integrity) };
    try {
      const output = execFileSync(process.execPath, ["check.mjs"], {
        cwd: client, encoding: "utf8", stdio: "pipe", timeout: 10_000, windowsHide: true,
        env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH }
      });
      return { ...evidence, ok: true, exit: 0, detail: output.trim() };
    } catch (reason) {
      const failure = reason as {status: number | null, stderr?: string};
      if (failure.status == null) throw reason;
      const message = String(failure.stderr).match(/(?:Error|AssertionError) \[ERR_[A-Z_]+\][^\n]*/)?.[0];
      const detail = (message ?? "Consumer process failed").replaceAll(scratch, "<scratch>").split(" imported from")[0];
      return { ...evidence, ok: false, exit: failure.status, detail };
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}
