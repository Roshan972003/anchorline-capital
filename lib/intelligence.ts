import { database } from "./db";

const PILOT_FROM="2026-12-14T00:00:00Z";

export type Intelligence = {
  decisions:{symbol:string|null;accepted:boolean;reason:string;decided_at:Date;headline:string|null;url:string|null;confidence:number|null}[];
  sources:{source:string;samples:number;credibility:string;utility:string;trades:string}[];
  policies:{id:string;kind:string;effective_at:Date;settings:Record<string,unknown>}[];
  mail:{status:string;count:string}[];
  jobs:{name:string;ok:string;failed:string;last:Date|null;latest:string}[];
  coverage:{ingested:string;symbols:string;qualified:string;statuses:{status:string;count:string}[];reasons:{reason:string;count:string}[];blocked:string}|null;
  usage:{batches:string;input:string;output:string}|null;
} | null;

// Public projection: no sender addresses, subjects, message bodies, tokens or broker identifiers.
export async function publicIntelligence():Promise<Intelligence> {
  try {
    const db=database();
    const [decisions,sources,policies,mail,jobs,usage,statuses,reasons,totals]=await Promise.all([
      db.query(`SELECT d.symbol,d.accepted,d.reason,d.decided_at,n.headline,s.detail->>'url' url,(s.detail->>'confidence')::int confidence
        FROM decisions d LEFT JOIN signals s ON s.id=d.signal_id LEFT JOIN news n ON n.id=s.news_id AND n.content_hash=s.content_hash
        ORDER BY d.decided_at DESC LIMIT 25`),
      db.query(`SELECT DISTINCT ON (source) source,samples,credibility,utility,
        (SELECT count(*) FROM source_learning x WHERE x.source=l.source) trades FROM source_learning l ORDER BY source,evaluated_at DESC`),
      db.query(`SELECT id::text,CASE WHEN origin='defaults' THEN 'Defaults' WHEN origin LIKE 'dashboard%' THEN 'Dashboard' ELSE 'Authenticated email' END kind,
        effective_at,settings FROM policy_versions ORDER BY effective_at DESC LIMIT 10`),
      db.query(`SELECT status,count(*) FROM incoming_mail GROUP BY 1 ORDER BY 2 DESC`),
      db.query(`SELECT name,count(*) FILTER (WHERE status='ok') ok,count(*) FILTER (WHERE status NOT IN ('ok','running')) failed,max(finished_at) last,(array_agg(status ORDER BY started_at DESC))[1] latest
        FROM job_runs WHERE started_at>now()-interval '24 hours' AND name NOT LIKE 'validation%' GROUP BY 1 ORDER BY 1`),
      db.query(`SELECT count(*) FILTER (WHERE success) batches,COALESCE(sum(input_tokens),0) input,COALESCE(sum(output_tokens),0) output FROM ai_usage`),
      db.query(`SELECT analysis_status status,count(*) FROM news WHERE observed_at>=$1 GROUP BY 1 ORDER BY 2 DESC`,[PILOT_FROM]),
      db.query(`SELECT reason,count(*) FROM decisions WHERE decided_at>=$1 GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,[PILOT_FROM]),
      db.query(`SELECT (SELECT count(*) FROM news WHERE observed_at>=$1) ingested,
        (SELECT count(DISTINCT s) FROM news,unnest(symbols) s WHERE observed_at>=$1) symbols,
        (SELECT count(*) FROM decisions WHERE accepted AND decided_at>=$1) qualified,
        (SELECT count(*) FROM news WHERE analysis_status='publisher_retry') blocked`,[PILOT_FROM]),
    ]);
    return {coverage:{...totals.rows[0],statuses:statuses.rows,reasons:reasons.rows},decisions:decisions.rows,sources:sources.rows,policies:policies.rows,mail:mail.rows,jobs:jobs.rows,usage:usage.rows[0]??null};
  } catch {
    return null;
  }
}
