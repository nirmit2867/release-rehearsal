import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export type Pin = { version: string; integrity: string };
export type Pair = { name: string; paths: string[]; base: Pin; rc: Pin };
export const phases = ["import", "require", "types", "migration"] as const;
export type Phase = (typeof phases)[number];
export const catalog: Pair[] = JSON.parse(readFileSync(new URL("./pins.json", import.meta.url), "utf8"));

export const jobs = catalog.flatMap((pair) =>
  phases.map((phase) => {
    const scenario = pair.name + "-" + phase;
    const fingerprint = createHash("sha256").update(JSON.stringify({ pair, phase })).digest("hex");
    return { scenario, phase, pair, fingerprint };
  }),
);
export type Job = (typeof jobs)[number];
export function jobFor(scenario: string) {
  return jobs.find((item) => item.scenario === scenario);
}
export const portfolio = ["sample", ...jobs.map((job) => job.scenario)];
if (portfolio.length !== 29 || new Set(portfolio).size !== 29)
  throw new Error("Expected 28 distinct compatibility checks");
