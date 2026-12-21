export function timeline(run, expanded = false) {
  const events = run?.events || [];
  const labels = {
    "audit.probed": "Archive comparison complete",
    "audit.checked": "Policy decision recorded",
    start: "Workflow started",
    "consumer.before": run.before?.ok ? "Consumer passed" : "Consumer failed",
    "proposal.checked": "Manifest policy checked",
    "drill.pause": "Drill · worker interrupted",
    resume: "Resumed from checkpoint",
    "consumer.after": run.after?.ok ? "Clean install passed" : "Verification finished",
    completed: "Workflow completed",
    failed: "Workflow stopped",
    "model.attempt": "Tirion request",
    "model.success": "Model replied",
  };
  const steps = {
    review: "Reviewer · migration risk",
    inspect: "Inspector · inspect tarball",
    repair: "Reviewer · assess repair",
  };
  const filteredEvents = events.filter(
    (e) =>
      expanded ||
      (e.event === "checkpoint"
        ? steps[e.next?.[0]]
        : [
            "audit.probed",
            "audit.checked",
            "consumer.before",
            "consumer.after",
            "drill.pause",
            "resume",
            "failed",
          ].includes(e.event)),
  );
  const itemsHtml = filteredEvents
    .map((e) => {
      const time = String(e.at).slice(11, 19);
      const dotClass = "dot " + escapeHtml(e.event.replace(".", "-"));
      let label = labels[e.event] ?? e.event;
      if (e.agent) label += " · " + e.agent;
      if (e.event === "checkpoint")
        label = steps[e.next?.[0]] ?? "Checkpoint · " + (e.next?.join(", ") || "end");
      return `<li><span class="${dotClass}"></span><span class="time">${escapeHtml(time)}</span> <span class="label">${escapeHtml(label)}</span></li>`;
    })
    .join("");

  return `<div class="timeline"><ul>${itemsHtml}</ul></div>`;
}

export function fileDiff(run) {
  const before = run?.before || { files: [], ok: true, detail: "" };
  const after = run?.after || { files: [], ok: true, detail: "" };
  const kind = run?.kind;

  const beforeFiles = new Set(before.files);
  const afterFiles = new Set(run.after ? after.files : before.files);

  const added = [...afterFiles].filter((f) => !beforeFiles.has(f));
  const removed = [...beforeFiles].filter((f) => !afterFiles.has(f));
  const unchanged = [...beforeFiles].filter((f) => afterFiles.has(f));

  let filesHtml = "";
  added.forEach((f) => {
    filesHtml += `<div class="added">+ ${escapeHtml(f)}</div>`;
  });
  removed.forEach((f) => {
    filesHtml += `<div class="removed">- ${escapeHtml(f)}</div>`;
  });
  unchanged.forEach((f) => {
    filesHtml += `<div class="muted">= ${escapeHtml(f)}</div>`;
  });

  let detailHtml = escapeHtml(before.detail || "");
  if (run.after && kind === "redirect") {
    detailHtml += " · Redirect ./format corrected to ./dist/format.js";
  }

  return `<div class="files">${filesHtml}</div><div class="detail">${detailHtml}</div>`;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
