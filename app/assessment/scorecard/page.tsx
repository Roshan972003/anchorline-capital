import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { publicAssessment } from "@/lib/assessment";
import { readPilotRetrospective } from "@/lib/pilot-retrospective";
import { pilotObservations, pilotTimeline } from "@/lib/pilot-assessment";
import { PILOT_START, sessionDate } from "@/lib/config";
import { sessionTime } from "@/lib/risk";
import { AssessmentShell } from "../shell";

export const dynamic="force-dynamic";
const dollars=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});

export default async function Scorecard() {
  const [book,observed,timeline,review]=await Promise.all([publicAssessment("investment"),pilotObservations(),pilotTimeline(),readPilotRetrospective()]);
  const {snapshot,totals}=book;
  const breaches=snapshot?Number(totals?.breaches??0)+snapshot.overdue:null;
  const buys=Number(totals?.buys??0);
  const done=Number(totals?.completed??0);
  const scans=Number(observed?.runs??0);
  const rows=[
    {title:"$100,000 simulated capital and observed return",status:snapshot?"Observed":"Awaiting data",
      evidence:snapshot?`${dollars.format(book.initial)} baseline · ${dollars.format(Number(snapshot.equity))} observed equity · ${(100*(Number(snapshot.equity)/book.initial-1)).toFixed(2)}% total return`:"Broker history is unavailable."},
    {title:"Twenty completed paper round trips",status:snapshot && done>=20?"Target met":"Pilot outcome pending",
      evidence:snapshot?`${done} of 20 closed round trips`:"Reconciled trade history is unavailable."},
    {title:"Written evidence for each entry",status:buys>0?Number(totals?.evidenced)===buys?"Observed":"Review required":"No executed entries",
      evidence:buys>0?`${totals?.evidenced} of ${buys} buys linked to news`:book.research.length?`${book.research.length} verified public research observations. No buys to assess.`:"No qualifying observations linked to trades yet."},
    {title:"10% maximum single-stock exposure",status:Number(observed?.observations??0)>0?Number(observed?.concentration_breaches)>0?"Review required":"Observed":"Awaiting data",
      evidence:observed?`${observed.concentration_breaches} breaches across ${observed.observations} observed samples`:"Exposure observations are unavailable."},
    {title:"Positive cash and cash reserve",status:Number(observed?.observations??0)>0?Number(observed?.cash_breaches)>0?"Review required":"Observed":"Awaiting data",
      evidence:observed?`${observed.cash_breaches} cash breaches across ${observed.observations} observed samples. Latest reserve ${snapshot?.reserve_met===true?"met":snapshot?.reserve_met===false?"below the minimum":"unavailable"}.`:"Cash observations are unavailable."},
    {title:"Exit within three trading days",status:breaches?"Review required":done>0?"Observed":"Awaiting closed positions",
      evidence:breaches===null?"No broker snapshot.":`${breaches} observed exceptions · ${done} completed positions`},
    {title:"Autonomous US trading-session operation",status:scans>0?"Scheduler observed":"Awaiting first signed run",
      evidence:scans>0?`${scans} signed deliveries. The requirement for completed paper trades is tracked separately.`:"Reconciliation and policy replay have fixture coverage."},
    {title:"Source credibility and results after trade close",status:Number(observed?.sources??0)>0?"Observed":"Fixture-tested",
      evidence:`${observed?.sources??0} sources have updates from closed trades. Evidence credibility and direction alignment are recorded separately.`},
    {title:"Authorized policy changes by email",status:Number(observed?.instructions??0)>0?"Observed":"Fixture-tested",
      evidence:`${observed?.instructions??0} applied instructions. Sender authentication, validation and deduplication are tested.`},
    {title:"Pre-open reports including quiet days",status:Number(observed?.reports??0)>0?"Delivery observed":"Delivery pending",
      evidence:`${observed?.reports??0} faculty reports delivered. ${observed?.test_reports??0} controlled delivery and ${observed?.preview??0} no-send previews recorded.`},
    {title:"Quiet-day explanation",status:observed?.quiet_reason?"Observed":"Awaiting recorded explanation",
      evidence:observed?.quiet_reason??"No public explanation is available yet."},
    {title:"Three dashboard experiences",status:"Available",evidence:"Investment Head, Owner and representative-family views. The public family allocation is illustrative."},
    {title:"Operating cost by day",status:book.costs.length?"Metered estimate":"Awaiting metering",
      evidence:book.costs.length?"The Investment Head view reports daily model estimates based on measured usage. Actual invoices are unavailable.":"No model usage is recorded."},
  ];
  return <AssessmentShell view="scorecard">
    <header className="page-head persona-heading"><div><div className="section-label">December 14–18, 2026</div>
      <h1>Pilot assessment centre</h1><p>Assignment criteria with evidence from the broker ledger, scheduler and delivery records.</p></div></header>
    <section className="panel scorecard-panel"><header className="panel-head"><h2>Requirements and evidence</h2></header>
      <div className="assessment-requirements">{rows.map(row=><article key={row.title}>
        <div><h3>{row.title}</h3><p>{row.evidence}</p></div>
        <span className={`tag ${["Observed","Target met","Available","Scheduler observed","Delivery observed"].includes(row.status)?"positive":row.status==="Review required"?"caution":""}`}>{row.status}</span>
      </article>)}</div>
    </section>
    <section className="panel"><header className="panel-head"><h2>Five-day pilot timeline</h2></header>
      {timeline?<div className="table-scroll"><table><thead><tr><th>US session</th><th>Execution record</th><th>Broker fills</th><th>Closed trades</th><th>Faculty report</th></tr></thead>
        <tbody>{timeline.map(day=>{
          const future=day.date>sessionDate(new Date()) || Boolean(day.open && new Date()<sessionTime(day.date,day.open));
          const state=day.date===PILOT_START && Number(day.open_armed)===0?"Missed live session":
            Number(day.open_armed)>0?"Armed during regular session":future?"Upcoming":"No armed regular-session observation";
          return <tr key={day.date}><td>{day.date}</td><td>{state}</td><td>{future?"—":day.fills}</td><td>{future?"—":day.closed}</td>
            <td>{day.report?"Delivered":day.date===PILOT_START?"None recorded":"Pending or not recorded"}</td></tr>;
        })}</tbody></table></div>:<p className="empty">The pilot timeline is temporarily unavailable.</p>}
    </section>
    <section className="panel" id="retrospective">
      <header className="panel-head"><h2>Retrospective Analysis — Not Executed Trades</h2></header>
      <div className="prose-block">
        <p>December 14 was a missed live session. This review uses archived material with publication and revision timestamps at or before the evaluation cutoff. Quotes are historical context and do not imply a simulated fill or return.</p>
        {review?<><p className="muted">Evaluation cutoff {review.cutoff.toISOString().slice(0,16).replace("T"," ")} UTC. SEC coverage: {review.evidence.filingScope.join(", ")||"unavailable"} ({review.evidence.filingCheck}).{review.evidence.newsPageCap?" News coverage is capped at three pages.":""}</p>
          <h3>News and issuer announcements</h3>
          {review.evidence.news.length?<ul>{review.evidence.news.map(item=><li key={item.url}>
            <a className="subtle-link" href={item.url} rel="noreferrer" target="_blank">{item.symbol} · {item.headline} <ArrowUpRight size={13}/></a>
            <span className="muted"> · {new Date(item.published).toISOString().slice(11,16)} UTC</span>
          </li>)}</ul>:<p>No provider entries met the timestamp and source checks.</p>}
          <h3>SEC filings accepted before the cutoff</h3>
          {review.evidence.filings.length?<ul>{review.evidence.filings.map(item=><li key={item.url}>
            <a className="subtle-link" href={item.url} rel="noreferrer" target="_blank">{item.symbol} · {item.headline} <ArrowUpRight size={13}/></a>
          </li>)}</ul>:<p>No eligible filings were returned for the checked issuers.</p>}
          <h3>Historical regular-session quote context</h3>
          <ul>{review.evidence.quotes.map(({symbol,quote})=><li key={symbol}>{symbol} · {quote?
            `${dollars.format(quote.bp)} bid / ${dollars.format(quote.ap)} ask · ${new Date(quote.t).toISOString().slice(11,19)} UTC`:
            "No usable two-sided quote in the final 90 seconds before the cutoff."}</li>)}</ul>
        </>:<p className="muted">Archive collection is pending. The live ledger remains separate.</p>}
      </div>
    </section>
    <div className="artifact-links">
      <Link href="/assessment/investment" className="outline">Production dashboard <ArrowUpRight size={14}/></Link>
      <a href="https://github.com/Roshan972003/anchorline-capital" className="outline">Public GitHub repository <ArrowUpRight size={14}/></a>
      <a href="https://github.com/Roshan972003/anchorline-capital/blob/main/ASSIGNMENT_COMPLIANCE.md" className="outline">Assignment compliance record <ArrowUpRight size={14}/></a>
    </div>
  </AssessmentShell>;
}
