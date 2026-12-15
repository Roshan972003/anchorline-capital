import { identity, MAY_OPERATE } from "@/lib/auth";
import { appOrigin } from "@/lib/config";
import { checkProviders } from "@/lib/provider-check";

export const dynamic="force-dynamic";
export async function POST(request:Request) {
  try {
    if (request.headers.get("origin")!==appOrigin()) return new Response(null,{status:403});
    const user=await identity();
    if (!user || !MAY_OPERATE(user.role)) return new Response(null,{status:403});
    return Response.json(await checkProviders(),{headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({error:"Provider checks are unavailable"},{status:503});
  }
}
