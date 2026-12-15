import { finishOAuth, startOAuth } from "@/lib/auth";
import { connectMailbox } from "@/lib/gmail";
import { ServiceError } from "@/lib/config";
import { audit, database } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{purpose:string;action:string}>}) {
  const {purpose,action}=await params;
  if (purpose!=="login" && purpose!=="gmail") return new Response(null,{status:404});
  try {
    if (action==="start") return await startOAuth(purpose);
    if (action==="callback") return await finishOAuth(purpose,request,connectMailbox);
    return new Response(null,{status:404});
  } catch (error) {
    if (error instanceof ServiceError) {
      await audit(database(),"oauth.provider_error",{purpose,provider:error.service,status:error.status}).catch(()=>{});
      return new Response(`Google connection could not be completed (${error.service}, HTTP ${error.status}). Start a fresh sign-in.`,{status:503});
    }
    return new Response("Google connection could not be completed. Check provider setup and restart sign-in.",{status:503});
  }
}
