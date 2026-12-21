import { executable } from "./executable.ts";
import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { proposeFix, readCandidate } from "./artifact.ts";

const SONAR_APP_ID = 12526;
const SONAR_APP_SLUGS = new Set(["sonarqubecloud", "sonarcloud"]);

type Check = {
  head_sha: string;
  app?: { id?: number; slug?: string } | null;
  status: string;
  conclusion?: string | null;
  details_url?: string;
  name: string;
  id: number;
};

function isOfficialSonarApp(app: Check["app"]): boolean {
  if (!app || app.id !== SONAR_APP_ID || typeof app.slug !== "string") return false;
  return SONAR_APP_SLUGS.has(app.slug);
}

export function gateFor(checks: Check[], revision: string) {
  const latest = checks
    .filter(
      (check) =>
        isOfficialSonarApp(check.app) &&
        check.head_sha === revision &&
        /sonar(quality|qube|cloud)/i.test(check.name),
    )
    .sort((a, b) => b.id - a.id)[0];
  if (!latest || latest.status !== "completed") return { status: "pending" };
  return { status: latest.conclusion === "success" ? "passed" : "blocked", url: latest.details_url };
}

export function combinedGate(checks: Check[], sha: string): "passed"|"pending"|"blocked" {
  const sonar = gateFor(checks, sha);
  const ci = checks.filter(c => c.head_sha === sha && c.name === "test"
    && c.app?.id === 15368 && c.app.slug === "github-actions").sort((a,b) => b.id - a.id)[0];
  if (sonar.status === "blocked" || (ci?.status === "completed" && ci.conclusion !== "success")) return "blocked";
  return sonar.status === "passed" && ci?.status === "completed" ? "passed" : "pending";
}

// Explicit read-only command. The routine local rehearsal never contacts GitHub.
export function review(runDir: string, repository: string, revision: string) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !/^[a-f0-9]{40}$/.test(revision)) {
    throw new Error("Expected owner/repo and a full commit SHA");
  }
  const branch = JSON.parse(readFileSync(join(runDir, "branch.json"), "utf8"));
  if (branch.commit !== revision) throw new Error("Check the exact local review commit");
  const evidence = JSON.parse(readFileSync(join(runDir, "result.json"), "utf8"));
  const candidate = readCandidate();
  if (evidence.mode !== "live" || !evidence.after?.ok || evidence.fingerprint !== candidate.fingerprint) {
    throw new Error("Requires a successful live repair of the current candidate");
  }
  const gitFile = (path: string) => execFileSync(executable("git"), ["show", revision + ":sample/" + path],
    { encoding: "utf8", windowsHide: true }).replaceAll("\r\n", "\n");
  const expected = proposeFix(candidate, "dist/format.js");
  if (!isDeepStrictEqual(JSON.parse(gitFile("package.json")), expected.manifest) ||
      gitFile("src/index.ts") !== candidate.sources.index ||
      gitFile("src/format.ts") !== candidate.sources.format ||
      gitFile("consumer.mjs") !== candidate.consumer) {
    throw new Error("Commit does not match the tested release candidate");
  }
  const path = "repos/" + repository + "/commits/" + revision + "/check-runs?per_page=100";
  const response = JSON.parse(execFileSync(executable("gh"), ["api", path], {encoding: "utf8", timeout: 30_000, windowsHide: true}));
  const gate = gateFor(response.check_runs, revision);
  const status = combinedGate(response.check_runs, revision);
  return { revision, repository, ...gate, status, readyForHumanReview: status === "passed" };
}
