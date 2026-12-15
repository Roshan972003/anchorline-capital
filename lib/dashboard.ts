import type { Identity } from "./auth";
import { MAY_OPERATE, ownFamily } from "./auth";
import { databaseConnectionString, entryEnabled, hasMailboxCredentials, hasPaperCredentials, INITIAL_CAPITAL, mailEnabled, sessionDate } from "./config";
import { database } from "./db";
import { pendingBuys, policySchema } from "./risk";
import type { Order } from "./alpaca";
import type { Signal } from "./evidence";

export type Snapshot = {recorded_at:Date;equity:string;cash:string;unrealized:string;exposure:string;compliance:{
  cashPositive:boolean;reserveMet:boolean|null;matched:boolean;overdue:string[];isOpen:boolean;nextOpen:string;pending:number;drawdownPct:number;
}};
export type TradeRow = {id:string;symbol:string;side:string;state:string;reason:string;deadline:Date;at:Date;
  order_qty:string;fill_qty:string|null;avg:string|null;url:string|null;headline:string|null;outcome:string|null;signal:Signal|null};
type DecisionRow={id:string;symbol:string|null;accepted:boolean;reason:string;decided_at:Date;evidence:{headline?:string;url?:string}|null};
type PositionRow={symbol:string;qty:string;market_value:string;unrealized:string;deadline:Date|null;observed_at:Date};
type Job={name:string;status:string;started_at:Date;finished_at:Date|null;last_success:Date|null;failures:string;detail:string|null};
export type Book = {snapshot:Snapshot|null;series:{at:string,value:number}[]};
export async function readBook(user:Identity):Promise<Book> {
  const db=database();
  if (user.role==="family") throw new Error("Use the family projection");
  const [snapshot,curve]=await Promise.all([
    db.query<Snapshot>(`SELECT recorded_at,equity,cash,unrealized,exposure,compliance FROM snapshots ORDER BY recorded_at DESC LIMIT 1`),
    db.query<{at:Date;value:string}>(`SELECT max(recorded_at) AS at,(array_agg(equity ORDER BY recorded_at DESC))[1] AS value
      FROM snapshots GROUP BY date_bin('15 minutes',recorded_at,'2026-12-14'::timestamptz) ORDER BY at`),
  ]);
  return {snapshot:snapshot.rows[0]??null,series:curve.rows.map(row=>({at:row.at.toISOString(),value:Number(row.value)}))};
}
export async function readFamily(user:Identity) {
  if (!user.family_id || !ownFamily(user,user.family_id)) throw new Error("Family access denied");
  const db=database();
  const allocation=(await db.query<{name:string;share:string;assumed:boolean}>(`SELECT name,share,assumed
    FROM family_allocations WHERE id=$1`,[user.family_id])).rows[0];
  if (!allocation) return null;
  const [snapshot,curve]=await Promise.all([
    db.query<{at:Date;value:string;compliance:Pick<Snapshot["compliance"],"cashPositive"|"reserveMet">;exposure:string}>(`
      SELECT recorded_at at,equity*$1::numeric value,
      jsonb_build_object('cashPositive',compliance->'cashPositive','reserveMet',compliance->'reserveMet') compliance,exposure
      FROM snapshots ORDER BY recorded_at DESC LIMIT 1`,[allocation.share]),
    db.query<{at:Date;value:string}>(`SELECT max(recorded_at) AS at,(array_agg(equity*$1::numeric ORDER BY recorded_at DESC))[1] AS value
      FROM snapshots GROUP BY date_bin('15 minutes',recorded_at,'2026-12-14'::timestamptz) ORDER BY at`,[allocation.share]),
  ]);
  return {name:allocation.name,assumed:allocation.assumed,starting:Number(allocation.share)*INITIAL_CAPITAL,share:Number(allocation.share),
    snapshot:snapshot.rows[0]??null,series:curve.rows.map(row=>({at:row.at.toISOString(),value:Number(row.value)}))};
}
export async function readOwner(user:Identity) {
  if (user.role!=="owner") throw new Error("Owner access denied");
  const db=database();
  const [book,results,activity,count]=await Promise.all([
    readBook(user),
    db.query<{symbol:string;pnl:string}>(`WITH contributions AS (
      SELECT symbol,sum(pnl) pnl FROM outcomes GROUP BY symbol
      UNION ALL SELECT symbol,(raw->>'unrealized_pl')::numeric FROM broker_positions
    ) SELECT symbol,sum(pnl) pnl FROM contributions GROUP BY symbol ORDER BY pnl DESC`),
    db.query<{symbol:string;side:string;qty:string;filled_at:Date}>(`
      SELECT symbol,side,qty,filled_at FROM fills ORDER BY filled_at DESC LIMIT 8`),
    db.query<{n:string}>("SELECT count(*) n FROM outcomes"),
  ]);
  return {book,results:results.rows,activity:activity.rows,completed:Number(count.rows[0].n)};
}
export const tradeQuery=`SELECT i.client_id id,i.symbol,i.side,COALESCE(o.state,i.state) state,i.reason,i.deadline,i.created_at at,
  i.request->>'qty' order_qty,o.raw->>'filled_qty' fill_qty,o.raw->>'filled_avg_price' avg,
  n.headline, s.detail->>'url' url,s.detail signal,x.pnl outcome
  FROM order_intents i LEFT JOIN broker_orders o ON o.client_id=i.client_id LEFT JOIN order_intents e ON i.trade_id=e.client_id
  LEFT JOIN signals s ON s.id=COALESCE(i.signal_id,e.signal_id) LEFT JOIN news n ON n.id=s.news_id AND n.content_hash=s.content_hash
  LEFT JOIN outcomes x ON x.trade_id=COALESCE(i.trade_id,i.client_id)`;
export async function readTrade(user:Identity,id:string) {
  if (!MAY_OPERATE(user.role)) return null;
  const db=database();
  const trade=(await db.query<TradeRow>(tradeQuery+" WHERE i.client_id=$1",[id])).rows[0];
  if (!trade) return null;
  const related=await db.query<TradeRow>(tradeQuery+`
    WHERE i.client_id=(SELECT COALESCE(trade_id,client_id) FROM order_intents WHERE client_id=$1)
      OR i.trade_id=(SELECT COALESCE(trade_id,client_id) FROM order_intents WHERE client_id=$1) ORDER BY i.created_at`,[id]);
  const ids=related.rows.map(order=>order.id);
  const fills=(await db.query<{id:string;side:string;qty:string;price:string;filled_at:Date}>(`SELECT f.id,f.side,f.qty,f.price,f.filled_at FROM fills f
    JOIN broker_orders b ON b.id=f.broker_order_id WHERE b.client_id=ANY($1::text[]) ORDER BY f.filled_at,f.id`,[ids])).rows;
  return {...trade,fills,orders:related.rows};
}
export async function overview(user:Identity) {
  if (!MAY_OPERATE(user.role)) throw new Error("Investment access denied");
  const db=database();
  const [book,positions,trades,decisions,totals,report,health]=await Promise.all([
    readBook(user),
    db.query<PositionRow>(`SELECT p.symbol,p.qty,p.raw->>'market_value' market_value,p.raw->>'unrealized_pl' unrealized,p.observed_at,
      (SELECT min(i.deadline) FROM order_intents i JOIN broker_orders o ON o.client_id=i.client_id
      WHERE i.symbol=p.symbol AND i.side='buy' AND (o.raw->>'filled_qty')::numeric>0 AND NOT EXISTS
      (SELECT 1 FROM outcomes x WHERE x.trade_id=i.client_id)) deadline FROM broker_positions p ORDER BY p.symbol`),
    db.query<TradeRow>(tradeQuery+" ORDER BY i.created_at DESC LIMIT 8"),
    db.query<DecisionRow>("SELECT id,symbol,accepted,reason,decided_at,evidence FROM decisions ORDER BY decided_at DESC LIMIT 6"),
    db.query<{completed:string;breaches:string;realized:string;entries:string;linked:string}>(`
      WITH costs AS (
        SELECT i.client_id,sum(f.qty*f.price)/NULLIF(sum(f.qty),0) basis,count(f.id) n
        FROM order_intents i JOIN broker_orders o ON o.client_id=i.client_id
        JOIN fills f ON f.broker_order_id=o.id AND f.side='buy' WHERE i.side='buy' GROUP BY i.client_id
      ), realized AS (
        SELECT COALESCE(sum((f.price-costs.basis)*f.qty),0) pnl FROM costs JOIN order_intents s ON s.trade_id=costs.client_id
        JOIN broker_orders o ON o.client_id=s.client_id JOIN fills f ON f.broker_order_id=o.id AND f.side='sell'
      )
      SELECT (SELECT count(*) FROM outcomes WHERE closed_at<=deadline) completed,
        (SELECT count(*) FROM outcomes WHERE closed_at>deadline) breaches, (SELECT pnl FROM realized) realized,
        (SELECT count(DISTINCT broker_order_id) FROM fills WHERE side='buy') entries,
        (SELECT count(*) FROM costs) linked`),
    db.query<{status:string;recipient:string;updated_at:Date;id:string}>(`SELECT status,recipient,updated_at,id FROM outgoing_mail
      WHERE id LIKE $1 ORDER BY updated_at DESC LIMIT 1`,[`daily:${sessionDate(new Date())}:%`]),
    db.query<Job>(`SELECT DISTINCT ON (name) name,status,started_at,finished_at,detail,
      max(finished_at) FILTER(WHERE status='ok') OVER(PARTITION BY name) last_success,
      count(*) FILTER(WHERE status='failed') OVER(PARTITION BY name) failures
      FROM job_runs ORDER BY name,started_at DESC`),
  ]);
  return {book,positions:positions.rows,trades:trades.rows,decisions:decisions.rows,totals:totals.rows[0],
    report:report.rows[0]??null,health:health.rows,execution:entryEnabled()};
}
export async function readResearch(user:Identity) {
  if (!MAY_OPERATE(user.role)) throw new Error("Investment access denied");
  const db=database();
  const [news,decisions,learning,catalysts]=await Promise.all([
    db.query<{id:string;headline:string;url:string;source:string;symbols:string[];analysis_status:string;published_at:Date;category:string|null;confidence:number|null}>(`
      SELECT n.id,n.headline,n.url,n.source,n.symbols,n.analysis_status,n.published_at,
        s.detail->>'category' category,(s.detail->>'confidence')::int confidence FROM news n
      LEFT JOIN LATERAL (SELECT detail FROM signals WHERE news_id=n.id AND content_hash=n.content_hash ORDER BY created_at DESC LIMIT 1) s ON true
      WHERE NOT EXISTS (SELECT 1 FROM news newer WHERE newer.id=n.id AND newer.observed_at>n.observed_at)
      ORDER BY n.published_at DESC LIMIT 150`),
    db.query<DecisionRow>("SELECT id,symbol,accepted,reason,decided_at,evidence FROM decisions ORDER BY decided_at DESC LIMIT 80"),
    db.query<{source:string;credibility:string;utility:string;samples:number;aligned:boolean;evaluated_at:Date;detail:{evidence:string;outcome:string};source_pnl:string;history:number[]}>(`
      WITH ranked AS (
        SELECT l.*,row_number() OVER(PARTITION BY source ORDER BY evaluated_at DESC,trade_id DESC) r
        FROM source_learning l
      )
      SELECT source,credibility,utility,samples,aligned,evaluated_at,detail,
        (SELECT sum(pnl) FROM outcomes o WHERE o.source=ranked.source) source_pnl,
        ARRAY(SELECT sample.credibility::float FROM
          (SELECT l.credibility,l.evaluated_at,l.trade_id FROM source_learning l WHERE l.source=ranked.source
            ORDER BY l.evaluated_at DESC,l.trade_id DESC LIMIT 6) sample
          ORDER BY sample.evaluated_at,sample.trade_id) history
      FROM ranked WHERE r=1 ORDER BY credibility DESC,source`),
    db.query<{category:string;n:string;pnl:string;aligned:string}>(`
      SELECT s.detail->>'category' category,count(*) n,sum(o.pnl) pnl,
        count(*) FILTER (WHERE o.pnl>0) aligned FROM outcomes o JOIN order_intents i ON o.trade_id=i.client_id
      JOIN signals s ON s.id=i.signal_id GROUP BY 1 ORDER BY n DESC,category`),
  ]);
  return {news:news.rows,decisions:decisions.rows,learning:learning.rows,catalysts:catalysts.rows};
}

export async function readRisk(user:Identity) {
  if (!MAY_OPERATE(user.role)) throw new Error("Investment access denied");
  const db=database();
  const [versions,book,positions,orders,blocked,uncertain]=await Promise.all([
    db.query<{id:string;effective_at:Date;settings:Record<string,string|number|boolean>;prior:Record<string,string|number|boolean>|null;origin:string}>(`
      SELECT id,effective_at,settings,lag(settings) OVER (ORDER BY id) prior,
        CASE WHEN origin LIKE 'gmail:%' THEN 'Authenticated email' WHEN origin LIKE 'dashboard:%' THEN 'Super Admin' ELSE origin END origin
      FROM policy_versions ORDER BY id DESC LIMIT 30`),
    db.query<Snapshot>("SELECT recorded_at,equity,cash,unrealized,exposure,compliance FROM snapshots ORDER BY recorded_at DESC LIMIT 1"),
    db.query<PositionRow>(`SELECT symbol,qty,raw->>'market_value' market_value,raw->>'unrealized_pl' unrealized,observed_at FROM broker_positions`),
    db.query<{raw:Order}>(`
      SELECT raw FROM broker_orders WHERE state NOT IN ('filled','canceled','expired','rejected')`),
    db.query<DecisionRow>("SELECT id,symbol,accepted,reason,decided_at,evidence FROM decisions WHERE NOT accepted ORDER BY decided_at DESC LIMIT 30"),
    db.query<{n:string}>("SELECT count(*) n FROM order_intents WHERE side='buy' AND state='unknown'"),
  ]);
  const snapshot=book.rows[0]??null;
  const active=policySchema.safeParse(versions.rows[0]?.settings);
  const reserve=snapshot && active.success ? Number(snapshot.equity)*active.data.reservePct/100 : null;
  const pending=Number(uncertain.rows[0].n)>0?null:pendingBuys(orders.rows.map(order=>order.raw));
  const groups=new Map<string,{symbol:string;market:number;reserved:number|null}>();
  for (const position of positions.rows) groups.set(position.symbol,{symbol:position.symbol,market:Number(position.market_value),reserved:pending?.get(position.symbol)??(pending?0:null)});
  for (const [symbol,reserved] of pending??[]) if (!groups.has(symbol)) groups.set(symbol,{symbol,market:0,reserved});
  return {versions:versions.rows,snapshot,reserve,blocked:blocked.rows,groups:[...groups.values()],
    pending:pending?[...pending.values()].reduce((sum,amount)=>sum+amount,0):null};
}

export async function readLedger(user:Identity) {
  if (!MAY_OPERATE(user.role)) throw new Error("Investment access denied");
  const db=database();
  const [trades,external]=await Promise.all([
    db.query<TradeRow>(tradeQuery+" ORDER BY i.created_at DESC LIMIT 100"),
    db.query<{symbol:string;side:string;qty:string;price:string;filled_at:Date}>(`SELECT f.symbol,f.side,f.qty,f.price,f.filled_at
      FROM fills f LEFT JOIN broker_orders o ON o.id=f.broker_order_id LEFT JOIN order_intents i ON i.client_id=o.client_id
      WHERE i.client_id IS NULL ORDER BY f.filled_at DESC LIMIT 50`),
  ]);
  return {trades:trades.rows,external:external.rows};
}
export function dailyModelCosts() {
  return database().query<{day:string;calls:string;tokens:string;usd:string|null;unpriced:string}>(`
    SELECT ((recorded_at AT TIME ZONE 'America/New_York')::date)::text AS "day", count(*) calls,
    COALESCE(sum(input_tokens+output_tokens),0) tokens,sum(usd) usd,count(*) FILTER (WHERE usd IS NULL) unpriced
    FROM ai_usage GROUP BY 1 ORDER BY 1 DESC LIMIT 14`);
}

export async function readOperations(user:Identity) {
  if (!MAY_OPERATE(user.role)) throw new Error("Investment access denied");
  const db=database();
  const [jobs,costs,sent,inbox,audit,mailbox,history,workflow]=await Promise.all([
    db.query<Job>(`SELECT DISTINCT ON (name) name,status,started_at,finished_at,detail,
      max(finished_at) FILTER(WHERE status='ok') OVER(PARTITION BY name) last_success,
      count(*) FILTER(WHERE status='failed') OVER(PARTITION BY name) failures
      FROM job_runs ORDER BY name,started_at DESC`),
    dailyModelCosts(),
    db.query<{id:string;status:string;subject:string;updated_at:Date;report_body:string|null}>(`
      SELECT id,status,subject,updated_at,CASE WHEN id LIKE 'daily:%' OR id LIKE 'final:%' THEN plain END report_body
      FROM outgoing_mail ORDER BY updated_at DESC LIMIT 30`),
    user.role==="investment" ? db.query<{id:string;subject:string;status:string;received_at:Date;reason:string;verified:boolean;version:string|null}>(`
      SELECT m.id,m.subject,m.status,m.received_at,m.reason,(m.fingerprint IS NOT NULL OR m.status='duplicate') verified,p.id version
      FROM incoming_mail m LEFT JOIN policy_versions p ON p.origin='gmail:'||m.id ORDER BY m.received_at DESC LIMIT 30`) : null,
    db.query<{id:string;kind:string;created_at:Date}>(`SELECT id,kind,created_at FROM audit_events ORDER BY id DESC LIMIT 25`),
    db.query<{connected_at:Date;refreshed_at:Date|null}>(`SELECT connected_at,refreshed_at FROM oauth_tokens WHERE mailbox=$1`,
      [process.env.OPERATIONAL_GMAIL_ADDRESS?.trim().toLowerCase()??""]),
    db.query<Pick<Job,"name"|"status"|"started_at"|"finished_at"|"detail">>(`
      SELECT name,status,started_at,finished_at,detail FROM job_runs
      WHERE name IN ('scheduler','trading','news','report','inbox') ORDER BY started_at DESC LIMIT 32`),
    db.query<{news:string;signals:string;decisions:string;orders:string;fills:string}>(`SELECT
      (SELECT count(*) FROM news) news,(SELECT count(*) FROM signals) signals,(SELECT count(*) FROM decisions) decisions,
      (SELECT count(*) FROM order_intents) orders,(SELECT count(*) FROM fills) fills`),
  ]);
  const envReadiness=[
    {provider:"Neon PostgreSQL",set:Boolean(databaseConnectionString())},
    {provider:"Alpaca Paper",set:hasPaperCredentials()},
    {provider:"Gemini Flash",set:Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL)},
    {provider:"SEC EDGAR",set:Boolean(process.env.SEC_USER_AGENT)},
    {provider:"Google Gmail",set:hasMailboxCredentials()},
    {provider:"Scheduler token",set:(process.env.CRON_SECRET?.length??0)>=32},
  ];
  return {jobs:jobs.rows,history:history.rows,workflow:workflow.rows[0],costs:costs.rows,sent:sent.rows,inbox:inbox?.rows??null,audit:audit.rows,
    envReadiness,mailbox:mailbox.rows[0]??null,delivery:mailEnabled(),infrastructure:process.env.INFRASTRUCTURE_USD_PER_DAY?.trim()||null};
}
