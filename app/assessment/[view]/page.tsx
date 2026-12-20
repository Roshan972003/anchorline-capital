import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FilterTable } from "@/app/console/filter-table";
import { EquityChart } from "@/app/equity-chart";
import { Donut, Ring } from "@/app/viz";
import { publicAssessment, type PublicAssessment } from "@/lib/assessment";
import { IST, PILOT_END, PILOT_START, sessionDate } from "@/lib/config";
import { articleURL, evidenceURL } from "@/lib/evidence";
import { publicIntelligence, type Intelligence } from "@/lib/intelligence";
import { pilotTimeline } from "@/lib/pilot-assessment";
import { briefKey, briefParagraphs } from "@/lib/portfolio-brief";
import { sessionTime } from "@/lib/risk";
import { AssessmentShell } from "../shell";

export const dynamic="force-dynamic";
const usd=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
const time=new Intl.DateTimeFormat("en-IN",{timeZone:IST,dateStyle:"medium",timeStyle:"short"});
const clock=new Intl.DateTimeFormat("en-IN",{timeZone:IST,hour:"numeric",minute:"2-digit"});
const nyTime=new Intl.DateTimeFormat("en-US",{timeZone:"America/New_York",hour:"numeric",minute:"2-digit"});
const value=(raw:unknown)=>raw==null || !Number.isFinite(Number(raw))?"—":usd.format(Number(raw));
const signed=(amount:number|null)=>amount===null?"—":amount>0?"+"+usd.format(amount):usd.format(amount);
const percent=(amount:number|null)=>amount===null?"—":`${amount>0?"+":""}${amount.toFixed(2)}%`;
const tone=(amount:number|null)=>amount===null || amount===0?"":amount>0?"good":"bad";
const chipTone=(amount:number|null)=>amount===null || amount===0?"":amount>0?"up":"down";

function Panel({title,note,id,className="",children}:{title:string;note?:string;id?:string;className?:string;children:React.ReactNode}) {
  return <section id={id} className={`panel tile ${className}`}><header className="panel-head"><h2>{title}</h2>{note&&<span className="subtle">{note}</span>}</header>{children}</section>;
}

function Equity({report,wealth=false,note}:{report:PublicAssessment;wealth?:boolean;note?:boolean}) {
  const flat=report.fills.length===0 && Number(report.snapshot?.exposure??0)===0;
  return <Panel title={wealth?"Performance":"Portfolio equity"} note="Broker snapshots" className="equity-panel">
    {report.series.length?<EquityChart series={report.series} variant={wealth?"wealth":"market"}/>:<div className="chart-empty">
      {report.state==="unavailable"?"Portfolio data is temporarily unavailable.":"Awaiting the first broker observation."}</div>}
    {note!==false&&flat&&report.series.length>0&&<p className="chart-note">No position has been opened yet, so equity equals the starting cash. The line moves with the first broker fill.</p>}
  </Panel>;
}

function Allocation({report,title="Capital allocation"}:{report:PublicAssessment;title?:string}) {
  const mix=report.allocation;
  return <Panel title={title} note="Latest broker snapshot" className="alloc-panel">
    {mix?<Donut center={value(mix.cash+mix.equities)} sub="Total" parts={[
      {name:"Cash",value:mix.cash,color:"var(--gold)"},{name:"Equities",value:mix.equities,color:"var(--chart-ink)"}]}/>:<p className="empty">Allocation is unavailable.</p>}
  </Panel>;
}

function Meter({label,amount,share,state}:{label:string;amount:string;share?:number;state?:"ok"|"bad"|"na"}) {
  return <div className="meter"><div><span>{label}</span><b className={state==="ok"?"good":state==="bad"?"bad":""}>{amount}</b></div>
    {share!==undefined&&<i><u style={{width:`${Math.max(1.5,Math.min(100,share))}%`}} className={state==="bad"?"bad":""}/></i>}</div>;
}

function Risk({report}:{report:PublicAssessment}) {
  const {snapshot,totals}=report;
  const exposure=snapshot?Number(snapshot.exposure):null;
  const state=(fact:boolean|null|undefined)=>fact===true?"ok":fact===false?"bad":"na";
  return <Panel title="Risk monitor" note="Observed" id="risk">
    <div className="panel-body meters">
      <Meter label="Largest position vs 10% cap" amount={exposure===null?"Unavailable":`${exposure.toFixed(2)}%`} share={exposure===null?undefined:exposure*10} state={exposure!==null&&exposure>10?"bad":"ok"}/>
      <Meter label="Cash balance positive" amount={snapshot?.cash_positive===true?"Observed":snapshot?.cash_positive===false?"Breach":"Unavailable"} state={state(snapshot?.cash_positive)}/>
      <Meter label="Minimum cash reserve" amount={snapshot?.reserve_met===true?"Met":snapshot?.reserve_met===false?"Breach":"Unavailable"} state={state(snapshot?.reserve_met)}/>
      <Meter label="Drawdown from observed peak" amount={snapshot?.drawdown==null?"Unavailable":`${snapshot.drawdown.toFixed(2)}%`}/>
      <Meter label="Holding-deadline exceptions" amount={snapshot?String(Number(totals?.breaches??0)+snapshot.overdue):"Unavailable"} state={snapshot&&Number(totals?.breaches??0)+snapshot.overdue>0?"bad":"ok"}/>
    </div>
  </Panel>;
}

function Progress({report}:{report:PublicAssessment}) {
  const {snapshot,totals}=report;
  const done=snapshot?Number(totals?.completed??0):0;
  return <Panel title="Pilot progress" note="Goal 20">
    <div className="panel-body progress-body">
      <Ring value={done} max={20} label="completed trades"/>
      <dl className="mini"><div><dt>Entries executed</dt><dd>{totals?.buys??0}</dd></div>
        <div><dt>Entries linked to news</dt><dd>{totals?.evidenced??0}</dd></div>
        <div><dt>Closed within three days</dt><dd>{done}</dd></div></dl>
    </div>
    <p className="chart-note">Only round trips closed inside the three-trading-day limit are counted.</p>
  </Panel>;
}

function Operations({intel}:{intel:Intelligence}) {
  return <Panel title="Autonomous system" note="Last 24 hours" id="operations">
    {intel&&intel.jobs.length?<div className="panel-body jobs">{intel.jobs.map(job=><div key={job.name}>
      <i className={job.latest==="ok"?"ok":job.latest==="running"?"":"bad"}/><span>{job.name}</span><b>{job.ok} ok{Number(job.failed)>0?` · ${job.failed} earlier ${Number(job.failed)===1?"failure":"failures"}`:""}</b>
      <small>{job.last?clock.format(job.last):"—"}</small></div>)}</div>:<p className="empty">No scheduled runs recorded in the last 24 hours.</p>}
  </Panel>;
}

function News({report}:{report:PublicAssessment}) {
  return <Panel title="Latest verified news" note="Publisher evidence" className="news-panel">
    {report.research.length?<div className="market-evidence">{report.research.map(item=>{
      const source=articleURL(item.url);
      return <article key={item.url+item.symbol}>
        <div className="ticker">{item.symbol}</div>
        <div><h3>{item.headline}</h3><p>{item.source} · {time.format(item.published_at)}</p>
          {source?<a className="subtle-link" href={source.href} rel="noreferrer" target="_blank">Publisher article <ArrowUpRight size={13}/></a>:<small className="muted">Alpaca News copy · ref {item.id}</small>}</div>
        <div className="evidence-state"><span className="tag">{item.status==="candidate"?"Candidate":"Abstained"}</span><small>{item.category} · {item.confidence}%</small></div>
      </article>;
    })}</div>:<p className="empty">No verified publishable evidence is recorded yet.</p>}
  </Panel>;
}

function Decisions({intel}:{intel:Intelligence}) {
  const rows=intel?.decisions.slice(0,9)??[];
  return <Panel title="Ranked and rejected opportunities" note="Every outcome has a reason">
    {rows.length?<ul className="decisions">{rows.map((d,i)=><li key={i}>
      <b>{d.symbol??"—"}</b><span className={`tag ${d.accepted?"positive":""}`}>{d.accepted?"Entry":"Abstained"}</span>
      <p>{d.reason}</p><small>{clock.format(d.decided_at)}</small></li>)}</ul>:<p className="empty">No decisions recorded yet.</p>}
    <Link className="panel-link" href="/assessment/intelligence">All decisions and discovery coverage <ArrowUpRight size={13}/></Link>
  </Panel>;
}

function Activity({intel}:{intel:Intelligence}) {
  const events=intel?[
    ...intel.jobs.filter(job=>job.last).map(job=>({at:job.last as Date,text:`${job.name} job ${job.latest==="ok"?"completed":"latest run "+job.latest}`,kind:job.latest==="ok"?"ok":"bad"})),
    ...intel.decisions.slice(0,8).map(d=>({at:d.decided_at,text:`${d.symbol??"Signal"} ${d.accepted?"entry approved":"abstained"}`,kind:d.accepted?"ok":"muted"})),
  ].sort((a,b)=>+b.at-+a.at).slice(0,9):[];
  return <Panel title="Agent activity" note="Latest first">
    {events.length?<ol className="timeline">{events.map((event,i)=><li key={i}><i className={event.kind}/><span>{event.text}</span><small>{clock.format(event.at)}</small></li>)}</ol>
      :<p className="empty">No agent activity recorded yet.</p>}
  </Panel>;
}

function PilotDays({days}:{days:Awaited<ReturnType<typeof pilotTimeline>>}) {
  return <Panel title="Pilot" note={`US sessions, Dec 14–${Number(PILOT_END.slice(8))}`}>
    {days?<ul className="days">{days.map(day=>{
      const future=day.date>sessionDate(new Date()) || Boolean(day.open && new Date()<sessionTime(day.date,day.open));
      const label=day.date===PILOT_START && Number(day.open_armed)===0?"Missed live":Number(day.open_armed)>0?"Armed":future?"Upcoming":"Not armed";
      return <li key={day.date}><b>{day.date.slice(5)}</b><span className={`tag ${label==="Armed"?"positive":label==="Missed live"?"caution":""}`}>{label}</span>
        <small>{future?"—":`${day.fills} fills · ${day.closed} closed`}</small></li>;
    })}</ul>:<p className="empty">The pilot timeline is temporarily unavailable.</p>}
    <Link className="panel-link" href="/assessment/scorecard#retrospective">December 14 retrospective <ArrowUpRight size={13}/></Link>
  </Panel>;
}

function Costs({report}:{report:PublicAssessment}) {
  return <Panel title="Daily operating cost" note="Gemini estimate, USD">
    {report.costs.length?<div className="score">{report.costs.map(day=><div key={day.day}><span>{day.day}</span>
      <strong>{day.usd==null?"Unavailable":`$${Number(day.usd).toFixed(4)}`}{Number(day.unpriced)>0?" · some usage unpriced":""}</strong></div>)}</div>:<p className="empty">No model usage recorded.</p>}
  </Panel>;
}

function Ledger({report,detailed}:{report:PublicAssessment;detailed:boolean}) {
  return <Panel title={detailed?"Trade ledger and reasoning":"Recent paper fills"} note="Search, filter and sort" id="ledger">
    <FilterTable label="paper fills" filterLabel="Side" empty="No broker fills yet. Each fill will appear here with its written reason and source link."
      heads={["Symbol","Side","Shares","Price","Filled at",...(detailed?["Reason and evidence"]:[])]}
      records={report.fills.map((fill,index)=>{
        const source=fill.url?evidenceURL(fill.url):null;
        return {id:String(index),group:fill.side,search:`${fill.symbol} ${fill.reason??""} ${fill.headline??""}`,
          sort:[fill.symbol,fill.side,Number(fill.qty),Number(fill.price),+fill.filled_at,fill.reason],
          cells:[<b key="s">{fill.symbol}</b>,fill.side,fill.qty,value(fill.price),`${time.format(fill.filled_at)} IST`,
            ...(detailed?[<div key="r" className="stack"><span>{fill.reason}</span>
              {source&&<a className="subtle-link" href={source.href} rel="noreferrer" target="_blank">{fill.headline??"Source evidence"} <ArrowUpRight size={13}/></a>}</div>]:[])]};
      })}/>
  </Panel>;
}


function Stream({intel}:{intel:Intelligence}) {
  const rows=intel?.decisions.slice(0,10)??[];
  return <section className="panel tile stream-tile">
    <header className="panel-head"><h2><i className="live"/>Intelligence stream</h2><span className="subtle">Autonomous evaluation, newest first</span></header>
    {rows.length?<ol className="stream">{rows.map((d,i)=>{
      const src=d.url?evidenceURL(d.url):null;
      return <li key={i} className={d.accepted?"entry":""}>
        <div className="ev-top"><b className="sym">{d.symbol??"—"}</b><span className={`verdict ${d.accepted?"go":""}`}>{d.accepted?"Entry approved":"Abstained"}</span>
          {d.confidence!=null&&<span className="conf">{d.confidence}% model confidence</span>}<time>{clock.format(d.decided_at)}</time></div>
        {d.headline&&<h3>{d.headline}</h3>}
        <p>{d.reason}</p>
        {src&&<a className="subtle-link" href={src.href} rel="noreferrer" target="_blank">Source evidence <ArrowUpRight size={12}/></a>}
      </li>;
    })}</ol>:<p className="empty">The agent has not evaluated an article yet. Each evaluation will appear here with its evidence and reason.</p>}
    <Link className="panel-link" href="/assessment/intelligence">Search every decision <ArrowUpRight size={13}/></Link>
  </section>;
}

function Funnel({intel,report}:{intel:Intelligence;report:PublicAssessment}) {
  const cov=intel?.coverage;
  const reviewed=cov?cov.statuses.filter(x=>["abstained","candidate"].includes(x.status)).reduce((n,x)=>n+Number(x.count),0):0;
  const steps=cov?[
    {label:"Articles ingested",n:Number(cov.ingested),hint:`${cov.symbols} symbols`},
    {label:"Past the pre-filter",n:reviewed,hint:"Sent to evidence review"},
    {label:"Qualified signals",n:Number(cov.qualified),hint:"Passed evidence and risk gates"},
    {label:"Paper entries",n:Number(report.totals?.buys??0),hint:"Executed at the broker"},
  ]:[];
  const top=Math.max(1,...steps.map(step=>step.n));
  return <Panel title="Discovery funnel" note="Since pilot start">
    {steps.length?<div className="funnel">{steps.map(step=><div key={step.label}>
      <div><span>{step.label}</span><b>{step.n}</b></div><i><u style={{width:`${Math.max(step.n?2:0,100*step.n/top)}%`}}/></i><small>{step.hint}</small></div>)}</div>
      :<p className="empty">Discovery data is unavailable.</p>}
    {cov&&Number(cov.blocked)>0&&<p className="chart-note">{cov.blocked} articles are waiting on publisher access. They are retried, never bypassed.</p>}
  </Panel>;
}

function Reasons({intel}:{intel:Intelligence}) {
  const reasons=intel?.coverage?.reasons??[];
  const top=Math.max(1,...reasons.map(r=>Number(r.count)));
  return <Panel title="Why the agent said no" note="Rejection reasons">
    {reasons.length?<div className="funnel reasons">{reasons.map(r=><div key={r.reason}>
      <div><span>{r.reason}</span><b>{r.count}</b></div><i><u style={{width:`${100*Number(r.count)/top}%`}}/></i></div>)}</div>
      :<p className="empty">No rejections recorded yet.</p>}
  </Panel>;
}

function Hero({report,intel,chip,daily,name}:{report:PublicAssessment;intel:Intelligence;chip:React.ReactNode;daily:number|null;name:string}) {
  const {snapshot,totals,initial}=report;
  const flat=report.fills.length===0 && Number(snapshot?.exposure??0)===0;
  void intel;
  return <section className="panel tile hero">
    <div className="hero-top">
      <div className="hero-value"><span>{name}</span><strong>{value(snapshot?.equity)}</strong></div>
      <div className="hero-chip">{chip}{flat&&<span className="chip" title="Equity equals starting cash because no position has been opened. The line moves with the first broker fill.">No positions opened yet</span>}<small>Started at {value(initial)}</small></div>
    </div>
    <dl className="metrics">
      <div><dt>Cash</dt><dd>{value(snapshot?.cash)}</dd></div>
      <div><dt>Largest position</dt><dd>{snapshot?`${Number(snapshot.exposure).toFixed(2)}%`:"—"}<small> of 10% cap</small></dd></div>
      <div><dt>Realized</dt><dd className={tone(Number(totals?.realized??0))}>{value(totals?.realized)}</dd></div>
      <div><dt>Unrealized</dt><dd className={tone(snapshot?.unrealized==null?null:Number(snapshot.unrealized))}>{value(snapshot?.unrealized)}</dd></div>
      <div><dt>Vs prior session</dt><dd className={tone(daily)}>{daily===null?"Pending":percent(daily)}</dd></div>
    </dl>
    <div className="hero-chart">{report.series.length?<EquityChart series={report.series} variant="market"/>:<div className="chart-empty">{report.state==="unavailable"?"Portfolio data is temporarily unavailable.":"Awaiting the first broker observation."}</div>}</div>
  </section>;
}

function Bullet({label,shown,fill,limit,mode,state}:{label:string;shown:string;fill:number|null;limit:number;mode:"max"|"min";state:"ok"|"warn"|"bad"|"na"}) {
  const scale=mode==="max"?limit*2:100;
  const width=fill===null?0:Math.max(1.5,Math.min(100,100*fill/scale));
  const tick=100*limit/scale;
  return <div className="bullet"><div className="bullet-top"><span>{label}</span><b className={`s-${state}`}>{shown}</b></div>
    <div className={`bullet-track s-${state}`} role="img" aria-label={`${label}: ${shown}`}><u style={{width:`${width}%`}}/><s style={{left:`${tick}%`}}/></div></div>;
}

function Guardrails({report}:{report:PublicAssessment}) {
  const {snapshot,totals}=report;
  const equity=Number(snapshot?.equity), cash=Number(snapshot?.cash);
  const cashPct=snapshot&&equity>0&&Number.isFinite(cash)?100*cash/equity:null;
  const exposure=snapshot?Number(snapshot.exposure):null;
  const drawdown=snapshot?.drawdown??null;
  const done=snapshot?Number(totals?.completed??0):0;
  return <Panel title="Guardrails" note="Live against mandate" id="risk">
    <div className="panel-body bullets">
      <Bullet label="Largest single stock" shown={exposure===null?"—":`${exposure.toFixed(2)}% of 10% cap`} fill={exposure} limit={10} mode="max" state={exposure===null?"na":exposure>10?"bad":exposure>8?"warn":"ok"}/>
      <Bullet label="Cash reserve" shown={cashPct===null?"—":`${cashPct.toFixed(1)}% held, 25% minimum`} fill={cashPct} limit={25} mode="min" state={cashPct===null?"na":cashPct<25?"bad":cashPct<30?"warn":"ok"}/>
      <Bullet label="Drawdown from peak" shown={drawdown===null?"—":`${drawdown.toFixed(2)}% of 5% limit`} fill={drawdown} limit={5} mode="max" state={drawdown===null?"na":drawdown>5?"bad":drawdown>4?"warn":"ok"}/>
      <Bullet label="Completed trades" shown={`${done} of 20 target`} fill={done} limit={20} mode="min" state={done>=20?"ok":"na"}/>
    </div>
  </Panel>;
}

function OwnerHero({report,chip,gain,total,daily}:{report:PublicAssessment;chip:React.ReactNode;gain:number|null;total:number|null;daily:number|null}) {
  const {snapshot,initial}=report;
  const equity=Number(snapshot?.equity), cash=Number(snapshot?.cash);
  const cashPct=snapshot&&equity>0&&Number.isFinite(cash)?100*cash/equity:null;
  const cards=[
    {label:"Gain or loss",big:signed(gain),sub:percent(total)+" since start",tone:tone(gain),hue:"var(--green)"},
    {label:"Available cash",big:value(snapshot?.cash),sub:cashPct===null?"—":`${cashPct.toFixed(1)}% of the portfolio`,tone:"",hue:"var(--gold)"},
    {label:"Capital at work",big:cashPct===null?"—":value(equity-cash),sub:cashPct===null?"—":`${(100-cashPct).toFixed(1)}% invested`,tone:"",hue:"var(--sky)"},
    {label:"Vs prior session",big:daily===null?"Pending":percent(daily),sub:"Latest broker observation",tone:tone(daily),hue:"var(--violet)"},
  ];
  return <section className="panel tile hero hero-own">
    <div className="hero-top">
      <div className="hero-value"><span>Executive overview · Mr Anand</span><strong>{value(snapshot?.equity)}</strong></div>
      <div className="hero-chip">{chip}<small>Practice portfolio, started at {value(initial)}</small></div>
    </div>
    <div className="kpi-row">{cards.map(card=><div key={card.label} className="kpi" style={{"--hue":card.hue} as React.CSSProperties}>
      <span>{card.label}</span><strong className={card.tone}>{card.big}</strong><small>{card.sub}</small></div>)}</div>
    <div className="hero-chart">{report.series.length?<EquityChart series={report.series} variant="wealth"/>:<div className="chart-empty">{report.state==="unavailable"?"Portfolio data is temporarily unavailable.":"Awaiting the first broker observation."}</div>}</div>
  </section>;
}

function Contributors({report}:{report:PublicAssessment}) {
  const rows=[...report.contributions.filter(item=>Number(item.pnl)>=0).slice(0,4),...report.contributions.filter(item=>Number(item.pnl)<0).slice(-4).reverse()];
  return <Panel title="Contributors and detractors" note="By symbol">{rows.length?<div className="score">
    {rows.map(item=><div key={item.symbol}><span>{item.symbol}</span><strong className={tone(Number(item.pnl))}>{signed(Number(item.pnl))}</strong></div>)}</div>
    :<p className="empty">No position or closed trade has contributed yet. The first fill will appear here with its profit or loss.</p>}</Panel>;
}

function Protections() {
  return <Panel title="How capital is protected"><ul className="plain-list checks">
    <li>No single stock may exceed 10% of the portfolio.</li><li>A 25% cash reserve is always kept, so cash never runs out.</li>
    <li>Every position is sold within three trading days.</li><li>Each purchase is tied to a public news event and a written reason.</li></ul></Panel>;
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
  const [report,intel,days]=await Promise.all([publicAssessment(view),view==="investment"?publicIntelligence():Promise.resolve(null),view==="investment"?pilotTimeline():Promise.resolve(null)]);
  const {snapshot,initial,totals}=report;
  const family=view==="family";
  const owner=view==="owner";
  const gain=snapshot?Number(snapshot.equity)-initial:null;
  const total=gain===null?null:100*gain/initial;
  const daily=snapshot && report.previousValue!==null && report.previousValue>0?100*(Number(snapshot.equity)/report.previousValue-1):null;
  const stale=snapshot?Math.abs(Date.now()-+snapshot.recorded_at)>12*60_000:false;
  const observed=snapshot?`${time.format(snapshot.recorded_at)} IST`:"Awaiting broker observation";
  const market=snapshot?<span className="market-observation">
    <span className={`market-dot ${snapshot.open && !stale?"open":""}`}/>{stale?"Broker data delayed":snapshot.open===true?"Market open":snapshot.open===false?"Market closed":"Market state unavailable"}
    <small>{nyTime.format(snapshot.recorded_at)} ET</small></span>:undefined;
  const fresh=snapshot?`Data as of ${clock.format(snapshot.recorded_at)} IST`:"No broker data yet";
  const chip=<span className={`chip ${chipTone(gain)}`}>{signed(gain)} · {percent(total)}</span>;

  if (view==="investment") return <AssessmentShell view="investment" market={market} fresh={fresh}>
    {report.state==="unavailable"&&<p className="empty" role="status">Portfolio data is temporarily unavailable.</p>}
    <div className="bento bento-inv">
      <Hero report={report} intel={intel} chip={chip} daily={daily} name="Investment command centre · Karthik"/>
      <div className="t-alloc"><Allocation report={report}/></div>
      <div className="t-stream"><Stream intel={intel}/></div>
      <div className="t-side">
        <div className="t-pair"><Risk report={report}/><Progress report={report}/></div>
        <Funnel intel={intel} report={report}/>
      </div>
      <div className="t-news"><News report={report}/></div>
      <div className="t-sys"><Operations intel={intel}/><Activity intel={intel}/></div>
      <div className="t-ledger"><Ledger report={report} detailed/></div>
      <div className="t-foot"><Reasons intel={intel}/><PilotDays days={days}/><Costs report={report}/></div>
    </div>
  </AssessmentShell>;

  if (owner) return <AssessmentShell view="owner" market={market} fresh={fresh}>
    {report.state==="unavailable"&&<p className="empty" role="status">Portfolio data is temporarily unavailable.</p>}
    <div className="bento-own">
      <div className="o-hero"><OwnerHero report={report} chip={chip} gain={gain} total={total} daily={daily}/></div>
      <div className="o-brief"><ExecutiveBrief report={report}/></div>
      <div className="o-guard"><Guardrails report={report}/></div>
      <div className="o-alloc"><Allocation report={report} title="Where the capital sits"/></div>
      <div className="o-prog"><Progress report={report}/></div>
      <div className="o-contrib"><Contributors report={report}/></div>
      <div className="o-cost"><Costs report={report}/></div>
      <div className="o-protect"><Protections/></div>
      <div className="o-ledger"><Ledger report={report} detailed={false}/></div>
    </div>
  </AssessmentShell>;

  return <AssessmentShell view="family" market={market} fresh={fresh}>
    <section className="family-hero">
      <div><span>Your family&rsquo;s share of the Anchorline practice portfolio</span><strong>{value(snapshot?.equity)}</strong>{chip}
        <small>{observed}</small></div>
      <dl><div><dt>Starting allocation</dt><dd>{value(initial)}</dd></div>
        <div><dt>Total gain or loss</dt><dd className={tone(gain)}>{signed(gain)}</dd></div>
        <div><dt>Return</dt><dd className={tone(total)}>{percent(total)}</dd></div></dl>
    </section>
    {report.state==="unavailable"&&<p className="empty" role="status">Portfolio data is temporarily unavailable.</p>}
    <div className="ac-grid">
      <div className="c7"><Equity report={report} wealth/></div><div className="c5"><Allocation report={report} title="How your share is held"/></div>
      <div className="c6"><Panel title="What this means"><div className="prose-block">
        <p>{gain===null?"A broker observation is needed to calculate performance.":gain===0?"Your share is unchanged from its starting value.":`Your share has ${gain>0?"gained":"lost"} ${value(Math.abs(gain))} since the pilot began.`}</p>
        <p className="muted"><b>Equal-share assumption.</b> Allocations by family were not provided, so each of the 14 families is shown as one fourteenth of the observed practice portfolio. All money is simulated.</p>
      </div></Panel></div>
      <div className="c6"><Panel title="How the portfolio is protected"><ul className="plain-list">
        <li>No single stock may exceed 10% of the portfolio.</li><li>The account always keeps cash and never runs out.</li>
        <li>Every position is sold within three trading days.</li><li>Every purchase is tied to a public news event and a written reason.</li></ul></Panel></div>
    </div>
  </AssessmentShell>;
}
