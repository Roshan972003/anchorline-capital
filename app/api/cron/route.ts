import { schedulerIdentity } from "@/lib/scheduler-auth";
import { heartbeat } from "@/lib/schedule";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=120;
export async function POST(request:Request) {
  const sender=await schedulerIdentity(request);
  if (!sender) return Response.json({status:"unauthorized"},{status:401});
  try {
    const result=await heartbeat(sender);
    const subjobs=result.status==="ok" ? Object.values(result.detail.jobs) : [];
    const status=result.status==="failed" || subjobs.some(job=>job.status==="failed") ? 503 : 200;
    return Response.json(result,{status,headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({status:"unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
