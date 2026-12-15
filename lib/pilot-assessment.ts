import { database } from "./db";
import { PILOT_START, PILOT_END } from "./config";

export async function pilotObservations() {
  try {
    const {rows}=await database().query<{runs:string;observations:string;cash_breaches:string;concentration_breaches:string;
      sources:string;instructions:string;reports:string;test_reports:string;preview:string;quiet_reason:string|null}>(`
      SELECT
        (SELECT count(*) FROM scheduler_deliveries) runs,
        (SELECT count(*) FROM snapshots) observations,
        (SELECT count(*) FROM snapshots WHERE compliance->>'cashPositive'='false') cash_breaches,
        (SELECT count(*) FROM snapshots WHERE exposure>10) concentration_breaches,
        (SELECT count(DISTINCT source) FROM source_learning) sources,
        (SELECT count(*) FROM incoming_mail WHERE status='applied') instructions,
        (SELECT count(*) FROM outgoing_mail WHERE id LIKE 'daily:%' AND recipient=$1 AND status='sent') reports,
        (SELECT count(*) FROM outgoing_mail WHERE id LIKE 'validation:report:%' AND status='sent') test_reports,
        (SELECT count(*) FROM job_runs WHERE name IN ('validation-report-preview','report') AND status='ok'
          AND detail LIKE '%rendered with delivery disabled%') preview,
        CASE WHEN EXISTS (SELECT 1 FROM decisions WHERE reason='Verified excerpt does not support a long entry')
          THEN 'A verified publisher excerpt did not support a long entry.' ELSE NULL END quiet_reason
    `,[process.env.FACULTY_EMAIL?.trim().toLowerCase()??""]);
    return rows[0]??null;
  } catch {
    return null;
  }
}

export async function pilotTimeline() {
  try {
    const {rows}=await database().query<{date:string;open:string|null;close:string|null;open_armed:string;fills:string;closed:string;report:boolean;latest_equity:string|null}>(`
      WITH pilot_days AS (SELECT generate_series($1::date::timestamp,$2::date::timestamp,interval '1 day')::date AS session_day)
      SELECT d.session_day::text AS date,c.open_local AS "open",c.close_local AS "close",
        (SELECT count(*) FROM snapshots s WHERE s.ny_session=d.session_day AND s.compliance->>'paperEnabled'='true'
          AND s.compliance->>'isOpen'='true') open_armed,
        (SELECT count(*) FROM fills f WHERE (f.filled_at AT TIME ZONE 'America/New_York')::date=d.session_day) fills,
        (SELECT count(*) FROM outcomes o WHERE (o.closed_at AT TIME ZONE 'America/New_York')::date=d.session_day) closed,
        EXISTS (SELECT 1 FROM outgoing_mail m WHERE m.id='daily:'||d.session_day||':'||$3 AND m.recipient=$3 AND m.status='sent') report,
        (SELECT s.equity FROM snapshots s WHERE s.ny_session=d.session_day AND s.compliance->>'paperEnabled'='true'
          AND s.compliance->>'isOpen'='true' ORDER BY s.recorded_at DESC LIMIT 1) latest_equity
      FROM pilot_days d LEFT JOIN market_sessions c ON c.session_date=d.session_day ORDER BY d.session_day
    `,[PILOT_START,PILOT_END,process.env.FACULTY_EMAIL?.trim().toLowerCase()??""]);
    return rows;
  } catch {
    return null;
  }
}
