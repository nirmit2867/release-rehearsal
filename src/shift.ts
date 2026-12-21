import { renderReport } from "./report.ts";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { review } from "./gate.ts";
import { reconcile } from "./automation.ts";
import { executable } from "./executable.ts";
import { scenarioCandidate, scenarios } from "./artifact.ts";
import { runSchedule, type Config, type Hooks } from "./scheduler.ts";
import { ledger, usage } from "./model.ts";
import { morning } from "./morning.ts";

const [operation, id, ...args] = process.argv.slice(2);
if (!/^[a-z0-9][a-z0-9_-]{0,55}$/i.test(id ?? "")) throw new Error("Supply a short alphanumeric run ID.");
const folder = join("runs", id);
const json = (file:string) => JSON.parse(readFileSync(file,"utf8"));

function settings(): Config {
  if (args.includes("--resume")) {
    if (args.length !== 1) throw new Error("Resume uses saved options");
    const saved = json(join(folder,"state.json")).config;
    if (saved.id !== id) throw new Error("Shift ID changed");
    return saved;
  }
  const offline = args.includes("--offline");
  const short = args.includes("--short");
  const suite = args.includes("--suite");
  const drill = args.includes("--drill");
  const publish = args.includes("--publish");
  if (id.length > 36 || args.some(arg => !["--offline","--short","--suite","--publish","--drill"].includes(arg))
      || (suite && !offline) || (publish && offline) || (drill && !offline && !short)) {
    throw new Error("Use a short ID with --offline [--suite], --short or --publish");
  }
  mkdirSync(folder);
  return {id,offline,drill,publish,model:offline ? undefined : (process.env.RR_MODEL || "gemini-3.5-flash-lite"),
    scenarios:suite ? scenarios.slice(1) : ["sample"],budget:offline ? 0 : short ? 3 : 10,
    durationMs:short ? 5000 : offline ? 0 : 7*3600000, intervalMs:short ? 5000 : 900000};
}

function createWorker(config:Config): Hooks["worker"] {
  return async ({scenario,run,resume,remaining}) => {
    const dir = join("runs",run);
    const restoring = resume && existsSync(join(dir,"run.json"));
    const drill = config.drill && !restoring;
    const command = restoring ? ["resume",run] : ["run",run,"--scenario="+scenario,"--budget="+remaining,
      ...(config.offline ? ["--offline"] : []),...(drill ? ["--drill"] : [])];
    const child = spawn(process.execPath,["src/cli.ts", ...command],{
      windowsHide:true,timeout:720000,env:{...process.env,RR_MODEL:config.model ?? ""},
      stdio:["ignore","pipe","inherit"]
    });
    let tail = "";
    child.stdout.on("data", data=>{
      process.stdout.write(data);
      tail = (tail+data).slice(-1024);
      if (drill && tail.includes("drill.pause")) child.kill("SIGKILL");
    });
    const [exit] = await once(child,"exit");
    const requests = usage(dir);
    if (exit !== 0) {
      const last = ledger(dir).at(-1)?.kind;
      if (["daily","failure","budget"].includes(last)) {
        const reason = last === "daily" ? "Daily quota reached" : last === "budget" ? "Budget exhausted" : "Provider unavailable";
        return {outcome:last === "failure" ? "failed" : "blocked", requests, reason};
      }
      throw new Error("Unexpected worker exit");
    }
    const result = json(join(dir,"result.json"));
    if (result.fingerprint !== scenarioCandidate(scenario).fingerprint) throw new Error("Source changed");
    return {requests, outcome:result.before.ok ? "healthy" : result.after?.ok ? "verified" : "blocked"};
  };
}

async function shift() {
  const lock = createServer(socket=>socket.destroy());
  lock.listen((process.platform === "win32" ? "\\\\.\\pipe\\" : "\0") + "rr-shift-"+id);
  await once(lock,"listening");
  try {
    const config = settings();
    await runSchedule(folder,config,{
      snapshot:scenario=>({
        fingerprint:scenarioCandidate(scenario).fingerprint,
        revision:execFileSync(executable("git"),["rev-parse","HEAD"],{encoding:"utf8",windowsHide:true}).trim()
      }),
      worker:createWorker(config),
      usage:run=>usage(join("runs",run)),
      review:async pass=>{
        if (config.offline) return {gate:"local"};
        if (pass.outcome!=="verified" || pass.scenario!=="sample") return {gate:"held"};
        try { return reconcile(pass.run,config.publish); }
        finally { renderReport(join("runs",pass.run)); }
      },
      report:(passes,start,finished)=>{
        morning(folder,config,passes,start,finished);
        if (finished) {
          console.table(passes.map(({scenario,outcome,gate,requests,recovered,reused})=>({scenario,outcome,gate,requests,recovered,reused})));
          if (passes.some(p=>p.outcome==="failed" || p.reason || p.gate==="unavailable")) process.exitCode=1;
        }
      }
    });
  } finally { lock.close(); }
}


if (operation === "shift") await shift();
else if (operation === "gate") {
  const gate = review(folder, args[0] ?? "", args[1] ?? "");
  writeFileSync(join(folder, "gate.json"), JSON.stringify({ ...gate, checked: new Date().toISOString() }, null, 2));
  renderReport(folder);
  console.log(gate);
  if (!gate.readyForHumanReview) process.exitCode = 1;
} else throw new Error("Use shift ID [--offline] or gate ID OWNER/REPO COMMIT");
