import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { metered, usage, failureHint } from "../src/model.ts";

for (const daily of [true,false]) test("budget survives restart, daily exhaustion = "+daily,async t=>{
  const folder = mkdtempSync(join(tmpdir(),"rr-budget-"));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  const opts = {folder,limit:daily?3:1,allowedFile:null};
  if (daily) await assert.rejects(metered(opts,"inspector",async()=>{
    throw new Error(failureHint({stderr:"Requests per day limit exceeded"}));
  }),/Daily/);
  else assert.equal(await metered(opts,"inspector",async()=>1),1);
  await assert.rejects(metered(opts,"repairer",async()=>assert.fail()),daily?/Daily/:/Budget/);
  assert.equal(usage(folder),1);
});
