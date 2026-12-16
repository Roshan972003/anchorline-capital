import type { PaperBroker, Session } from "./alpaca";
import { FACULTY, INITIAL_CAPITAL, IST, mailEnabled, PILOT_END, PILOT_START, sessionDate } from "./config";
import type { DB } from "./db";
import { escapeHTML, mailboxAccess, reportTestRecipient, sendOnce } from "./gmail";
import { articleURL, evidenceURL } from "./evidence";
import { sessionTime } from "./risk";

export function reportWindow(session:Session,now:Date) {
  const mins=(+sessionTime(session.date,session.open)-+now)/60_000;
  return mins>=2 && mins<=65;
}
const currency=(n:unknown)=>n===null || n===undefined || !Number.isFinite(Number(n)) ? "Unavailable" :
  new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(Number(n));
const local=(date:Date)=>new Intl.DateTimeFormat("en-IN",{timeZone:IST,dateStyle:"medium",timeStyle:"short"}).format(date);
const tableRows=(facts:[string,string][])=>facts.map(([label,value])=>`<tr><th align="left" style="padding:10px;border-bottom:1px solid #e0e7ed;color:#526478;font-size:13px">${escapeHTML(label)}</th><td align="right" style="padding:10px;border-bottom:1px solid #e0e7ed;color:#182637;font-size:14px">${escapeHTML(value)}</td></tr>`).join("");

export async function dailyReport(db:DB,broker:PaperBroker,now:Date,preview=false) {
  const date=sessionDate(now);
  if (date<PILOT_START || date>PILOT_END || (!preview && !mailEnabled())) return {stage:"delivery disabled or outside pilot"};
  const saved=(await db.query<Session>(`SELECT session_date::text AS date,open_local AS "open",close_local AS "close" FROM market_sessions WHERE session_date=$1`,[date])).rows[0];
  const calendar=saved ? [saved] : await broker.calendar(date,date);
  const session=calendar.find(item=>item.date===date);
  const recipient=reportTestRecipient()||FACULTY;
  if (!recipient) return {status:"recipient-not-configured"};
  if (!session || !reportWindow(session,now)) {
    return {stage:"waiting for pre-open window"};
  }
  const snapshot=await db.query<{equity:string;cash:string;unrealized:string;recorded_at:Date}>(`SELECT * FROM snapshots ORDER BY recorded_at DESC LIMIT 1`);
  const positions=await db.query<{symbol:string;qty:string;unrealized:string}>(`SELECT symbol,qty,raw->>'unrealized_pl' unrealized FROM broker_positions ORDER BY symbol`);
  const fills=await db.query<{symbol:string;side:string;qty:string;price:string;filled_at:Date;reason:string|null;url:string|null}>(`
      SELECT f.symbol,f.side,f.qty,f.price,f.filled_at,i.reason,s.detail->>'url' AS url FROM fills f
      JOIN broker_orders o ON o.id=f.broker_order_id LEFT JOIN order_intents i ON i.client_id=o.client_id
      LEFT JOIN order_intents entry ON entry.client_id=i.trade_id LEFT JOIN signals s ON s.id=COALESCE(i.signal_id,entry.signal_id)
      WHERE f.filled_at >= COALESCE((SELECT MAX(created_at) FROM outgoing_mail WHERE
        status='sent' AND id LIKE 'daily:%' AND recipient=$1 AND id NOT LIKE $2),'2026-12-14'::timestamptz)
      AND f.filled_at <= $3 ORDER BY f.filled_at LIMIT 150`,[
      recipient,`daily:${date}:%`,now]);
  const outcomes=await db.query<{symbol:string;pnl:string;n:string;realized:string;closed_at:Date}>(`SELECT symbol,pnl,
      count(*) OVER() n,sum(pnl) OVER() realized,closed_at FROM outcomes ORDER BY closed_at DESC LIMIT 12`);
  const policy=await db.query<{id:string;settings:Record<string,unknown>}>(`SELECT id,settings FROM policy_versions ORDER BY id DESC LIMIT 1`);
  const usage=await db.query<{usd:string|null;unknown:string}>(`SELECT SUM(usd) usd,count(*) FILTER(WHERE usd IS NULL) unknown FROM ai_usage
      WHERE (recorded_at AT TIME ZONE 'America/New_York')::date=$1::date`,[date]);
  const health=await db.query<{name:string;status:string;started_at:Date}>(`SELECT DISTINCT ON (name) name,status,started_at FROM job_runs
      WHERE name IN ('trading','inbox','news') ORDER BY name,started_at DESC`);
  const rejections=await db.query<{reason:string;n:string}>(`SELECT reason,count(*) n FROM decisions WHERE NOT accepted AND
      decided_at>=$1 GROUP BY reason ORDER BY count(*) DESC,reason LIMIT 5`,[new Date(+now-24*3600_000)]);
  const reviewed=await db.query<{symbol:string;id:string;headline:string;url:string;analysis_status:string;published_at:Date;tier:string|null}>(`
    SELECT DISTINCT ON (s.symbol) s.symbol,n.id,n.headline,n.url,n.analysis_status,n.published_at,s.detail->>'evidenceTier' AS tier
    FROM signals s JOIN news n ON n.id=s.news_id AND n.content_hash=s.content_hash
    WHERE n.analysis_status IN ('candidate','abstained') AND n.published_at BETWEEN $1 AND $2 AND s.created_at <= $2
      AND NOT EXISTS (SELECT 1 FROM news newer WHERE newer.id=n.id AND newer.observed_at>n.observed_at)
    ORDER BY s.symbol,n.published_at DESC
  `,[new Date(+now-24*3600_000),now]);
  const evidence=reviewed.rows.sort((a,b)=>+b.published_at-+a.published_at).slice(0,4).flatMap(item=>{
    const url=articleURL(item.url)?.href;
    if (!url && item.tier!=="feed") return [];
    return [{line:`${item.symbol} · ${item.headline} · ${item.analysis_status==="candidate"?"Awaiting market and risk checks":"Abstained"}${item.tier==="feed"?` · Alpaca News copy, ref ${item.id}${url?"":" (original wire page not available)"}`:""}`,url}];
  });
  const observed=snapshot.rows[0];
  const last=outcomes.rows[0];
  const fees=process.env.INFRASTRUCTURE_USD_PER_DAY?.trim();
  const used=usage.rows[0];
  const validFee=fees && Number.isFinite(Number(fees)) && Number(fees)>=0 ? Number(fees) : null;
  const cost=!Number(used?.unknown||0) ? `$${Number(used?.usd??"0").toFixed(4)}` : "Pending metering or rates";
  const partial=(await db.query<{pnl:string}>(`WITH costs AS (
      SELECT e.client_id,sum(f.qty*f.price)/NULLIF(sum(f.qty),0) basis FROM order_intents e
      JOIN broker_orders bo ON bo.client_id=e.client_id JOIN fills f ON f.broker_order_id=bo.id AND f.side='buy'
      WHERE e.side='buy' GROUP BY e.client_id
    )
    SELECT COALESCE(sum((f.price-costs.basis)*f.qty),0) pnl FROM costs JOIN order_intents i ON i.trade_id=costs.client_id
      JOIN broker_orders bo ON bo.client_id=i.client_id JOIN fills f ON f.broker_order_id=bo.id AND f.side='sell'
      WHERE NOT EXISTS(SELECT 1 FROM outcomes WHERE trade_id=costs.client_id)`)).rows[0]?.pnl;
  const facts: [string,string][]=[
    ["Portfolio value",currency(observed?.equity)],["Cash balance",currency(observed?.cash)],
    ["Total return",observed ? `${((Number(observed.equity)/INITIAL_CAPITAL-1)*100).toFixed(2)}%`:"Unavailable"],
    ["Realized P&L from matched fills",observed ? currency(Number(last?.realized??0)+Number(partial??0)):"Unavailable"],
    ["Unrealized P&L",currency(observed?.unrealized)],["Completed round trips",observed ? (last?.n??"0")+" / 20":"Unavailable"],
    ["Broker observation",observed ? local(observed.recorded_at)+" IST":"No broker observation"],
    ["Estimated Gemini cost today",cost],["Known platform cost per pilot day",currency(validFee)],
  ];
  const quiet=observed
    ? rejections.rows.length ? "No fills recorded for this reporting period. Recent reasons for abstaining include "+rejections.rows.map(row=>row.reason).join(", ")+"."
      : "No fills recorded for this reporting period. No eligible entry or exit was recorded."
    : "A broker observation is unavailable. This report cannot confirm trading activity.";
  const activity=fills.rows.map(fill=>`${fill.side.toUpperCase()} ${fill.qty} ${fill.symbol} @ ${currency(fill.price)} · ${local(fill.filled_at)} IST. ${fill.reason??"No linked strategy reason."}`);
  const open=positions.rows.map(pos=>`${pos.symbol} · ${pos.qty} shares · ${currency(pos.unrealized)} unrealized`);
  const previous=outcomes.rows.map(out=>`${out.symbol} · ${currency(out.pnl)} · closed ${local(out.closed_at)} IST`);
  const policyText=policy.rows[0] ? `Version ${policy.rows[0].id}, ${Object.entries(policy.rows[0].settings).map(([key,value])=>`${key}=${value}`).join(", ")}` :
    "Unavailable";
  const healthText=health.rows.map(job=>`${job.name} ${job.status} at ${local(job.started_at)} IST`).join(", ")||"Scheduled provider status unavailable";
  const plain=[`Anchorline Capital • ${date} US market session`,...facts.map(([label,value])=>`${label}: ${value}`),
    "", "Open positions",...(open.length?open:[observed?"None recorded":"Unavailable"]), "", "Activity",
    ...(activity.length?activity.map((line,i)=>line+(fills.rows[i].url?" "+fills.rows[i].url:"")):[quiet]),
    "", "Reviewed news",...(evidence.length?evidence.map(item=>item.line+(item.url?" "+item.url:"")):["No recently verified news in this reporting window."]),
    "", "Earlier outcomes",...(previous.length?previous:["No completed outcomes recorded"]), "", "Risk policy",policyText,"","System health",healthText].join("\n");
  const list=(lines:string[])=>lines.map(line=>`<li style="margin-bottom:8px">${escapeHTML(line)}</li>`).join("");
  const activityList=activity.map((line,i)=> {
    const url=fills.rows[i].url;
    return `<li style="margin-bottom:10px">${escapeHTML(line)}${url?.startsWith("https://")?` <a href="${escapeHTML(url)}" style="color:#086353">Evidence</a>`:""}</li>`;
  }).join("");
  const html=`<!doctype html><html><body style="margin:0;background:#edf2f6;font-family:Arial,sans-serif;color:#172a3f">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:660px;background:white">
    <tr><td style="padding:28px;background:#131f31;color:white"><div style="color:#86d4bb;font-size:13px">Anchorline Capital</div>
    <h1 style="font-size:27px;margin:10px 0 4px">Pre-market investor brief</h1><p style="margin:0;color:#c6d2df">${date} · US paper equities</p></td></tr>
    <tr><td style="padding:22px"><table width="100%" style="border-collapse:collapse">${tableRows(facts)}</table>
    <h2 style="font-size:18px">Open positions</h2><ul>${list(open.length?open:[observed?"None recorded":"Unavailable"])}</ul>
    <h2 style="font-size:18px">Broker activity</h2><ul>${activityList||list([quiet])}</ul>
    <h2 style="font-size:18px">Reviewed news</h2><ul>${evidence.length?evidence.map(item=>
      `<li style="margin-bottom:8px">${escapeHTML(item.line)}${item.url?` <a href="${escapeHTML(item.url)}" style="color:#086353">Publisher</a>`:""}</li>`).join(""):list(["No recently verified news in this reporting window."])}</ul>
    <h2 style="font-size:18px">Earlier outcomes</h2><ul>${list(previous.length?previous:["No completed outcomes recorded"])}</ul>
    <h2 style="font-size:18px">Policy and system health</h2><p>${escapeHTML(policyText)}</p><p>${escapeHTML(healthText)}</p></td></tr>
    </table></td></tr></table></body></html>`;
  if (preview) {
    return {stage:"rendered with delivery disabled",session:date,hasBrokerSnapshot:Boolean(observed),
      fills:fills.rowCount??0,reviewed:evidence.length,recentOutcomes:outcomes.rowCount??0,plainBytes:Buffer.byteLength(plain),htmlBytes:Buffer.byteLength(html)};
  }
  const id=`daily:${date}:${recipient}`;
  const auth=await mailboxAccess(db);
  return {session:date,stage:await sendOnce(db,auth,{id,recipient,subject:`Anchorline pre-market report | ${date}`,plain,html})};
}

export async function finalPilotReport(db:DB,broker:PaperBroker,now:Date) {
  if (sessionDate(now)<PILOT_END || !mailEnabled() || process.env.REPORT_DELIVERY_MODE!=="faculty" || !FACULTY) return null;
  const session=(await db.query<Session>(`SELECT session_date::text AS date,open_local AS "open",close_local AS "close"
    FROM market_sessions WHERE session_date=$1`,[PILOT_END])).rows[0] ?? (await broker.calendar(PILOT_END,PILOT_END))[0];
  if (!session) return {stage:"awaiting final exchange session"};
  const close=+sessionTime(session.date,session.close);
  if (+now<close+10*60_000) return null;
  const id=`final:${PILOT_END}:${FACULTY}`;
  if ((await db.query("SELECT 1 FROM outgoing_mail WHERE id=$1 AND status='sent'",[id])).rowCount) return {stage:"sent"};

  const ending=(await db.query<{equity:string;cash:string;unrealized:string;recorded_at:Date;matched:boolean|null;pending:number|null}>(`
    SELECT equity,cash,unrealized,recorded_at,(compliance->>'matched')::boolean matched,(compliance->>'pending')::int pending
    FROM snapshots WHERE recorded_at>=$1 ORDER BY recorded_at DESC LIMIT 1`,[new Date(close)])).rows[0];
  const counts=(await db.query<{positions:string;entries:string;linked:string;closed:string;realized:string;late:string;cash:string;exposure:string;observedSessions:string;usd:string|null}>(`
    SELECT (SELECT count(*) FROM broker_positions) positions,
      (SELECT count(DISTINCT broker_order_id) FROM fills WHERE side='buy') entries,
      (SELECT count(DISTINCT f.broker_order_id) FROM fills f JOIN broker_orders b ON b.id=f.broker_order_id JOIN order_intents i ON i.client_id=b.client_id
        WHERE f.side='buy' AND i.signal_id IS NOT NULL) linked,
      (SELECT count(*) FROM outcomes WHERE closed_at<=deadline) closed,(SELECT COALESCE(sum(pnl),0) FROM outcomes) realized,
      (SELECT count(*) FROM outcomes WHERE closed_at>deadline) late,
      (SELECT count(*) FROM snapshots WHERE compliance->>'cashPositive'='false') cash,
      (SELECT count(*) FROM snapshots WHERE exposure>10 AND ny_session BETWEEN $1 AND $2) exposure,
      (SELECT count(DISTINCT ny_session) FROM snapshots WHERE ny_session BETWEEN $1 AND $2 AND compliance->>'paperEnabled'='true'
        AND compliance->>'isOpen'='true') "observedSessions",
      (SELECT sum(usd) FROM ai_usage WHERE (recorded_at AT TIME ZONE 'America/New_York')::date BETWEEN $1 AND $2) usd
  `,[PILOT_START,PILOT_END])).rows[0];
  const clear=ending?.matched===true && ending.pending===0 && counts.positions==="0";
  if (!clear && +now<close+90*60_000) return {stage:"waiting for final broker reconciliation"};
  const evidence=(await db.query<{symbol:string;url:string}>(`SELECT DISTINCT ON (i.symbol) i.symbol,s.detail->>'url' url
    FROM order_intents i JOIN signals s ON s.id=i.signal_id JOIN broker_orders b ON b.client_id=i.client_id
    JOIN fills f ON f.broker_order_id=b.id WHERE i.side='buy' ORDER BY i.symbol,i.created_at DESC LIMIT 12`)).rows;
  const lines=[
    `Anchorline Capital paper pilot • ${PILOT_START} to ${PILOT_END}`,
    `Initial capital: ${currency(INITIAL_CAPITAL)}.`,
    `Ending equity: ${currency(ending?.equity)}. Cash: ${currency(ending?.cash)}.`,
    ending?`Observed return: ${((Number(ending.equity)/INITIAL_CAPITAL-1)*100).toFixed(2)}%. Broker observation: ${local(ending.recorded_at)} IST.`:
      "A post-close broker snapshot was unavailable.",
    `Completed round trips: ${counts.closed} of 20. Matched round-trip realized P&L: ${currency(counts.realized)}.`,
    `Evidence-linked filled entries: ${counts.linked} of ${counts.entries}.`,
    `Recorded holding deadline breaches on closed positions: ${counts.late}. Observed cash breaches: ${counts.cash}. Observed concentration breaches: ${counts.exposure}.`,
    `US sessions with an armed regular-session observation: ${counts.observedSessions} of 5. December 14 was missed.`,
    `Estimated Gemini costs: ${counts.usd===null?"Unavailable":"$"+Number(counts.usd).toFixed(4)}.`,
    clear?"Post-close reconciliation confirmed zero positions and open orders.":
      `Exit or reconciliation exception. Last recorded positions: ${counts.positions}. Working orders: ${ending?.pending??"unavailable"}. Consult the broker ledger for follow-up.`,
    ...evidence.flatMap(item=>{const url=articleURL(item.url); return url?[`${item.symbol} evidence: ${url.href}`]:[];}),
  ];
  const auth=await mailboxAccess(db);
  return {stage:await sendOnce(db,auth,{id,recipient:FACULTY,subject:`Anchorline final paper pilot report | ${PILOT_END}`,plain:lines.join("\n")})};
}
