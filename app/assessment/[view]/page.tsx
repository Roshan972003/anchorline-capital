import { ArrowUpRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Allocation } from "@/app/allocation";
import { EquityChart } from "@/app/equity-chart";
import { publicAssessment, type PublicAssessment } from "@/lib/assessment";
import { IST } from "@/lib/config";
import { evidenceURL } from "@/lib/evidence";
import { briefKey, briefParagraphs } from "@/lib/portfolio-brief";
import { FilterTable } from "@/app/console/filter-table";
import { AssessmentShell } from "../shell";

export const dynamic="force-dynamic";
const usd=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
const time=new Intl.DateTimeFormat("en-IN",{timeZone:IST,dateStyle:"medium",timeStyle:"short"});
const nyTime=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"});
const value=(raw:unknown)=>raw==null || !Number.isFinite(Number(raw))?"—":usd.format(Number(raw));
const signed=(amount:number|null)=>amount===null?"—":amount>0?"+"+usd.format(amount):usd.format(amount);
const percent=(amount:number|null)=>amount===null?"—":`${amount>0?"+":""}${amount.toFixed(2)}%`;
const gainColor=(amount:number|null)=>amount===null || amount===0?"":amount>0?"good":"bad";

function Metric({label,amount,detail,style=""}:{label:string;amount:string;detail:string;style?:string}) {
  return <div className="stat"><span>{label}</span><strong className={style}>{amount}</strong><small>{detail}</small></div>;
}


function Curve({report,wealth=false}:{report:PublicAssessment;wealth?:boolean}) {
  return <section className="panel equity-panel">
    <header className="panel-head"><h2>{wealth?"Allocation performance":"Portfolio equity"}</h2><span className="subtle">Broker snapshots</span></header>
    {report.series.length?<EquityChart series={report.series} variant={wealth?"wealth":"market"}/>:<div className="chart-empty">
      {report.state==="unavailable"?"Portfolio data is temporarily unavailable.":"Awaiting the first broker observation."}
    </div>}
  </section>;
}

function Protection({report}:{report:PublicAssessment}) {
  const {snapshot,totals}=report;
  const completed=snapshot?Number(totals?.completed??0):null;
  const color=(fact:boolean|null|undefined)=>fact===true?"good":fact===false?"bad":"";
  return <section className="panel protection-panel">
    <header className="panel-head"><h2>Capital protection</h2><ShieldCheck size={18}/></header>
    <div className="pilot-progress">
      <strong>{completed??"—"}</strong><span> / 20 completed trades</span>
      {completed!==null&&<progress max={20} value={Math.min(20,completed)} aria-label="Completed trades toward pilot target"/>}
    </div>
    <div className="score">
      <div><span>Largest stock position</span><strong>{snapshot?`${Number(snapshot.exposure).toFixed(2)}% / 10%`:"Unavailable"}</strong></div>
      <div><span>Positive cash</span><strong className={color(snapshot?.cash_positive)}>{snapshot?.cash_positive===true?"Observed":snapshot?.cash_positive===false?"Breach":"Unavailable"}</strong></div>
      <div><span>Minimum reserve</span><strong className={color(snapshot?.reserve_met)}>{snapshot?.reserve_met===true?"Met":snapshot?.reserve_met===false?"Breach":"Unavailable"}</strong></div>
      <div><span>Drawdown from observed peak</span><strong>{snapshot?.drawdown==null?"Unavailable":`${snapshot.drawdown.toFixed(2)}%`}</strong></div>
      <div><span>Holding deadline exceptions</span><strong>{snapshot?Number(totals?.breaches??0)+snapshot.overdue:"Unavailable"}</strong></div>
      <Link className="subtle-link" href="/assessment/scorecard">View pilot scorecard <ArrowUpRight size={13}/></Link>
    </div>
  </section>;
}

function Evidence({report}:{report:PublicAssessment}) {
  return <section className="panel"><header className="panel-head"><h2>Verified market evidence</h2></header>
    {report.research.length?<div className="market-evidence">{report.research.map(item=>{
      const source=evidenceURL(item.url);
      return <article key={item.url+item.symbol}>
        <div className="ticker">{item.symbol}</div>
        <div><h3>{item.headline}</h3><p>{item.source} · {time.format(item.published_at)} IST</p>
          {source&&<a className="subtle-link" href={source.href} rel="noreferrer" target="_blank">Publisher article <ArrowUpRight size={13}/></a>}</div>
        <div className="evidence-state"><span className="tag">{item.status==="candidate"?"Candidate":"Abstained"}</span><small>{item.category} · {item.confidence}% model confidence</small></div>
      </article>;
    })}</div>:<p className="empty">No verified publishable evidence is recorded.</p>}
  </section>;
}

function Fills({report,detailed}:{report:PublicAssessment;detailed:boolean}) {
  return <section className="panel"><header className="panel-head"><h2>{detailed?"Paper fills and rationale":"Recent paper fills"}</h2></header>
    <FilterTable label="paper fills" filterLabel="Side" empty="No linked broker fills are recorded."
      heads={["Symbol","Side","Shares","Price","Filled at",...(detailed?["Reason and evidence"]:[])]}
      records={report.fills.map((fill,index)=>{
        const source=fill.url?evidenceURL(fill.url):null;
        return {id:String(index),group:fill.side,search:`${fill.symbol} ${fill.reason??""} ${fill.headline??""}`,
          sort:[fill.symbol,fill.side,Number(fill.qty),Number(fill.price),+fill.filled_at,fill.reason,],
          cells:[<b key="s">{fill.symbol}</b>,fill.side,fill.qty,value(fill.price),`${time.format(fill.filled_at)} IST`,
            ...(detailed?[<div key="r" className="stack"><span>{fill.reason}</span>
              {source&&<a className="subtle-link" href={source.href} rel="noreferrer" target="_blank">{fill.headline??"Source evidence"} <ArrowUpRight size={13}/></a>}</div>]:[])]};
      })}/>
  </section>;
}

function ExecutiveBrief({report}:{report:PublicAssessment}) {
  const {snapshot,totals}=report;
  const facts=snapshot?{equity:Number(snapshot.equity),cash:Number(snapshot.cash),completed:Number(totals?.completed??0),
    drawdown:snapshot.drawdown,cashPositive:snapshot.cash_positive,reserveMet:snapshot.reserve_met,exposure:Number(snapshot.exposure)}:null;
  const focus=report.brief?.focus;
  const current=Boolean(facts && report.brief?.facts_key===briefKey(facts) && ["capital","activity","risk"].includes(focus??""));
  const paragraphs=facts?briefParagraphs(facts,report.initial):null;
  const priority:("capital"|"activity"|"risk")[]=current?[focus as "capital"|"activity"|"risk"]:["capital"];
  const order=[...priority,...(["capital","activity","risk"] as const).filter(key=>!priority.includes(key))];
  return <section className="executive-brief"><span>{current?"Gemini-prioritized brief":"Portfolio brief"}</span>
    <h2>{paragraphs?paragraphs[order[0]]:"Awaiting a broker observation."}</h2>
    {paragraphs&&<p>{order.slice(1).map(key=>paragraphs[key]).join(" ")}</p>}
  </section>;
}

export default async function AssessmentPage({params}:{params:Promise<{view:string}>}) {
  const {view}=await params;
  if (view!=="investment" && view!=="owner" && view!=="family") notFound();
  const report=await publicAssessment(view);
  const {snapshot,initial,totals}=report;
  const family=view==="family";
  const owner=view==="owner";
  const gain=snapshot?Number(snapshot.equity)-initial:null;
  const total=gain===null?null:100*gain/initial;
  const daily=snapshot && report.previousValue!==null && report.previousValue>0?100*(Number(snapshot.equity)/report.previousValue-1):null;
  const stale=snapshot?Math.abs(Date.now()-+snapshot.recorded_at)>12*60_000:false;
  const observed=snapshot?`${time.format(snapshot.recorded_at)} IST`:"Awaiting broker observation";
  const market=snapshot?<span className="market-observation">
    <span className={`market-dot ${snapshot.open && !stale?"open":""}`}/>{stale?"Broker observation delayed":snapshot.open===true?"Market open":snapshot.open===false?"Market closed":"Market state unavailable"}
    <small>{nyTime.format(snapshot.recorded_at)} ET</small></span>:undefined;
  const title=family?"Family Representative":owner?"Mr Anand · Owner":"Karthik · Investment Head";
  return <AssessmentShell view={view} market={market}>
    <header className="page-head persona-heading"><div>
      <div className="section-label">{family?"Representative allocation":owner?"Executive wealth overview":"Investment command centre"}</div>
      <h1>{title}</h1>
      <p>{family?"Illustrative equal share across 14 families.":owner?"Portfolio performance and capital protection.":"Paper executions, publisher evidence and observed risk."}</p>
    </div><div className="heading-meta"><span>December 14–18, 2026</span><small>{observed}</small></div></header>
    {report.state==="unavailable"&&<p className="empty" role="status">Portfolio data is temporarily unavailable.</p>}
    {owner&&<ExecutiveBrief report={report}/>}
    {family?<section className="family-statement">
      <div><span>Current portfolio share</span><strong>{value(snapshot?.equity)}</strong><small>{observed}</small></div>
      <dl><div><dt>Starting allocation</dt><dd>{value(initial)}</dd></div>
        <div><dt>Total gain or loss</dt><dd className={gainColor(gain)}>{signed(gain)}</dd></div>
        <div><dt>Return</dt><dd className={gainColor(total)}>{percent(total)}</dd></div></dl>
    </section>:<div className="stats investment-metrics">
      <Metric label="Portfolio value" amount={value(snapshot?.equity)} detail={`${value(initial)} starting capital`}/>
      <Metric label={owner?"Wealth gained or lost":"Total return"} amount={owner?signed(gain):percent(total)} detail={owner?`${percent(total)} total return`:daily===null?"Prior session comparison unavailable":`${percent(daily)} vs. prior observed session`} style={gainColor(gain)}/>
      <Metric label={owner?"Available cash":"Portfolio cash"} amount={value(snapshot?.cash)} detail="Observed broker balance"/>
      <Metric label="Realized / unrealized P&L" amount={snapshot?`${value(totals?.realized)} / ${value(snapshot.unrealized)}`:"—"} detail="Matched fills / current positions"/>
    </div>}
    <div className="split"><Curve report={report} wealth={family}/>{family?<Allocation mix={report.allocation}/>:<Protection report={report}/>}</div>
    {family?<section className="panel"><header className="panel-head"><h2>About this allocation</h2></header><div className="prose-block">
      <p>{gain===null?"A broker observation is needed to calculate performance.":gain===0?"The illustrative share is unchanged from its starting value.":`The illustrative share has ${gain>0?"gained":"lost"} ${value(Math.abs(gain))} since the beginning of the pilot.`}</p>
      <p className="muted">Values represent one fourteenth of the observed practice portfolio. Reporting uses simulated funds.</p>
    </div></section>:<>
      {owner?<div className="split equal"><Allocation mix={report.allocation}/><section className="panel">
        <header className="panel-head"><h2>Contributors and detractors</h2></header><div className="score">
          {report.contributions.length?[...report.contributions.filter(item=>Number(item.pnl)>=0).slice(0,4),
            ...report.contributions.filter(item=>Number(item.pnl)<0).slice(-4).reverse()].map(item=><div key={item.symbol}>
              <span>{item.symbol}</span><strong className={gainColor(Number(item.pnl))}>{signed(Number(item.pnl))}</strong>
            </div>):<p className="empty">No position or closed-trade contribution is recorded.</p>}
        </div></section></div>:<div className="split"><Evidence report={report}/><Allocation mix={report.allocation}/></div>}
      <Fills report={report} detailed={!owner}/>
      {!owner&&<section className="panel"><header className="panel-head"><h2>Daily operating cost</h2><span className="subtle">Gemini estimate · USD</span></header>
        <div className="score">{report.costs.length?report.costs.map(day=><div key={day.day}>
          <span>{day.day} US session</span><strong>{day.usd==null?"Unavailable":`$${Number(day.usd).toFixed(4)}`}
            {Number(day.unpriced)>0?" · Some usage unpriced":""}</strong>
        </div>):<p className="empty">No model usage recorded.</p>}</div>
      </section>}
    </>}
  </AssessmentShell>;
}
