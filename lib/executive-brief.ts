import type { DB } from "./db";
import { sessionDate } from "./config";
import { selectExecutiveFocus } from "./evidence";
import { briefKey, type BriefFacts } from "./portfolio-brief";

export async function refreshExecutiveBrief(db:DB,now:Date) {
  const lock=(await db.query<{held:boolean}>("SELECT pg_try_advisory_lock(717025) held")).rows[0].held;
  if (!lock) return {stage:"another brief is processing"};
  try {
    const {rows}=await db.query<BriefFacts>(`SELECT equity::float,cash::float,exposure::float,
      (compliance->>'drawdownPct')::float drawdown,
      (compliance->>'cashPositive')::boolean "cashPositive",(compliance->>'reserveMet')::boolean "reserveMet",
      (SELECT count(*)::int FROM outcomes WHERE closed_at<=deadline) completed FROM snapshots ORDER BY recorded_at DESC LIMIT 1`);
    const facts=rows[0];
    if (!facts) return {stage:"awaiting broker observation"};
    const key=briefKey(facts);
    const present=(await db.query<{facts_key:string}>(`SELECT facts_key FROM executive_briefs
      WHERE facts_key=$1 OR (written_at AT TIME ZONE 'America/New_York')::date=$2::date LIMIT 1`,[key,sessionDate(now)])).rowCount;
    if (present) return {stage:"cached"};
    const reservation=await db.query(`INSERT INTO executive_brief_attempts(session_date) VALUES ($1)
      ON CONFLICT (session_date) DO UPDATE SET attempts=executive_brief_attempts.attempts+1,attempted_at=now()
      WHERE executive_brief_attempts.attempts<2 AND executive_brief_attempts.attempted_at<now()-interval '15 minutes'
      RETURNING session_date`,[sessionDate(now)]);
    if (!reservation.rowCount) return {stage:"model retry cooling down or limit reached"};
    const focus=await selectExecutiveFocus(db,facts);
    await db.query("INSERT INTO executive_briefs(facts_key,focus) VALUES ($1,$2) ON CONFLICT DO NOTHING",[key,focus]);
    return {stage:"generated from broker observations",focus};
  } finally {
    await db.query("SELECT pg_advisory_unlock(717025)");
  }
}
