import http from "node:http";
import fs from "node:fs";
import path from "node:path";


import {jobFor} from "./catalog.ts";
import type {Audit} from "./audit.ts";

export interface Event {
  at: string;
  event: string;
  next?: string[];
  step?: number;
  agent?: string;
}

export interface EvidenceDetail {
  files: string[];
  detail: string;
  ok: boolean;
  integrity: string;
}

export interface Run {
  id: string;
  mode: "live" | "offline";
  scenario: string;
  start: string;
  end: string;
  status: "running" | "verified" | "healthy" | "failed" | "blocked";
  gate: string;
  pr?: string;
  sha?: string;
  requests: number;
  model?: string;
  kind?: string;
  events: Event[];
  audit?: Audit;
  before?: EvidenceDetail;
  after?: EvidenceDetail;
}

export interface Pass {
  run: string;
  started: number;
  ended: number;
  scenario: string;
  outcome: string;
  gate: string;
  revision: string;
  fingerprint: string;
  requests: number;
  reused: boolean;
  recovered: boolean;
  pr?: string;
  sha?: string;
  reason?: string;
  slot?: number;
}

export interface Shift {
  id: string;
  offline: boolean;
  started: number;
  budget: number;
  durationMs: number;
  intervalMs: number;
  passes: Pass[];
  active: string | null;
  finished: boolean;
  portfolio: boolean;
  planned:number;
}

const ALLOWED_EVIDENCE_FILES = new Set([
  "morning.html", "morning.md", "evidence.json", "shift.jsonl",
  "report.html", "events.jsonl", "before.json", "after.json",
  "result.json", "gate.json", "package.json"
]);

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jsonl": "text/plain; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8"
};

function safeReadJson(filePath: string): any {
  try {
    if (fs.existsSync(filePath) && !fs.lstatSync(filePath).isSymbolicLink()) {
      return JSON.parse(fs.readFileSync(filePath, "utf-8"));
    }
  } catch {}
  return null;
}

function parseJsonl(filePath: string): any[] {
  try {
    if (fs.existsSync(filePath) && !fs.lstatSync(filePath).isSymbolicLink()) {
      return fs.readFileSync(filePath, "utf-8")
        .split("\n")
        .map(l => l.trim())
        .filter(Boolean)
        .map(l => { try { return JSON.parse(l); } catch { return null; } })
        .filter(Boolean);
    }
  } catch {}
  return [];
}

function scanRunsAndShifts(root: string): { runs: Run[]; shifts: Shift[] } {
  const runsDir = path.join(root, "runs");
  const runs: Run[] = [];
  const shifts: Shift[] = [];
  if (!fs.existsSync(runsDir)) return { runs, shifts };

  let entries: string[] = [];
  try {
    entries = fs.readdirSync(runsDir);
  } catch {
    return { runs, shifts };
  }

  for (const id of entries) {
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) continue;
    const dir = path.join(runsDir, id);
    try {
      const stat = fs.lstatSync(dir);
      if (!stat.isDirectory() || stat.isSymbolicLink()) continue;
    } catch {
      continue;
    }

    const runJson = safeReadJson(path.join(dir, "run.json"));
    const resultJson = safeReadJson(path.join(dir, "result.json"));
    const gateJson = safeReadJson(path.join(dir, "gate.json"));
    const stateJson = safeReadJson(path.join(dir, "state.json"));
    const beforeJson = safeReadJson(path.join(dir, "before.json"));
    const afterJson = safeReadJson(path.join(dir, "after.json"));

    if (runJson || resultJson || gateJson || fs.existsSync(path.join(dir, "events.jsonl"))) {
      const rawEvents = parseJsonl(path.join(dir, "events.jsonl"));
      const events: Event[] = rawEvents.map(e => ({
        at: String(e.at || ""),
        event: String(e.event || ""),
        ...(Array.isArray(e.next) ? { next: e.next.map(String) } : {}),
        ...(typeof e.step === "number" ? { step: e.step } : {}),
        ...(typeof e.agent === "string" ? { agent: e.agent } : {})
      }));

      const reqLines = parseJsonl(path.join(dir, "requests.jsonl"));
      for (const r of reqLines) events.push({at:String(r.at),event:"model."+String(r.kind),agent:String(r.agent)});
      events.sort((a,b)=>a.at.localeCompare(b.at));
      const requests = reqLines.filter(r => r.kind === "attempt").length;

      const filterEv = (raw: any): EvidenceDetail | undefined => {
        if (!raw || typeof raw !== "object") return undefined;
        return {
          files: Array.isArray(raw.files) ? raw.files.map(String) : [],
          detail: String(raw.detail || ""),
          ok: Boolean(raw.ok),
          integrity: String(raw.integrity || "")
        };
      };

      const modeVal = resultJson?.mode ?? (runJson?.offline ? "offline" : "live");
      const scenario = String(runJson?.scenario || "sample");
      const job=jobFor(scenario);
      const raw = resultJson?.audit;
      const audit:Audit|undefined=job && raw && Array.isArray(raw.findings) ? {
        name:job.pair.name,baseline:job.pair.base.version,candidate:job.pair.rc.version,phase:job.phase,
        hold:Boolean(raw.hold),counts:raw.counts.slice(0,2).map(Number),
        findings:raw.findings.slice(0,100).map((f:any)=>({check:String(f.check),level:f.level,baseline:String(f.baseline),candidate:String(f.candidate)})),
        advisory:raw.advisory?{action:raw.advisory.action,priority:raw.advisory.priority,error:raw.advisory.error,source:raw.advisory.source}:undefined
      }:undefined;
      const statusVal = audit ? (audit.hold||audit.advisory?.error?"blocked":"healthy") : resultJson?.before?.ok ? "healthy" : resultJson?.after?.ok ? "verified"
        : resultJson ? "blocked" : events.at(-1)?.event === "failed" ? "failed" : "running";

      runs.push({
        id,
        mode: modeVal === "live" ? "live" : "offline",
        scenario,audit,
        start: String(runJson?.start || events.at(0)?.at || new Date(0).toISOString()),
        end: String(runJson?.end || events.at(-1)?.at || new Date(0).toISOString()),
        status: statusVal,
        gate:job?"read-only":String(gateJson?.gate || gateJson?.status || (modeVal === "offline" ? "local" : "pending")),
        ...(gateJson?.pr ? { pr: String(gateJson.pr) } : {}),
        ...(gateJson?.sha || gateJson?.revision ? { sha: String(gateJson.sha || gateJson.revision) } : {}),
        requests,
        model:runJson?.model, kind:resultJson?.kind,
        events,
        ...(filterEv(resultJson?.before || beforeJson) ? { before: filterEv(resultJson?.before || beforeJson) } : {}),
        ...(filterEv(resultJson?.after || afterJson) ? { after: filterEv(resultJson?.after || afterJson) } : {})
      });
    }

    if (stateJson) {
      const cfg = stateJson.config || {};
      const passes: Pass[] = Array.isArray(stateJson.passes) ? stateJson.passes.map((p: any) => ({
        run: String(p.run || ""),
        started: Date.parse(p.started),
        ended: Date.parse(p.ended),
        scenario: String(p.scenario || ""),
        outcome: String(p.outcome || ""),
        gate: String(p.gate || ""),
        revision: String(p.revision || ""),
        fingerprint: String(p.fingerprint || ""),
        requests: Number(p.requests || 0),
        reused: Boolean(p.reused),
        recovered: Boolean(p.recovered),
        ...(p.pr ? { pr: String(p.pr) } : {}),
        ...(p.sha ? { sha: String(p.sha) } : {}),
        ...(p.reason ? { reason: String(p.reason) } : {}),
        ...(typeof p.slot === "number" ? { slot: p.slot } : {})
      })) : [];

      shifts.push({
        id: String(cfg.id || id),
        offline: Boolean(cfg.offline),
        started: Number(stateJson.originalStart || 0),
        durationMs:Number(cfg.durationMs), intervalMs:Number(cfg.intervalMs),
        budget: Number(cfg.budget || 0),
        passes,
        active: stateJson.inFlightKey ? String(stateJson.inFlightKey) : null,
        portfolio:Boolean(cfg.portfolio),planned:cfg.scenarios?.length??0,
        finished: Boolean(stateJson.finished)
      });
    }
  }

  runs.sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
  shifts.sort((a, b) => b.started - a.started);
  return { runs, shifts };
}

export function createDashboard(root: string): http.Server {
  return http.createServer((req, res) => {
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'; object-src 'none'");
    const host = (req.headers.host || "").split(":")[0];
    if (host !== "127.0.0.1" && host !== "localhost") {
      res.writeHead(403, { "Content-Type": "text/plain" });
      res.end("Forbidden Host");
      return;
    }

    if (req.method !== "GET") {
      res.writeHead(405, { "Content-Type": "text/plain" });
      res.end("Method Not Allowed");
      return;
    }

    const urlPath = (req.url || "/").split("?")[0];

    if (urlPath === "/api/runs") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      });
      res.end(JSON.stringify(scanRunsAndShifts(root)));
      return;
    }

    const staticFiles: Record<string, string> = {
      "/": "web/index.html",
      "/index.html": "web/index.html",
      "/ui.js": "web/ui.js",
      "/style.css": "web/style.css",
      "/sky.svg": "web/sky.svg",
      "/timeline.js": "web/timeline.js",
      "/icons.svg": "web/icons.svg",
      "/web/index.html": "web/index.html",
      "/web/ui.js": "web/ui.js",
      "/web/style.css": "web/style.css",
      "/web/icons.svg": "web/icons.svg"
    };

    if (Object.hasOwn(staticFiles,urlPath)) {
      const relPath = staticFiles[urlPath];
      const filePath = path.join(root, relPath);
      try {
        const stat = fs.lstatSync(filePath);
        if (stat.isFile() && !stat.isSymbolicLink()) {
          const ext = path.extname(filePath);
          res.writeHead(200, {
            "Content-Type": CONTENT_TYPES[ext] || "text/plain; charset=utf-8",
            "Cache-Control": "no-store"
          });
          res.end(fs.readFileSync(filePath));
          return;
        }
      } catch {}
    }

    const evidenceMatch = urlPath.match(/^\/evidence\/([^/]+)\/([^/]+)$/);
    if (evidenceMatch) {
      const [, id, name] = evidenceMatch;
      if (!/^[a-zA-Z0-9_-]+$/.test(id) || !ALLOWED_EVIDENCE_FILES.has(name)) {
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not Found");
        return;
      }
      const runsDir = path.resolve(root, "runs");
      const targetDir = path.resolve(runsDir, id);
      const filePath = path.resolve(targetDir, name);

      if (!filePath.startsWith(targetDir + path.sep) && filePath !== targetDir) {
        res.writeHead(403, { "Content-Type": "text/plain" });
        res.end("Forbidden");
        return;
      }

      try {
        const stat = fs.lstatSync(filePath);
        const realPath = fs.realpathSync(filePath);
        const realTargetDir = fs.realpathSync(targetDir);
        if (stat.isFile() && !fs.lstatSync(targetDir).isSymbolicLink() && !stat.isSymbolicLink() && realPath.startsWith(realTargetDir + path.sep)) {
          const ext = path.extname(name);
          const headers: Record<string, string> = {
            "Content-Type": CONTENT_TYPES[ext] || "text/plain; charset=utf-8",
            "Cache-Control": "no-store"
          };
          if (name === "report.html" || ext === ".html") {
            headers["Content-Security-Policy"] = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'";
          }
          res.writeHead(200, headers);
          res.end(fs.readFileSync(realPath));
          return;
        }
      } catch {}
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
  });
}

if (import.meta.main) {
  const port = Number(process.env.PORT) || 4173;
  const server = createDashboard(process.cwd());
  server.listen(port, "127.0.0.1", () => {
    console.log(`Dashboard listening on http://127.0.0.1:${port}`);
  });
}
