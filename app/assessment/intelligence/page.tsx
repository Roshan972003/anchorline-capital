import { ArrowUpRight } from "lucide-react";
import { publicIntelligence } from "@/lib/intelligence";
import { articleURL } from "@/lib/evidence";
import { IST } from "@/lib/config";
import { FilterTable } from "@/app/console/filter-table";
import { AssessmentShell } from "../shell";

export const dynamic="force-dynamic";
const time=new Intl.DateTimeFormat("en-IN",{timeZone:IST,dateStyle:"medium",timeStyle:"short"});
const labels:Record<string,string>={reservePct:"Cash reserve %",positionPct:"Position size %",confidenceMin:"Minimum confidence",maxPositions:"Max positions",stopPct:"Stop %",profitPct:"Profit target %",drawdownPct:"Drawdown halt %",paused:"Paused"};

export default async function Intelligence() {
  const data=await publicIntelligence();
  return <AssessmentShell view="intelligence">
    <header className="page-head persona-heading"><div><div className="section-label">Evidence, learning and operations</div>
      <h1>Signal intelligence</h1><p>Every decision with its source, what the system has learned about each publisher, and how it is being run. Persisted records only.</p></div></header>
    {!data?<p className="empty" role="status">Intelligence records are temporarily unavailable.</p>:<>
    <section id="discovery" className="panel"><header className="panel-head"><h2>Discovery coverage</h2><span className="subtle">Since pilot start · Alpaca News and SEC EDGAR</span></header>
      {data.coverage&&<div className="stats">
        <div className="stat"><span>Articles ingested</span><strong>{data.coverage.ingested}</strong><small>{data.coverage.symbols} unique symbols</small></div>
        <div className="stat"><span>Reached evidence review</span><strong>{Number(data.coverage.ingested)?`${Math.round(100*data.coverage.statuses.filter(x=>["abstained","candidate"].includes(x.status)).reduce((n,x)=>n+Number(x.count),0)/Number(data.coverage.ingested))}%`:"—"}</strong><small>Share of articles past the pre-filter</small></div>
        <div className="stat"><span>Qualified signals</span><strong>{data.coverage.qualified}</strong><small>Passed evidence and risk gates</small></div>
        <div className="stat"><span>Awaiting publisher access</span><strong>{data.coverage.blocked}</strong><small>Retried, never bypassed</small></div></div>}
      {data.coverage&&<div className="score">{data.coverage.reasons.map(r=><div key={r.reason}><span>Rejection · {r.reason}</span><strong>{r.count}</strong></div>)}
        {data.coverage.statuses.map(r=><div key={r.status}><span>Article state · {r.status}</span><strong>{r.count}</strong></div>)}</div>}
    </section>
    <section className="panel"><header className="panel-head"><h2>Recent decisions and source evidence</h2><span className="subtle">Latest 25</span></header>
      <FilterTable label="decisions" filterLabel="Outcome" empty="No decisions are recorded yet."
        heads={["Symbol","Outcome","Reason","Source evidence","Decided (IST)"]}
        records={data.decisions.map((d,i)=>{const src=d.url?articleURL(d.url):null;const outcome=d.accepted?"Entry":"Abstained";return {
          id:String(i),group:outcome,search:`${d.symbol??""} ${d.reason} ${d.headline??""}`,sort:[d.symbol,outcome,d.reason,d.headline,+d.decided_at],
          cells:[<b key="s">{d.symbol??"—"}</b>,<span key="o" className={`tag ${d.accepted?"positive":""}`}>{outcome}</span>,
            <span key="r">{d.reason}{d.confidence!=null&&<small className="muted"> · {d.confidence}% model confidence</small>}</span>,
            src?<a key="u" className="subtle-link" href={src.href} rel="noreferrer" target="_blank">{d.headline??"Publisher article"} <ArrowUpRight size={13}/></a>:<span key="u" className="muted">{d.headline??"—"}{d.url?" · wire page not available":""}</span>,
            time.format(d.decided_at)]};})}/>
    </section>
    <div className="split equal">
      <section id="learning" className="panel"><header className="panel-head"><h2>Source credibility learning</h2><span className="subtle">Updated only from closed trades</span></header>
        {data.sources.length?<div className="score">{data.sources.map(s=><div key={s.source}><span>{s.source} · {s.trades} closed {Number(s.trades)===1?"trade":"trades"}</span>
          <strong>{(Number(s.credibility)*100).toFixed(0)}% credibility</strong></div>)}</div>
          :<p className="empty">No source has been scored yet. Credibility updates after the first completed round trip, not before.</p>}</section>
      <section className="panel"><header className="panel-head"><h2>Model usage</h2><span className="subtle">Metered tokens</span></header>
        <div className="score"><div><span>Successful analysis batches</span><strong>{data.usage?.batches??0}</strong></div>
          <div><span>Input tokens</span><strong className="numeric">{Number(data.usage?.input??0).toLocaleString("en-US")}</strong></div>
          <div><span>Output tokens</span><strong className="numeric">{Number(data.usage?.output??0).toLocaleString("en-US")}</strong></div></div></section>
    </div>
    <section className="panel"><header className="panel-head"><h2>Policy history</h2><span className="subtle">Versioned, effective from timestamp</span></header>
      <div className="table-scroll"><table><thead><tr><th>Version</th><th>Origin</th><th>Effective (IST)</th><th>Risk settings</th></tr></thead>
        <tbody>{data.policies.map(p=><tr key={p.id}><td>v{p.id}</td><td>{p.kind}</td><td>{time.format(p.effective_at)}</td>
          <td className="muted">{Object.entries(p.settings).filter(([k])=>k in labels).map(([k,v])=>`${labels[k]}: ${String(v)}`).join(" · ")}</td></tr>)}</tbody></table></div>
    </section>
    <div className="split equal">
      <section className="panel"><header className="panel-head"><h2>Email intelligence</h2><span className="subtle">Aggregate only</span></header>
        {data.mail.length?<div className="score">{data.mail.map(m=><div key={m.status}><span>Inbound · {m.status}</span><strong>{m.count}</strong></div>)}</div>
          :<p className="empty">No inbound messages have matched the assignment scope yet. Senders and message text are never shown publicly.</p>}</section>
      <section id="operations" className="panel"><header className="panel-head"><h2>Autonomous operations</h2><span className="subtle">Last 24 hours</span></header>
        {data.jobs.length?<div className="score">{data.jobs.map(j=><div key={j.name}><span>{j.name} · last {j.last?time.format(j.last):"—"}</span>
          <strong className={j.latest==="ok"?"good":"bad"}>{j.ok} ok{Number(j.failed)>0?` · ${j.failed} earlier ${Number(j.failed)===1?"failure":"failures"}`:""}</strong></div>)}</div>
          :<p className="empty">No scheduled runs recorded in the last 24 hours.</p>}</section>
    </div></>}
  </AssessmentShell>;
}
