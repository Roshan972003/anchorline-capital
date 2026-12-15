import type { Account, Clock, Fill, NewOrder, Order, Position, Session } from "./alpaca";
import { isTerminal, PaperBroker } from "./alpaca";
import { datePlus, entryEnabled, INITIAL_CAPITAL, PILOT_END, PILOT_START, ServiceError, sessionDate } from "./config";
import { audit, type DB, POLICY_LOCK, transaction } from "./db";
import { companyMatches, explicitlyCorrected, isFresh, sha, type Signal } from "./evidence";
import { exitReason, exposure, holdingDeadline, pendingBuys, policySchema, sessionTime, sizeEntry, tradingWindow } from "./risk";

type Intent = {client_id:string;symbol:string;side:"buy"|"sell";signal_id:string|null;deadline:Date;reason:string;created_at:Date;
  trade_id:string|null;state:string;request:NewOrder};
type OpenTrade = {intent:Intent;quantity:number;deadline:Date;entryStillOpen:boolean};
type FilledPart = {qty:number;price:number;at:Date};
const AFTER = "2026-12-13T00:00:00Z";
const FINISHED = "('filled','canceled','expired','rejected')";

export function aggregateFills(buys: FilledPart[], sells: FilledPart[]) {
  if (![...buys,...sells].every(fill=>fill.qty>0 && fill.price>0 && Number.isFinite(fill.qty*fill.price) && Number.isFinite(+fill.at))) return null;
  const bought = buys.reduce((sum,fill)=>sum+fill.qty,0);
  const sold = sells.reduce((sum,fill)=>sum+fill.qty,0);
  if (sold > bought + 1e-7 || (!bought && sold)) return null;
  const basis = buys.reduce((sum,fill)=>sum+fill.qty*fill.price,0);
  const proceeds = sells.reduce((sum,fill)=>sum+fill.qty*fill.price,0);
  const realized = bought ? proceeds-basis*(sold/bought) : 0;
  return {bought,sold,basis,realized,remaining:Math.max(0,bought-sold),
    openedAt:buys.length ? new Date(Math.min(...buys.map(fill=>+fill.at))) : null,
    closedAt:sells.length ? new Date(Math.max(...sells.map(fill=>+fill.at))) : null};
}
export function learningScore(prior:number,count:number,successes:number,weight=12) {
  return (prior*weight+successes)/(weight+count);
}
const fillsFor = (order:Order|undefined,fills:Fill[]) => order ? fills.filter(fill=>fill.order_id===order.id &&
  fill.symbol===order.symbol && fill.side===order.side).map(fill=>({qty:Number(fill.qty),price:Number(fill.price),at:new Date(fill.transaction_time)})) : [];
export function brokerClientId(kind:"entry"|"exit",key:string) {
  return `anc-${kind==="entry"?"b":"s"}-${sha(key).slice(0,36)}`;
}

async function saveOrder(db:DB, order:Order) {
  await db.query(`INSERT INTO broker_orders(id,client_id,symbol,state,changed_at,raw) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (id) DO UPDATE SET state=excluded.state,changed_at=excluded.changed_at,raw=excluded.raw
    WHERE excluded.changed_at >= broker_orders.changed_at`,
  [order.id,order.client_order_id,order.symbol,order.status,order.updated_at||order.created_at,JSON.stringify(order)]);
  await db.query("UPDATE order_intents SET state=$2 WHERE client_id=$1 AND (state NOT IN "+FINISHED+" OR state=$2)",
    [order.client_order_id,order.status]);
}
function mergeOrders(...collections:Order[][]) {
  const orders = new Map<string,Order>();
  for (const order of collections.flat()) {
    const existing = orders.get(order.client_order_id);
    if (!existing || Date.parse(order.updated_at||order.created_at)>=Date.parse(existing.updated_at||existing.created_at)) {
      orders.set(order.client_order_id,order);
    }
  }
  return orders;
}
async function saveOutcome(db:DB, intent:Intent, totals:NonNullable<ReturnType<typeof aggregateFills>>,signal:Signal,deadline:Date) {
  if (!totals.openedAt || !totals.closedAt) return;
  const openedAt=totals.openedAt;
  const closedAt=totals.closedAt;
  const outcome = {heldMinutes:(+closedAt-+openedAt)/60_000, deadlineMet:+closedAt<=+deadline,
    hypothesisAligned:totals.realized>0, pnlBasis:"Matched broker fill proceeds minus fill cost basis, before any separate fees"};
  await transaction(db,async () => {
    const res=await db.query(`INSERT INTO outcomes(trade_id,symbol,bought_at,closed_at,deadline,pnl,basis,source,outcome)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING trade_id`,
    [intent.client_id,intent.symbol,openedAt,closedAt,deadline,totals.realized,totals.basis,signal.source,JSON.stringify(outcome)]);
    if (!res.rowCount) return;
    const history=(await db.query<{n:string;accurate:string;aligned:string}>(`SELECT count(*) n,
      count(*) FILTER (WHERE accurate) accurate,count(*) FILTER (WHERE aligned) aligned FROM source_learning WHERE source=$1`,[signal.source])).rows[0];
    const revisions=(await db.query<{headline:string;body:string}>(`SELECT n.headline,n.body FROM signals s
      JOIN news original ON original.id=s.news_id AND original.content_hash=s.content_hash
      JOIN news n ON n.id=original.id AND n.observed_at>original.observed_at WHERE s.id=$1`,[intent.signal_id])).rows;
    const accurate=!revisions.some(item=>explicitlyCorrected(item.headline,item.body));
    const samples=Number(history.n)+1;
    const credibility=learningScore(signal.source==="sec.gov"?0.91:0.76,samples,Number(history.accurate)+Number(accurate),24);
    const utility=learningScore(0.5,samples,Number(history.aligned)+Number(outcome.hypothesisAligned));
    await db.query(`INSERT INTO source_learning(trade_id,source,accurate,aligned,samples,credibility,utility,detail)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [intent.client_id,signal.source,accurate,outcome.hypothesisAligned,samples,credibility,utility,
      JSON.stringify({evidence:accurate?"Contemporaneous excerpt verified against publisher":"Publisher labeled a later revision as a correction",
        outcome:"Hypothesis evaluated from executed round-trip fills"})]);
    await audit(db,"trade.closed",{tradeId:intent.client_id,symbol:intent.symbol,pnl:totals.realized,deadlineMet:outcome.deadlineMet});
  });
}

async function reconcile(db:DB,broker:PaperBroker,now:Date,calendar:Session[]) {
  const [account,positions,history,open,fills] = await Promise.all([
    broker.account(),broker.positions(),broker.orders(AFTER),broker.openOrders(),broker.fills(AFTER),
  ]);
  const baseline = (await db.query<{broker_id:string;equity:string;cash:string}>("SELECT broker_id,equity,cash FROM snapshots ORDER BY recorded_at LIMIT 1")).rows[0];
  const storedBroker=baseline?.broker_id;
  if (!account.id || (storedBroker && storedBroker !== account.id)) throw new ServiceError("Alpaca",409,"paper account identity changed");
  const intents=(await db.query<Intent>("SELECT * FROM order_intents ORDER BY created_at")).rows;
  const fetched=mergeOrders(history,open);
  const openIds=new Set(open.map(order=>order.client_order_id));
  const missing=intents.filter(intent=>!fetched.has(intent.client_id) && !isTerminal(intent.state));
  const underCap=history.length<500 && open.length<500 && missing.length<10;
  for (const intent of missing.slice(0,10)) {
    const found=await broker.lookup(intent.client_id);
    if (found) fetched.set(intent.client_id,found);
  }
  const prev = (await db.query<{raw:Order}>("SELECT raw FROM broker_orders")).rows.map(row=>row.raw);
  const orders=mergeOrders(prev,[...fetched.values()]);
  await transaction(db,async () => {
    for (const order of fetched.values()) await saveOrder(db,order);
    for (const fill of fills) await db.query(`INSERT INTO fills(id,broker_order_id,symbol,side,qty,price,filled_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO UPDATE SET qty=excluded.qty,price=excluded.price,filled_at=excluded.filled_at WHERE
      (fills.qty,fills.price,fills.filled_at) IS DISTINCT FROM (excluded.qty,excluded.price,excluded.filled_at)`,
      [fill.id,fill.order_id,fill.symbol,fill.side,fill.qty,fill.price,fill.transaction_time]);
    await db.query("DELETE FROM broker_positions WHERE symbol <> ALL($1)",[positions.map(position=>position.symbol)]);
    for (const position of positions) await db.query(`INSERT INTO broker_positions(symbol,qty,raw,observed_at)
      VALUES ($1,$2,$3,$4) ON CONFLICT (symbol) DO UPDATE SET qty=excluded.qty,raw=excluded.raw,observed_at=excluded.observed_at`,
    [position.symbol,position.qty,JSON.stringify(position),now]);
  });
  const intentIds = new Set(intents.map(intent=>intent.client_id));
  const uncertain = intents.filter(intent=>!orders.has(intent.client_id) && !isTerminal(intent.state));
  const active = [...orders.values()].filter(order=>!isTerminal(order.status));
  const external = [...fetched.values()].some(order=>!intentIds.has(order.client_order_id) &&
    (openIds.has(order.client_order_id) || Number(order.filled_qty)>0));
  const validation = positions.every(pos=>pos.side==="long" && pos.asset_class==="us_equity");
  const fillSet=(await db.query<{id:string;broker_order_id:string;symbol:string;side:"buy"|"sell";qty:string;price:string;filled_at:Date}>("SELECT * FROM fills")).rows
    .map(row=>({...row,order_id:row.broker_order_id,transaction_time:row.filled_at.toISOString()}));
  let fillMismatch = [...orders.values()].some(order => intentIds.has(order.client_order_id) &&
    Math.abs(fillsFor(order,fillSet).reduce((sum,fill)=>sum+fill.qty,0)-Number(order.filled_qty))>1e-7);
  const working:OpenTrade[]=[];
  for (const intent of intents.filter(item=>item.side==="buy")) {
    const order=orders.get(intent.client_id);
    const sales=intents.filter(item=>item.trade_id===intent.client_id && item.side==="sell");
    const totals=aggregateFills(fillsFor(order,fillSet),sales.flatMap(item=>fillsFor(orders.get(item.client_id),fillSet)));
    if (!totals) { fillMismatch=true; continue; }
    if (totals.bought<=0 || !totals.openedAt) continue;
    const deadline=holdingDeadline(calendar,totals.openedAt) ?? intent.deadline;
    if (totals.remaining>1e-7) {
      working.push({intent,quantity:totals.remaining,deadline,entryStillOpen:!order || !isTerminal(order.status)});
    } else if (order && isTerminal(order.status) && sales.every(sale=>isTerminal(orders.get(sale.client_id)?.status ?? sale.state))) {
      const signal=(await db.query<{detail:Signal}>("SELECT detail FROM signals WHERE id=$1",[intent.signal_id])).rows[0]?.detail;
      if (signal) await saveOutcome(db,intent,totals,signal,deadline);
      else fillMismatch=true;
    }
  }
  const expected = new Map<string,number>();
  for (const pos of working) expected.set(pos.intent.symbol,(expected.get(pos.intent.symbol)||0)+pos.quantity);
  const drift = positions.some(position=>Math.abs(Number(position.qty)-(expected.get(position.symbol)||0))>1e-6) ||
    [...expected.keys()].some(symbol=>!positions.some(position=>position.symbol===symbol));
  const pending=pendingBuys(active);
  return {account,positions,orders,active,uncertain,working,book:pending ? exposure(account,positions,pending) : null,
    safe:underCap && Boolean(baseline && Number(baseline.equity)===INITIAL_CAPITAL && Number(baseline.cash)===INITIAL_CAPITAL) && !external && validation && !fillMismatch && !drift && !uncertain.length &&
      account.trading_blocked===false && account.account_blocked===false};
}
export function canAttemptExit(orders:Order[], uncertain:{symbol:string}[], symbol:string) {
  return !orders.some(order=>order.symbol===symbol && !isTerminal(order.status)) && !uncertain.some(order=>order.symbol===symbol);
}
async function sendIntent(db:DB,broker:PaperBroker,order:NewOrder,reason:string,deadline:Date,signal?:{id:string;detail:Signal},policyId?:string,tradeId?:string) {
  const reserved=await transaction(db,async () => {
    if (signal) {
      await db.query("SELECT pg_advisory_xact_lock($1)",[POLICY_LOCK]);
      const current=(await db.query<{id:string}>("SELECT id FROM policy_versions WHERE effective_at<=now() ORDER BY id DESC LIMIT 1")).rows[0];
      if (current?.id!==policyId || !entryEnabled()) return false;
    }
    const created=await db.query(`INSERT INTO order_intents(client_id,signal_id,symbol,side,request,reason,deadline,trade_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING client_id`,
    [order.client_order_id,signal?.id??null,order.symbol,order.side,JSON.stringify(order),reason,deadline,tradeId??null]);
    if (!created.rowCount) return false;
    if (signal) await db.query(`INSERT INTO decisions(signal_id,symbol,policy_id,accepted,reason,evidence,dedupe_key)
      VALUES ($1,$2,$3,true,$4,$5,$6)`,[signal.id,order.symbol,policyId,reason,JSON.stringify(signal.detail),"order:"+order.client_order_id]);
    await audit(db,"order.reserved",{clientId:order.client_order_id,symbol:order.symbol,side:order.side,reason});
    return true;
  });
  if (!reserved) return "duplicate" as const;
  let result:Order|null;
  try {
    result=await broker.submit(order);
  } catch (error) {
    if (error instanceof ServiceError && [400,403,422].includes(error.status)) {
      result=await broker.lookup(order.client_order_id);
      // A definite provider rejection without a matching broker order can permit exit retries.
      if (!result && error.status!==422) {
        await db.query("UPDATE order_intents SET state='rejected' WHERE client_id=$1",[order.client_order_id]);
        await audit(db,"order.rejected",{clientId:order.client_order_id,status:error.status});
        return "rejected" as const;
      }
    } else {
      result=await broker.lookup(order.client_order_id).catch(()=>null);
    }
  }
  if (!result || result.client_order_id!==order.client_order_id || result.symbol!==order.symbol || result.side!==order.side) {
    await audit(db,"order.uncertain",{clientId:order.client_order_id});
    return "uncertain" as const;
  }
  await saveOrder(db,result);
  return "submitted" as const;
}
async function rejected(db:DB,reference:{id:string;symbol:string;detail:Signal},policyId:string,reason:string) {
  await db.query(`INSERT INTO decisions(signal_id,symbol,policy_id,accepted,reason,evidence,dedupe_key)
    VALUES ($1,$2,$3,false,$4,$5,$6) ON CONFLICT DO NOTHING`,
  [reference.id,reference.symbol,policyId,reason,JSON.stringify(reference.detail),sha(reference.id+":"+policyId+":"+reason)]);
}

export async function tradingTick(db:DB,broker:PaperBroker,now:Date) {
  const date=sessionDate(now);
  if (date<PILOT_START) return {stage:"pre-pilot"};
  const [clock, calendar, policyRow] = await Promise.all([
    broker.clock(),broker.calendar(datePlus(date,-10),datePlus(date,10)),
    db.query<{id:string;settings:unknown}>("SELECT id,settings FROM policy_versions WHERE effective_at<=now() ORDER BY id DESC LIMIT 1"),
  ]);
  for (const item of calendar) await db.query(`INSERT INTO market_sessions(session_date,open_local,close_local)
    VALUES ($1,$2,$3) ON CONFLICT(session_date) DO UPDATE SET open_local=excluded.open_local,close_local=excluded.close_local,observed_at=now()`,
  [item.date,item.open,item.close]);
  const previous=(await db.query<{recorded_at:Date}>("SELECT recorded_at FROM snapshots ORDER BY recorded_at DESC LIMIT 1")).rows[0];
  const session=calendar.find(item=>item.date===date);
  if (!session && previous && !entryEnabled() && date>PILOT_END) return {stage:"outside-pilot"};
  const book=await reconcile(db,broker,now,calendar);
  const parsed = policySchema.safeParse(policyRow.rows[0]?.settings);
  const pending = book.active.length;
  const window=tradingWindow(clock,session,new Date());
  const exits=[];
  if (window.exit && session) {
    const nearClose=+sessionTime(session.date,session.close)-+now<45*60_000;
    for (const order of book.active.filter(item=>item.side==="buy" && item.client_order_id.startsWith("anc-b-"))) {
      if (order.status!=="pending_cancel" && (nearClose || !entryEnabled() || parsed.data?.paused || +now-Date.parse(order.created_at)>3*60_000)) {
        await broker.cancel(order.id).catch(()=>null);
      }
    }
  }
  for (const trade of book.working) {
    const position=book.positions.find(item=>item.symbol===trade.intent.symbol);
    const reason=+now>=+trade.deadline-40*60_000 ? "Holding deadline" :
      parsed.success && position ? exitReason(position,trade.deadline,now,parsed.data,book.book) : null;
    if (+now>+trade.deadline) {
      await audit(db,"risk.deadline_breached",{symbol:trade.intent.symbol,deadline:trade.deadline});
    }
    const authorized=entryEnabled() || trade.intent.state!=="unknown";
    if (!authorized || !window.exit || !reason || !position || position.side!=="long") continue;
    const orders=book.active.filter(order=>order.symbol===position.symbol);
    if (trade.entryStillOpen) {
      const entry=orders.find(order=>order.client_order_id===trade.intent.client_id && order.side==="buy");
      if (entry) await broker.cancel(entry.id).catch(()=>null);
      continue;
    }
    if (!canAttemptExit(orders,book.uncertain,position.symbol)) {
      for (const order of orders.filter(order=>order.side==="sell" && +now-Date.parse(order.created_at)>120_000)) {
        // Keep a deadline market sell working. Alpaca will expire DAY on close; a fresh attempt is made next session.
        if (order.status==="pending_cancel") continue;
        await audit(db,"exit.awaiting_broker",{symbol:position.symbol,status:order.status});
      }
      continue;
    }
    const knownQty=Math.min(trade.quantity,Number(position.qty));
    if (!Number.isFinite(knownQty) || knownQty<=0) continue;
    const attempts=(await db.query<{n:string}>("SELECT count(*) n FROM order_intents WHERE trade_id=$1",[trade.intent.client_id])).rows[0].n;
    const clientId=brokerClientId("exit",trade.intent.client_id+":"+attempts);
    if (sessionDate(now)>PILOT_END) await audit(db,"risk.post_pilot_recovery",{symbol:position.symbol,deadline:trade.deadline,note:"Late exit-only liquidation after the pilot; compliance breach, not a within-pilot completed trade"});
    const result=await sendIntent(db,broker,{client_order_id:clientId,symbol:position.symbol,side:"sell",qty:String(Number(knownQty.toFixed(8))),
      type:"market",time_in_force:"day"},reason,trade.deadline,undefined,undefined,trade.intent.client_id);
    exits.push(result);
  }

  if (book.book) {
    const unrealized=book.positions.reduce((sum,pos)=>sum+Number(pos.unrealized_pl),0);
    const peak = (await db.query<{peak:string}>("SELECT COALESCE(MAX(equity),$1) peak FROM snapshots",[INITIAL_CAPITAL])).rows[0];
    const compliance={maxPct:book.book.maxPct,cashPositive:book.book.cash>0,
      reserveMet:parsed.success ? book.book.cash-book.book.committed>=book.book.equity*parsed.data.reservePct/100 : null,
      matched:book.safe, overdue:book.working.filter(trade=>+now>+trade.deadline).map(trade=>trade.intent.symbol),
      paperEnabled:entryEnabled(), observedSession:session?.date??null,isOpen:clock.is_open, nextOpen:clock.next_open,
      accountStatus:book.account.status, pending, drawdownPct:100*(1-book.book.equity/Math.max(INITIAL_CAPITAL,Number(peak.peak)))};
    if (Number.isFinite(unrealized)) await db.query(`INSERT INTO snapshots(recorded_at,ny_session,equity,cash,unrealized,exposure,broker_id,compliance)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
    [now,date,book.book.equity,book.book.cash,unrealized,book.book.maxPct,book.account.id,JSON.stringify(compliance)]);
  }

  if (!window.entry || exits.length || !parsed.success || !book.safe || !book.book ||
      book.active.length || !previous || book.book.cash<=0) {
    return {stage:"monitor",safeForEntries:book.safe,activeOrders:pending,exits,executionEnabled:entryEnabled()};
  }
  const deadline=holdingDeadline(calendar,now);
  if (!deadline || +deadline <= +now+55*60_000) return {stage:"no eligible exit window",exits};
  const signals=(await db.query<{id:string;symbol:string;detail:Signal}>(`SELECT s.id,s.symbol,s.detail FROM signals s
    JOIN news n ON n.id=s.news_id AND n.content_hash=s.content_hash AND n.analysis_status='candidate'
    WHERE s.created_at>now()-interval '30 hours'
    AND NOT EXISTS (SELECT 1 FROM news revision WHERE revision.id=n.id AND revision.observed_at>n.observed_at)
    AND NOT EXISTS (SELECT 1 FROM order_intents i WHERE
      i.signal_id=s.id OR (i.symbol=s.symbol AND i.side='buy' AND i.created_at>now()-interval '30 hours'))
    ORDER BY (s.detail->>'confidence')::integer DESC,s.created_at DESC LIMIT 12`)).rows;
  if (!signals.length) return {stage:"no eligible opportunities",exits};
  const peak=Math.max(INITIAL_CAPITAL,Number((await db.query<{peak:string}>("SELECT MAX(equity) peak FROM snapshots")).rows[0]?.peak));
  const market=await broker.snapshots([...new Set(signals.map(signal=>signal.symbol))]);
  const policyId=policyRow.rows[0].id;
  for (const signal of signals) {
    const checkAt=new Date();
    if (!isFresh(new Date(signal.detail.timestamp),checkAt)) {
      await rejected(db,signal,policyId,"News is stale");
      continue;
    }
    const result=sizeEntry({symbol:signal.symbol,book:book.book,policy:parsed.data,signal:signal.detail,
      snapshot:market[signal.symbol],now:checkAt,peak});
    if (!result.ok) {
      await rejected(db,signal,policyId,result.reason);
      continue;
    }
    const asset=await broker.asset(signal.symbol);
    if (!asset.name || !companyMatches(asset.name,signal.detail.company) || asset.class!=="us_equity" || !asset.tradable || asset.status!=="active" || !["NYSE","NASDAQ","ARCA","AMEX","BATS","NYSEARCA"].includes(asset.exchange)) {
      await rejected(db,signal,policyId,"Security is not an eligible listed US equity");
      continue;
    }
    if (!entryEnabled()) {
      await rejected(db,signal,policyId,"Paper execution is disabled");
      continue;
    }
    const currentPolicy=(await db.query<{id:string}>("SELECT id FROM policy_versions WHERE effective_at<=now() ORDER BY id DESC LIMIT 1")).rows[0];
    if (currentPolicy?.id!==policyId) return {stage:"policy changed before entry",exits};
    const recheck=new Date();
    if (+recheck-+now>45_000 || !tradingWindow(clock,session,recheck).entry) return {stage:"refresh required before entry",exits};
    const order:NewOrder={symbol:signal.symbol,qty:String(result.qty),side:"buy",type:"limit",time_in_force:"day",
      limit_price:result.limit.toFixed(2),client_order_id:brokerClientId("entry",signal.id)};
    const status=await sendIntent(db,broker,order,signal.detail.rationale,deadline,signal,policyId);
    return {stage:"entry attempt",status,exits};
  }
  return {stage:"abstained",evaluated:signals.length,exits};
}
