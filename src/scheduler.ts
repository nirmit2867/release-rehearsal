import * as fs from "node:fs";
import * as path from "node:path";

export type Config = {
  id: string;
  offline: boolean;
  intervalMs: number;
  durationMs: number;
  scenarios: string[];
  budget: number;
  model?: string;
  publish?: boolean;
  drill?: boolean;
  portfolio?: boolean;
};

export type Result = {
  outcome: "healthy" | "verified" | "blocked" | "failed";
  requests: number;
  reason?: string;
};

export type Pass = Result & {
  started: string;
  ended: string;
  run: string;
  scenario: string;
  fingerprint: string;
  revision: string;
  gate: string;
  pr?: string;
  sha?: string;
  reused: boolean;
  slot: number;
  recovered: boolean;
};

export type Hooks = {
  snapshot: (scenario: string) => { fingerprint: string; revision: string };
  worker: (input: { run: string; scenario: string; resume: boolean; remaining: number }) => Promise<Result>;
  review: (pass: Pass) => Promise<{ gate: string; pr?: string; sha?: string }>;
  report: (passes: Pass[], started: number, finished: boolean) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  localProbe?: (scenario:string)=>boolean;
  usage?: (run: string) => number;
};

type State = {
  config: Config;
  originalStart: number;
  inFlightSlot?: number;
  finished?: boolean;
  passes: Pass[];
  inFlightKey: string | null;
};

function atomicWriteFile(filePath: string, content: string): void {
  const tmpPath = `${filePath}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmpPath, content, "utf-8");
  fs.renameSync(tmpPath, filePath);
}

export async function runSchedule(folder: string, config: Config, hooks: Hooks): Promise<void> {
  if (!(config.intervalMs > 0 && config.durationMs >= 0 && config.budget >= 0)) throw new Error("Invalid schedule");
  if (config.portfolio && config.durationMs && config.scenarios.length!==1+Math.floor(config.durationMs/config.intervalMs)) {
    throw new Error("The release queue must cover every slot");
  }
  const getNow = hooks.now || (() => Date.now());
  const doSleep = hooks.sleep || ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const statePath = path.join(folder, "state.json");
  const jsonlPath = path.join(folder, "shift.jsonl");

  let state: State;
  if (fs.existsSync(statePath)) {
    const raw = fs.readFileSync(statePath, "utf-8");
    state = JSON.parse(raw);
    if (JSON.stringify(state.config) !== JSON.stringify(config)) {
      throw new Error("Config mismatch");
    }
  } else {
    state = {
      config,
      originalStart: getNow(),
      passes: [],
      inFlightKey: null,
    };
  }

  const saveStateAndReport = () => {
    atomicWriteFile(statePath, JSON.stringify(state, null, 2));
    const lines = state.passes.map((p) => JSON.stringify(p)).join("\n");
    atomicWriteFile(jsonlPath, lines ? lines + "\n" : "");
    hooks.report([...state.passes], state.originalStart, !!state.finished);
  };

  saveStateAndReport();

  const totalSlots = Math.floor(config.durationMs / config.intervalMs);
  if (state.finished) return;
  const currentSlot = () => Math.min(totalSlots, Math.floor((getNow() - state.originalStart) / config.intervalMs));
  let slot = state.inFlightSlot ?? Math.max(0, currentSlot());

  while (slot <= totalSlots) {
    const targetTime = state.originalStart + slot * config.intervalMs;
    const currentNow = getNow();
    if (targetTime > currentNow) {
      await doSleep(targetTime - currentNow);
    }

    if (!state.inFlightKey) slot = Math.max(slot, currentSlot());
    const scheduled = config.portfolio && totalSlots>0 ? [config.scenarios[slot]] : config.scenarios;
    for (const scenario of scheduled) {
      let runId = `${config.id}-${slot}-${scenario}`;
      if (state.passes.some((p) => p.slot === slot && p.scenario === scenario)) {
        continue;
      }

      const snap = hooks.snapshot(scenario);
      const passStart = getNow();
      let outcome: Result["outcome"] = "healthy";
      let requests = 0;
      let reason: string | undefined;
      let reused = false;
      let recovered = false;

      const cached = [...state.passes].reverse().find(
        (p) => p.scenario === scenario && p.fingerprint === snap.fingerprint && p.outcome !== "failed" && !p.reason
      );

      const totalUsed = state.passes.reduce((sum, p) => sum + p.requests, 0);
      const exhausted = state.passes.some(p=>p.reason === "Daily quota reached");
      const remaining = exhausted ? 0 : Math.max(0,config.budget - totalUsed);
      const probe = hooks.localProbe?.(scenario);

      if (cached) {
        runId = cached.run;
        reused = true;
        outcome = cached.outcome;
        requests = 0;
        reason = cached.reason;
      } else if (!config.offline && !probe && exhausted) {
        outcome = "blocked";
        reason = "Daily quota reached";
      } else if (!config.offline && !probe && remaining <= 0) {
        outcome = "blocked";
        requests = 0;
        reason = "Budget exhausted";
      } else {
        const isResume = state.inFlightKey === runId;
        state.inFlightKey = runId;
        state.inFlightSlot = slot;
        recovered = isResume;
        atomicWriteFile(statePath, JSON.stringify(state, null, 2));

        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await hooks.worker({ run: runId, scenario, resume: isResume || attempt > 0, remaining });
            outcome = res.outcome;
            requests = hooks.usage?.(runId) ?? res.requests;
            reason = res.reason;
            recovered = recovered || attempt > 0;
            break;
          } catch {
            requests = hooks.usage?.(runId) ?? 0;
            outcome = "failed";
            reason = "Worker stopped before completing verification";
          }
        }
      }

      const pass: Pass = {
        outcome,
        requests,
        reason,
        started: new Date(passStart).toISOString(),
        ended: new Date(getNow()).toISOString(),
        run: runId,
        scenario,
        fingerprint: snap.fingerprint,
        revision: snap.revision,
        gate: "",
        reused,
        slot,
        recovered,
      };

      try {
        const rev = await hooks.review({ ...pass });
        pass.gate = pass.outcome !== "verified" && rev.gate === "passed" ? "held" : rev.gate;
        if (rev.pr) pass.pr = rev.pr;
        if (rev.sha) pass.sha = rev.sha;
      } catch {
        pass.gate = "unavailable";
      }

      pass.ended = new Date(getNow()).toISOString();
      state.inFlightKey = null;
      delete state.inFlightSlot;
      state.passes.push(pass);
      saveStateAndReport();
    }

    slot = Math.max(slot + 1, currentSlot());
  }
  state.finished = true;
  saveStateAndReport();
}
