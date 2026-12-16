import assert from "node:assert/strict";
import test from "node:test";
import { POST as policy } from "../app/api/policy/route";
import { POST as providerCheck } from "../app/api/provider-check/route";
import { POST as signout } from "../app/api/signout/route";
import { POST as cron } from "../app/api/cron/route";
import { POST as validate } from "../app/api/cron/validate/route";
import { GET as exportData } from "../app/api/export/[kind]/route";

process.env.APP_URL="https://dashboard.example.test";
const post=(path:string,headers:Record<string,string>={},body="version=1")=>
  new Request("https://dashboard.example.test"+path,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded",...headers},body});
const denied=(status:number)=>status===401||status===403||status===503; // never 2xx/3xx

test("admin mutation endpoints reject a missing or foreign Origin before any session lookup",async()=>{
  for (const [name,handler] of [["policy",policy],["provider-check",providerCheck],["signout",signout]] as const) {
    assert.equal((await handler(post("/api/"+name))).status,403,name+" without Origin");
    assert.equal((await handler(post("/api/"+name,{origin:"https://evil.example"}))).status,403,name+" foreign Origin");
  }
});

test("admin mutation endpoints fail closed for a same-origin request with no session",async()=>{
  for (const handler of [policy,providerCheck]) {
    const response=await handler(post("/api/x",{origin:"https://dashboard.example.test"}));
    assert.ok(denied(response.status),`unexpected ${response.status}`);
  }
});

test("scheduler endpoints reject unsigned and bearer-less requests",async()=>{
  assert.equal((await cron(post("/api/cron",{},"x"))).status,401);
  assert.equal((await cron(post("/api/cron",{authorization:"Bearer wrong"},"x"))).status,401);
  assert.equal((await validate(post("/api/cron/validate",{},"market"))).status,403);
});

test("data export requires a session",async()=>{
  const response=await exportData(new Request("https://dashboard.example.test/api/export/trades"),{params:Promise.resolve({kind:"trades"})}).catch(()=>new Response(null,{status:503}));
  assert.ok(denied(response.status),`unexpected ${response.status}`);
});
