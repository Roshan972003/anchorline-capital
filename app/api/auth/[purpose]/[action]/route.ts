import { finishOAuth, startOAuth } from "@/lib/auth";
import { connectMailbox } from "@/lib/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{purpose:string;action:string}>}) {
  const {purpose,action}=await params;
  if (purpose!=="login" && purpose!=="gmail") return new Response(null,{status:404});
  try {
    if (action==="start") return await startOAuth(purpose);
    if (action==="callback") return await finishOAuth(purpose,request,connectMailbox);
    return new Response(null,{status:404});
  } catch {
    return new Response("Google connection could not be completed. Check provider setup and restart sign-in.",{status:503});
  }
}
