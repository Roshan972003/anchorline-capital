import { PaperBroker } from "@/lib/alpaca";
import { entryEnabled, INITIAL_CAPITAL, safeError, sessionDate } from "@/lib/config";
import { lockedJob } from "@/lib/db";
import { analyzeNews, ingestNews, validateSecIngestion, verifyGeminiGeneration } from "@/lib/evidence";
import { sendControlledReportTest } from "@/lib/gmail";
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
  if (operation!=="market" && operation!=="mail" && operation!=="sec" && operation!=="quotes" && operation!=="evidence") return new Response(null,{status:400});
  if (entryEnabled()) return new Response(null,{status:409});
  try {
    const result=await lockedJob("validation-"+operation,717020,async db=>{
      const now=new Date();
      if (operation==="mail") return {mail:await sendControlledReportTest(db,now)};
      if (operation==="sec") return {sec:await validateSecIngestion(db,now)};
      const broker=new PaperBroker();
      if (operation==="quotes") {
        const date=sessionDate(now);
        const [clock,calendar,asset,snapshots]=await Promise.all([
          broker.clock(),broker.calendar(date,date),broker.asset("AAPL"),broker.snapshots(["AAPL"]),
        ]);
        const {latestQuote,prevDailyBar}=snapshots.AAPL??{};
        const observedAt=latestQuote?.t;
        const quotePresent=Boolean(latestQuote && observedAt && Number.isFinite(Date.parse(observedAt)) &&
          Number.isFinite(latestQuote.ap) && Number.isFinite(latestQuote.bp) && latestQuote.ap>=latestQuote.bp && latestQuote.bp>0);
        const previousBarPresent=Boolean(prevDailyBar && Number.isFinite(prevDailyBar.v*prevDailyBar.vw) && prevDailyBar.v*prevDailyBar.vw>0);
        return {session:calendar.find(item=>item.date===date)??null,clock,assetTradable:asset.tradable && asset.status==="active",
          quotePresent,quoteAgeSeconds:quotePresent && observedAt ? Math.round((+now-Date.parse(observedAt))/1000) : null,
          previousBarPresent};
      }
      const newsProbe=()=>lockedJob("news",717013,async newsDb=>{
        const ingestion=await ingestNews(newsDb,broker,now);
        const analysis=await check(()=>analyzeNews(newsDb,now));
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
