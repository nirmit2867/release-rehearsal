import { renderReport } from "./report.ts";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { review } from "./gate.ts";

const [operation, id, ...args] = process.argv.slice(2);
if (!/^[a-z0-9][a-z0-9_-]{0,55}$/i.test(id ?? "")) throw new Error("Supply a short alphanumeric run ID.");
const folder = join("runs", id);
const ledger = join(folder, "shift.jsonl");
type Pass = { started: string; ended: string; run: string; outcome: string; fingerprint: string };
const iso = () => new Date().toISOString();

function writeReport(passes: Pass[], offline: boolean) {
  const lines = [
    "# Morning handover · " + id, "",
    offline ? "**Offline test · scripted replies**" : "**Live shift · Tirion and Omega**", "",
    "From " + passes[0].started + " to " + passes.at(-1)!.ended + " UTC", "",
    "## Needs attention", "",
    "Local checks cannot authorize a merge. Review any proposed manifest and verify the exact commit with SonarQube.", "",
    "| Candidate | Latest result | Checks | First seen | Last seen | Evidence |",
    "|---|---|---:|---|---|---|"
  ];
  const groups = new Map<string, Pass[]>();
  for (const pass of passes) {
    const key = pass.fingerprint + pass.outcome;
    const group = groups.get(key) ?? [];
    group.push(pass);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const last = group.at(-1)!;
    lines.push("| " + last.fingerprint.slice(0,10) + " | " + last.outcome + " | " + group.length +
      " | " + group[0].started + " | " + last.ended + " | [run](../" + last.run + "/report.html) |");
  }
  lines.push("", "[All pass timestamps and outcomes](shift.jsonl)", "");
  const report = join(folder, "morning.md");
  writeFileSync(report + ".tmp", lines.join("\n"));
  renameSync(report + ".tmp", report);
}

function runPass(index: number, offline: boolean): Pass {
  const run = id + "-" + index;
  const started = iso();
  const child = spawnSync(process.execPath, ["src/cli.ts", "run", run, ...(offline ? ["--offline"] : [])],
    { stdio: "inherit", windowsHide: true, timeout: 12 * 60_000 });
  const result = join("runs", run, "result.json");
  let outcome = "Failed · inspect run events";
  let fingerprint = "unknown";
  if (child.status === 0 && existsSync(result)) {
    const data = JSON.parse(readFileSync(result, "utf8"));
    fingerprint = data.fingerprint;
    if (data.before.ok) outcome = "Consumer passed · no repair";
    else if (data.after?.ok) outcome = "Repair verified · gate pending";
    else outcome = "Blocked · consumer failed";
  }
  return { started, ended: iso(), run, outcome, fingerprint };
}

async function shift() {
  if (id.length > 40) throw new Error("Shift ID must be 40 characters or fewer");
  const offline = args.includes("--offline");
  if (args.some(arg => arg !== "--offline")) throw new Error("Unsupported shift option");
  const passes: Pass[] = [];
  mkdirSync(folder);
  const start = Date.now();
  const finish = start + (offline ? 0 : 7 * 3_600_000);
  const interval = 15 * 60_000;
  // Run at both endpoints, including a real check after seven hours.
  for (let due = start; due <= finish; due += interval) {
    await delay(Math.max(0, due - Date.now()));
    const pass = runPass(passes.length + 1, offline);
    appendFileSync(ledger, JSON.stringify(pass) + "\n");
    passes.push(pass);
    writeReport(passes, offline);
    if (passes.length >= 3 && passes.slice(-3).every(p => p.outcome.startsWith("Failed"))) {
      throw new Error("Three successive worker errors. Check Tirion and the run logs.");
    }
  }
  if (passes.some(p => p.outcome.startsWith("Failed"))) process.exitCode = 1;
}

if (operation === "shift") await shift();
else if (operation === "gate") {
  const gate = review(folder, args[0] ?? "", args[1] ?? "");
  writeFileSync(join(folder, "gate.json"), JSON.stringify({ ...gate, checked: iso() }, null, 2));
  renderReport(folder);
  console.log(gate);
  if (!gate.readyForHumanReview) process.exitCode = 1;
} else throw new Error("Use shift ID [--offline] or gate ID OWNER/REPO COMMIT");
