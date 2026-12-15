import { database } from "./db";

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
