import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { publicAssessment } from "@/lib/assessment";
import { pilotObservations } from "@/lib/pilot-assessment";
import { AssessmentShell } from "../shell";

export const dynamic="force-dynamic";
const dollars=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});

export default async function Scorecard() {
  const [book,observed]=await Promise.all([publicAssessment("investment"),pilotObservations()]);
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
      evidence:scans>0?`${scans} signed deliveries. Live order execution requires approval.`:"Reconciliation and policy replay have fixture coverage."},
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
    <div className="artifact-links">
      <Link href="/assessment/investment" className="outline">Production dashboard <ArrowUpRight size={14}/></Link>
      <a href="https://github.com/Roshan972003/anchorline-capital" className="outline">Public GitHub repository <ArrowUpRight size={14}/></a>
      <a href="https://github.com/Roshan972003/anchorline-capital/blob/main/ASSIGNMENT_COMPLIANCE.md" className="outline">Assignment compliance record <ArrowUpRight size={14}/></a>
    </div>
  </AssessmentShell>;
}
