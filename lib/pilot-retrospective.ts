import type { NewsArticle, PaperBroker, Quote } from "./alpaca";
import { jsonRequest, PILOT_START, requireEnv, safeError, ServiceError } from "./config";
import { database, type DB } from "./db";
import { evidenceURL, preliminary } from "./evidence";
import { sessionTime } from "./risk";

type Observation = {symbol:string;headline:string;url:string;published:string;updated?:string;source:string};
type Context = {symbol:string;quote:Quote|null};
type Archive = {news:Observation[];filings:Observation[];quotes:Context[];newsPageCap:boolean;
  filingScope:string[];filingCheck:"complete"|"partial"|"unavailable"};
type StoredReview = {cutoff:Date;collected_at:Date;evidence:Archive};

export function observedBy(published:string,updated:string|undefined,start:number,cutoff:number) {
  const first=Date.parse(published);
  const revision=updated?Date.parse(updated):NaN;
  return first>=start && first<=cutoff && revision>=first && revision<=cutoff;
}

function historicalNewsObservation(article:NewsArticle,start:number,cutoff:number):Observation|null {
  if (!observedBy(article.created_at,article.updated_at,start,cutoff) || !article.headline || !Array.isArray(article.symbols)) return null;
  const url=evidenceURL(article.url);
  if (!url || !preliminary({id:String(article.id),content_hash:"",source:url.hostname,headline:article.headline,
    body:article.summary??"",url:url.href,published_at:new Date(article.created_at),symbols:article.symbols,metadata:{}},new Date(cutoff))) return null;
  const symbol=article.symbols[0];
  if (!symbol || !/^[A-Z]{1,5}(?:\.[A-Z])?$/.test(symbol)) return null;
  return {symbol,headline:article.headline,url:url.href,published:article.created_at,updated:article.updated_at,source:url.hostname};
}

async function filingsBy(symbols:string[],start:number,cutoff:number) {
  const headers={"User-Agent":requireEnv("SEC_USER_AGENT")};
  const companies=await jsonRequest<Record<string,{cik_str:number;ticker:string}>>(
    "SEC","https://www.sec.gov/files/company_tickers.json",{headers});
  const issuers=[...new Set(symbols)].map(symbol=>Object.values(companies).find(company=>company.ticker===symbol))
    .filter(company=>company!==undefined).slice(0,4);
  const responses=await Promise.allSettled(issuers.map(async ({cik_str,ticker})=>{
    const cik=String(cik_str).padStart(10,"0");
    const {name,filings:{recent}}=await jsonRequest<{name:string;filings:{recent:{form:string[];acceptanceDateTime:string[];
      accessionNumber:string[];primaryDocument:string[]}}}>("SEC",`https://data.sec.gov/submissions/CIK${cik}.json`,{headers});
    return recent.form.flatMap((form,index)=>{
      const published=recent.acceptanceDateTime[index];
      const accepted=Date.parse(published);
      const accession=recent.accessionNumber[index]?.replace(/-/g,"");
      const document=recent.primaryDocument[index];
      if (!["8-K","6-K","10-Q","10-K"].includes(form) || !(accepted>=start && accepted<=cutoff) ||
          !accession || !/^\d{18}$/.test(accession) || !/^[\w.-]+\.html?$/i.test(document)) return [];
      return [{symbol:ticker,headline:`${name} · Form ${form}`,published,source:"SEC EDGAR",
        url:`https://www.sec.gov/Archives/edgar/data/${cik_str}/${accession}/${document}`}];
    });
  }));
  return {filings:responses.flatMap(result=>result.status==="fulfilled"?result.value:[]),
    scope:issuers.map(company=>company.ticker),partial:responses.some(result=>result.status==="rejected")};
}

export async function collectPilotRetrospective(db:DB,broker:PaperBroker) {
  const prior=(await db.query<StoredReview>("SELECT cutoff,collected_at,evidence FROM pilot_retrospective WHERE session_date=$1",[PILOT_START])).rows[0];
  if (prior) return {stage:"cached",news:prior.evidence.news.length,filings:prior.evidence.filings.length,
    quotes:prior.evidence.quotes.filter(item=>item.quote).length};
  const [session]=await broker.calendar(PILOT_START,PILOT_START);
  if (!session) throw new ServiceError("Alpaca",502,"historical exchange session missing");
  const start=+sessionTime(PILOT_START,"00:00");
  const open=+sessionTime(PILOT_START,session.open);
  const cutoff=open+15*60_000;
  const end=new Date(cutoff).toISOString();
  const news:Observation[]=[];
  let token:string|undefined;
  for (let page=0;page<3;page++) {
    const batch=await broker.historicalNews(new Date(start).toISOString(),end,token);
    for (const article of batch.news??[]) {
      const item=historicalNewsObservation(article,start,cutoff);
      if (item && !news.some(existing=>existing.url===item.url)) news.push(item);
    }
    token=batch.next_page_token;
    if (!token) break;
  }
  news.sort((a,b)=>Date.parse(b.published)-Date.parse(a.published));
  const watch=[...new Set([...news.slice(0,4).map(item=>item.symbol),"SPY","AAPL"])].slice(0,6);
  const [regulatory,quotes]=await Promise.all([
    filingsBy(watch.filter(symbol=>symbol!=="SPY"),start,cutoff).catch(error=>({reason:safeError(error)})),
    Promise.all(watch.map(async symbol=>{
      const confirmed=await broker.historicalQuotes(symbol,new Date(Math.max(open,cutoff-90_000)).toISOString(),end)
        .then(result=>(result.quotes?.[symbol]??[]).find(quote=>{
          const time=Date.parse(quote.t);
          return time>=Math.max(open,cutoff-90_000) && time<=cutoff &&
            [quote.ap,quote.bp,quote.as,quote.bs].every(Number.isFinite) && quote.ap>=quote.bp && quote.bp>0 && quote.as>0 && quote.bs>0;
        })??null).catch(()=>null);
      return {symbol,quote:confirmed};
    })),
  ]);
  const evidence:Archive={news:news.slice(0,8),filings:"filings" in regulatory?regulatory.filings:[],
    quotes,newsPageCap:Boolean(token),filingScope:"scope" in regulatory?regulatory.scope:[],
    filingCheck:"partial" in regulatory?regulatory.partial?"partial":"complete":"unavailable"};
  await db.query("INSERT INTO pilot_retrospective(session_date,cutoff,evidence) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
    [PILOT_START,end,JSON.stringify(evidence)]);
  return {stage:"collected",news:evidence.news.length,filings:evidence.filings.length,
    quotes:evidence.quotes.filter(item=>item.quote).length,filingCheck:evidence.filingCheck};
}

export async function readPilotRetrospective() {
  try {
    return (await database().query<StoredReview>("SELECT cutoff,collected_at,evidence FROM pilot_retrospective WHERE session_date=$1",[PILOT_START])).rows[0]??null;
  } catch {
    return null;
  }
}
