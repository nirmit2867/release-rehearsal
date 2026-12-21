import { timeline, fileDiff } from "./timeline.js";
const $ = (id) => document.getElementById(id);
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (name) => '<svg aria-hidden="true"><use href="/icons.svg#' + name + '"/></svg>';
const names = {
  sample: "Missing format export",
  "missing-js": "Missing compiled JS",
  "wrong-export": "Wrong export path",
  "missing-types": "Missing declarations",
  "missing-css": "Missing stylesheet",
  behavior: "Incorrect behavior",
  ambiguous: "Ambiguous manifest",
  healthy: "Healthy package",
};
const tone = {
  verified: "green",
  healthy: "blue",
  blocked: "gold",
  failed: "red",
  running: "purple",
  passed: "green",
};
const badge = (status) => '<span class="badge ' + (tone[status] || "") + '">' + esc(status) + "</span>";
const utc = (t) => new Date(t).toISOString().slice(11, 19);
const duration = (ms) =>
  ms >= 60000
    ? Math.floor(ms / 60000) + "m " + Math.floor((ms / 1000) % 60) + "s"
    : Math.max(0, ms / 1000).toFixed(1) + "s";
const evidence = (id, file, label) =>
  '<a target="_blank" rel="noreferrer" href="/evidence/' +
  encodeURIComponent(id) +
  "/" +
  file +
  '">' +
  esc(label) +
  " " +
  icon("external") +
  "</a>";
const query = new URLSearchParams(location.search);
let selected = query.get("run"),
  tab = "checks",
  index = 0,
  data,
  last = "";
function options() {
  const children = new Set(data.shifts.flatMap((s) => [s.active, ...s.passes.map((p) => p.run)]));
  const items = [
    ...data.shifts.map((s) => ({ ...s, shift: true })),
    ...data.runs.filter((r) => !children.has(r.id)),
  ];
  const choices = items.filter((s) => !s.id.startsWith("test-") && !s.id.startsWith("recovery-"));
  if (!choices.length) choices.push(...items);
  const current = items.find((s) => s.id === selected) ?? choices[0];
  if (!current) return null;
  if (!choices.includes(current)) choices.push(current);
  selected = current.id;
  $("history").innerHTML = choices
    .map(
      (s) =>
        "<option " +
        (s.id === selected ? "selected" : "") +
        ' value="' +
        esc(s.id) +
        '">' +
        esc(s.id) +
        " · " +
        (s.shift ? (s.offline ? "Offline" : "Live") : s.mode) +
        "</option>",
    )
    .join("");
  return current;
}
function line(p, i) {
  const run = p.detail;
  const title = names[p.scenario] ?? p.scenario;
  const sub =
    p.reason ??
    (p.reused
      ? "Reused verification"
      : p.recovered
        ? "Resumed · " +
          ({
            "wrong-export": "exports map",
            "missing-types": "types",
            "missing-css": "CSS",
            behavior: "assertions",
            ambiguous: "policy",
            healthy: "no change",
          }[p.scenario] ?? "JS module")
        : run?.before?.ok
          ? "No change needed"
          : run?.kind === "redirect"
            ? "Exports map"
            : "Consumer test");
  return `<button class="row ${index === i ? "chosen" : ""}" data-index="${i}" aria-pressed="${i === index}">
 <span class="cell"><span class="box">${icon(p.reused ? "refresh" : "cube")}</span><span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span></span>
 <span>${badge(p.outcome)}</span><time>${utc(p.started)}</time><time>${duration((p.ended || Date.now()) - p.started)}</time>${icon("next")}</button>`;
}
function info(p) {
  const run = p.detail;
  const review = /^https:\/\/github\.com\/nirmit2867\/release-rehearsal\/pull\/\d+$/.test(p.pr)
    ? '<a href="' +
      esc(p.pr) +
      '" target="_blank" rel="noreferrer">PR #' +
      esc(p.pr.split("/").pop()) +
      " " +
      icon("external") +
      "</a>"
    : "";
  return `<div class="between"><h2>Check details</h2>${badge(p.outcome)}</div>
 <h3>${esc(names[p.scenario] ?? p.scenario)}</h3>
 <div class="gate">${icon("shield")} CI &amp; SonarQube <strong>${esc(p.gate === "local" ? "Local only" : p.gate)}</strong>${review}</div>
 ${p.sha ? "<code>" + esc(p.sha.slice(0, 12)) + "</code>" : ""}
 ${p.reason ? "<p>" + esc(p.reason) + "</p>" : ""}
 ${p.reused ? "<p>Unchanged package. Reused the original consumer evidence.</p>" : ""}
 ${!run ? "" : "<h4>Package diff</h4>" + fileDiff(run) + "<h4>Agent timeline</h4>" + timeline(run)}
 ${run?.before && ["verified", "blocked", "healthy"].includes(run.status) ? evidence(run.id, "report.html", "Open run report") : ""}`;
}
function stats(passes, s) {
  const unique = passes.filter((p) => !p.reused);
  const verified = unique.filter((p) => p.outcome === "verified").length;
  const blocked = unique.filter((p) => ["blocked", "failed"].includes(p.outcome)).length;
  const requests = passes.reduce((n, p) => n + (p.requests || 0), 0);
  const reused = passes.length - unique.length;
  const list = [
    ["layers", "Checks", passes.length, reused + " reused", "purple"],
    [
      "check",
      "Repairs verified",
      verified,
      unique.filter((p) => p.outcome === "healthy").length + " healthy",
      "green",
    ],
    [
      "alert",
      "Held for review",
      blocked,
      unique.filter((p) => p.outcome === "failed").length + " failed",
      "gold",
    ],
    [
      "spark",
      "Model requests",
      requests,
      s.shift && !s.offline
        ? "of " + s.budget + " allowed"
        : s.offline || s.mode === "offline"
          ? "Offline"
          : "Recorded",
      "blue",
    ],
  ];
  $("stats").innerHTML = list
    .map(
      ([ic, label, value, note, color]) =>
        `<article><div class="cell"><span class="box ${color}">${icon(ic)}</span>${label}</div><b>${value}</b><small>${note}</small></article>`,
    )
    .join("");
}
function draw() {
  const s = options();
  if (!s) {
    $("hero").innerHTML = "<h1>No shifts yet</h1><p>Run an offline rehearsal to see the first results.</p>";
    return;
  }
  const passes = s.shift
    ? s.passes.map((p) => ({ ...p, detail: data.runs.find((r) => r.id === p.run) }))
    : [];
  const active = s.shift ? data.runs.find((r) => r.id === s.active) : s;
  if (active)
    passes.push({
      ...active,
      run: active.id,
      outcome: active.status,
      started: Date.parse(active.start),
      ended: active.status === "running" ? 0 : Date.parse(active.end),
      detail: active,
    });
  const start = s.shift ? s.started : Date.parse(s.start);
  const done = s.shift ? s.finished : s.status !== "running";
  const offline = s.shift ? s.offline : s.mode === "offline";
  const elapsed = duration((done ? passes.at(-1)?.ended || start : Date.now()) - start);
  $("links").innerHTML = s.shift
    ? evidence(s.id, "morning.html", "Morning report")
    : s.status === "running"
      ? ""
      : evidence(s.id, "report.html", "Run report");
  $("hero").innerHTML =
    `<div class="eyebrow">${icon("pulse")} ${offline ? "Offline rehearsal" : "Live rehearsal"} <span> / </span> ${esc(passes.find((p) => p.detail?.model)?.detail?.model ?? (offline ? "Omega" : "Tirion × Omega"))}</div>
 <h1>Shift overview ${badge(done ? "Complete" : "In progress")}</h1>
 <div class="meta">${icon("cube")} @rehearsal/shift-clock <i></i> ${icon("clock")} ${utc(start)} UTC · ${elapsed}</div>`;
  stats(passes, s);
  const filter = $("filter").value.toLowerCase();
  const match = (p) => !filter || p.outcome === filter;
  if (!passes[index] || !match(passes[index])) index = passes.findIndex(match);
  const p = passes[index];
  $("detail").innerHTML = p ? info(p) : "<p>No matching check.</p>";
  for (const button of $("tabs").children)
    button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
  let html = "";
  if (tab === "checks") {
    html =
      '<div class="row head"><span>Candidate</span><span>Outcome</span><span>Started</span><span>Duration</span></div>' +
      passes.map((q, i) => (match(q) ? line(q, i) : "")).join("");
  } else if (tab === "activity") {
    html = passes
      .filter(match)
      .map(
        (q) =>
          "<section><h3>" +
          esc(names[q.scenario]) +
          " · " +
          utc(q.started) +
          "</h3>" +
          (q.reused ? "Evidence reused · gate " + esc(q.gate) : timeline(q.detail, true)) +
          "</section>",
      )
      .join("");
  } else {
    html =
      '<section class="docs">' +
      (s.shift
        ? evidence(s.id, "evidence.json", "Shareable evidence") +
          evidence(s.id, "shift.jsonl", "Shift ledger") +
          evidence(s.id, "morning.md", "Morning report · Markdown")
        : "");
    if (p?.detail) {
      const r = p.detail;
      html += "<h3>" + esc(names[r.scenario]) + "</h3>" + evidence(r.id, "events.jsonl", "Workflow events");
      if (r.before) html += evidence(r.id, "before.json", "Original tarball");
      if (r.after)
        html +=
          evidence(r.id, "after.json", "Verified tarball") +
          evidence(r.id, "package.json", "Proposed manifest");
      if (r.sha) html += evidence(r.id, "gate.json", "Commit checks");
    }
    html += "</section>";
  }
  $("rows").innerHTML = html + (!p ? '<p class="empty">No checks to display.</p>' : "");
}
let refreshing = false;
async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    const response = await fetch("/api/runs", { cache: "no-store" });
    if (!response.ok) throw Error();
    const body = await response.text();
    if (body !== last) {
      data = JSON.parse(body);
      draw();
      last = body;
    }
    $("sync").classList.remove("off");
    $("sync").textContent = "Connected";
  } catch {
    $("sync").classList.add("off");
    $("sync").textContent = "Disconnected";
  } finally {
    refreshing = false;
  }
}
$("history").onchange = (e) => {
  selected = e.target.value;
  history.replaceState(null, "", "?run=" + encodeURIComponent(selected));
  index = 0;
  tab = "checks";
  $("filter").value = "";
  draw();
};
$("filter").onchange = draw;
$("tabs").onclick = (e) => {
  if (e.target.dataset.tab) {
    tab = e.target.dataset.tab;
    draw();
  }
};
$("rows").onclick = (e) => {
  const row = e.target.closest("[data-index]");
  if (row) {
    index = Number(row.dataset.index);
    draw();
    if (innerWidth < 880) $("detail").scrollIntoView({ behavior: "smooth" });
  }
};
$("reload").onclick = async () => {
  last = "";
  await refresh();
};
await refresh();
setInterval(refresh, 3500);
