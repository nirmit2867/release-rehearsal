import { renderReport } from "./report.ts";
import { createServer } from "node:net";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readCandidate } from "./artifact.ts";
import { execute } from "./workflow.ts";

const [action, id, ...options] = process.argv.slice(2);
if (!["run", "resume"].includes(action) || !/^[a-z0-9][a-z0-9_-]{0,55}$/i.test(id ?? "")
    || options.some(arg => !["--offline", "--drill"].includes(arg)) || (action === "resume" && options.length)) {
  throw new Error("Use run ID [--offline] [--drill] or resume ID");
}
const folder = join("runs", id);
const config = join(folder, "run.json");
const candidate = readCandidate();
if (action === "run") {
  mkdirSync(folder);
  writeFileSync(config, JSON.stringify({ fingerprint: candidate.fingerprint, offline: options.includes("--offline") }));
}
const settings = JSON.parse(readFileSync(config, "utf8"));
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
    await execute(folder, candidate, settings.offline, options.includes("--drill"));
    renderReport(folder);
    writeFileSync(finished, new Date().toISOString());
  } finally {
    lock.close();
  }
}
