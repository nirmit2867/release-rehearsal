import { AgentWorkflowRunner, SqliteOmegaDurableTaskJournalStore, OmegaRuntime, ProviderRegistry, ToolRegistry, agentStep,
  defineWorkflow, inputStep, outputStep, tool, toolStep } from "@future-agi/omega-core";
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { repairPlan, proposeFix, rehearse, type Candidate } from "./artifact.ts";
import { modelFor, replyObject } from "./model.ts";

export async function execute(folder: string, candidate: Candidate, offline: boolean, drill: boolean, limit=4, baseModel?:string) {
  const plan = repairPlan(candidate);
  const model = modelFor(offline,{folder,limit,model:baseModel,allowedFile:plan?.addFile ?? null});
  const {path,read,save,record} = logbook(folder,model.id);
  const inspector = { id: "inspector", name: "Release inspector", model: model.id, tools: [],
    instructions: 'Compare the exported paths, types and styles to packed files. Return {"missing":"dist/path.js","reason":"one sentence"} or missing:null.' };
  const repair = { id: "repairer", name: "Manifest repair reviewer", model: model.id, tools: [],
    instructions: 'Review the inspector finding and original evidence. Propose one exact missing compiled JS, CSS or declaration file, or correct a mistyped format export to dist/format.js as {"addFile":"dist/path.js"}. For unsupported cases return {"addFile":null}.' };
  const tools = new ToolRegistry();
  tools.register(tool({
    name: "probe", description: "Pack and test the unmodified npm candidate", inputSchema: {},
    execute: async () => {
      if (!existsSync(path("before.json"))) save("before.json", rehearse(candidate));
      const before = read("before.json");
      record("consumer.before", before);
      return { ...before, manifest: candidate.manifest };
    }
  }));
  tools.register(tool({
    name: "apply", description: "Validate the suggested manifest change", inputSchema: { proposal: "string" },
    execute: async ({ proposal }) => {
      const before = read("before.json");
      const reply = typeof proposal === "string" ? replyObject(proposal) : proposal as {addFile?:string};
      const allowed = Boolean(!before.ok && plan && reply?.addFile === plan.addFile);
      if (allowed && plan) save("package.json", proposeFix(candidate, plan.addFile).manifest);
      record("proposal.checked", { allowed });
      return { allowed };
    }
  }));
  tools.register(tool({
    name: "verify", description: "Check a new tarball against the original consumer", inputSchema: {},
    execute: async () => {
      const before = read("before.json");
      let after = null;
      if (existsSync(path("package.json"))) {
        if (!plan || before.ok) throw new Error("Unexpected proposal");
        const fixed = proposeFix(candidate, plan.addFile);
        if (JSON.stringify(read("package.json")) !== JSON.stringify(fixed.manifest)) throw new Error("Proposal changed");
        if (!existsSync(path("after.json"))) save("after.json", rehearse(fixed));
        after = read("after.json");
      }
      const result = { mode: offline ? "offline" : "live", fingerprint: candidate.fingerprint,
        before, after, scenario:candidate.scenario, kind:plan?.kind ?? null, gate: "pending", readyForMerge: false };
      save("result.json", result);
      record("consumer.after", { status: after?.ok ?? "skipped", gate: result.gate });
      return result;
    }
  }));
  const workflow = defineWorkflow({ id: "release-rehearsal", name: "Release Rehearsal", steps: [
    inputStep(),
    toolStep("probe", "probe", { arguments: {} }),
    agentStep("inspect", inspector, { input: "Check this packed artifact: {{nodes.probe.content}}" }),
    agentStep("repair", repair, { input: "Finding: {{nodes.inspect.content}}. Evidence: {{nodes.probe.content}}" }),
    toolStep("apply", "apply", { arguments: {proposal: "{{nodes.repair.content}}"} }),
    toolStep("verify", "verify", { arguments: {} }),
    outputStep("final", { inputFrom: "nodes.verify.content" })
  ] }).workflow;
  await runDurable(folder,candidate.fingerprint,drill,workflow,tools,model,[inspector,repair]);
}

export function logbook(folder:string, mode:string){
  const path = (name: string) => join(folder, name);
  function record(event: string, fields: Record<string, unknown> = {}) {
    const entry = { at: new Date().toISOString(), mode, event, ...fields };
    appendFileSync(path("events.jsonl"), JSON.stringify(entry) + "\n");
    console.log(entry.at, entry.mode, event, JSON.stringify(fields));
  }
  function save(name: string, value: unknown) {
    writeFileSync(path(name + ".tmp"), JSON.stringify(value, null, 2) + "\n");
    renameSync(path(name + ".tmp"), path(name));
  }
  const read = (name: string) => JSON.parse(readFileSync(path(name), "utf8"));

  return {path,read,save,record};
}

export async function runDurable(folder:string,fingerprint:string,drill:boolean,
  workflow:Parameters<AgentWorkflowRunner["run"]>[0],tools:ToolRegistry,
  model:ReturnType<typeof modelFor>,agents:NonNullable<ConstructorParameters<typeof AgentWorkflowRunner>[0]>["agents"]){
  const {path,read,save,record}=logbook(folder,model.id);
  const store = await SqliteOmegaDurableTaskJournalStore.open(path("journal.sqlite"));
  const runner = new AgentWorkflowRunner({
    journal: { store, runId: folder.slice(5) },
    runtime: new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) }),
    agents,
    onEvent: async event => {
      if (event.kind !== "workflow.checkpointed") return;
      const point = event.checkpoint;
      if (!point || point.phase === "failed") return;
      save("checkpoint.json", point);
      record("checkpoint", { step: point.superstep, next: point.nextNodeIds });
      if (drill && point.nextNodeIds.includes("verify")) {
        record("drill.pause", { seconds: 45, pid: process.pid });
        await delay(45_000);
      }
    }
  });
  const checkpoint = existsSync(path("checkpoint.json")) ? read("checkpoint.json") : undefined;
  if (checkpoint?.phase === "finished" && existsSync(path("result.json"))) {
    store.close();
    record("completed", { recovered: true });
    return;
  }
  const input = { fingerprint, mode: model.id };
  record(checkpoint ? "resume" : "start", { next: checkpoint?.nextNodeIds, ...input });
  const run = await (checkpoint ? runner.resume(workflow, { input }, { checkpoint }) : runner.run(workflow, { input }))
    .finally(() => store.close());
  if (run.status !== "succeeded" || !existsSync(path("result.json"))) {
    record("failed", { status: run.status });
    throw new Error("Omega workflow failed: " + run.status);
  }
  record("completed");
}
