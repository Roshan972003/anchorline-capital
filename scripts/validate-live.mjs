import { Client } from "@upstash/qstash";
import pg from "pg";

const operation=process.argv[2];
if (!["market","sec","mail","quotes","evidence","report-preview","executive","retrospective"].includes(operation)) throw new Error("Specify market, sec, mail, quotes, evidence, report-preview, executive or retrospective");
if (!["quotes","retrospective"].includes(operation) &&
    (process.env.PAPER_EXECUTION_ENABLED!=="false" || process.env.EMAIL_DELIVERY_ENABLED!=="false")) {
  throw new Error("Disable paper execution and ordinary email delivery during validation");
}
const target=new URL("/api/cron/validate",process.env.APP_URL);
const dbUrl=new URL(process.env.DATABASE_URL_UNPOOLED||process.env.POSTGRES_URL_NON_POOLING);
dbUrl.searchParams.set("sslmode","verify-full");
const db=new pg.Client({connectionString:dbUrl.href,connectionTimeoutMillis:5000});
await db.connect();
try {
  const before=(await db.query("SELECT now() n")).rows[0].n;
  const queue=new Client({token:process.env.QSTASH_TOKEN,baseUrl:process.env.QSTASH_URL});
  await queue.publish({url:target.href,body:operation,method:"POST",retries:0,timeout:"120s"});
  for(let attempt=0;attempt<15;attempt++) {
    const result=(await db.query("SELECT status,detail FROM job_runs WHERE name=$1 AND started_at>=$2 AND status<>$3 ORDER BY id DESC LIMIT 1",
      ["validation-"+operation,before,"running"])).rows[0];
    if (result) {
      console.log(JSON.stringify(result));
      if (result.status!=="ok") process.exitCode=1;
      else if (JSON.parse(result.detail)?.news?.status==="failed") process.exitCode=1;
      break;
    }
    if (attempt===14) console.log("Validation was queued. Read its result in job_runs.");
    else await new Promise(resolve=>setTimeout(resolve,3000));
  }
} finally { await db.end(); }
