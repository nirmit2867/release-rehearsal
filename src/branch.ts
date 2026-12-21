import { executable } from "./executable.ts";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { isDeepStrictEqual } from "node:util";
import { readCandidate, proposeFix, rehearse } from "./artifact.ts";

const id = process.argv[2] ?? "";
if (!/^[a-z0-9][a-z0-9_-]{0,55}$/i.test(id)) throw new Error("Expected a run ID");
const folder = join("runs", id);
const result = JSON.parse(readFileSync(join(folder, "result.json"), "utf8"));
const candidate = readCandidate();
const fixed = proposeFix(candidate, "dist/format.js");
const change = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));
if (!result.after?.ok || result.before.ok || candidate.fingerprint !== result.fingerprint
    || !isDeepStrictEqual(change, fixed.manifest)) throw new Error("No valid tested proposal for this candidate");

const scratch = mkdtempSync(join(tmpdir(), "rr-index-"));
function git(args: string[], input?: string) {
  return execFileSync(executable("git"), args, {
    env: { ...process.env, GIT_INDEX_FILE: join(scratch, "index") },
    input, encoding:"utf8", windowsHide:true, stdio:"pipe"
  }).trim();
}
try {
  const receipt = join(folder, "branch.json");
  const base = existsSync(receipt)
    ? JSON.parse(readFileSync(receipt, "utf8")).base
    : git(["rev-parse", "HEAD"]);
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error("Invalid base revision");
  const branch = "rehearsal/" + result.mode + "-" + id;
  for (const file of ["package.json", "src/format.ts", "src/index.ts", "consumer.mjs"]) {
    const committed = git(["show", base + ":sample/" + file]);
    const local = readFileSync(join("sample",file), "utf8").replaceAll("\r\n","\n").trim();
    if (local !== committed) throw new Error("Commit the sample changes before creating the review branch.");
  }
  const proof = rehearse(fixed);
  if (!proof.ok || proof.integrity !== result.after.integrity) throw new Error("Tarball changed since verification.");
  git(["read-tree", base]);
  const blob = git(["hash-object", "-w", "--stdin"], JSON.stringify(change, null, 2) + "\n");
  git(["update-index", "--add", "--cacheinfo", "100644," + blob + ",sample/package.json"]);
  const tree = git(["write-tree"]);
  const ref = "refs/heads/" + branch;
  let commit = git(["for-each-ref", "--format=%(objectname)", ref]);
  if (commit && git(["rev-parse", commit + "^{tree}"]) !== tree) {
    throw new Error("An unrelated branch already uses this name.");
  }
  if (!commit) {
    commit = git(["-c","user.name=Release Rehearsal","-c","user.email=rehearsal@example.invalid",
      "commit-tree",tree,"-p",base,"-m","Include the format subpath in the npm tarball (" + result.mode + ")"]);
    git(["update-ref",ref,commit,"0".repeat(40)]);
  }
  writeFileSync(receipt, JSON.stringify({branch, base, commit}, null, 2));
  console.log("Local review branch", branch, commit);
} finally {
  rmSync(scratch, {recursive:true, force:true, maxRetries:3});
}
