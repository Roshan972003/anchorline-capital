import { INITIAL_CAPITAL, databaseConnectionString } from "./config";
import { database } from "./db";
import { dailyModelCosts } from "./dashboard";

export type AssessmentView = "investment"|"owner"|"family";
const REPRESENTATIVE_SHARE=1/14;
type PublicSnapshot={
  recorded_at:Date;equity:string;cash:string|null;unrealized:string|null;exposure:string;
  cash_positive:boolean|null;reserve_met:boolean|null;overdue:number;
  ny_session:string; open:boolean|null; next_open:string|null; drawdown:number|null;
};
type PublicFill={
  symbol:string;side:string;qty:string;price:string;filled_at:Date;reason:string|null;headline:string|null;url:string|null;
};
type PublicTotals={completed:string;realized:string;breaches:string;buys:string;evidenced:string};
export type PublicAssessment={
  state:"available"|"pending"|"unavailable";
  snapshot:PublicSnapshot|null;
  series:{at:string;value:number}[];
  fills:PublicFill[];
  contributions:{symbol:string;pnl:string}[];
  totals:PublicTotals|null;
  initial:number;
  costs:{day:string;usd:string|null;unpriced:string}[];
  previousValue:number|null;
  allocation:{cash:number;equities:number}|null;
  research:{id:string;symbol:string;headline:string;url:string;source:string;published_at:Date;status:string;category:string;confidence:number}[];
  brief:{focus:string;facts_key:string;written_at:Date}|null;
};

export async function publicAssessment(view:AssessmentView):Promise<PublicAssessment> {
  const family=view==="family";
  const result:PublicAssessment={state:"pending",snapshot:null,series:[],fills:[],contributions:[],totals:null,costs:[],previousValue:null,allocation:null,research:[],brief:null,
    initial:family?INITIAL_CAPITAL*REPRESENTATIVE_SHARE:INITIAL_CAPITAL};
  if (!databaseConnectionString()) return result;
  try {
    const db=database();
    const share=family?REPRESENTATIVE_SHARE:1;
    // This projection never queries user records, actual family allocations, email, worker logs or operational configuration.
    const [latest,history,totals,fills,costs,contributions,prior,research,brief]=await Promise.all([
      db.query<PublicSnapshot>(`SELECT recorded_at,equity*$1::numeric equity,
        CASE WHEN $2::boolean THEN NULL ELSE cash END cash,
        CASE WHEN $2::boolean THEN NULL ELSE unrealized END unrealized,exposure,
        (compliance->>'cashPositive')::boolean cash_positive,(compliance->>'reserveMet')::boolean reserve_met,
        COALESCE(jsonb_array_length(compliance->'overdue'),0)::integer overdue,
        ny_session::text,(compliance->>'isOpen')::boolean AS open,compliance->>'nextOpen' AS next_open,
        (compliance->>'drawdownPct')::float AS drawdown
        FROM snapshots ORDER BY recorded_at DESC LIMIT 1`,[share,family]),
      db.query<{at:Date;value:string}>(`SELECT max(recorded_at) AS at,(array_agg(equity*$1::numeric ORDER BY recorded_at DESC))[1] AS value
        FROM snapshots GROUP BY date_bin('15 minutes',recorded_at,'2026-12-14'::timestamptz) ORDER BY at`,[share]),
      family?null:db.query<PublicTotals>(`SELECT (SELECT count(*) FROM outcomes WHERE closed_at<=deadline) completed,
        (SELECT COALESCE(sum(pnl),0) FROM outcomes) realized,
        (SELECT count(*) FROM outcomes WHERE closed_at>deadline) breaches,
        (SELECT count(DISTINCT f.broker_order_id) FROM fills f WHERE side='buy') buys,
        (SELECT count(DISTINCT f.broker_order_id) FROM fills f JOIN broker_orders bo ON bo.id=f.broker_order_id
          JOIN order_intents i ON i.client_id=bo.client_id WHERE f.side='buy' AND i.signal_id IS NOT NULL) evidenced`),
      family?null:db.query<PublicFill>(`SELECT f.symbol,f.side,f.qty,f.price,f.filled_at,
        CASE WHEN f.side='buy' THEN s.detail->>'rationale' ELSE i.reason END reason,n.headline,s.detail->>'url' url
        FROM fills f JOIN broker_orders bo ON bo.id=f.broker_order_id JOIN order_intents i ON i.client_id=bo.client_id
        LEFT JOIN order_intents original ON original.client_id=i.trade_id
        JOIN signals s ON s.id=COALESCE(i.signal_id,original.signal_id)
        JOIN news n ON n.id=s.news_id AND n.content_hash=s.content_hash ORDER BY f.filled_at DESC LIMIT $1`,[view==="investment"?120:8]),
      view==="investment"?dailyModelCosts():null,
      view==="owner"?db.query<{symbol:string;pnl:string}>(`
        WITH exposure AS (
          SELECT symbol,pnl FROM outcomes
          UNION ALL SELECT symbol,(raw->>'unrealized_pl')::numeric FROM broker_positions
        ) SELECT symbol,sum(pnl) pnl FROM exposure GROUP BY symbol ORDER BY pnl DESC`):null,
      db.query<{value:string}>(`SELECT equity*$1::numeric value FROM snapshots
        WHERE ny_session<(SELECT ny_session FROM snapshots ORDER BY recorded_at DESC LIMIT 1)
        ORDER BY recorded_at DESC LIMIT 1`,[share]),
      view==="investment"?db.query<PublicAssessment["research"][number]>(`
        SELECT s.symbol,n.id,n.headline,n.url,n.source,n.published_at,n.analysis_status status,
          s.detail->>'category' category,(s.detail->>'confidence')::int confidence
        FROM signals s JOIN news n ON n.id=s.news_id AND n.content_hash=s.content_hash
        WHERE n.analysis_status IN ('abstained','candidate') ORDER BY s.created_at DESC LIMIT 6`):null,
      view==="owner"?db.query<NonNullable<PublicAssessment["brief"]>>(`
        SELECT focus,facts_key,written_at FROM executive_briefs ORDER BY written_at DESC LIMIT 1`):null,
    ]);
    const snapshot=latest.rows[0]??null;
    const cash=Number(snapshot?.cash);
    const equity=Number(snapshot?.equity);
    const allocation=snapshot && !family && snapshot.cash!==null && cash>=0 && equity>=cash?
      {cash,equities:equity-cash}:null;
    const familyAllocation=family && snapshot ? (await db.query<{cash:string;value:string}>(`
      SELECT cash*$1::numeric cash,equity*$1::numeric value FROM snapshots WHERE recorded_at=$2`,
      [share,snapshot.recorded_at])).rows[0]:null;
    const familyMix=familyAllocation && Number(familyAllocation.cash)>=0 && Number(familyAllocation.value)>=Number(familyAllocation.cash) ?
      {cash:Number(familyAllocation.cash),equities:Number(familyAllocation.value)-Number(familyAllocation.cash)}:null;
    return {...result,state:latest.rowCount?"available":"pending",snapshot,allocation:allocation??familyMix,
      previousValue:prior.rows[0]?Number(prior.rows[0].value):null,research:research?.rows??[],brief:brief?.rows[0]??null,
      series:history.rows.map(row=>({at:row.at.toISOString(),value:Number(row.value)})),totals:totals?.rows[0]??null,
      fills:fills?.rows??[],contributions:contributions?.rows??[],
      costs:costs?.rows.map(({day,usd,unpriced})=>({day,usd,unpriced}))??[]};
  } catch {
    return {...result,state:"unavailable"};
  }
}
