import { ArrowUpRight, ChartNoAxesCombined, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EquityChart } from "@/app/equity-chart";
import { publicAssessment, type AssessmentView } from "@/lib/assessment";
import { IST } from "@/lib/config";
import { evidenceURL } from "@/lib/evidence";

export const dynamic="force-dynamic";
const views:Record<AssessmentView,{nav:string;title:string;description:string}>={
  investment:{nav:"Investment Head",title:"Karthik · Investment Head",description:"Paper executions, public evidence and observed risk compliance."},
  owner:{nav:"Owner",title:"Mr Anand · Owner",description:"Portfolio performance, contributors and pilot progress."},
  family:{nav:"Family Representative",title:"Family Representative",description:"Illustrative equal share of the paper portfolio across 14 families."},
};
const usd=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
const time=new Intl.DateTimeFormat("en-IN",{timeZone:IST,dateStyle:"medium",timeStyle:"short"});
const value=(raw:unknown)=>raw==null || !Number.isFinite(Number(raw))?"—":usd.format(Number(raw));
function Card({label,amount,detail}:{label:string;amount:string;detail:string}) {
  return <div className="stat"><span>{label}</span><strong>{amount}</strong><small>{detail}</small></div>;
}
export default async function AssessmentPage({params}:{params:Promise<{view:string}>}) {
  const {view}=await params;
  if (view!=="investment" && view!=="owner" && view!=="family") notFound();
  const audience=views[view];
  const report=await publicAssessment(view);
  const {snapshot,initial,totals}=report;
  const family=view==="family";
  const gain=snapshot?Number(snapshot.equity)-initial:null;
  const movement=gain==null?"—":`${gain>0?"+":""}${(gain/initial*100).toFixed(2)}%`;
  const awaiting=report.state==="unavailable"?"Portfolio information is temporarily unavailable.":"Waiting for the first broker snapshot.";
  return <div className="assessment">
    <header className="assessment-top"><Link href="/" className="brand"><span className="mark"><ChartNoAxesCombined size={20}/></span>
      <span>Anchorline <b>Capital</b></span></Link><span className="tag">Paper pilot · read-only</span></header>
    <nav className="assessment-nav" aria-label="Assessment views">{(Object.keys(views) as AssessmentView[]).map(item=>
      <Link key={item} href={`/assessment/${item}`} aria-current={view===item?"page":undefined}>{views[item].nav}</Link>)}</nav>
    <main className="dashboard-content">
      <header className="page-head"><div><h1>{audience.title}</h1><p>{audience.description}</p></div><span className="tag">December 14–18, 2026</span></header>
      <div className="stats">
        <Card label={family?"Assumed starting allocation":"Initial paper capital"} amount={value(initial)} detail={family?"Representative equal-share assumption":"Assignment starting value"}/>
        <Card label={family?"Allocated portfolio value":"Portfolio equity"} amount={value(snapshot?.equity)} detail={snapshot?`${time.format(snapshot.recorded_at)} IST`:awaiting}/>
        <Card label="Total return" amount={movement} detail={family?"Against the assumed starting share":"Against initial paper capital"}/>
        <Card label={family?"Gain or loss":"Cash balance"} amount={value(family?gain:snapshot?.cash)} detail={family?"Calculated from recorded portfolio value":"Observed broker cash"}/>
      </div>
      <div className="split">
        <section className="panel"><header className="panel-head"><h2>{family?"Allocation over time":"Portfolio equity"}</h2><span className="subtle">USD · IST</span></header>
          {report.series.length?<EquityChart series={report.series}/>:<div className="chart-empty"><div className="empty">{awaiting}</div></div>}
        </section>
        <section className="panel"><header className="panel-head"><h2>{family?"Portfolio risk":"Pilot scorecard"}</h2><ShieldCheck size={18} className="muted"/></header>
          <div className="score">
            {family?<div><span>Representative allocation</span><strong>7.14%</strong></div>:<div><span>Completed trades</span><strong>{snapshot?totals?.completed??"0":"—"} / 20</strong></div>}
            <div><span>Positive cash</span><strong>{typeof snapshot?.cash_positive==="boolean"?snapshot.cash_positive?"Observed":"Breach":"Awaiting data"}</strong></div>
            <div><span>Cash reserve</span><strong>{typeof snapshot?.reserve_met==="boolean"?snapshot.reserve_met?"Compliant":"Breach":"Awaiting data"}</strong></div>
            <div><span>Largest stock exposure</span><strong>{snapshot?`${Number(snapshot.exposure).toFixed(2)}% / 10%`:"Awaiting data"}</strong></div>
            {!family && <><div><span>Realized P&L on closed trades</span><strong>{snapshot?value(totals?.realized):"—"}</strong></div>
              <div><span>Unrealized P&L</span><strong>{value(snapshot?.unrealized)}</strong></div><div><span>Holding deadline breaches</span><strong>{snapshot?Number(totals?.breaches??0)+snapshot.overdue:"Awaiting data"}</strong></div>
              <div><span>Evidence-linked entries</span><strong>{Number(totals?.buys)>0?`${totals?.evidenced} / ${totals?.buys}`:"No observed entries"}</strong></div></>}
          </div>
        </section>
      </div>
      {!family && <section className="panel"><header className="panel-head"><h2>{view==="investment"?"Paper fills and trade rationale":"Recent paper fills"}</h2></header>
        {report.fills.length ? <div className="table-scroll"><table><thead><tr><th>Symbol</th><th>Side</th><th>Shares</th><th>Price</th><th>Filled at</th>
          {view==="investment"&&<th>Reason and evidence</th>}</tr></thead>
          <tbody>{report.fills.map((fill,index)=>{
            const verified=fill.url?evidenceURL(fill.url):null;
            return <tr key={index}><td><b>{fill.symbol}</b></td><td>{fill.side}</td><td>{fill.qty}</td><td>{value(fill.price)}</td>
              <td>{time.format(fill.filled_at)} IST</td>{view==="investment"&&<td><div className="stack"><span>{fill.reason}</span>
                {verified&&<a className="subtle-link" href={verified.href} rel="noreferrer" target="_blank">{fill.headline??"Source evidence"} <ArrowUpRight size={13}/></a>}</div></td>}</tr>;
          })}</tbody></table></div>:<div className="empty">No linked broker fills are recorded.</div>}
      </section>}
      {view==="investment"&&<section className="panel">
        <header className="panel-head"><h2>Daily operating cost</h2><span className="subtle">Gemini estimate · USD</span></header>
        <div className="score">{report.costs.length?report.costs.map(day=><div key={day.day}>
          <span>{day.day} US session</span><strong>{day.usd==null?"Unavailable":`$${Number(day.usd).toFixed(4)}`}
            {Number(day.unpriced)>0?" · Some usage unpriced":""}</strong>
        </div>):<div><span>No model usage recorded.</span></div>}</div>
      </section>}
      {view==="owner"&&<section className="panel"><header className="panel-head"><h2>Realized contributions</h2></header>
        <div className="score">{report.contributions.length?report.contributions.slice(0,8).map(item=><div key={item.symbol}><span>{item.symbol}</span>
          <strong className={Number(item.pnl)>0?"good":Number(item.pnl)<0?"bad":""}>{value(item.pnl)}</strong></div>):<div><span>No completed outcomes are recorded.</span></div>}</div>
      </section>}
    </main>
  </div>;
}
