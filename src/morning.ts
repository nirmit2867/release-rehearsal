import {summarize} from "./summary.ts";
import type {Audit} from "./audit.ts";
import { readFileSync,existsSync,writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import type { Config, Pass } from "./scheduler.ts";

export function morning(folder:string, config:Config, passes:Pass[], started:number, finished:boolean) {
  const save = (name:string, body:string)=>{
    const target = join(folder,name);
    writeFileSync(target+".tmp",body+"\n");
    renameSync(target+".tmp",target);
  };
  const latest = [...new Map(passes.map(p=>[p.scenario,p])).values()];
  const ready = latest.filter(p=>!config.offline && p.outcome==="verified" && p.gate==="passed" && p.sha && p.pr);
  const audits:Audit[]=[];
  for (const pass of latest){
    if(!/^[a-z0-9_-]+$/i.test(pass.run) || pass.gate!=="read-only")continue;
    const file=join(folder,"..",pass.run,"result.json");
    if(existsSync(file)){
      const result=JSON.parse(readFileSync(file,"utf8"));
      if(result.fingerprint===pass.fingerprint && result.audit)audits.push(result.audit);
    }
  }
  const packages=summarize(audits);
  const comparison=packages.map(p=>[p.name,p.from+" → "+p.to,p.checked+"/4",String(p.holds),p.priority,p.recommendation]);
  const labels=["Package","Upgrade","Checks","Risks","Priority","Advice"];
  const summary = {
    candidates:packages.length,planned:config.portfolio?config.scenarios.length:undefined,
    id:config.id, mode:config.offline?"Offline · scripted replies":"Live · Tirion × Omega",
    started:new Date(started).toISOString(), lastCheck:passes.at(-1)?.ended, finished,
    checks:passes.length, verified:latest.filter(p=>p.outcome==="verified").length,
    held:latest.filter(p=>["blocked","failed"].includes(p.outcome)).length,
    reused:passes.filter(p=>p.reused).length, recovered:passes.filter(p=>p.recovered).length,
    requests:passes.reduce((n,p)=>n+p.requests,0), budget:config.budget, reviewable:ready.length
  };
  const log = passes.map(({run,scenario,slot,started,ended,requests,revision,fingerprint,sha,pr,outcome,gate,reused,recovered})=>
    ({run,scenario,slot,started,ended,requests,revision,fingerprint,sha,pr,outcome,gate,reused,recovered}));
  save("evidence.json",JSON.stringify({summary,log,packages,audits},null,2));
  const next = packages.length && !ready.length ? "Compare the flagged contracts before adopting a release candidate. External packages were inspected read-only." : ready.length ? "Review the draft and confirm the checked commit before merging."
    : config.offline ? "Local exercise only. Blocked cases require a human decision."
    : "Hold release until the consumer, GitHub CI and SonarQube pass for the same proposal.";
  const rows = latest.map(p=>[p.scenario,p.outcome,p.gate,p.sha?.slice(0,10) ?? "—",p.reason ?? (p.reused?"Reused proof":p.recovered?"Recovered":"")]);
  const head = ["Candidate","Result","Gate","PR head","Notes"];
  const stats = [summary.checks+" checks",summary.verified+" verified",summary.held+" held",
    summary.requests+" / "+summary.budget+" requests",summary.reused+" reused",summary.recovered+" recovered"];
  const dates = summary.started+" → "+(summary.lastCheck ?? "Waiting for first result");
  save("morning.md",["# Morning report · "+config.id,summary.mode,dates,stats.join(" · "),next,
    comparison.length?[labels,labels.map(()=>"---"),...comparison].map(row=>"| "+row.map(s=>s.replaceAll("|","&#124;")).join(" | ")+" |").join("\n"):"",
    [head,head.map(()=>"---"),...rows].map(row=>"| "+row.join(" | ")+" |").join("\n"),
    ...ready.map(p=>p.pr),"[Evidence](evidence.json) · [Check log](shift.jsonl)"].join("\n\n"));
  const esc = (s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const cells = (row:string[])=>row.map(v=>"<td>"+esc(v)+"</td>").join("");
  const links = ready.filter(p=>p.pr?.startsWith("https://github.com/nirmit2867/release-rehearsal/pull/"))
    .map(p=>'<a href="'+esc(p.pr!)+'">Review '+esc(p.sha!.slice(0,10))+' ↗</a>').join(" ");
  save("morning.html",`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Morning report · ${esc(config.id)}</title>
<style>body{background:#0c1018;color:#eff1fb;max-width:1000px;margin:6vh auto;padding:0 5%;font:16px/1.7 'Segoe UI',sans-serif}
header,footer{display:flex;gap:1rem;flex-wrap:wrap;align-items:center;padding:20px 0;border-block:1px solid #293041}
header{justify-content:space-between}a,strong{color:#77e3be}h1{font-size:clamp(34px,5vw,58px);letter-spacing:-.045em;margin:30px 0 0}
section{padding:24px;background:linear-gradient(120deg,#21283b,#312653);border-radius:16px;margin:24px 0}
time,small{font:14px Consolas,monospace;color:#bebfdc}div{overflow:auto}table{width:100%;border-collapse:collapse;margin:12px 0 40px}
td{padding:13px 8px;border-bottom:1px solid #293041}thead{color:#a29bd9}b{display:inline-block;margin-right:20px}
@media print{body,section{background:white;color:black}time,small,a,strong,thead{color:#38445a}}</style>
<header><strong>Release Rehearsal</strong>${summary.mode} · ${finished?"Complete":"In progress"}</header>
<h1>Morning report</h1><small>${esc(config.id)} &nbsp; / &nbsp; ${esc(dates)}</small>
<section>${stats.map(s=>"<b>"+s+"</b>").join("")}<p>${next}</p>${links}</section>
${comparison.length?`<h2>Release candidates</h2><p>Static comparisons of verified npm archives. All changes require human review.</p>
<div><table><thead><tr>${cells(labels)}</tr></thead><tbody>${comparison.map(r=>"<tr>"+cells(r)+"</tr>").join("")}</tbody></table></div>`:""}
<h2>Latest results</h2><div><table><thead><tr>${cells(head)}</tr></thead><tbody>${rows.map(r=>"<tr>"+cells(r)+"</tr>").join("")}</tbody></table></div>
<footer><a href="evidence.json">Evidence JSON</a><a href="shift.jsonl">Check log</a><a href="morning.md">Markdown</a></footer></html>`);
}
