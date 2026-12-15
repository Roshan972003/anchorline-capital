import { Receiver } from "@upstash/qstash";
import { decodeJwt } from "jose";
import { appOrigin, authorizedCron } from "./config";

export type SchedulerIdentity = {source:"bearer"} | {source:"qstash";messageId:string};

export async function schedulerIdentity(request:Request, options={
  secret:process.env.CRON_SECRET,
  currentKey:process.env.QSTASH_CURRENT_SIGNING_KEY,
  nextKey:process.env.QSTASH_NEXT_SIGNING_KEY,
  origin:undefined as string|undefined,
}, pathname="/api/cron"):Promise<SchedulerIdentity|null> {
  if (authorizedCron(request.headers.get("authorization"),options.secret)) return {source:"bearer"};
  const signature=request.headers.get("upstash-signature");
  if (!signature || signature.length>4096 || !options.currentKey || !options.nextKey ||
      Number(request.headers.get("content-length")??0)>2048) return null;
  try {
    const body=await request.text();
    if (body.length>2048) return null;
    const receiver=new Receiver({currentSigningKey:options.currentKey,nextSigningKey:options.nextKey});
    if (!await receiver.verify({signature,body,url:new URL(pathname,options.origin??appOrigin()).href})) return null;
    const claims=decodeJwt(signature);
    if (typeof claims.exp!=="number" || typeof claims.jti!=="string" || !/^[a-zA-Z0-9_-]{10,128}$/.test(claims.jti)) return null;
    return {source:"qstash",messageId:claims.jti};
  } catch {
    return null;
  }
}
