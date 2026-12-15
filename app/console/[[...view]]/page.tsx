import { ProviderCheckPanel } from "../provider-check";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowUpRight, BookOpen, ChartNoAxesCombined, ClipboardList,
  Gauge, LayoutGrid, LogOut, Mail, ShieldCheck, TrendingUp,
} from "lucide-react";
import { identity, MAY_OPERATE, type Identity } from "@/lib/auth";
import { FACULTY, INITIAL_CAPITAL, IST } from "@/lib/config";
import { overview, readFamily, readLedger, readOperations, readOwner, readResearch, readRisk, readTrade,
  type Book, type Snapshot, type TradeRow } from "@/lib/dashboard";
import { EquityChart } from "@/app/equity-chart";
import { evidenceURL } from "@/lib/evidence";
import { riskFields } from "@/lib/dashboard-policy";

export const dynamic="force-dynamic";
type View="overview"|"trades"|"research"|"risk"|"operations";
const views:Array<{id:View;name:string;icon:typeof Activity}>=[
  {id:"overview",name:"Portfolio",icon:LayoutGrid},{id:"trades",name:"Trade intelligence",icon:ClipboardList},
  {id:"research",name:"Research & learning",icon:BookOpen},{id:"risk",name:"Strategy & risk",icon:ShieldCheck},
  {id:"operations",name:"Operations",icon:Activity},
];
const roles={investment:"Super Admin",owner:"Owner",family:"Family Representative",reviewer:"Assessment Reviewer"};
const fmt=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
const formatDate=new Intl.DateTimeFormat("en-IN",{timeZone:IST,dateStyle:"medium",timeStyle:"short"});
const dollar=(value:unknown)=>value==null||!Number.isFinite(Number(value))?"—":fmt.format(Number(value));
const date=(value:Date|null|undefined)=>value?formatDate.format(value)+" IST":"—";
const percent=(value:number|undefined|null)=>value==null||!Number.isFinite(value)?"—":`${value>0?"+":""}${value.toFixed(2)}%`;
const returnPct=(value:unknown,base=INITIAL_CAPITAL)=>value==null?null:(Number(value)/base-1)*100;
const tone=(value:unknown)=>Number(value)>0?"good":Number(value)<0?"bad":"";
function Empty({children}:{children:React.ReactNode}) {
  return <div className="empty"><span className="empty-icon"><Activity size={18}/></span><p>{children}</p></div>;
}
function Tag({children,tint=""}:{children:React.ReactNode;tint?:string}) {
  return <span className={`tag ${tint}`}>{children}</span>;
}
function EvidenceLink({url,label="Open evidence"}:{url:string|null|undefined;label?:string}) {
  const destination=url ? evidenceURL(url) : null;
  return destination ? <a href={destination.href} target="_blank" rel="noreferrer" className="subtle-link">{label} <ArrowUpRight size={13}/></a> : null;
}
function Panel({title,side,children,className=""}:{title:string;side?:React.ReactNode;children:React.ReactNode;className?:string}) {
  return <section className={"panel "+className}><header className="panel-head"><h2>{title}</h2>{side}</header>{children}</section>;
}
function Table({heads,rows,empty}:{heads:string[];rows:React.ReactNode[][];empty:string}) {
  return rows.length ? <div className="table-scroll"><table><thead><tr>{heads.map(head=><th scope="col" key={head}>{head}</th>)}</tr></thead>
    <tbody>{rows.map((row,index)=><tr key={index}>{row.map((cell,col)=><td key={col}>{cell}</td>)}</tr>)}</tbody></table></div> : <Empty>{empty}</Empty>;
}
function Chart({series,label="Portfolio equity"}:{series:Book["series"];label?:string}) {
  return <Panel title={label} side={<span className="subtle">USD · IST</span>}>
    {series.length?<EquityChart series={series}/>:<div className="chart-empty"><Empty>Waiting for the first broker snapshot. Portfolio performance will appear here after reconciliation.</Empty></div>}
  </Panel>;
}
function Stat({title,value,hint,style=""}:{title:string;value:string;hint:string;style?:string}) {
  return <div className="stat"><span>{title}</span><strong className={style}>{value}</strong><small>{hint}</small></div>;
}
function Progress({completed,available,children}:{completed:number;available:boolean;children?:React.ReactNode}) {
  return <Panel title="Pilot scorecard" side={<Gauge size={18} className="muted"/>}>
    <div className="progress-summary"><strong>{available?completed:"—"}</strong><span> / 20 completed trades</span></div>
    <div className="progress-track" aria-label={`${available?completed:0} of 20 completed trades`} role="progressbar" aria-valuemin={0} aria-valuemax={20}
      aria-valuenow={available?Math.min(completed,20):0}><div style={{width:`${available?Math.min(100,5*completed):0}%`}}/></div>
    <div className="score">{children}</div>
  </Panel>;
}
const verdict=(value:boolean|undefined|null,pass="Compliant",fail="Breach")=>value==null?"Awaiting data":value?pass:fail;
function RiskLines({snapshot}:{snapshot:Snapshot|null}) {
  return <>
    <div><span>Cash reserve</span><strong className={snapshot?.compliance.reserveMet===false?"bad":""}>{verdict(snapshot?.compliance.reserveMet)}</strong></div>
    <div><span>Single-stock exposure</span><strong className={Number(snapshot?.exposure)>10?"bad":""}>{snapshot ? `${Number(snapshot.exposure).toFixed(2)}% / 10%`:"Awaiting data"}</strong></div>
  </>;
}
function TradeTable({trades}:{trades:TradeRow[]}) {
  return <Table heads={["Instrument","Order state","Filled / ordered","Avg. fill","Recorded at","Reason"]}
    rows={trades.map(trade=>[
      <Link className="strong-link" href={`/console/trades/${trade.id}`}>{trade.symbol} <ArrowUpRight size={13}/></Link>,
      <Tag tint={trade.state==="filled"?"positive":trade.state==="unknown"?"caution":""}>{trade.side} · {trade.state}</Tag>,
      <span className="numeric">{trade.fill_qty??"—"} / {trade.order_qty}</span>,
      dollar(trade.avg),date(trade.at),<span className="table-copy">{trade.reason}</span>,
    ])} empty="No strategy orders are recorded." />;
}
async function Investment({user}:{user:Identity}) {
  const data=await overview(user);
  const {snapshot,series}=data.book;
  const total=returnPct(snapshot?.equity);
  const scheduler=data.health.find(job=>job.name==="scheduler");
  const elapsed=scheduler?.last_success ? Date.now()-+scheduler.last_success : Infinity;
  const degraded=data.health.some(job=>job.name!=="scheduler" && job.status==="failed");
  const breaches=Number(data.totals.breaches)+(snapshot?.compliance.overdue?.length??0);
  const latestMatch=snapshot ? verdict(snapshot.compliance.matched,"Matched","Review needed") : "Awaiting data";
  return <>
    <PageHead title="Portfolio overview" subtitle="US equities paper pilot · December 14–18, 2026" action={<Tag tint={data.execution?"positive":"caution"}>{data.execution?"Paper entries enabled":"Paper entries disabled"}</Tag>}/>
    <div className="stats">
      <Stat title="Portfolio equity" value={dollar(snapshot?.equity)} hint={snapshot?`Observed ${date(snapshot.recorded_at)}`:"Awaiting Alpaca Paper"}/>
      <Stat title="Total return" value={percent(total)} hint="Against $100,000 initial capital" style={tone(total)}/>
      <Stat title="Cash available" value={dollar(snapshot?.cash)} hint={snapshot?verdict(snapshot.compliance.cashPositive,"Positive balance","Cash breach"):"Awaiting reconciliation"}/>
      <Stat title="Realized / unrealized" value={snapshot?`${dollar(data.totals.realized)} / ${dollar(snapshot.unrealized)}`:"—"} hint="From reconciled broker fills and positions"/>
    </div>
    <div className="split">
      <Chart series={series}/>
      <Progress completed={Number(data.totals.completed)} available={!!snapshot}>
        <RiskLines snapshot={snapshot}/>
        <div><span>Holding deadlines</span><strong className={breaches?"bad":""}>{snapshot?breaches?`${breaches} breach${breaches===1?"":"es"}`:"No observed breaches":"Awaiting data"}</strong></div>
        <div><span>Evidence coverage</span><strong>{Number(data.totals.entries)>0 ? `${data.totals.linked} / ${data.totals.entries} buys` : "No filled entries"}</strong></div>
        <div><span>Pre-open report</span><strong>{data.report?data.report.status+(data.report.id.endsWith(":"+FACULTY)?"":" · test"):"No report recorded"}</strong></div>
        <div><span>Broker reconciliation</span><strong>{latestMatch}</strong></div>
        <div><span>Cloud heartbeat</span><strong className={elapsed<=12*60_000?"good":""}>{scheduler?elapsed<=12*60_000?degraded?"Provider failure":"Recent":"Delayed":"Awaiting first run"}</strong></div>
      </Progress>
    </div>
    <Panel title="Open positions" side={<span className="subtle">{data.positions.length} recorded</span>}>
      <Table heads={["Symbol","Shares","Market value","Unrealized P&L","Holding deadline"]}
        rows={data.positions.map(pos=>[<b>{pos.symbol}</b>,pos.qty,dollar(pos.market_value),<span className={tone(pos.unrealized)}>{dollar(pos.unrealized)}</span>,date(pos.deadline)])}
        empty={snapshot?"The broker reported no open positions.":"Positions will appear after the first broker reconciliation."}/>
    </Panel>
    <Panel title="Recent order activity" side={<Link className="subtle-link" href="/console/trades">Trade ledger <ArrowUpRight size={13}/></Link>}>
      <TradeTable trades={data.trades}/>
    </Panel>
    <Panel title="Latest decisions">
      <Table heads={["Symbol","Decision","Reason","Time"]} rows={data.decisions.map(row=>[
        row.symbol??"—",<Tag tint={row.accepted?"positive":""}>{row.accepted?"Approved":"Abstained"}</Tag>,row.reason,date(row.decided_at),
      ])} empty="No evaluated opportunities are recorded."/>
    </Panel>
  </>;
}
async function Owner({user}:{user:Identity}) {
  const {book,completed,activity,results}=await readOwner(user);
  const {snapshot,series}=book;
  const gain=returnPct(snapshot?.equity);
  const contributors=results.filter(row=>Number(row.pnl)>0).slice(0,3);
  const detractors=results.filter(row=>Number(row.pnl)<0).slice(-3).reverse();
  return <>
    <PageHead title="Executive overview" subtitle="Mr Anand · US paper equities pilot"/>
    <div className="stats three">
      <Stat title="Portfolio value" value={dollar(snapshot?.equity)} hint={snapshot?`Observed ${date(snapshot.recorded_at)}`:"Awaiting Alpaca Paper"}/>
      <Stat title="Total return" value={percent(gain)} hint="Against $100,000 initial capital" style={tone(gain)}/>
      <Stat title="Cash balance" value={dollar(snapshot?.cash)} hint={snapshot?verdict(snapshot.compliance.cashPositive,"Positive balance","Cash breach"):"Awaiting reconciliation"}/>
    </div>
    <div className="split"><Chart series={series}/><Progress completed={completed} available={!!snapshot}><RiskLines snapshot={snapshot}/></Progress></div>
    <div className="split equal">
      <Panel title="Top contributors"><Table heads={["Symbol","P&L"]} rows={contributors.map(row=>[row.symbol,<span className="good">{dollar(row.pnl)}</span>])}
        empty="No positive contribution recorded."/></Panel>
      <Panel title="Top detractors"><Table heads={["Symbol","P&L"]} rows={detractors.map(row=>[row.symbol,<span className="bad">{dollar(row.pnl)}</span>])}
        empty="No negative contribution recorded."/></Panel>
    </div>
    <Panel title="Recent fills"><Table heads={["Symbol","Side","Shares","Time"]} rows={activity.map(row=>[row.symbol,row.side,row.qty,date(row.filled_at)])}
      empty="No fills recorded."/></Panel>
  </>;
}
async function Family({user}:{user:Identity}) {
  const data=await readFamily(user);
  if (!data) return <Empty>Your family allocation hasn’t been assigned.</Empty>;
  const gain=returnPct(data.snapshot?.value,data.starting);
  return <>
    <PageHead title="Family portfolio" subtitle={data.name} action={<Tag>{data.assumed?"Assumed allocation":"Assigned allocation"}</Tag>}/>
    <div className="stats">
      <Stat title="Starting allocation" value={dollar(data.starting)} hint={data.assumed?"Representative equal share across 14 families":"Your assigned share of the pilot"}/>
      <Stat title="Current value" value={dollar(data.snapshot?.value)} hint={data.snapshot?date(data.snapshot.at):"Awaiting Alpaca Paper"}/>
      <Stat title="Gain or loss" value={data.snapshot?dollar(Number(data.snapshot.value)-data.starting):"—"} hint="Since pilot start" style={tone(gain)}/>
      <Stat title="Total return" value={percent(gain)} hint="Based on observed portfolio equity" style={tone(gain)}/>
    </div>
    <div className="split">
      <Chart series={data.series} label="Your allocation over time"/>
      <Panel title="Portfolio risk" side={<ShieldCheck size={18} className="muted"/>}><div className="score">
        <div><span>Family share</span><strong>{(100*data.share).toFixed(2)}%</strong></div>
        <div><span>Cash reserve</span><strong>{verdict(data.snapshot?.compliance.reserveMet)}</strong></div>
        <div><span>Largest stock exposure</span><strong>{data.snapshot?`${Number(data.snapshot.exposure).toFixed(2)}% / 10%`:"Awaiting data"}</strong></div>
      </div></Panel>
    </div>
  </>;
}
function PageHead({title,subtitle,action}:{title:string;subtitle:string;action?:React.ReactNode}) {
  return <header className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</header>;
}
async function Ledger({user}:{user:Identity}) {
  const data=await readLedger(user);
  return <>
    <PageHead title="Trade intelligence" subtitle="Paper orders, broker fills and the catalyst behind each entry"
      action={<a className="outline" href="/api/export/trades"><ArrowDownToLine size={15}/> Export trades</a>}/>
    <Panel title="Strategy order ledger"><TradeTable trades={data.trades}/></Panel>
    {data.external.length>0 && <Panel title="Broker fills outside the strategy ledger"><Table heads={["Symbol","Side","Shares","Price","Time"]}
      rows={data.external.map(row=>[row.symbol,row.side,row.qty,dollar(row.price),date(row.filled_at)])} empty="No external fills."/></Panel>}
  </>;
}
async function TradeDetail({user,id}:{user:Identity;id:string}) {
  const trade=await readTrade(user,id);
  if (!trade) notFound();
  const signal=trade.signal;
  return <>
    <Link className="subtle-link" href="/console/trades"><ArrowLeft size={15}/> Trade intelligence</Link>
    <PageHead title={`${trade.symbol} · ${trade.side}`} subtitle={date(trade.at)} action={<Tag>{trade.state}</Tag>}/>
    <div className="stats three">
      <Stat title="Filled quantity" value={trade.fill_qty??"—"} hint={`${trade.order_qty} shares ordered`}/>
      <Stat title="Average fill" value={dollar(trade.avg)} hint="Broker order record"/>
      <Stat title="Round-trip P&L" value={dollar(trade.outcome)} hint={trade.outcome==null?"Awaiting closed outcome":"Based on fills"} style={tone(trade.outcome)}/>
    </div>
    <Panel title="Decision rationale"><div className="prose-block"><p>{trade.reason}</p><p className="muted">Holding deadline · {date(trade.deadline)}</p></div></Panel>
    <Panel title="Broker fills"><Table heads={["Fill","Quantity","Price","Time"]} rows={trade.fills.map(fill=>[
      fill.id,fill.qty,dollar(fill.price),date(fill.filled_at),
    ])} empty="The broker has not reported fills for this order."/></Panel>
    <Panel title="Supporting evidence" side={<EvidenceLink url={trade.url}/>}><div className="prose-block">
      {signal ? <>
        <h3>{trade.headline??signal.company}</h3><p className="muted">{signal.source} · {date(new Date(signal.timestamp))}</p>
        <blockquote>{signal.excerpt}</blockquote><p>{signal.summary}</p>
        <p className="muted">{signal.category} · {signal.direction} · {signal.confidence}% confidence · {signal.horizon} trading days</p>
        <h3>Risks</h3><ul>{signal.risks.map(risk=><li key={risk}>{risk}</li>)}</ul>
      </>:<Empty>No verified evidence is linked to this order.</Empty>}
    </div></Panel>
  </>;
}
async function Research({user}:{user:Identity}) {
  const data=await readResearch(user);
  return <>
    <PageHead title="Research & learning" subtitle="Publisher evidence, evaluated opportunities and observed source outcomes"/>
    <Panel title="News intelligence"><Table heads={["Published","Symbol","News and source","Status"]}
      rows={data.news.map(item=>[date(item.published_at),item.symbols.join(", ")||"—",
        <div className="stack"><b>{item.headline}</b><EvidenceLink url={item.url} label={item.source}/></div>,<Tag>{item.analysis_status}</Tag>])}
      empty="The news connector has not recorded any articles."/></Panel>
    <Panel title="Decision ledger"><Table heads={["Time","Symbol","Decision","Reason"]} rows={data.decisions.map(row=>[
      date(row.decided_at),row.symbol??"—",<Tag tint={row.accepted?"positive":""}>{row.accepted?"Approved":"Abstained"}</Tag>,
      <div className="stack"><span>{row.reason}</span><EvidenceLink url={row.evidence?.url}/></div>,
    ])} empty="No opportunities have been evaluated."/></Panel>
    <Panel title="Source learning"><Table heads={["Source","Evidence credibility","Signal utility","Sample size","Last outcome","Updated"]} rows={data.learning.map(row=>[
      row.source,`${(Number(row.credibility)*100).toFixed(1)}%`,`${(Number(row.utility)*100).toFixed(1)}%`,row.samples,
      row.aligned?"Direction aligned":"Direction unconfirmed",date(row.evaluated_at),
    ])} empty="Source estimates update as reconciled trades close."/></Panel>
  </>;
}
const policyNames:Record<string,string>={reservePct:"Cash reserve floor",positionPct:"Entry sizing",confidenceMin:"Minimum confidence",
  maxPositions:"Max open positions",stopPct:"Stop threshold",profitPct:"Take profit",drawdownPct:"Drawdown pause",paused:"New entries paused"};
async function Risk({user,message}:{user:Identity;message?:string}) {
  const versions=await readRisk(user);
  const active=versions[0];
  return <>
    <PageHead title="Strategy & risk" subtitle="Long-only US equities with deterministic risk controls"/>
    <div className="split equal">
      <Panel title="Current policy" side={<Tag>{active?`Version ${active.id}`:"Unavailable"}</Tag>}><div className="score">
        {Object.entries(policyNames).map(([key,label])=>{const value=active?.settings[key];
          return <div key={key}><span>{label}</span><strong>{value==null?"—":typeof value==="boolean"?value?"Yes":"No":key==="maxPositions"?value:`${value}%`}</strong></div>;})}
      </div></Panel>
      <Panel title="Pilot limits"><div className="score">
        <div><span>Execution environment</span><strong>Alpaca Paper</strong></div>
        <div><span>Maximum concentration</span><strong>10% per stock</strong></div>
        <div><span>Maximum holding period</span><strong>3 trading days</strong></div>
        <div><span>Cash requirement</span><strong>Positive cash</strong></div>
        <div><span>Entry mandate</span><strong>Verified catalyst</strong></div>
      </div></Panel>
    </div>
    {user.role==="investment" && active && <Panel title="Edit operating policy" side={<Tag>Super Admin</Tag>}>
      <form action="/api/policy" method="post" className="policy-editor">
        <input type="hidden" name="version" value={active.id}/>
        {message && <p role="status" className={message==="saved"?"good":"bad"}>{message==="saved"?"Policy version saved.":
          message==="stale"?"Another update took effect. Confirm the values below before saving again.":"Review the allowed ranges and try again."}</p>}
        <div className="policy-fields">{riskFields.map(field=><label key={field.name}>
          <span>{field.label} {field.name==="maxPositions"?"":"(%)"}</span>
          <input type="number" name={field.name} required min={field.min} max={field.max} step={field.step} defaultValue={String(active.settings[field.name])}/>
        </label>)}</div>
        <label className="pause-control"><input type="checkbox" name="paused" value="yes" defaultChecked={active.settings.paused===true}/> Pause new paper entries</label>
        <button className="outline" type="submit">Save policy</button>
      </form>
    </Panel>}
    <Panel title="Policy change history"><Table heads={["Version","Effective time","Source","Settings"]} rows={versions.map(row=>[
      row.id,date(row.effective_at),row.origin,<span className="table-copy">{Object.entries(row.settings).map(([key,value])=>`${policyNames[key]??key} ${value}`).join(" · ")}</span>,
    ])} empty="No policy versions are recorded."/></Panel>
  </>;
}
async function Operations({user}:{user:Identity}) {
  const data=await readOperations(user);
  const heartbeat=data.jobs.find(job=>job.name==="scheduler")?.last_success;
  const next=heartbeat?new Date(+heartbeat+5*60_000):null;
  return <>
    <PageHead title="Autonomous operations" subtitle="Cloud heartbeat, provider configuration, Gmail and AI usage"
      action={<a className="outline" href="/api/export/audit"><ArrowDownToLine size={15}/> Export audit</a>}/>
    <div className="split equal">
      <Panel title="Providers"><div className="score">
        {data.envReadiness.map(item=><div key={item.provider}><span>{item.provider}</span><strong className={item.set?"good":""}>{item.set?"Configured":"Configuration needed"}</strong></div>)}
      </div><ProviderCheckPanel/></Panel>
      <Panel title="Email intelligence" side={<Mail size={18} className="muted"/>}><div className="score">
        <div><span>Dedicated mailbox</span><strong>{data.mailbox?"Authorized":"Connection needed"}</strong></div>
        <div><span>Last token refresh</span><strong>{date(data.mailbox?.refreshed_at)}</strong></div>
        <div><span>Delivery</span><strong>{data.delivery?"Enabled":"Disabled"}</strong></div>
        {MAY_OPERATE(user.role) && data.envReadiness.find(p=>p.provider==="Google Gmail")?.set &&
          <a className="subtle-link" href="/api/auth/gmail/start">{data.mailbox?"Reconnect Gmail":"Connect Gmail"} <ArrowUpRight size={14}/></a>}
      </div></Panel>
    </div>
    <Panel title="Scheduled jobs" side={<span className="subtle">{next?`Next expected ${date(next)}`:"Awaiting heartbeat"}</span>}>
      <Table heads={["Job","Status","Last attempt","Last success","Failures","Run details"]} rows={data.jobs.map(job=>[
        job.name,<Tag tint={job.status==="ok"?"positive":job.status==="failed"?"caution":""}>{job.status}</Tag>,date(job.started_at),date(job.last_success),job.failures,
        <span className="table-copy">{job.detail?.slice(0,300)??"—"}</span>,
      ])} empty="No hosted job has run yet."/>
    </Panel>
    <Panel title="Daily AI usage" side={<span className="subtle">Infrastructure {dollar(data.infrastructure)} / day</span>}>
      <Table heads={["US date","Calls","Tokens","Estimated model cost"]} rows={data.costs.map(row=>{
        const estimate=row.usd==null?"Unavailable":`$${Number(row.usd).toFixed(4)}`;
        return [row.day,row.calls,row.tokens,Number(row.unpriced)?`${estimate} · ${row.unpriced} unpriced`:estimate];
      })} empty="No Gemini requests recorded."/>
    </Panel>
    <Panel title="Sent mail and reports"><Table heads={["Subject","State","Last update"]} rows={data.sent.map(row=>[
      row.subject,<Tag tint={row.status==="sent"?"positive":""}>{row.status}</Tag>,date(row.updated_at),
    ])} empty="No outbound mail recorded."/></Panel>
    {data.inbox && <Panel title="Policy inbox"><Table heads={["Subject","Status","Result","Received"]} rows={data.inbox.map(row=>[
      row.subject??"—",<Tag>{row.status}</Tag>,row.reason,date(row.received_at),
    ])} empty="No incoming messages processed."/></Panel>}
    <Panel title="Audit trail"><Table heads={["Event","Time"]} rows={data.audit.map(row=>[row.kind,date(row.created_at)])} empty="No audit events recorded."/></Panel>
  </>;
}
export default async function Console({params,searchParams}:{params:Promise<{view?:string[]}>;searchParams:Promise<{policy?:string}>}) {
  const user=await identity();
  if (!user) redirect("/");
  if (user.role==="reviewer") redirect("/assessment");
  const path=(await params).view??[];
  const [selected="overview",slug]=path;
  if (!views.some(view=>view.id===selected) || path.length>2 || (slug && selected!=="trades") ||
    (path.length>0 && !MAY_OPERATE(user.role))) notFound();
  const navigation=MAY_OPERATE(user.role)?views:views.slice(0,1);
  let content:React.ReactNode;
  if (user.role==="owner") content=<Owner user={user}/>;
  else if (user.role==="family") content=<Family user={user}/>;
  else if (selected==="trades") content=slug?<TradeDetail id={slug} user={user}/>:<Ledger user={user}/>;
  else if (selected==="research") content=<Research user={user}/>;
  else if (selected==="risk") content=<Risk user={user} message={(await searchParams).policy}/>;
  else if (selected==="operations") content=<Operations user={user}/>;
  else content=<Investment user={user}/>;

  return <div className="console">
    <aside className="sidebar"><Link href="/console" className="brand"><span className="mark"><ChartNoAxesCombined size={20}/></span><span>Anchorline <b>Capital</b></span></Link>
      <div className="desk"><span className="desk-icon"><TrendingUp size={16}/></span><div><b>US Equities</b><small>Paper-trading pilot</small></div></div>
      <nav aria-label="Console navigation">
        {navigation.map(({id,name,icon:Icon})=><Link key={id} aria-current={id===selected?"page":undefined} href={id==="overview"?"/console":`/console/${id}`}>
          <Icon size={17}/><span>{name}</span></Link>)}
      </nav>
      {user.role==="investment" && <nav aria-label="Public assessment views" className="assessment-admin">
        <Link href="/assessment"><ArrowUpRight size={16}/><span>Assessment views</span></Link>
      </nav>}
      <div className="account"><span>{roles[user.role]}</span><form action="/api/signout" method="post"><button aria-label="Sign out" title="Sign out"><LogOut size={17}/></button></form></div>
    </aside>
    <main className="dashboard"><div className="dashbar"><span>{roles[user.role]}</span>{user.role==="investment"?<Link href="/assessment" className="subtle-link">Public assessment <ArrowUpRight size={13}/></Link>:<Tag>USD · US markets</Tag>}</div><div className="dashboard-content">{content}</div></main>
  </div>;
}
