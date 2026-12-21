import type { Job } from "./catalog.ts";
import { probe, finish, reviewProvider } from "./audit.ts";
import { logbook, runDurable } from "./workflow.ts";
import {
  agentStep,
  defineWorkflow,
  tool,
  toolStep,
  inputStep,
  outputStep,
  ToolRegistry,
} from "@future-agi/omega-core";
import { existsSync } from "node:fs";

export async function inspect(
  folder: string,
  job: Job,
  offline: boolean,
  drill: boolean,
  limit: number,
  model?: string,
) {
  const provider = reviewProvider(folder, offline, limit, model);
  const { path, save, record } = logbook(folder, provider.id);
  const probeFile = path("probe.json");
  const migration = job.phase === "migration";
  const tools = new ToolRegistry();
  tools.register(
    tool({
      name: "compare",
      description: "Verify both archives and resolve consumer contracts",
      inputSchema: {},
      execute: async () => {
        if (!existsSync(probeFile)) save("probe.json", JSON.parse(await probe(job, offline)));
        record("audit.probed", { agent: "inspector", phase: job.phase });
        return { phase: job.phase, name: job.pair.name };
      },
    }),
  );
  tools.register(
    tool({
      name: "verify",
      description: "Apply the read-only compatibility policy",
      inputSchema: { proposal: "string" },
      execute: async ({ proposal }) => {
        const clear = finish(
          folder,
          job,
          offline,
          typeof proposal === "string" ? proposal : JSON.stringify(proposal),
        );
        record("audit.checked", { clear, agent: "policy" });
        return { clear };
      },
    }),
  );
  const reviewer = {
    id: "reviewer",
    name: "Compatibility reviewer",
    tools: [],
    model: provider.id,
    instructions: "Prioritize one migration finding for a developer. Respond with JSON only.",
  };
  const workflow = defineWorkflow({
    id: "rc-inspection",
    name: "Release candidate comparison",
    steps: [
      inputStep(),
      toolStep("compare", "compare", { arguments: {} }),
      ...(migration ? [agentStep("review", reviewer, { input: "Assess {{nodes.compare.content}}" })] : []),
      toolStep("verify", "verify", {
        arguments: { proposal: migration ? "{{nodes.review.content}}" : "{}" },
      }),
      outputStep("final", { inputFrom: "nodes.verify.content" }),
    ],
  }).workflow;
  await runDurable(folder, job.fingerprint, drill, workflow, tools, provider, [reviewer]);
}
