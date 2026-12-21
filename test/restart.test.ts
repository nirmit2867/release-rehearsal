import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

test("a hard kill after apply resumes at verify without repeating the probe or proposal", {timeout: 240000}, async () => {
  const id = "recovery-" + randomUUID();
  const child = spawn(process.execPath, ["src/cli.ts", "run", id, "--offline", "--drill"],
    { windowsHide:true, stdio:["ignore","pipe","inherit"], timeout: 150000 });
  const ended = once(child, "exit");
  let output = "";
  child.stdout.on("data", chunk => {
    output += chunk;
    if (output.includes("drill.pause")) child.kill("SIGKILL");
  });
  await ended;
  assert.match(output, /drill.pause/);
  const read = (name: string) => readFileSync(join("runs", id, name), "utf8");
  assert.deepEqual(JSON.parse(read("checkpoint.json")).nextNodeIds, ["verify"]);
  const resume = () => execFileSync(process.execPath, ["src/cli.ts", "resume", id],
    {encoding:"utf8", windowsHide:true, timeout:90000});
  assert.match(resume(), /completed/);
  assert.match(resume(), /Already finished/);
  const events = read("events.jsonl").trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(events.find(event => event.event === "resume").next, ["verify"]);
  for (const key of ["consumer.before","proposal.checked","consumer.after"]) {
    assert.equal(events.filter(event => event.event === key).length, 1);
  }
  const result = JSON.parse(read("result.json"));
  assert.equal(result.before.ok || result.after?.ok, true);
  assert.match(read("report.html"), /Offline test · scripted replies/);
  assert.match(read("report.html"), /Recovered at/);
  assert.equal(result.mode, "offline");
  assert.equal(result.readyForMerge, false);
  console.log("Drill evidence", id);
});
