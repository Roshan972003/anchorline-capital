import { identity, MAY_OPERATE } from "@/lib/auth";
import { appOrigin } from "@/lib/config";
import { parsePolicyForm, saveDashboardPolicy } from "@/lib/dashboard-policy";

export const dynamic="force-dynamic";
export async function POST(request:Request) {
  try {
    if (request.headers.get("origin")!==appOrigin()) return new Response(null,{status:403});
    const user=await identity();
    if (!user || !MAY_OPERATE(user.role)) return new Response(null,{status:403});
    if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return new Response(null,{status:415});
    const content=await request.text();
    if (content.length>4096) return new Response(null,{status:413});
    const form=new FormData();
    for (const [key,value] of new URLSearchParams(content)) form.append(key,value);
    const parsed=parsePolicyForm(form);
    const result=parsed ? await saveDashboardPolicy(parsed) : "invalid";
    return Response.redirect(new URL(`/console/risk?policy=${result}`,appOrigin()),303);
  } catch {
    return new Response("Policy update could not be saved.",{status:503});
  }
}
