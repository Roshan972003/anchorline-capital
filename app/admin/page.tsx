import { ArrowUpRight, BarChart3, ChartNoAxesCombined, Network, ShieldCheck } from "lucide-react";
import { AnchorMark } from "../anchor-mark";
import { ThemeToggle } from "../workspace-tools";
import Link from "next/link";
import { identity } from "@/lib/auth";
import { databaseConnectionString, PILOT_END } from "@/lib/config";

export const dynamic="force-dynamic";
export const metadata={title:"Admin login | Anchorline Capital",robots:{index:false}};
export default async function Landing() {
  const user=await identity().catch(()=>null);
  const login=Boolean(databaseConnectionString() && process.env.SESSION_SECRET && process.env.GOOGLE_LOGIN_CLIENT_ID && process.env.GOOGLE_LOGIN_CLIENT_SECRET);
  return <main className="landing">
    <header className="landing-nav">
      <AnchorMark/>
      <ThemeToggle/>
    </header>
    <div className="landing-body">
      <div className="landing-hero">
        <div className="context"><span/> Investment intelligence</div>
        <h1>The US equities<br/>pilot.</h1>
        <p>A live record of the portfolio, market evidence, and the decisions made throughout the Anchorline Capital paper-trading pilot.</p>
        {user ? <Link href="/console" className="primary">Open console <ArrowUpRight size={18}/></Link> :
          login ? <a href="/api/auth/login/start" className="primary">Continue with Google <ArrowUpRight size={18}/></a> :
          <div className="notice"><span/> Super Admin sign-in awaits provider configuration.</div>}
        <Link href="/assessment/investment" className="outline assessment-link">Open public dashboard <ArrowUpRight size={15}/></Link>
      </div>
      <section className="landing-brief" aria-label="Pilot mandate">
        <header><ChartNoAxesCombined size={19}/><h2>Pilot mandate</h2></header>
        <dl><div><dt>Initial paper capital</dt><dd>$100,000</dd></div><div><dt>US market sessions</dt><dd>{`Dec 14–${Number(PILOT_END.slice(8))}, 2026`}</dd></div>
          <div><dt>Maximum stock exposure</dt><dd>10%</dd></div><div><dt>Completed trade target</dt><dd>20</dd></div></dl>
      </section>
    </div>
    <section className="landing-roles" aria-label="Console roles">
      <div><Network size={21}/><h2>Investment Head</h2><p>Evidence, executions, risk and operational oversight.</p></div>
      <div><BarChart3 size={21}/><h2>Owner</h2><p>Portfolio performance, contributors and pilot progress.</p></div>
      <div><ShieldCheck size={21}/><h2>Family Representative</h2><p>Performance and risk for your family's allocated share.</p></div>
    </section>
    <footer>Anchorline Capital <span>Coimbatore · US equities pilot</span></footer>
  </main>;
}
