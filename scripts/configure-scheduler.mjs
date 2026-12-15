import { Client } from "@upstash/qstash";

const token=process.env.QSTASH_TOKEN;
const baseUrl=process.env.QSTASH_URL;
const target=new URL("/api/cron",process.env.APP_URL);
if (!token || target.protocol!=="https:") throw new Error("QSTASH_TOKEN and a production HTTPS APP_URL are required");
const scheduler=new Client({token,baseUrl});
const scheduleId="anchorline-paper-heartbeat";
const cron="*/5 * * * *";
const created=await scheduler.schedules.create({
  scheduleId,cron,destination:target.href,method:"POST",retries:1,timeout:"120s",body:"",headers:{"Content-Type":"text/plain"},
});
const found=await scheduler.schedules.get(created.scheduleId);
if (found.destination!==target.href || found.cron!==cron) throw new Error("Scheduler destination or cadence could not be confirmed");
console.log(JSON.stringify({scheduleId:created.scheduleId,cron,destination:target.href}));
