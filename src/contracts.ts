import type { Artifact } from "./registry.ts";
import { resolveEntry } from "./resolver.ts";
import type { Pair, Phase } from "./catalog.ts";

export type Finding = {
  check: string;
  baseline: string;
  candidate: string;
  level: "ok" | "change" | "review";
};

export function compare(pair: Pair, phase: Phase, base: Artifact, rc: Artifact): Finding[] {
  const findings: Finding[] = [];

  // Check version mismatch
  if (pair.base.version !== base.manifest.version || pair.rc.version !== rc.manifest.version) {
    findings.push({
      check: "version-integrity",
      baseline: pair.base.version,
      candidate: pair.rc.version,
      level: "review",
    });
  }

  if (phase !== "migration") {
    for (const path of pair.paths) {
      const baseline = resolveEntry(pair.name, path, phase, base.files);
      const candidate = resolveEntry(pair.name, path, phase, rc.files);
      const external = phase === "types" && baseline === "missing" && candidate === "missing";
      const level =
        candidate === "missing" && !external ? "review" : candidate === baseline ? "ok" : "change";
      findings.push({
        check: path,
        baseline: external ? "No bundled types" : baseline,
        candidate: external ? "No bundled types" : candidate,
        level,
      });
    }
    return findings;
  }
  {
    const basePeers = base.manifest.peerDependencies || {};
    const rcPeers = rc.manifest.peerDependencies || {};
    for (const dep of new Set([...Object.keys(basePeers), ...Object.keys(rcPeers)])) {
      if (basePeers[dep] !== rcPeers[dep]) {
        findings.push({
          check: `peer-dependency-change:${dep}`,
          baseline: basePeers[dep] || "missing",
          candidate: rcPeers[dep] || "removed",
          level: rcPeers[dep] ? "review" : "change",
        });
      }
    }
  }

  // Check subpath exports
  const baseExports = base.manifest.exports || {};
  const rcExports = rc.manifest.exports || {};
  const paths = (map: unknown) => Object.keys(map ?? {}).filter((p) => p.startsWith("."));
  const dropped = paths(baseExports).filter((p) => !Object.hasOwn(rcExports, p));
  const added = paths(rcExports).filter((p) => !Object.hasOwn(baseExports, p));
  const summary = (list: string[]) => list.length + " · " + list.slice(0, 3).join(", ");
  if (dropped.length)
    findings.push({
      check: "Removed export keys",
      baseline: summary(dropped),
      candidate: "Absent",
      level: "review",
    });
  if (added.length)
    findings.push({
      check: "New export keys",
      baseline: "Undeclared",
      candidate: summary(added),
      level: "change",
    });
  if (base.manifest.type !== rc.manifest.type)
    findings.push({
      check: "Module format",
      baseline: base.manifest.type ?? "implicit",
      candidate: rc.manifest.type ?? "implicit",
      level: "change",
    });

  // Check engines.node
  if (base.manifest.engines?.node !== rc.manifest.engines?.node) {
    findings.push({
      check: "engines.node",
      baseline: base.manifest.engines?.node || "any",
      candidate: rc.manifest.engines?.node || "any",
      level: "review",
    });
  }

  if (!findings.length)
    findings.push({
      check: "Manifest requirements",
      baseline: "Compared",
      candidate: "Unchanged",
      level: "ok",
    });
  return findings;
}
