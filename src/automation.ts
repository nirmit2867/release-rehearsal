import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { gateFor, combinedGate } from "./gate.ts";
import { executable } from "./executable.ts";
import { proposeFix, readCandidate, rehearse } from "./artifact.ts";

export type CommandRunner = (cmd: string, args: string[]) => string;

const DEFAULT_ORIGIN = "https://github.com/nirmit2867/release-rehearsal.git";
const REPO_SLUG = "nirmit2867/release-rehearsal";
function defaultRunner(cmd: string, args: string[]): string {
  return execFileSync(cmd, args, { encoding: "utf8", timeout: 60000, windowsHide: true, stdio: "pipe" }).trim();
}

export const evaluateChecks = combinedGate;

export function reconcile(
  run: string,
  publish = false,
  runner: CommandRunner = defaultRunner
): { gate: "passed" | "pending" | "blocked"; pr?: string; sha?: string } {
  if (!/^[a-z0-9][a-z0-9_-]{0,55}$/i.test(run)) {
    throw new Error("Invalid run ID");
  }

  const runDir = join("runs", run);
  const gatePath = join(runDir, "gate.json");
  writeFileSync(gatePath, JSON.stringify({status:"pending", readyForHumanReview:false}));
  const result = JSON.parse(readFileSync(join(runDir, "result.json"), "utf8"));
  if (result.mode !== "live" || result.before?.ok !== false || !result.after?.ok) {
    throw new Error("Reconcile requires live mode with successful result");
  }

  const candidate = readCandidate();
  if (result.fingerprint !== candidate.fingerprint) {
    throw new Error("Candidate fingerprint mismatch");
  }

  const gitBin = executable("git");
  const ghBin = executable("gh");

  const originUrl = runner(gitBin, ["config", "--get", "remote.origin.url"]);
  if (originUrl !== DEFAULT_ORIGIN && originUrl !== DEFAULT_ORIGIN.replace(/\.git$/, "")) {
    throw new Error("Invalid origin repository");
  }

  const expectedFix = proposeFix(candidate, "dist/format.js");
  const branchName = "rehearsal/live-" + result.fingerprint.slice(0, 12);
  const gh = (args: string[]) => runner(ghBin, [...args, "--repo", REPO_SLUG]);
  const prs = JSON.parse(gh(["pr","list","--state","open","--base","main","--limit","100",
    "--json","headRefName,isCrossRepository,number"]));
  const found = prs.find((p: any) => p.isCrossRepository === false &&
    ["rehearsal/format-export", branchName].includes(p.headRefName));
  const git = (...args: string[]) => runner(gitBin, args);
  const proof = rehearse(expectedFix);
  if (!proof.ok || proof.integrity !== result.after.integrity) throw new Error("Tarball integrity mismatch");
  const view = (id:string) => JSON.parse(gh(["pr","view",id,"--json",
    "url,headRefName,headRefOid,baseRefName,state,isCrossRepository"]));
  let number = found?.number;
  if (!number) {
    if (!publish) return {gate:"pending"};
    if (git("status","--porcelain") || git("rev-parse","HEAD") !== git("rev-parse","origin/main")) {
      throw new Error("Publishing requires a clean main checkout");
    }
    runner(process.execPath, ["src/branch.ts", run]);
    const receipt = JSON.parse(readFileSync(join(runDir,"branch.json"),"utf8"));
    if (!/^[a-f0-9]{40}$/.test(receipt.commit) || receipt.base !== git("rev-parse","origin/main")
        || git("rev-parse",receipt.commit+"^") !== receipt.base
        || git("diff","--name-only",receipt.base,receipt.commit) !== "sample/package.json") {
      throw new Error("Unexpected repair branch");
    }
    git("push","origin",receipt.commit + ":refs/heads/" + branchName);
    const url = gh(["pr","create","--base","main","--head",branchName,"--draft",
      "--title","Restore the missing format export","--body","Repacked and verified by Release Rehearsal. Human review required."]);
    number = url.split("/").at(-1);
  }
  if (!/^[1-9][0-9]*$/.test(String(number))) throw new Error("Invalid pull request");
  const info = view(String(number));
  const prUrl = "https://github.com/" + REPO_SLUG + "/pull/" + number;
  const headSha = info.headRefOid;
  if (info.url !== prUrl || info.isCrossRepository !== false || info.state !== "OPEN"
      || info.baseRefName !== "main" || info.headRefName !== (found?.headRefName ?? branchName)
      || !/^[0-9a-f]{40}$/.test(headSha)) throw new Error("Invalid repair PR");
  try { git("cat-file","-e",headSha+"^{commit}"); } catch { git("fetch","origin",headSha); }
  const show = (file: string) => git("show",headSha + ":" + file).replaceAll("\r\n","\n").trim();

  const pkgJson = JSON.parse(show("sample/package.json"));
  const idxTs = show("sample/src/index.ts");
  const fmtTs = show("sample/src/format.ts");
  const consumer = show("sample/consumer.mjs");

  if (
    !isDeepStrictEqual(pkgJson, expectedFix.manifest) ||
    idxTs !== candidate.sources.index.trim() ||
    fmtTs !== candidate.sources.format.trim() ||
    consumer !== candidate.consumer.trim()
  ) {
    throw new Error("PR contents do not match verified proposal");
  }

  const mergeBase = runner(gitBin, ["merge-base", "origin/main", headSha!]);
  const diffFiles = runner(gitBin, ["diff", "--name-only", mergeBase, headSha!])
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  if (diffFiles.length !== 1 || diffFiles[0] !== "sample/package.json") throw new Error("Unexpected diff");
  const checksRaw = runner(ghBin, ["api", `repos/${REPO_SLUG}/commits/${headSha}/check-runs?per_page=100`]);
  const checksObj = JSON.parse(checksRaw);
  const checks = checksObj.check_runs || [];

  const gateStatus = evaluateChecks(checks, headSha!);
  if (!isDeepStrictEqual(info, view(String(number)))) throw new Error("PR changed during review");
  const outcome = {
    gate: gateStatus,
    pr: prUrl,
    sha: headSha,
  };

  const gateFileContent = JSON.stringify(
    {
      ...outcome, status:gateStatus, revision:headSha, checked:new Date().toISOString(),
      url:gateFor(checks,headSha).url,
      readyForHumanReview: gateStatus === "passed",
    },
    null,
    2
  );

  writeFileSync(gatePath, gateFileContent, "utf8");

  return outcome;
}
