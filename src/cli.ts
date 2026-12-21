import { renderReport } from "./report.ts";
import { createServer } from "node:net";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scenarioCandidate } from "./artifact.ts";
import { jobFor } from "./catalog.ts";
import { execute } from "./workflow.ts";

const [action, id, ...options] = process.argv.slice(2);
if (!["run", "resume"].includes(action) || !/^[a-z0-9][a-z0-9_-]{0,55}$/i.test(id ?? "")
    || options.some(arg => !["--offline", "--drill"].includes(arg) && !/^--(scenario|budget)=[a-z0-9-]+$/.test(arg)) || (action === "resume" && options.length)) {
  throw new Error("Use run ID [--offline] [--drill] or resume ID");
}
const folder = join("runs", id);
const config = join(folder, "run.json");
const option = (key:string)=>options.find(o=>o.startsWith("--"+key+"="))?.split("=")[1];
if (action === "run") {
  const scenario = option("scenario") ?? "sample";
  const candidate = jobFor(scenario) ?? scenarioCandidate(scenario);
  const budget = Number(option("budget") ?? 4);
  if (!Number.isSafeInteger(budget) || budget<0 || budget>58) throw new Error("Invalid budget");
  const model = process.env.RR_MODEL || undefined;
  if (model && !/^gemini-[a-z0-9.-]+$/i.test(model)) throw new Error("Invalid Gemini model");
  mkdirSync(folder);
  writeFileSync(config, JSON.stringify({ scenario,budget,model,start:new Date().toISOString(),fingerprint: candidate.fingerprint, offline: options.includes("--offline") }));
}
const settings = JSON.parse(readFileSync(config, "utf8"));
const job = jobFor(settings.scenario);
const candidate = job ?? scenarioCandidate(settings.scenario ?? "sample");
if (settings.fingerprint !== candidate.fingerprint) throw new Error("Candidate changed. Start a new run.");
const finished = join(folder, "done");
if (existsSync(finished)) console.log("Already finished", folder);
else {
  // A process-owned socket releases automatically after a hard kill.
  const lock = createServer(socket => socket.destroy());
  const address = process.platform === "win32" ? "\\\\.\\pipe\\release-rehearsal-" + id : "\0release-rehearsal-" + id;
  lock.listen(address);
  await once(lock, "listening");
  try {
    if ("pair" in candidate) {
      const {inspect} = await import("./inspection.ts");
      await inspect(folder,candidate,settings.offline,options.includes("--drill"),settings.budget,settings.model);
    } else {
      await execute(folder, candidate, settings.offline, options.includes("--drill"),settings.budget,settings.model);
      renderReport(folder);
    }
    writeFileSync(finished, new Date().toISOString());
  } finally {
    lock.close();
  }
}
