import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { after, before, test } from "node:test";
import { PaperBroker, type Fill, type Order, type Position } from "../lib/alpaca";
import { database, lockedJob } from "../lib/db";
import { tradingTick } from "../lib/trading";
import { pollInbox, sendOnce, seal } from "../lib/gmail";
import { dailyReport, finalPilotReport } from "../lib/report";
import { heartbeat } from "../lib/schedule";
import { refreshExecutiveBrief } from "../lib/executive-brief";
import { pilotTimeline } from "../lib/pilot-assessment";
import { publicAssessment } from "../lib/assessment";
import { parsePolicyForm, saveDashboardPolicy } from "../lib/dashboard-policy";
import { readFamily, readOperations, readOwner, overview } from "../lib/dashboard";
import { analyzeNews, ingestNews } from "../lib/evidence";

if (!process.env.TEST_DATABASE_URL) throw new Error("Set TEST_DATABASE_URL to an isolated local PostgreSQL fixture");
const url=new URL(process.env.TEST_DATABASE_URL);
if (!process.env.TEST_DATABASE_URL || !["127.0.0.1","localhost","[::1]"].includes(url.hostname) ||
  url.pathname!=="/anchorline_test") throw new Error("Use a new loopback-only PostgreSQL database named anchorline_test.");
process.env.DATABASE_URL=url.toString();
const db=database();
const time=new Date("2026-12-15T15:00:00Z");
const session={date:"2026-12-15",open:"09:30",close:"16:00"};
const nowISO=()=>new Date().toISOString();
const publisherQuote="Northstar wins a major battery contract to supply a US manufacturer.";
const fixtureURL="https://www.globenewswire.com/news-release/fixture.html";

before(async()=>{
  const existing=await db.query("SELECT to_regclass('public.snapshots') AS present");
  assert.equal(existing.rows[0].present,null,"This integration suite requires an empty test database.");
  for (const name of (await readdir("db")).filter(file=>file.endsWith(".sql")).sort()) {
    await db.query(await readFile("db/"+name,"utf8"));
  }
});
after(async()=>{await db.end();});

test("two PostgreSQL sessions cannot run the same advisory-locked job together",async()=>{
  let enter!:()=>void;
  let release!:()=>void;
  const ready=new Promise<void>(resolve=>{enter=resolve;});
  const deblock=new Promise<void>(resolve=>{release=resolve;});
  const first=lockedJob("test-lock",99000,async()=>{enter();await deblock;return {count:1};});
  await ready;
  try {
    const second=await lockedJob("test-lock",99000,async()=>assert.fail("Concurrent job executed"));
    assert.equal(second.status,"busy");
  } finally {
    release();
  }
  assert.equal((await first).status,"ok");
  const res=await db.query("SELECT status,count(*)::int count FROM job_runs WHERE name='test-lock' GROUP BY status");
  assert.deepEqual(res.rows,[{status:"ok",count:1}]);
});

test("news to learning lifecycle verifies publisher evidence, reconciles a lost response and exits once",async t=>{
  t.mock.timers.enable({apis:["Date"],now:time});
  process.env.PAPER_EXECUTION_ENABLED="true";
  const modelEnv={GEMINI_MODEL:"gemini-3.5-flash-lite",GEMINI_API_KEY:"fixture"};
  const previous=Object.fromEntries(Object.keys(modelEnv).map(key=>[key,process.env[key]]));
  Object.assign(process.env,modelEnv);
  t.after(()=>{
    for (const [key,value] of Object.entries(previous)) {
      if (value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
    process.env.PAPER_EXECUTION_ENABLED="false";
  });
  let cash=100000;
  let holdings:Position[]=[];
  let fills:Fill[]=[];
  const orders:Order[]=[];
  const sent:string[]=[];
  t.mock.method(globalThis,"fetch",async (target:URL,init?:RequestInit)=>{
    const url=new URL(target);
    const path=url.pathname;
    if (path==="/v1beta1/news") return Response.json({news:[{id:42,
      headline:"Northstar secures battery contract",summary:"The firm announced a contract for batteries.",
      content:"",created_at:new Date(+time-60_000).toISOString(),source:"globenewswire",url:fixtureURL,symbols:["TEST"]}]});
    if (url.href===fixtureURL) return new Response(null,{status:503});
    if (url.href===fixtureURL.replace("www.","rss.")) return new Response(`<article><p>${publisherQuote}</p></article>`,
      {headers:{"content-type":"text/html"}});
    if (url.hostname==="generativelanguage.googleapis.com") {
      const request=JSON.parse(String(init?.body));
      const [item]=JSON.parse(request.contents[0].parts[0].text);
      assert.equal(item.publisherText,publisherQuote);
      assert.equal(item.feedHeadline,"Northstar secures battery contract");
      return Response.json({usageMetadata:{promptTokenCount:1000,candidatesTokenCount:500},
        candidates:[{content:{parts:[{text:JSON.stringify({claims:[{id:item.id,symbol:"TEST",
        company:"Northstar",excerpt:publisherQuote,category:"contract",direction:"up",
        confidence:95,horizon:1,risks:["Financial terms unavailable"]}]})}]}}]});
    }
    if (path==="/v2/account") return Response.json({id:"paper-fixture",cash:String(cash),equity:String(cash+holdings.reduce((n,pos)=>n+Number(pos.market_value),0)),
      buying_power:String(cash),status:"ACTIVE",currency:"USD",trading_blocked:false,account_blocked:false});
    if (path==="/v2/positions") return Response.json(holdings);
    if (path==="/v2/account/activities/FILL") return Response.json(fills);
    if (path==="/v2/calendar") return Response.json([session,{...session,date:"2026-12-16"},{...session,date:"2026-12-17"}]);
    if (path==="/v2/clock") return Response.json({timestamp:nowISO(),is_open:true,next_open:"",next_close:""});
    if (path==="/v2/stocks/snapshots") return Response.json({TEST:{latestQuote:{ap:100,bp:99.9,as:10,bs:10,t:nowISO()},
      prevDailyBar:{v:100000,vw:99,t:"2026-12-14T05:00:00Z"}}});
    if (path==="/v2/assets/TEST") return Response.json({name:"Northstar Corporation Common Stock",class:"us_equity",tradable:true,status:"active",exchange:"NASDAQ"});
    if (path==="/v2/orders:by_client_order_id") {
      const found=orders.find(item=>item.client_order_id===url.searchParams.get("client_order_id"));
      return found ? Response.json(found) : new Response(null,{status:404});
    }
    if (path==="/v2/orders" && init?.method==="POST") {
      const order=JSON.parse(String(init.body));
      const created:Order={...order,id:"order-"+orders.length,updated_at:nowISO(),created_at:nowISO(),filled_qty:"0",status:"new",
        limit_price:order.limit_price??null};
      orders.push(created);
      sent.push(order.side);
      if (order.side==="buy") throw new TypeError("Mock response loss after acceptance");
      return Response.json(created);
    }
    if (path==="/v2/orders") return Response.json(url.searchParams.get("status")==="open" ?
      orders.filter(row=>!["filled","canceled"].includes(row.status)):orders);
    if (path.startsWith("/v2/orders/") && init?.method==="DELETE") return new Response(null,{status:204});
    throw new Error("Unexpected broker fixture route");
  });

  const broker=new PaperBroker("local-mock","local-mock");
  const tick=()=>lockedJob("trading-test",99001,connection=>tradingTick(connection,broker,new Date()));
  assert.equal((await tick()).status,"ok");
  const analysis=await lockedJob("news-test",99004,async connection=>{
    const ingestion=await ingestNews(connection,broker,time);
    assert.equal(ingestion.newsObserved,1);
    return analyzeNews(connection,time);
  });
  assert.equal(analysis.status,"ok",JSON.stringify(analysis));
  if (analysis.status!=="ok") assert.fail("News processing failed");
  assert.equal(analysis.detail.verified,1);
  const signal=(await db.query("SELECT detail FROM signals")).rows[0].detail;
  assert.equal(signal.excerpt,publisherQuote);
  assert.equal(signal.url,fixtureURL);
  t.mock.timers.setTime(+time+5*60_000);
  const entry=await tick();
  assert.equal(entry.status,"ok",JSON.stringify(entry));
  assert.deepEqual(sent,["buy"]);
  assert.equal((await db.query("SELECT state FROM order_intents WHERE side='buy'")).rows[0].state,"new");

  t.mock.timers.setTime(+time+10*60_000);
  orders[0]={...orders[0],status:"partially_filled",filled_qty:"10",updated_at:nowISO()};
  fills=[{id:"fill-buy",order_id:orders[0].id,symbol:"TEST",side:"buy",qty:"10",price:"100",transaction_time:nowISO()}];
  holdings=[{symbol:"TEST",qty:"10",market_value:"1000",avg_entry_price:"100",unrealized_pl:"0",
    current_price:"100",side:"long",asset_class:"us_equity"}];
  cash=99000;
  assert.equal((await tick()).status,"ok");
  assert.deepEqual(sent,["buy"]);
  assert.equal((await db.query("SELECT qty::text FROM broker_positions WHERE symbol='TEST'")).rows[0].qty,"10");

  t.mock.timers.setTime(+time+15*60_000);
  orders[0]={...orders[0],status:"canceled",updated_at:nowISO()};
  holdings=[{...holdings[0],market_value:"950",unrealized_pl:"-50",current_price:"95"}];
  assert.equal((await tick()).status,"ok");
  assert.deepEqual(sent,["buy","sell"]);
  assert.equal(orders[1].qty,"10");

  t.mock.timers.setTime(+time+20*60_000);
  orders[1]={...orders[1],status:"filled",filled_qty:"10",updated_at:nowISO()};
  fills.push({id:"fill-sell",order_id:orders[1].id,symbol:"TEST",side:"sell",qty:"10",price:"95",transaction_time:nowISO()});
  holdings=[];
  cash=99950;
  assert.equal((await tick()).status,"ok");
  assert.equal((await tick()).status,"ok");
  assert.deepEqual(sent,["buy","sell"]);
  const result=(await db.query("SELECT pnl::float AS pnl,(outcome->>'deadlineMet')::boolean compliant FROM outcomes")).rows;
  assert.deepEqual(result,[{pnl:-50,compliant:true}]);
  assert.deepEqual((await db.query("SELECT samples,accurate,aligned FROM source_learning")).rows,[{samples:1,accurate:true,aligned:false}]);
  const score=(await overview({email:"insight@example.com",role:"investment",family_id:null})).totals;
  assert.equal(Number(score.realized),-50);
  assert.equal(Number(score.completed),1);
  assert.equal(Number(score.linked),1);
  process.env.PAPER_EXECUTION_ENABLED="false";
});

test("Gmail reservations make duplicate daily delivery idempotent in PostgreSQL",async t=>{
  process.env.EMAIL_DELIVERY_ENABLED="true";
  process.env.REPORT_TEST_RECIPIENT="controlled@example.com";
  let attempts=0;
  t.mock.method(globalThis,"fetch",async (url:string)=>{
    if (url.startsWith("https://gmail.googleapis.com/gmail/v1/users/me/messages?")) return Response.json({messages:[]});
    assert.equal(url,"https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    attempts++;
    return Response.json({id:"gmail-mocked"});
  });
  const auth={mailbox:"dedicated@example.com",access:"mocked"};
  const mail={id:"daily:2026-12-15:fixture",recipient:"controlled@example.com",subject:"Fixture report",plain:"Mocked evidence only"};
  const results=await Promise.all([sendOnce(db,auth,mail),sendOnce(db,auth,mail)]);
  assert.ok(results.includes("sent"));
  assert.equal(await sendOnce(db,auth,mail),"sent");
  assert.equal(attempts,1);
  const stored=(await db.query("SELECT status,gmail_id FROM outgoing_mail WHERE id=$1",[mail.id])).rows[0];
  assert.deepEqual(stored,{status:"sent",gmail_id:"gmail-mocked"});
  // Pin the stored send time to the fixture's clock: fills are dated 2026-12-15, and the report's "since the previous report" bound reads this row.
  await db.query("UPDATE outgoing_mail SET created_at=$2 WHERE id=$1",[mail.id,time.toISOString()]);
  process.env.EMAIL_DELIVERY_ENABLED="false";
});

test("database family queries load their scoped allocation and block both other operational roles",async()=>{
  await db.query("INSERT INTO family_allocations VALUES ('small','Small Family',.015,false)");
  const family={email:"family@example.com",role:"family" as const,family_id:"small"};
  const allocated=await readFamily(family);
  assert.equal(allocated?.name,"Small Family");
  assert.equal(allocated?.starting,1500);
  assert.equal(allocated?.assumed,false);
  await assert.rejects(()=>readOwner(family));
  await assert.rejects(()=>overview(family));
  const owner={email:"owner@example.com",role:"owner" as const,family_id:null};
  assert.equal((await readOwner(owner)).completed,1);
  await assert.rejects(()=>readFamily(owner));
});

test("inbox replays create one effective policy version",async t=>{
  const mailbox="dedicated@example.com";
  process.env.OPERATIONAL_GMAIL_ADDRESS=mailbox;
  process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,4).toString("base64");
  process.env.GOOGLE_GMAIL_CLIENT_ID="mocked-client";
  process.env.GOOGLE_GMAIL_CLIENT_SECRET="mocked-secret";
  await db.query("INSERT INTO oauth_tokens(mailbox,ciphertext) VALUES ($1,$2)",[mailbox,seal({refresh:"mocked"},mailbox)]);
  t.mock.method(globalThis,"fetch",async (target:string)=>{
    const url=new URL(target);
    if (url.hostname==="oauth2.googleapis.com") return Response.json({access_token:"mocked",expires_in:3600});
    if (url.pathname.endsWith("/messages")) {
      const filter=url.searchParams.get("q")||"";
      assert.match(filter,/from:faculty@example\.test to:dedicated@example\.com/);
      assert.match(filter,/subject:anchorline subject:pilot/);
      return Response.json({messages:[{id:"mail1"},{id:"mail2"}]});
    }
    return Response.json({id:"mail",raw:"",internalDate:String(+time)});
  });
  const verified=async()=>({ok:true as const,subject:"Policy update",content:"cash reserve = 35%",
    fingerprint:"signed-policy",messageId:"<mocked-policy@example.test>"});
  const job=()=>lockedJob("inbox-test",99002,connection=>pollInbox(connection,time,verified));
  assert.equal((await job()).status,"ok");
  assert.equal((await job()).status,"ok");
  const result=(await db.query("SELECT status FROM incoming_mail ORDER BY id")).rows;
  assert.deepEqual(result,[{status:"applied"},{status:"duplicate"}]);
  assert.equal((await db.query("SELECT count(*)::int AS n FROM policy_versions WHERE origin LIKE 'gmail:%'")).rows[0].n,1);
  const newest=(await db.query("SELECT settings FROM policy_versions ORDER BY id DESC LIMIT 1")).rows[0];
  assert.equal(newest.settings.reservePct,35);
});

test("daily report uses the broker calendar, measured fills and the controlled Gmail recipient",async t=>{
  process.env.EMAIL_DELIVERY_ENABLED="true";
  process.env.REPORT_TEST_RECIPIENT="controlled@example.com";
  let messages=0;
  t.mock.method(globalThis,"fetch",async (target:string|URL)=>{
    const url=new URL(target);
    if (url.hostname==="oauth2.googleapis.com") return Response.json({access_token:"mocked",expires_in:3600});
    if (url.hostname==="gmail.googleapis.com" && url.pathname.endsWith("/messages/send")) {
      messages++;
      return Response.json({id:"gmail-daily"});
    }
    assert.fail("Unexpected outbound request");
  });
  const nextSession={...session,date:"2026-12-16"};
  await db.query("INSERT INTO market_sessions(session_date,open_local,close_local) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
    [nextSession.date,nextSession.open,nextSession.close]);
  process.env.EMAIL_DELIVERY_ENABLED="false";
  const preview=await dailyReport(db,new PaperBroker("mock","mock"),new Date("2026-12-16T14:04:00Z"),true);
  assert.equal(preview.stage,"rendered with delivery disabled");
  assert.equal(preview.fills,2);
  assert.equal(preview.recentOutcomes,1);
  assert.equal(messages,0);
  assert.equal((await db.query("SELECT id FROM outgoing_mail WHERE id LIKE 'daily:%' AND id NOT LIKE '%:fixture'")).rowCount,0);
  process.env.EMAIL_DELIVERY_ENABLED="true";
  const result=await lockedJob("report-test",99003,connection=>dailyReport(connection,new PaperBroker("mock","mock"),
    new Date("2026-12-16T14:04:00Z")));
  assert.equal(result.status,"ok",JSON.stringify(result));
  assert.equal(messages,1);
  const row=(await db.query("SELECT id,plain,recipient,status FROM outgoing_mail WHERE gmail_id='gmail-daily'")).rows[0];
  assert.equal(row.recipient,"controlled@example.com");
  assert.equal(row.status,"sent");
  assert.match(row.plain,/Realized P&L from matched fills: -\$50\.00/);
  assert.match(row.plain,/Completed round trips: 1 \/ 20/);
  assert.ok(row.plain.includes(fixtureURL));
  const operations=await readOperations({email:"investment@example.invalid",role:"investment",family_id:null});
  assert.ok(operations.mailbox?.refreshed_at);
  assert.ok(operations.sent.some(mail=>mail.status==="sent"));

  process.env.REPORT_DELIVERY_MODE="faculty";
  t.after(()=>{delete process.env.REPORT_DELIVERY_MODE;});
  const facultyReport=()=>dailyReport(db,new PaperBroker("mock","mock"),new Date("2026-12-16T14:04:00Z"));
  assert.equal((await facultyReport()).stage,"sent");
  assert.equal((await facultyReport()).stage,"sent");
  assert.equal(messages,2);
  const faculty=(await db.query("SELECT recipient,plain,status FROM outgoing_mail WHERE id=$1",
    ["daily:2026-12-16:faculty@example.test"])).rows[0];
  assert.equal(faculty.recipient,"faculty@example.test");
  assert.equal(faculty.status,"sent");
  assert.match(faculty.plain,/Reviewed news[\s\S]+Northstar secures battery contract/);
  process.env.EMAIL_DELIVERY_ENABLED="false";
});

test("the public assessment projects broker facts and excludes private users, allocations and mail",async t=>{
  const [investment,owner,family]=await Promise.all([
    publicAssessment("investment"),publicAssessment("owner"),publicAssessment("family"),
  ]);
  assert.equal(investment.state,"available");
  assert.equal(investment.fills.length,2);
  assert.deepEqual(investment.fills.map(fill=>fill.symbol),["TEST","TEST"]);
  assert.equal(investment.costs.length,1);
  assert.equal(Number(investment.costs[0].usd),0.00155);
  assert.deepEqual(owner.costs,[]);
  assert.deepEqual(family.costs,[]);
  assert.equal(owner.contributions[0].symbol,"TEST");
  const timeline=await pilotTimeline();
  assert.equal(timeline?.length,5);
  assert.equal(timeline?.[0].date,"2026-12-14");
  assert.equal(timeline?.find(day=>day.date==="2026-12-15")?.fills,"2");
  assert.ok(Math.abs(family.initial-100000/14)<1e-8);
  assert.equal(family.fills.length,0);
  assert.equal(family.snapshot?.cash,null);
  assert.equal(family.snapshot?.unrealized,null);
  const serialized=JSON.stringify([investment,owner,family]);
  for (const privateField of ["dedicated@example.com","controlled@example.com","Small Family","gmail-daily","cash reserve = 35%","paper-fixture"]) {
    assert.ok(!serialized.includes(privateField));
  }

  const priorModel=process.env.GEMINI_MODEL;
  const priorSecret=process.env.GEMINI_API_KEY;
  process.env.GEMINI_MODEL="gemini-3.5-flash-lite";
  process.env.GEMINI_API_KEY="fixture";
  t.after(()=>{
    if (priorModel===undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL=priorModel;
    if (priorSecret===undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY=priorSecret;
  });
  let calls=0;
  t.mock.method(globalThis,"fetch",async (input:URL|string,init?:RequestInit)=>{
    assert.equal(new URL(input).hostname,"generativelanguage.googleapis.com");
    const request=JSON.parse(String(init?.body));
    assert.equal(JSON.parse(request.contents[0].parts[0].text).equity,99950);
    calls++;
    return Response.json({candidates:[{content:{parts:[{text:'{"focus":"activity"}'}]}}]});
  });
  const run=()=>lockedJob("executive-test",99005,connection=>refreshExecutiveBrief(connection,time));
  assert.equal((await run()).status,"ok");
  assert.equal((await run()).status,"ok");
  assert.equal((await publicAssessment("owner")).brief?.focus,"activity");
  assert.equal((await publicAssessment("investment")).brief,null);
  assert.equal(calls,1);
});

test("the dashboard policy is bounded, immutable and version-fenced",async()=>{
  const prior=(await db.query("SELECT id,settings FROM policy_versions ORDER BY id DESC LIMIT 1")).rows[0];
  const form=new FormData();
  form.set("version",prior.id);
  for (const [name,value] of Object.entries(prior.settings)) {
    if (typeof value==="number") form.set(name,String(value));
  }
  form.set("paused","yes");
  const parsed=parsePolicyForm(form);
  assert.ok(parsed);
  assert.equal(await saveDashboardPolicy(parsed),"saved");
  assert.equal(await saveDashboardPolicy(parsed),"stale");
  form.set("reservePct","0");
  assert.equal(parsePolicyForm(form),null);
  const current=(await db.query("SELECT settings FROM policy_versions ORDER BY id DESC LIMIT 1")).rows[0];
  assert.equal(current.settings.paused,true);
  const old=(await db.query("SELECT settings FROM policy_versions WHERE id=$1",[prior.id])).rows[0];
  assert.equal(old.settings.paused,false);
});

test("a replayed managed delivery is recorded once and does not rerun job lanes",async()=>{
  delete process.env.OPERATIONAL_GMAIL_ADDRESS;
  const sender={source:"qstash" as const,messageId:"fixture-scheduler-replay"};
  const first=await heartbeat(sender);
  const second=await heartbeat(sender);
  assert.equal(first.status,"ok");
  assert.equal(second.status,"ok");
  if (second.status==="ok") assert.equal(second.detail.skipped,"duplicate delivery");
  const {rows}=await db.query("SELECT count(*)::int AS count FROM scheduler_deliveries WHERE event_id=$1",[sender.messageId]);
  assert.equal(rows[0].count,1);
  const lanes=await db.query("SELECT count(*)::int AS count FROM job_runs WHERE name IN ('inbox','news','report','trading')");
  assert.equal(lanes.rows[0].count,4);
});

test("final pilot report waits for post-close reconciliation and sends only once",async t=>{
  process.env.EMAIL_DELIVERY_ENABLED="true";
  process.env.REPORT_DELIVERY_MODE="faculty";
  process.env.OPERATIONAL_GMAIL_ADDRESS="dedicated@example.com";
  process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,4).toString("base64");
  process.env.GOOGLE_GMAIL_CLIENT_ID="mocked-client";
  process.env.GOOGLE_GMAIL_CLIENT_SECRET="mocked-secret";
  t.after(()=>{
    process.env.EMAIL_DELIVERY_ENABLED="false";
    delete process.env.REPORT_DELIVERY_MODE;
  });
  await db.query("INSERT INTO market_sessions(session_date,open_local,close_local) VALUES ('2026-12-18','09:30','16:00') ON CONFLICT DO NOTHING");
  let sent=0;
  t.mock.method(globalThis,"fetch",async (input:URL|string)=>{
    const url=new URL(input);
    if (url.hostname==="oauth2.googleapis.com") return Response.json({access_token:"fixture",expires_in:3600});
    if (url.hostname==="gmail.googleapis.com" && url.pathname.endsWith("/messages/send")) {
      sent++;
      return Response.json({id:"gmail-final-fixture"});
    }
    assert.fail("Unexpected outbound request");
  });
  const run=(at:string)=>finalPilotReport(db,new PaperBroker("fixture","fixture"),new Date(at));
  assert.equal(await run("2026-12-18T21:05:00Z"),null);
  assert.equal((await run("2026-12-18T21:10:00Z"))?.stage,"waiting for final broker reconciliation");
  assert.equal(sent,0);
  await db.query(`INSERT INTO snapshots(recorded_at,ny_session,equity,cash,unrealized,exposure,broker_id,compliance)
    VALUES ('2026-12-18T21:06:00Z','2026-12-18',99950,99950,0,0,'fixture',
    '{"matched":true,"pending":0,"cashPositive":true,"paperEnabled":true,"isOpen":false}')`);
  assert.equal((await run("2026-12-18T21:12:00Z"))?.stage,"sent");
  assert.equal((await run("2026-12-18T21:17:00Z"))?.stage,"sent");
  assert.equal(sent,1);
  const {rows:[report]}=await db.query("SELECT recipient,plain FROM outgoing_mail WHERE gmail_id='gmail-final-fixture'");
  assert.equal(report.recipient,"faculty@example.test");
  assert.match(report.plain,/Completed round trips: 1 of 20/);
  assert.match(report.plain,/December 14 was missed/);
});

test("a post-deadline exit stays in realized P&L and breaches but is not a completed trade",async()=>{
  const before=(await overview({email:"insight@example.com",role:"investment",family_id:null})).totals;
  await db.query(`INSERT INTO order_intents(client_id,symbol,side,request,reason,deadline) VALUES ('late-fixture','LATE','buy','{}','fixture',now())`);
  await db.query(`INSERT INTO outcomes(trade_id,symbol,bought_at,closed_at,deadline,pnl,basis,source,outcome)
    VALUES ('late-fixture','LATE',now()-interval '4 days',now(),now()-interval '1 day',-25,1000,'fixture.test','{}')`);
  const after=(await overview({email:"insight@example.com",role:"investment",family_id:null})).totals;
  assert.equal(Number(after.completed),Number(before.completed));
  assert.equal(Number(after.breaches),Number(before.breaches)+1);
  const publicTotals=(await publicAssessment("investment")).totals;
  assert.equal(Number(publicTotals?.realized),-50-25);
  assert.equal(Number(publicTotals?.breaches),Number(before.breaches)+1);
  assert.equal(Number(publicTotals?.completed),Number(before.completed));
  await db.query("DELETE FROM outcomes WHERE trade_id='late-fixture'");
  await db.query("DELETE FROM order_intents WHERE client_id='late-fixture'");
});

test("feed-copy evidence, split-batch recovery and a malformed claim never discard valid opportunities",async t=>{
  const modelEnv={GEMINI_MODEL:"gemini-3.5-flash-lite",GEMINI_API_KEY:"fixture"};
  const previous=Object.fromEntries(Object.keys(modelEnv).map(key=>[key,process.env[key]]));
  Object.assign(process.env,modelEnv);
  const ids=["alpaca:9001","alpaca:9002","alpaca:9003"];
  t.after(async ()=>{
    for (const [key,value] of Object.entries(previous)) { if (value===undefined) delete process.env[key]; else process.env[key]=value; }
    await db.query("DELETE FROM decisions WHERE dedupe_key LIKE 'verify:%' AND symbol IN ('ALDB','BRVO','CRYX')");
    await db.query("DELETE FROM signals WHERE symbol IN ('ALDB','BRVO','CRYX')");
    await db.query("DELETE FROM news WHERE id = ANY($1)",[ids]);
  });
  const body=(name:string,tail:string)=>`${name} today announced ${tail} The agreement is effective immediately and covers deliveries through the next three fiscal years, according to the company statement distributed to investors and the press. Management said it would provide further detail on its next earnings call and in its regular investor filings with the securities regulator.`;
  const items=[
    {id:ids[0],sym:"ALDB",name:"Aldebaran Systems",tail:"it has signed a multi-year supply contract with a national utility valued at $48 million."},
    {id:ids[1],sym:"BRVO",name:"Bravo Labs",tail:"it has signed a multi-year supply contract with a regional grid operator."},
    {id:ids[2],sym:"CRYX",name:"Cryx Holdings",tail:"it has signed a multi-year supply contract with a state agency."},
  ];
  for (const item of items) await db.query(`INSERT INTO news(id,content_hash,source,headline,body,url,published_at,symbols,metadata,analysis_status)
    VALUES ($1,$2,'businesswire.com',$3,$4,'https://www.businesswire.com/newsroom/industry/energy',$5,$6,$7,'pending')`,
  [item.id,"h"+item.id,`${item.name} signs supply contract`,body(item.name,item.tail),new Date(+time-120_000).toISOString(),[item.sym],JSON.stringify({company:item.name})]);
  const quote=(item:typeof items[number])=>`${item.name} today announced ${item.tail}`;
  const claim=(item:typeof items[number],extra:object)=>({id:item.id,symbol:item.sym,company:item.name,excerpt:quote(item),category:"contract",direction:"up",
    event:"contract_signed",completed:true,subject:true,confidence:95,horizon:2,risks:["Delivery risk"],...extra});
  let calls=0;
  t.mock.method(globalThis,"fetch",async (target:URL,init?:RequestInit)=>{
    const url=new URL(target);
    if (url.hostname!=="generativelanguage.googleapis.com") assert.fail("Listing pages must not be fetched: "+url.href);
    const request=JSON.parse(String(init?.body));
    const batch=JSON.parse(request.contents[0].parts[0].text) as {id:string;publisherText:string}[];
    assert.ok(batch.every(entry=>entry.publisherText.includes("today announced")),"feed copy is the evidence");
    const reply=(claims:unknown)=>Response.json({usageMetadata:{promptTokenCount:500,candidatesTokenCount:200},
      candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify(claims)}]}}]});
    calls++;
    if (calls===1) return reply({claims:"not-an-array"});
    if (batch.length===2) return reply({claims:[claim(items[0],{}),{...claim(items[1],{}),excerpt:"short"}]});
    return reply({claims:[claim(items[2],{confidence:85})]});
  });
  const result=await lockedJob("news-feed-test",99006,connection=>analyzeNews(connection,time));
  assert.equal(result.status,"ok",JSON.stringify(result));
  assert.equal(calls,3,"one failed batch call plus two bounded halves");
  const status=Object.fromEntries((await db.query("SELECT id,analysis_status FROM news WHERE id = ANY($1)",[ids])).rows.map(row=>[row.id,row.analysis_status]));
  assert.equal(status[ids[0]],"candidate");
  assert.equal(status[ids[1]],"model_retry");
  assert.equal(status[ids[2]],"abstained");
  const signal=(await db.query("SELECT detail FROM signals WHERE symbol='ALDB'")).rows[0].detail;
  assert.equal(signal.evidenceTier,"feed");
  assert.equal(signal.credibility,0.7);
  const rejected=(await db.query("SELECT reason FROM decisions WHERE symbol='CRYX'")).rows[0];
  assert.match(rejected.reason,/Feed-copy evidence/);
});
