import { PaperBroker } from "@/lib/alpaca";
import { datePlus, entryEnabled, INITIAL_CAPITAL, mailEnabled, safeError, sessionDate } from "@/lib/config";
import { lockedJob } from "@/lib/db";
import { analyzeNews, ingestNews, validateSecIngestion, verifyGeminiGeneration } from "@/lib/evidence";
import { sendControlledReportTest } from "@/lib/gmail";
import { dailyReport } from "@/lib/report";
import { sessionTime } from "@/lib/risk";
import { collectPilotRetrospective } from "@/lib/pilot-retrospective";
import { refreshExecutiveBrief } from "@/lib/executive-brief";
import { schedulerIdentity } from "@/lib/scheduler-auth";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=120;

async function check<T>(probe:()=>Promise<T>) {
  try {
    return {ok:true as const,result:await probe()};
  } catch (error) {
    return {ok:false as const,reason:safeError(error)};
  }
}

export async function POST(request:Request) {
  const command=request.clone();
  const sender=await schedulerIdentity(request,undefined,"/api/cron/validate");
  if (sender?.source!=="qstash") return new Response(null,{status:403});
  const operation=await command.text();
  if (operation!=="market" && operation!=="mail" && operation!=="sec" && operation!=="quotes" && operation!=="evidence" && operation!=="report-preview" && operation!=="executive" && operation!=="retrospective") return new Response(null,{status:400});
  if ((entryEnabled() || mailEnabled()) && operation!=="retrospective" && operation!=="quotes") return new Response(null,{status:409});
  try {
    const result=await lockedJob("validation-"+operation,717020,async db=>{
      const now=new Date();
      if (operation==="mail") return {mail:await sendControlledReportTest(db,now)};
      if (operation==="sec") return {sec:await validateSecIngestion(db,now)};
      if (operation==="executive") return {executive:await refreshExecutiveBrief(db,now)};
      const broker=new PaperBroker();
      if (operation==="retrospective") return {retrospective:await collectPilotRetrospective(db,broker)};
      const date=sessionDate(now);
      if (operation==="report-preview") {
        const [session]=await broker.calendar(date,date);
        if (!session) return {stage:"no exchange session"};
        const asOf=new Date(+sessionTime(date,session.open)-5*60_000);
        return {asOf:asOf.toISOString(),preview:await dailyReport(db,broker,asOf,true)};
      }
      if (operation==="quotes") {
        const [clock,calendar,asset,snapshots]=await Promise.all([
          broker.clock(),broker.calendar(datePlus(date,-7),date),broker.asset("AAPL"),broker.snapshots(["AAPL"]),
        ]);
        const {latestQuote,prevDailyBar}=snapshots.AAPL??{};
        const validQuote=(quote:typeof latestQuote)=>Boolean(quote && Number.isFinite(Date.parse(quote.t)) &&
          Number.isFinite(quote.ap) && Number.isFinite(quote.bp) && quote.ap>=quote.bp && quote.bp>0);
        const quotePresent=validQuote(latestQuote);
        const observedAt=latestQuote?.t;
        const previousBarPresent=Boolean(prevDailyBar && Number.isFinite(prevDailyBar.v*prevDailyBar.vw) && prevDailyBar.v*prevDailyBar.vw>0);
        const previous=calendar.filter(item=>item.date<date).sort((a,b)=>b.date.localeCompare(a.date))[0];
        const historical=previous ? await check(async ()=>{
          const close=+sessionTime(previous.date,previous.close);
          const start=close-10*60_000;
          const {quotes}=await broker.historicalQuotes("AAPL",new Date(start).toISOString(),new Date(close).toISOString());
          const regularQuote=quotes?.AAPL?.find(quote=>validQuote(quote) && Date.parse(quote.t)>=start && Date.parse(quote.t)<close);
          return {date:previous.date,verified:Boolean(regularQuote),observedAt:regularQuote?.t??null};
        }) : null;
        return {session:calendar.find(item=>item.date===date)??null,clock,assetTradable:asset.tradable && asset.status==="active",
          quotePresent,quoteAgeSeconds:quotePresent && observedAt ? Math.round((+now-Date.parse(observedAt))/1000) : null,
          previousBarPresent,historical};
      }
      const newsProbe=()=>lockedJob("news",717013,async newsDb=>{
        const ingestion=await ingestNews(newsDb,broker,now);
        const analysis=await analyzeNews(newsDb,now);
        return {...ingestion,analysis};
      }).catch(error=>({status:"failed" as const,detail:safeError(error)}));
      if (operation==="evidence") return {news:await newsProbe()};
      const [alpaca,gemini,news]=await Promise.all([
        check(async()=>{
          const [account,clock,positions,orders]=await Promise.all([broker.account(),broker.clock(),broker.positions(),broker.openOrders()]);
          const tradeReady=account.status==="ACTIVE" && account.currency==="USD" &&
            account.account_blocked===false && account.trading_blocked===false;
          return {tradeReady,cash:Number(account.cash),equity:Number(account.equity),openPositions:positions.length,
            openOrders:orders.length,baseline:tradeReady && Number(account.cash)===INITIAL_CAPITAL &&
              Number(account.equity)===INITIAL_CAPITAL && positions.length===0 && orders.length===0,
            isOpen:clock.is_open,nextOpen:clock.next_open};
        }),
        check(verifyGeminiGeneration),
        newsProbe(),
      ]);
      return {alpaca,gemini,news};
    });
    return Response.json(result,{status:result.status==="failed"?503:200,headers:{"Cache-Control":"no-store"}});
  } catch {
    return new Response(null,{status:503});
  }
}
