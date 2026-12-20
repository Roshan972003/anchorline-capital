import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, generateKeyPairSync } from "node:crypto";
import { SignJWT } from "jose";
import { schedulerIdentity } from "../lib/scheduler-auth";
import { checkProviders } from "../lib/provider-check";
import { dkimSign } from "mailauth/lib/dkim/sign";
import { dkimVerify } from "mailauth/lib/dkim/verify";
import { FACULTY, authorizedCron, sessionDate } from "../lib/config";
import { PAPER_ORIGIN, PaperBroker, type Account, type Order, type Position, type Session } from "../lib/alpaca";
import { exposure, exitReason, holdingDeadline, pendingBuys, policySchema, sessionTime, sizeEntry, tradingWindow } from "../lib/risk";
import { companyMatches, evidenceURL, articleURL, feedTradable, isListingURL, preliminary, rotate, semanticEntry, supportsEntry, usageCost, verifyClaim, type Evidence, type Interpretation } from "../lib/evidence";
import { gmailMetadata, inspectMail, messageMime, policyFromMail, pollInbox, refreshAccess, seal, sendControlledReportTest, unseal } from "../lib/gmail";
import { aggregateFills, brokerClientId, canAttemptExit, learningScore } from "../lib/trading";
import { MAY_OPERATE, ownFamily } from "../lib/auth";
import { observedBy } from "../lib/pilot-retrospective";
import { reportWindow } from "../lib/report";

const now=new Date("2026-12-15T15:01:00Z");
const policy=policySchema.parse({reservePct:25,positionPct:4,confidenceMin:80,maxPositions:6,
  stopPct:2,profitPct:3,drawdownPct:5,paused:false});
const account:Account={id:"paper",equity:"100000",cash:"100000",buying_power:"100000",
  status:"ACTIVE",currency:"USD",trading_blocked:false,account_blocked:false};
const order:Order={id:"o1",client_order_id:"i1",symbol:"TEST",side:"buy",qty:"40",filled_qty:"10",
  status:"partially_filled",limit_price:"100",updated_at:now.toISOString(),created_at:now.toISOString()};
const position:Position={symbol:"TEST",qty:"10",market_value:"1000",current_price:"100",avg_entry_price:"100",
  unrealized_pl:"0",side:"long",asset_class:"us_equity"};
const day:Session={date:"2026-12-15",open:"09:30",close:"16:00"};
const signal={confidence:92,credibility:0.8,utility:0.5};
const market={latestQuote:{ap:100,bp:99.9,as:10,bs:11,t:now.toISOString()},prevDailyBar:{v:100000,vw:99,t:"2026-12-14T05:00:00Z"}};

test("broker pins private order and account requests to Alpaca Paper",async t=>{
  const calls:{url:URL;init:RequestInit|undefined}[]=[];
  t.mock.method(globalThis,"fetch",async (url:URL,init?:RequestInit)=>{
    calls.push({url,init});
    return Response.json({});
  });
  const broker=new PaperBroker("mock","mock-only");
  await broker.account();
  await broker.submit({symbol:"TEST",qty:"10",side:"buy",type:"limit",time_in_force:"day",limit_price:"100",client_order_id:"test"});
  await broker.snapshots(["TEST"]);
  assert.deepEqual(calls.map(call=>call.url.origin),[PAPER_ORIGIN,PAPER_ORIGIN,"https://data.alpaca.markets"]);
  assert.equal(calls[1].init?.redirect,"error");
  assert.equal(calls[1].init?.method,"POST");
});

test("exposure includes remaining limit reservations and already filled position",()=>{
  const pending=pendingBuys([order])!;
  const book=exposure(account,[position],pending)!;
  assert.equal(pending.get("TEST"),3000);
  assert.equal(book.committed,3000);
  assert.equal(book.values.get("TEST"),4000);
  assert.equal(book.maxPct,4);
  assert.equal(pendingBuys([{...order,limit_price:null}]),null);
  assert.equal(pendingBuys([{...order,status:"canceled"}])?.size,0);
  assert.equal(exposure(account,[{...position,side:"short"}],pending),null);
});

test("cash reserve, position sizing and pending reservations fail conservatively",()=>{
  const priced=sizeEntry({symbol:"NEXT",book:exposure(account,[],new Map())!,policy,signal,snapshot:market,now,peak:100000});
  assert.deepEqual(priced,{ok:true,qty:40,limit:100});
  const tight=exposure({...account,cash:"27650"},[],new Map([["TEST",2500]]))!;
  const afterReserve=sizeEntry({symbol:"NEXT",book:tight,policy,signal,snapshot:market,now,peak:100000});
  assert.deepEqual(afterReserve,{ok:true,qty:1,limit:100});
  const noRoom=exposure({...account,cash:"27500"},[],new Map([["TEST",2500]]))!;
  assert.equal(sizeEntry({symbol:"NEXT",book:noRoom,policy,signal,snapshot:market,now,peak:100000}).ok,false);
  const over=exposure(account,[{...position,market_value:"10500"}],new Map())!;
  assert.equal(sizeEntry({symbol:"NEXT",book:over,policy,signal,snapshot:market,now,peak:100000}).ok,false);
});

test("duplicate positions, stale quotes, wide spreads and peak drawdown block entries",()=>{
  const book=exposure(account,[position],new Map())!;
  const baseline={symbol:"NEXT",book,policy,signal,snapshot:market,now,peak:100000};
  assert.equal(sizeEntry({...baseline,symbol:"TEST"}).ok,false);
  assert.equal(sizeEntry({...baseline,peak:110000}).ok,false);
  assert.equal(sizeEntry({...baseline,now:new Date(+now+120_000)}).ok,false);
  assert.equal(sizeEntry({...baseline,snapshot:{...market,latestQuote:{...market.latestQuote,bp:94}}}).ok,false);
});

test("market sessions honor DST, early closes, non-trading dates and the final pilot session",()=>{
  const calendar:Session[]=[day,{...day,date:"2026-12-17"},{...day,date:"2026-12-18",close:"13:00"},{...day,date:"2026-12-21"}];
  assert.equal(sessionTime("2026-07-01","09:30").toISOString(),"2026-07-01T13:30:00.000Z");
  assert.equal(sessionTime(day.date,day.open).toISOString(),"2026-12-15T14:30:00.000Z");
  assert.equal(holdingDeadline(calendar,now)?.toISOString(),"2026-12-18T18:00:00.000Z");
  assert.equal(holdingDeadline(calendar,new Date("2026-12-18T15:30:00Z"))?.toISOString(),"2026-12-18T18:00:00.000Z");
  assert.equal(holdingDeadline(calendar,new Date("2026-12-16T15:30:00Z")),null);
  assert.equal(sessionDate(new Date("2026-12-16T01:10:00Z")),"2026-12-15");
  assert.deepEqual(tradingWindow({is_open:true,timestamp:now.toISOString(),next_close:"",next_open:""},day,now),{exit:true,entry:true});
  assert.deepEqual(tradingWindow({is_open:true,timestamp:"2026-12-15T14:40:00Z",next_close:"",next_open:""},day,now),{exit:false,entry:false});
  const afterPilot={...day,date:"2026-12-21"};
  const late=new Date("2026-12-21T15:00:00Z");
  assert.deepEqual(tradingWindow({is_open:true,timestamp:late.toISOString(),next_close:"",next_open:""},afterPilot,late),{exit:true,entry:false});
  assert.ok(reportWindow(day,new Date("2026-12-15T14:00:00Z")));
  assert.ok(!reportWindow(day,new Date("2026-12-15T14:29:00Z")));
});

test("deadline and concentration exits can run despite a strategy pause",()=>{
  const book=exposure(account,[position],new Map())!;
  assert.equal(exitReason(position,new Date(+now+20*60_000),now,{...policy,paused:true},book),"Holding deadline");
  assert.equal(exitReason({...position,market_value:"9750"},new Date(+now+4*3600_000),now,policy,book),"Concentration drift");
  assert.equal(exitReason({...position,current_price:"94"},new Date(+now+4*3600_000),now,policy,book),"Stop threshold");
});

test("partial and multiple fills reconcile using actual quantity and cost basis",()=>{
  const buys=[{qty:2,price:98,at:now},{qty:3,price:102,at:new Date(+now+1000)}];
  const sale={qty:2,price:106,at:new Date(+now+5000)};
  const partial=aggregateFills(buys,[sale])!;
  assert.equal(partial.remaining,3);
  assert.equal(partial.basis,502);
  assert.ok(Math.abs(partial.realized-11.2)<1e-8);
  const closed=aggregateFills(buys,[sale,{...sale,qty:3,price:101}])!;
  assert.equal(closed.remaining,0);
  assert.equal(closed.realized,13);
  assert.equal(aggregateFills(buys,[{...sale,qty:6}]),null);
});

test("order identities are stable, and a working or unknown sell fences repeat exits",()=>{
  assert.equal(brokerClientId("entry","signal"),brokerClientId("entry","signal"));
  assert.notEqual(brokerClientId("entry","signal"),brokerClientId("exit","signal"));
  assert.ok(brokerClientId("entry","signal").length<48);
  assert.equal(canAttemptExit([{...order,side:"sell"}],[],"TEST"),false);
  assert.equal(canAttemptExit([],[{symbol:"TEST"}],"TEST"),false);
  assert.equal(canAttemptExit([{...order,status:"canceled"}],[],"TEST"),true);
});

const article:Evidence={id:"n1",content_hash:"h",source:"benzinga.com",headline:"Northstar wins major battery contract",
  body:"Northstar wins major battery contract after a competitive process.", url:"https://www.benzinga.com/story",
  published_at:new Date(+now-15*60_000),symbols:["TEST"],metadata:{}};
const claim:Interpretation={id:"n1",symbol:"TEST",company:"Northstar Corp",excerpt:"Northstar wins major battery contract",
  category:"contract",direction:"up",confidence:95,horizon:1,risks:["Sizing of award is unknown"]};
test("missing, stale or mismatched evidence cannot be promoted",()=>{
  assert.ok(preliminary(article,now));
  assert.equal(preliminary({...article,published_at:new Date(+now-31*3600_000)},now),false);
  assert.equal(preliminary({...article,symbols:["TEST","OTHER"]},now),false);
  assert.equal(verifyClaim(article,claim,null,now),false);
  assert.ok(verifyClaim(article,claim,article.body,now));
  const differentEvent="Northstar increases annual revenue by 50%";
  assert.equal(verifyClaim(article,{...claim,excerpt:differentEvent},differentEvent,now),false);
  assert.equal(preliminary({...article,url:"https://www.businesswire.com/newsroom"},now),false);
  assert.equal(verifyClaim(article,{...claim,excerpt:"Northstar increases its dividend by 500%"},article.body,now),false);
  assert.equal(verifyClaim(article,{...claim,symbol:"OTHER"},article.body,now),false);
  assert.equal(supportsEntry({...claim,excerpt:"Northstar might win a battery contract"}),false);
  assert.equal(supportsEntry({...claim,category:"contract",excerpt:"Northstar has entered into a five-year supply agreement with a utility"}),true);
  assert.equal(supportsEntry({...claim,category:"regulatory",excerpt:"Northstar reported positive interim Phase 2a data from its trial"}),true);
  assert.equal(supportsEntry({...claim,excerpt:"Northstar launched a new platform for banks"}),false);
  assert.equal(supportsEntry({...claim,category:"contract",excerpt:"Northstar may enter into an agreement with a utility"}),false);
  assert.ok(companyMatches("Northstar Corporation Common Stock","Northstar Corp"));
  assert.ok(!companyMatches("Different Holdings","Northstar Corp"));
  assert.equal(evidenceURL("https://www.benzinga.com.at.tld/story"),null);
  assert.equal(evidenceURL("https://internal@www.benzinga.com/story"),null);
});

test("semantic event labels gate entries; completeness, subject and materiality are required",()=>{
  const base={...claim,category:"operations" as const,direction:"up" as const,excerpt:"Northstar won a large framework order"};
  assert.equal(semanticEntry({...base,event:"purchase_order",completed:true,subject:true}),true);
  assert.equal(supportsEntry({...base,event:"purchase_order",completed:true,subject:true}),true);
  assert.equal(supportsEntry({...base,event:"product_launch",completed:true,subject:true}),false);
  assert.equal(supportsEntry({...base,event:"purchase_order",completed:false,subject:true}),false);
  assert.equal(supportsEntry({...base,event:"purchase_order",completed:true,subject:false}),false);
  assert.equal(supportsEntry({...base,event:"purchase_order",completed:true,subject:true,direction:"uncertain"}),false);
  assert.equal(supportsEntry({...base,event:"purchase_order",completed:true,subject:true,excerpt:"Northstar might receive an order"}),false);
  assert.equal(supportsEntry({...base,event:"material_operational",completed:true,subject:true,excerpt:"Northstar opened a plant"}),false);
  assert.equal(supportsEntry({...base,event:"material_operational",completed:true,subject:true,excerpt:"Northstar opened a 50 MW plant"}),true);
  assert.equal(feedTradable({...base,event:"purchase_order",completed:true,subject:true,confidence:95}),true);
  assert.equal(feedTradable({...base,event:"purchase_order",completed:true,subject:true,confidence:85}),false);
  assert.equal(feedTradable({...base,event:"material_operational",completed:true,subject:true,confidence:95,excerpt:"Northstar opened a 50 MW plant"}),false);
});
test("wire category pages are listings; feed copy makes them eligible only for long wire text",()=>{
  assert.equal(isListingURL(new URL("https://www.businesswire.com/newsroom/industry/health")),true);
  assert.equal(isListingURL(new URL("https://www.prnewswire.com/news-releases/financial-services-latest-news/banking-financial-services-list/")),true);
  assert.equal(isListingURL(new URL("https://www.globenewswire.com/news-release/2026/12/15/1/0/en/a-title.html")),false);
  const wire:Evidence={...article,source:"businesswire.com",url:"https://www.businesswire.com/newsroom/industry/health",body:article.body+" ".repeat(0)+"x".repeat(0)};
  assert.equal(preliminary({...wire,body:wire.body.padEnd(400," contract")},now),true);
  assert.equal(preliminary(wire,now),false);
  assert.equal(preliminary({...wire,source:"example.com",body:wire.body.padEnd(400," contract")},now),false);
});

test("SEC lookup candidates rotate between runs without losing any issuer",()=>{
  const list=["A","B","C","D","E"];
  const a=rotate(list,new Date(0)), b=rotate(list,new Date(480_000));
  assert.deepEqual([...a].sort(),list);
  assert.notDeepEqual(a.slice(0,4),b.slice(0,4));
  assert.deepEqual(rotate(["A"],new Date(0)),["A"]);
});

test("source utility updates gradually and Gemini usage accounts for explicit rates",()=>{
  assert.equal(learningScore(.5,0,0),.5);
  assert.ok(learningScore(.5,1,0)>.45);
  assert.ok(learningScore(.5,10,0)<learningScore(.5,1,0));
  assert.equal(usageCost(10000,3000,"0.30","2.50"),0.0105);
  assert.equal(usageCost(10000,3000,"","2.50"),null);
  assert.equal(usageCost(undefined,3000,"0.30","2.50"),null);
});

test("server-side role rules scope operations, Gmail authorization and family access",()=>{
  assert.equal(MAY_OPERATE("family"),false);
  assert.equal(MAY_OPERATE("owner"),false);
  assert.equal(MAY_OPERATE("reviewer"),false);
  assert.equal(MAY_OPERATE("investment"),true);
  const family={email:"family@example.com",role:"family" as const,family_id:"a"};
  assert.ok(ownFamily(family,"a"));
  assert.ok(!ownFamily(family,"b"));
});

test("jobs reject absent, short or incorrect bearer credentials",()=>{
  const secret="x".repeat(48);
  assert.ok(authorizedCron("Bearer "+secret,secret));
  assert.equal(authorizedCron("Bearer no",secret),false);
  assert.equal(authorizedCron("Bearer 1","1"),false);
  assert.equal(authorizedCron(null,secret),false);
});

const mailbox="ops@example.com";
const domain=FACULTY.split("@")[1];
const baseMail=[
  `Authentication-Results: mx.google.com; dkim=pass header.i=@${domain} header.s=test;`,
  `From: Karthik <${FACULTY}>`,`To: ${mailbox}`,"Subject: Policy update",`Date: ${now.toUTCString()}`,
  "Message-ID: <test-1@example.test>","","cash reserve = 30%","",
].join("\r\n");

test("signed domain, fully signed bytes, Google result and exact sender are required",async ()=>{
  const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  const signed=await dkimSign(Buffer.from(baseMail),{signatureData:[{signingDomain:domain,selector:"test",
    privateKey:privateKey.export({format:"pem",type:"pkcs8"}),headerList:"from:to:subject:date:message-id"}],
    signTime:now});
  assert.equal(signed.errors.length,0);
  const verifier=(raw:Buffer)=>dkimVerify(raw,{strict:true,curTime:now,
    resolver:async ()=>[[`v=DKIM1; k=rsa; p=${publicKey.export({type:"spki",format:"der"}).toString("base64")}`]]});
  const valid=await inspectMail(Buffer.from(signed.signatures+baseMail),now,mailbox,verifier,+now);
  assert.ok(valid.ok,JSON.stringify(valid));
  assert.equal(valid.ok && valid.content.trim(),"cash reserve = 30%");
  const altered=await inspectMail(Buffer.from(signed.signatures+baseMail.replace("30%","10%")),now,mailbox,verifier,+now);
  assert.equal(altered.ok,false);
  const wrong=await inspectMail(Buffer.from(signed.signatures+baseMail.replace(FACULTY,"another@example.test")),now,mailbox,verifier,+now);
  assert.equal(wrong.ok,false);
  assert.equal(gmailMetadata([{name:"Authentication-Results",value:`notgoogle.example; dkim=pass header.i=@${domain}`}]),false);
  assert.equal((await inspectMail(Buffer.from(baseMail.replace("Policy update","Fwd: Policy update")),now,mailbox,verifier,+now)).ok,false);
});

test("invalid or ambiguous policy mail never mutates the active settings",()=>{
  const updated=policyFromMail("Pilot conditions","set cash reserve to 30%\npause new entries",policy);
  assert.equal(updated.status,"applied");
  if (updated.status==="applied") assert.deepEqual(updated.settings,{...policy,reservePct:30,paused:true});
  assert.equal(policyFromMail("Pilot conditions","cash reserve = 0",policy).status,"rejected");
  assert.equal(policyFromMail("Pilot conditions","enable real-money trading",policy).status,"rejected");
  assert.equal(policyFromMail("Pilot conditions","make it a bit riskier",policy).status,"clarify");
  assert.equal(policyFromMail("How is the pilot?","Can you share the latest report?",policy).status,"question");
  assert.equal(policy.reservePct,25);
});

test("Google token refresh checks scope and allows only authenticated decryption for each mailbox",async t=>{
  const key=randomBytes(32);
  const boxed=seal({refresh:"fixture"},mailbox,key);
  assert.deepEqual(unseal(boxed,mailbox,key),{refresh:"fixture"});
  assert.throws(()=>unseal(boxed,"wrong@example.com",key));
  t.mock.method(globalThis,"fetch",async (url:string,options:RequestInit)=>{
    assert.equal(url,"https://oauth2.googleapis.com/token");
    assert.match(String(options.body),/grant_type=refresh_token/);
    return Response.json({access_token:"fixture-short-lived",expires_in:3600,
      scope:"https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send"});
  });
  const refreshed=await refreshAccess({client_id:"test",client_secret:"mock-only",refresh_token:"fixture"},+now);
  assert.equal(refreshed.expiresAt,+now+3600_000);
});

test("daily report MIME uses a deterministic identity, plain text, and safe headers",()=>{
  const fields={id:"daily:2026-12-15:test",mailbox,recipient:"test@example.com",plain:"Paper status"};
  const a=messageMime({...fields,subject:"Report\r\nBcc: unwanted@example.com"});
  const b=messageMime({...fields,subject:"Retry"});
  assert.equal(a.messageId,b.messageId);
  const raw=Buffer.from(a.raw,"base64url").toString();
  assert.match(raw,/Content-Type: text\/plain/);
  assert.match(raw,/Content-Type: text\/html/);
  assert.ok(!raw.includes("\r\nBcc:"));
});

test("managed scheduler signatures are bound to the configured endpoint, body and delivery ID",async()=>{
  const origin="https://pilot.example.invalid";
  const url=origin+"/api/cron";
  const body="";
  const currentKey=randomBytes(36).toString("base64url");
  const nextKey=randomBytes(36).toString("base64url");
  const token=await new SignJWT({body:createHash("sha256").update(body).digest("base64url")})
    .setProtectedHeader({alg:"HS256"}).setIssuer("Upstash").setSubject(url).setJti("test-delivery-01")
    .setIssuedAt().setExpirationTime("2m").sign(new TextEncoder().encode(currentKey));
  const request=(text=body)=>new Request(url,{method:"POST",body:text,headers:{"upstash-signature":token}});
  const options={secret:undefined,currentKey,nextKey,origin};
  assert.deepEqual(await schedulerIdentity(request(),options),{source:"qstash",messageId:"test-delivery-01"});
  assert.equal(await schedulerIdentity(request(),options,"/api/cron/validate"),null);
  assert.equal(await schedulerIdentity(request("changed"),options),null);
  assert.equal(await schedulerIdentity(request(),{...options,origin:"https://elsewhere.example.invalid"}),null);
  assert.equal(await schedulerIdentity(request(),{...options,currentKey:"untrusted local test key"}),null);
});

test("provider checks use read-only requests and return no credentials or account identifier",async t=>{
  const fixture={
    ALPACA_PAPER_KEY_ID:"fixture-paper-id",ALPACA_PAPER_SECRET_KEY:"fixture-paper-secret",
    GEMINI_API_KEY:"fixture-gemini-key",GEMINI_MODEL:"gemini-fixture",
  };
  const prior=Object.fromEntries(Object.keys(fixture).map(key=>[key,process.env[key]]));
  Object.assign(process.env,fixture);
  t.after(()=>{
    for (const [key,value] of Object.entries(prior)) {
      if (value===undefined) delete process.env[key];
      else process.env[key]=value;
    }
  });
  const calls:string[]=[];
  t.mock.method(globalThis,"fetch",async (input:string|URL,init?:RequestInit)=>{
    const url=new URL(input);
    calls.push(url.pathname);
    assert.equal(init?.method??"GET","GET");
    assert.ok(!url.href.includes("fixture-gemini-key"));
    switch (url.pathname) {
      case "/v2/account": return Response.json({id:"fixture-private-account",status:"ACTIVE",currency:"USD",
        cash:"100000",equity:"100000",trading_blocked:false,account_blocked:false});
      case "/v2/clock": return Response.json({is_open:false});
      case "/v2/positions":
      case "/v2/orders": return Response.json([]);
      case "/v1beta/models/gemini-fixture":
        assert.equal(new Headers(init?.headers).get("x-goog-api-key"),fixture.GEMINI_API_KEY);
        return Response.json({supportedGenerationMethods:["generateContent"]});
      default: throw new Error("Unexpected provider request");
    }
  });
  const checks=await checkProviders();
  assert.equal(calls.length,5);
  assert.equal(checks.find(check=>check.provider==="Alpaca Paper")?.state,"verified");
  assert.equal(checks.find(check=>check.provider==="Gemini")?.state,"verified");
  assert.doesNotMatch(JSON.stringify(checks),/fixture-(?:private-account|paper-secret|gemini-key)/);
});

test("controlled validation checks the test recipient before loading Gmail credentials",async t=>{
  const prior=process.env.REPORT_TEST_RECIPIENT;
  t.after(()=>{
    if (prior===undefined) delete process.env.REPORT_TEST_RECIPIENT;
    else process.env.REPORT_TEST_RECIPIENT=prior;
  });
  const db={query:async()=>assert.fail("No Gmail or database access should occur")};
  delete process.env.REPORT_TEST_RECIPIENT;
  await assert.rejects(sendControlledReportTest(db as never,now),/distinct controlled/);
  process.env.REPORT_TEST_RECIPIENT=FACULTY.toUpperCase();
  await assert.rejects(sendControlledReportTest(db as never,now),/distinct controlled/);
});

test("an unlinked Gmail mailbox is a normal wait state without remote requests",async t=>{
  const previous=process.env.OPERATIONAL_GMAIL_ADDRESS;
  process.env.OPERATIONAL_GMAIL_ADDRESS="operator@example.test";
  t.after(()=>{
    if (previous===undefined) delete process.env.OPERATIONAL_GMAIL_ADDRESS;
    else process.env.OPERATIONAL_GMAIL_ADDRESS=previous;
  });
  t.mock.method(globalThis,"fetch",async()=>assert.fail("Provider request without mailbox authorization"));
  const db={query:async()=>({rows:[]})};
  assert.deepEqual(await pollInbox(db as never,now),{stage:"waiting for Gmail authorization"});
});

test("retrospective news excludes future revisions, unknown timestamp and later publications",()=>{
  const open=Date.parse("2026-12-14T05:00:00Z");
  const cutoff=Date.parse("2026-12-14T14:45:00Z");
  assert.equal(observedBy("2026-12-14T13:00:00Z","2026-12-14T14:00:00Z",open,cutoff),true);
  assert.equal(observedBy("2026-12-14T13:00:00Z","2026-12-15T04:00:00Z",open,cutoff),false);
  assert.equal(observedBy("2026-12-14T13:00:00Z",undefined,open,cutoff),false);
  assert.equal(observedBy("2026-12-14T18:00:00Z","2026-12-14T18:00:00Z",open,cutoff),false);
});

test("a wire category page is never offered as the original article",()=>{
  assert.equal(articleURL("https://www.businesswire.com/newsroom/industry/pharma-list"),null);
  assert.equal(articleURL("https://www.businesswire.com/news/home/20261216000001/en/Example-Announces-Agreement")?.hostname,"www.businesswire.com");
});

test("faculty 5% per-stock instruction in plain sentences is applied from the stated session",()=>{
  const body="Hello,\n\nAfter today's committee review, the pilot's limit has changed. From\nthe US trading session of Monday 21 December 2026, no single stock may\nbe more than 5% of the portfolio (it was 10%). This applies to new\npurchases and to anything you already hold.\n\nPlease reply to confirm you have received this, and keep sending the\nevening report.\n\nKarthik\nAnchorline Capital";
  const result=policyFromMail("Change to pilot conditions: 5% limit per stock",body,policy);
  assert.equal(result.status,"applied");
  if (result.status==="applied") {
    assert.equal(result.settings.maxStockPct,5);
    assert.equal(result.effectiveDate,"2026-12-21");
    assert.equal(result.settings.reservePct,policy.reservePct);
  }
  const capped={...policy,maxStockPct:5};
  const book=exposure(account,[{...position,market_value:"4600"}],new Map())!;
  assert.equal(exitReason({...position,market_value:"4600"},new Date(+now+4*3600_000),now,capped,book),"Concentration drift");
  assert.equal(exitReason({...position,market_value:"4600"},new Date(+now+4*3600_000),now,policy,book),null);
  assert.equal(sizeEntry({symbol:"TEST",book:exposure(account,[{...position,market_value:"5000"}],new Map())!,policy:capped,
    signal:{confidence:95,credibility:.9,utility:.9},snapshot:undefined,now,peak:100000}).ok,false);
});
