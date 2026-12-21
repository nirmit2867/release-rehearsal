import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function escapeHtml(value: unknown) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
export function renderReport(folder: string) {
  const read = (file: string) => readFileSync(join(folder, file), "utf8");
  const result = JSON.parse(read("result.json"));
  const gate = existsSync(join(folder, "gate.json")) ? JSON.parse(read("gate.json")) : null;
  const history = read("events.jsonl").trim().split("\n").map(line => JSON.parse(line));
  const resumed = history.find(entry => entry.event === "resume");
  const verified = result.after?.ok;
  const message = result.before.ok ? "No packaging change needed" :
    verified ? "The repaired package passed a clean install" : "The consumer is still blocked";
  const next = gate?.readyForHumanReview ? "Review the change on the checked commit." :
    verified ? "Review the proposed manifest. CI and SonarQube clearance is required before merge." :
    result.before.ok ? "Confirm the quality gate on this release." : "Investigate the consumer failure before release.";
  const time = (s: string) => escapeHtml(s.slice(11,19));
  const rows = history.filter(entry => entry.event !== "checkpoint" || entry.next?.length)
    .map(entry => '<li><time>' + time(entry.at) + '</time><span>' + escapeHtml(entry.event) +
      '</span><b>' + escapeHtml(entry.next?.join(", ") ?? "") + '</b></li>').join("");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Release Rehearsal · Morning report</title>
<style>
*{box-sizing:border-box}body{background:#f6f5ef;color:#152e2b;margin:0 auto;padding:4vw;max-width:1100px;font:16px/1.55 system-ui}
header,li,footer{display:flex;gap:1rem;flex-wrap:wrap;align-items:center;justify-content:space-between}
header,footer{border-block:1px solid #94a49c;padding:14px 0}header strong{font-size:19px;letter-spacing:-.6px}
small,time,b,code,nav{font:13px/1.6 Consolas,monospace}small{letter-spacing:.06em;text-transform:uppercase}
h1{font:normal clamp(38px,5vw,66px)/1.07 Georgia,serif;letter-spacing:-.04em;margin:34px 0 12px}
h2{font-size:18px;margin:0 0 .6rem}a{color:#006358;text-underline-offset:.23em}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin:2rem 0}
article{background:white;padding:1.4rem;border-radius:12px;min-width:0}article p,code{overflow-wrap:anywhere}
.tag{padding:4px 10px;border-radius:6px;background:#ffe2aa;color:#593800}.pass{background:#c7efdb;color:#154f3d}
ol{padding:0}li{border-top:1px solid #d4d9d5;padding:8px 0}li span{flex:1}time,footer{color:#4c635e}
footer{margin-top:28px}nav a{margin-right:16px}@media(max-width:620px){.grid{grid-template-columns:1fr}}
</style>
<header><strong>Release Rehearsal</strong><small>Morning report · ${escapeHtml(history[0].at.slice(0,10))} UTC</small>
<small class="tag">${result.mode === "offline" ? "Offline test · scripted replies" : "Live · Tirion × Omega"}</small></header>
<main><h1>${message}</h1><p>${next}</p>
<div class="grid"><article><small>Original tarball</small><h2>Consumer exit ${escapeHtml(result.before.exit)}</h2>
<code>${escapeHtml(result.before.detail)}</code><p>${escapeHtml(result.before.files.join(" · "))}</p><a href="before.json">Original evidence</a></article>
<article><small>After review</small><h2>${result.before.ok ? "No retest needed" : verified ? "Clean install passed" : "No verified repair"}</h2>
<code>${escapeHtml(result.after?.detail ?? "No change applied")}</code><p>${result.after ? escapeHtml(result.after.files.join(" · ")) : ""}</p>
${result.after ? '<a href="package.json">Proposed manifest</a> · <a href="after.json">Retest</a>' : ""}</article></div>
<p><span class="tag ${gate?.readyForHumanReview ? "pass" : ""}">CI and SonarQube · ${escapeHtml(gate?.status ?? "pending")}</span>
${gate ? '<a href="gate.json">Commit evidence</a>' : "Local run only"}</p>
<h2>Run history · UTC</h2>
${resumed ? "<p>Recovered at " + time(resumed.at) + " · next step " + escapeHtml(resumed.next) + "</p>" : ""}
<ol>${rows}</ol></main>
<footer><nav><a href="events.jsonl">Event log</a><a href="result.json">Result</a></nav>
<code>Candidate ${escapeHtml(result.fingerprint.slice(0,12))}</code></footer></html>`;
  writeFileSync(join(folder, "report.html"), html);
}
