import { randomBytes, createHash } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { appOrigin, jsonRequest, requireEnv, secureEqual } from "./config";
import { audit, database } from "./db";

export type Role = "investment"|"owner"|"family"|"reviewer";
export type Identity = {email:string;role:Role;family_id:string|null};
export type Purpose = "login"|"gmail";
export const SESSION_COOKIE = "anchorline_session";
const audience = "anchorline-dashboard";
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"),{timeoutDuration:5000});
export const MAY_OPERATE = (role:Role) => role === "investment";
export const ownFamily = (user:Identity, target:string) => user.role==="family" && user.family_id===target;
function sessionKey() {
  const key=new TextEncoder().encode(requireEnv("SESSION_SECRET"));
  if (key.length<32) throw new Error("SESSION_SECRET must be at least 32 bytes");
  return key;
}
export function cookieSettings(maxAge:number) {
  return {path:"/",httpOnly:true,secure:appOrigin().startsWith("https:"),sameSite:"lax" as const,maxAge};
}
async function token(payload:Record<string,string>,aud:string,age:string) {
  return new SignJWT(payload).setProtectedHeader({alg:"HS256"}).setIssuer("anchorline").setAudience(aud)
    .setIssuedAt().setExpirationTime(age).sign(sessionKey());
}
async function payload(value:string,aud:string) {
  const result=await jwtVerify(value,sessionKey(),{issuer:"anchorline",audience:aud,algorithms:["HS256"]});
  return result.payload;
}
export async function identity():Promise<Identity|null> {
  const raw=(await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const session=await payload(raw,audience).catch(()=>null);
  if (typeof session?.email!=="string") return null;
  const user=(await database().query<Identity>("SELECT email,role,family_id FROM dashboard_users WHERE email=$1",[session.email])).rows[0];
  if (!user) return null;
  const configuredAdmin=process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return user.role==="investment" && configuredAdmin && user.email!==configuredAdmin ? null : user;
}

function client(purpose:Purpose) {
  const kind=purpose==="gmail"?"GMAIL":"LOGIN";
  return {
    client_id:requireEnv(`GOOGLE_${kind}_CLIENT_ID`),
    client_secret:requireEnv(`GOOGLE_${kind}_CLIENT_SECRET`),
    redirect_uri:`${appOrigin()}/api/auth/${purpose}/callback`,
  };
}
export type GoogleTokens = {access_token?:string;refresh_token?:string;id_token?:string;expires_in?:number;scope?:string;refresh_token_expires_in?:number};
export const inboxScope="https://www.googleapis.com/auth/gmail.readonly";
export const sendScope="https://www.googleapis.com/auth/gmail.send";
const stateCookie=(purpose:Purpose)=>"anchorline_state_"+purpose;

export async function startOAuth(purpose:Purpose) {
  const user=purpose==="gmail" ? await identity() : null;
  if (purpose==="gmail" && (!user || !MAY_OPERATE(user.role))) return new NextResponse(null,{status:403});
  const {client_id,redirect_uri}=client(purpose);
  const state=randomBytes(32).toString("base64url");
  const verifier=randomBytes(48).toString("base64url");
  const nonce=randomBytes(24).toString("base64url");
  const challenge=createHash("sha256").update(verifier).digest("base64url");
  const scope=purpose==="gmail"?`${inboxScope} ${sendScope}`:"openid email";
  await database().query("INSERT INTO oauth_states(id,purpose,expires_at) VALUES ($1,$2,now()+interval '10 minutes')",[state,purpose]);
  await database().query("DELETE FROM oauth_states WHERE expires_at<now()");
  const authorization=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorization.search=new URLSearchParams({client_id,redirect_uri,scope,nonce,state,
    response_type:"code",code_challenge:challenge,code_challenge_method:"S256",prompt:purpose==="gmail"?"consent":"select_account",
    ...(purpose==="gmail"?{access_type:"offline",login_hint:requireEnv("OPERATIONAL_GMAIL_ADDRESS")}:
      process.env.SUPER_ADMIN_EMAIL?{login_hint:process.env.SUPER_ADMIN_EMAIL}:{})}).toString();
  const response=NextResponse.redirect(authorization);
  response.cookies.set(stateCookie(purpose),await token({state,nonce,verifier,actor:user?.email??""},`oauth-${purpose}`,"10m"),cookieSettings(600));
  return response;
}

export async function finishOAuth(purpose:Purpose, request:Request,
  saveMailbox:(tokens:GoogleTokens)=>Promise<void>) {
  const url=new URL(request.url);
  const raw=(await cookies()).get(stateCookie(purpose))?.value;
  const stored=raw ? await payload(raw,`oauth-${purpose}`).catch(()=>null) : null;
  const state=url.searchParams.get("state");
  const code=url.searchParams.get("code");
  const error=url.searchParams.get("error");
  if (!state || (!code && !error) || typeof stored?.state!=="string" || !secureEqual(state,stored.state) ||
    typeof stored.verifier!=="string" || typeof stored.nonce!=="string") return new NextResponse("Invalid OAuth state",{status:400});
  if (purpose==="gmail") {
    const user=await identity();
    if (!user || !MAY_OPERATE(user.role) || user.email!==stored.actor) return new NextResponse(null,{status:403});
  }
  const used=await database().query("DELETE FROM oauth_states WHERE id=$1 AND purpose=$2 AND expires_at>now()",[state,purpose]);
  if (!used.rowCount) return new NextResponse("OAuth session already used or expired",{status:400});
  if (!code || error) {
    const known=["access_denied","admin_policy_enforced","org_internal","interaction_required","temporarily_unavailable"];
    const reason=error && known.includes(error) ? error : "authorization_failed";
    if (purpose==="gmail") {
      await audit(database(),"gmail.authorization_failed",{reason});
      const message=reason==="admin_policy_enforced" || reason==="org_internal"
        ? `Google Workspace blocked the Gmail grant (${reason}). Ask the Workspace administrator to permit the app, or connect an approved dedicated operational mailbox.`
        : `Google did not grant Gmail access (${reason}). Check the consent screen and approved accounts.`;
      return new NextResponse(message,{status:403});
    }
    return new NextResponse(`Google dashboard sign-in was unsuccessful (${reason}).`,{status:403});
  }
  const credentials=client(purpose);
  const tokens=await exchangeToken({...credentials,code,code_verifier:stored.verifier,grant_type:"authorization_code"});
  let response:NextResponse;
  if (purpose==="gmail") {
    await saveMailbox(tokens);
    response=NextResponse.redirect(new URL("/console/operations",appOrigin()));
  } else {
    if (!tokens.id_token) return new NextResponse("Google did not return an identity",{status:400});
    const verified=(await jwtVerify(tokens.id_token,keys,{issuer:["https://accounts.google.com","accounts.google.com"],
      audience:credentials.client_id,algorithms:["RS256"]})).payload;
    if (verified.nonce!==stored.nonce || verified.email_verified!==true || typeof verified.email!=="string") {
      return new NextResponse("Google identity verification failed",{status:403});
    }
    const email=verified.email.toLowerCase();
    const allowed=(await database().query<{role:Role}>("SELECT role FROM dashboard_users WHERE email=$1",[email])).rows[0];
    if (!allowed) return new NextResponse("Ask the project owner to grant dashboard access for this Google account.",{status:403});
    response=NextResponse.redirect(new URL("/console",appOrigin()));
    response.cookies.set(SESSION_COOKIE,await token({email},audience,"8h"),cookieSettings(8*3600));
    await audit(database(),"dashboard.signed_in",{role:allowed.role}).catch(()=>{});
  }
  response.cookies.set(stateCookie(purpose),"",cookieSettings(0));
  return response;
}
export const exchangeToken=(values: Record<string,string>) => jsonRequest<GoogleTokens>("Google OAuth","https://oauth2.googleapis.com/token",
  {method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(values)});
