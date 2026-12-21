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
  return { manifest, sources, consumer, fingerprint, scenario:"sample" };
}
export type Candidate = ReturnType<typeof readCandidate>;

export const scenarios = ["sample","missing-js","wrong-export","missing-types","missing-css","behavior","ambiguous","healthy"];
export function scenarioCandidate(scenario: string, folder = "sample"): Candidate {
  if (!scenarios.includes(scenario)) throw new Error("Unsupported scenario");
  const c = readCandidate(folder);
  if (scenario === "sample") return c;
  c.scenario = scenario;
  const m = c.manifest;
  m.files = ["dist/index.js","dist/format.js"];
  if (scenario === "missing-js") m.files.pop();
  if (scenario === "wrong-export") m.exports["./format"] = "./dist/fmt.js";
  if (scenario === "missing-types") m.types = "./dist/index.d.ts";
  if (scenario === "missing-css") {
    m.exports["./style.css"] = "./dist/style.css";
    c.consumer += '\nimport { readFileSync } from "node:fs";\nassert.match(readFileSync(new URL(import.meta.resolve("@rehearsal/shift-clock/style.css")), "utf8"), /font-variant-numeric/);';
  }
  if (scenario === "behavior") c.sources.format = 'export function formatDuration() { return "0m"; }';
  if (scenario === "ambiguous") m.files = [];
  c.fingerprint = createHash("sha256").update(JSON.stringify({scenario, manifest:m, sources:c.sources, consumer:c.consumer})).digest("hex");
  return c;
}

export function repairPlan({manifest:m, scenario}: Candidate) {
  if (m.exports?.["."] !== "./dist/index.js" || !m.files.includes("dist/index.js")) return null;
  const file = "dist/format.js";
  const target = m.exports["./format"];
  if (target === "./dist/fmt.js" && scenario === "wrong-export" && m.files.includes(file)) {
    return {addFile:file,kind:"redirect"};
  }
  if (target !== "./"+file) return null;
  if (!m.files.includes(file) && !m.types && !m.exports["./style.css"]) return {addFile:file,kind:"include"};
  if (scenario === "missing-types" && m.types === "./dist/index.d.ts" && !m.files.includes("dist/index.d.ts")) {
    return {addFile:"dist/index.d.ts",kind:"include"};
  }
  if (scenario === "missing-css" && m.exports["./style.css"] === "./dist/style.css" && !m.files.includes("dist/style.css")) {
    return {addFile:"dist/style.css",kind:"include"};
  }
  return null;
}

export function proposeFix(candidate: Candidate, file: string) {
  const plan = repairPlan(candidate);
  if (!plan || plan.addFile !== file) throw new Error("Repair exceeds the allowed manifest change");
  const manifest = structuredClone(candidate.manifest);
  if (plan.kind === "redirect") manifest.exports["./format"] = "./" + file;
  else manifest.files.push(file);
  return { ...candidate, manifest };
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
    if (candidate.scenario === "missing-css") {
      writeFileSync(join(library, "dist/style.css"), ".clock { font-variant-numeric: tabular-nums; }");
    }
    if (candidate.scenario === "missing-types") {
      const dts = ts.transpileDeclaration(candidate.sources.index, { compilerOptions:{declaration:true} });
      writeFileSync(join(library, "dist/index.d.ts"), dts.outputText);
    }
    const [packed] = JSON.parse(npmRun(library, ["pack", "--json"]));
    const files: string[] = packed.files.map((item: {path: string}) => item.path);
    writeFileSync(join(client, "package.json"), '{"private":true}');
    writeFileSync(join(client, "check.mjs"), candidate.consumer);
    npmRun(client, ["install", "--no-save", join(library, packed.filename)]);
    const evidence = { files, integrity: String(packed.integrity) };
    try {
      if (candidate.scenario === "missing-types") {
        const resolved = ts.resolveModuleName("@rehearsal/shift-clock", join(client, "check.ts"),
          {moduleResolution:ts.ModuleResolutionKind.Node10}, ts.sys).resolvedModule;
        if (resolved?.extension !== ".d.ts") return {...evidence,ok:false,exit:1,detail:"TS7016 · Missing dist/index.d.ts"};
      }
      const output = execFileSync(process.execPath, ["check.mjs"], {
        cwd: client, encoding: "utf8", stdio: "pipe", timeout: 10_000, windowsHide: true,
        env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH }
      });
      return { ...evidence, ok: true, exit: 0, detail: output.trim() };
    } catch (reason) {
      const failure = reason as {status: number | null, stderr?: string};
      if (failure.status == null) throw reason;
      const code = String(failure.stderr).match(/\b(ERR_[A-Z_]+|ENOENT)\b/)?.[1] ?? "CONSUMER_ERROR";
      const detail = code + " · " + (candidate.scenario === "behavior" ? "Incorrect clock output"
        : candidate.scenario === "missing-css" ? "Missing dist/style.css" : "Cannot load exported module");
      return { ...evidence, ok: false, exit: failure.status, detail };
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
  }
}
