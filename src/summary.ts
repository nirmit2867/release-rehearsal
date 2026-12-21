import type { Audit } from "./audit.ts";

export function summarize(audits: Audit[]) {
  const groups = new Map<string, Audit[]>();
  for (const audit of audits) {
    const group = groups.get(audit.name) || [];
    group.push(audit);
    groups.set(audit.name, group);
  }

  return Array.from(groups.entries()).map(([name, group]) => {
    const latest = group[group.length - 1];
    const completedPhases = new Set(group.map((a) => a.phase)).size;
    const holds = new Map<string, number>();
    let priority = "";
    let recommendation = "";

    for (const audit of group) {
      if (audit.hold) {
        for (const finding of audit.findings) {
          if (finding.level === "review") {
            holds.set(finding.check, (holds.get(finding.check) || 0) + 1);
          }
        }
      }
      if (audit.advisory) {
        const a = audit.advisory;
        priority = audit.findings[a.priority ?? -1]?.check ?? "";
        recommendation = a.error ?? a.source + " · " + a.action;
      }
    }

    return {
      name,
      from: group[0].baseline,
      to: latest.candidate,
      checked: completedPhases,
      holds: holds.size,
      priority: priority || Array.from(holds.keys())[0] || "—",
      recommendation: recommendation || "Awaiting review",
    };
  });
}
