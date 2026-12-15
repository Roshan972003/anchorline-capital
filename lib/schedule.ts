import { PaperBroker } from "./alpaca";
import { hasMailboxCredentials, hasPaperCredentials, mailEnabled, PILOT_END, PILOT_START, TIMEZONE, safeError, sessionDate } from "./config";
import { lockedJob } from "./db";
import { analyzeNews, ingestNews } from "./evidence";
import { refreshExecutiveBrief } from "./executive-brief";
import { pollInbox, reportTestRecipient } from "./gmail";
import { dailyReport, finalPilotReport } from "./report";
import { tradingTick } from "./trading";
import type { SchedulerIdentity } from "./scheduler-auth";

export function newsHours(now:Date) {
  const date=sessionDate(now);
  if (date<PILOT_START || date>PILOT_END) return false;
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:TIMEZONE,hour:"2-digit",hourCycle:"h23"}).format(now));
  return hour>=7 && hour<16;
}
const failure=(name:string)=>(error:unknown)=>({name,status:"failed" as const,detail:safeError(error)});
export function heartbeat(sender:SchedulerIdentity) {
  return lockedJob("scheduler",717010,async db => {
    if (sender.source==="qstash") {
      const added=await db.query("INSERT INTO scheduler_deliveries(event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id",[sender.messageId]);
      if (!added.rowCount) return {source:sender.source,skipped:"duplicate delivery",jobs:{}};
      await db.query("DELETE FROM scheduler_deliveries WHERE received_at<now()-interval '7 days'");
    }
    const now=new Date();
    const [trade,inbox,report,news]=await Promise.all([
      lockedJob("trading",717011,db=>hasPaperCredentials() ? tradingTick(db,new PaperBroker(),new Date()) :
        Promise.resolve({stage:"waiting for Alpaca Paper configuration"})).catch(failure("trading")),
      lockedJob("inbox",717012,db=>hasMailboxCredentials() ? pollInbox(db,now) :
        Promise.resolve({stage:"waiting for Gmail configuration"})).catch(failure("inbox")),
      lockedJob("report",717014,async db=>{
        const delivery=mailEnabled();
        const deliveryRoute=delivery ? reportTestRecipient() ? "controlled" : "faculty" : "disabled";
        if (!hasPaperCredentials() || (delivery && !hasMailboxCredentials())) return {stage:"waiting for provider configuration",deliveryRoute};
        const broker=new PaperBroker();
        const final=await finalPilotReport(db,broker,now);
        if (final) return {stage:"final pilot report",final,deliveryRoute};
        const report=await dailyReport(db,broker,new Date(),!delivery);
        if (!("session" in report) || !process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) return {...report,deliveryRoute};
        const brief=await refreshExecutiveBrief(db,now).catch(error=>({stage:"unavailable",reason:safeError(error)}));
        return {...report,brief,deliveryRoute};
      }).catch(failure("report")),
      lockedJob("news",717013,async db=>{
        if (!newsHours(now)) return {stage:"outside news hours"};
        if (!hasPaperCredentials()) return {stage:"waiting for Alpaca News configuration"};
        const recent=(await db.query("SELECT 1 FROM job_runs WHERE name='news' AND status='ok' AND finished_at>now()-interval '8 minutes' AND detail LIKE '%newsObserved%'")).rowCount;
        if (recent) return {stage:"cadence wait"};
        const broker=new PaperBroker();
        const calendar=await broker.calendar(sessionDate(now),sessionDate(now));
        if (!calendar.length) return {stage:"no exchange session"};
        const ingestion=await ingestNews(db,broker,now);
        const analysis=await analyzeNews(db,now);
        return {...ingestion,...analysis};
      }).catch(failure("news")),
    ]);
    return {source:sender.source,jobs:{inbox,trade,news,report}};
  });
}
