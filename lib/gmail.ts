import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { dkimVerify } from "mailauth/lib/dkim/verify";
import { exchangeToken, inboxScope, sendScope, type GoogleTokens } from "./auth";
import { FACULTY, jsonRequest, mailEnabled, PILOT_START, requireEnv, ServiceError, sessionDate } from "./config";
import { audit, database, type DB, POLICY_LOCK, transaction } from "./db";
import { sha } from "./evidence";
import { type Policy, policySchema, sessionTime } from "./risk";

const gmail = "https://gmail.googleapis.com/gmail/v1/users/me";
const mailboxName=()=>requireEnv("OPERATIONAL_GMAIL_ADDRESS").trim().toLowerCase();
const domain=FACULTY.split("@")[1]||null;
type MailCredential={refresh:string; expiresAt?:number};
const profile=(access:string)=>gmailRequest<{emailAddress:string}>(access,"/profile");
function gmailRequest<T>(access:string,path:string,init:RequestInit={}) {
  return jsonRequest<T>("Gmail",gmail+path,{...init,headers:{Authorization:`Bearer ${access}`,
    "Content-Type":"application/json"}});
}
function encryptionKey() {
  const key=Buffer.from(requireEnv("TOKEN_ENCRYPTION_KEY"),"base64");
  if (key.length!==32) throw new Error("Invalid TOKEN_ENCRYPTION_KEY");
  return key;
}
export function seal(value:MailCredential,mailbox:string,key=encryptionKey()) {
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  cipher.setAAD(Buffer.from(mailbox));
  return Buffer.concat([iv,cipher.update(JSON.stringify(value)),cipher.final(),cipher.getAuthTag()]).toString("base64url");
}
export function unseal(encoded:string,mailbox:string,key=encryptionKey()):MailCredential {
  const buffer=Buffer.from(encoded,"base64url");
  const d=createDecipheriv("aes-256-gcm",key,buffer.subarray(0,12));
  d.setAAD(Buffer.from(mailbox));
  d.setAuthTag(buffer.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(buffer.subarray(12,-16)),d.final()]).toString("utf8")) as MailCredential;
}
export async function connectMailbox(tokens:GoogleTokens) {
  if (!tokens.access_token || !tokens.refresh_token) throw new ServiceError("Google OAuth",401,"offline credentials missing");
  const scopes=new Set(tokens.scope?.split(/\s+/));
  if (!scopes.has(inboxScope) || !scopes.has(sendScope)) throw new ServiceError("Google OAuth",403,"required Gmail scopes missing");
  const mailbox=mailboxName();
  if ((await profile(tokens.access_token)).emailAddress.toLowerCase()!==mailbox) {
    throw new ServiceError("Gmail",403,"wrong operational mailbox");
  }
  const expiresAt=tokens.refresh_token_expires_in ? Date.now()+tokens.refresh_token_expires_in*1000 : undefined;
  const db=database();
  await db.query(`INSERT INTO oauth_tokens(mailbox,ciphertext) VALUES ($1,$2) ON CONFLICT (mailbox)
    DO UPDATE SET ciphertext=excluded.ciphertext,connected_at=now(),refreshed_at=NULL`,
  [mailbox,seal({refresh:tokens.refresh_token,expiresAt},mailbox)]);
  await audit(db,"gmail.connected",{mailbox,expiresAt});
}
export async function refreshAccess(credentials:{client_id:string;client_secret:string;refresh_token:string}, now=Date.now()) {
  const renewed=await exchangeToken({...credentials,grant_type:"refresh_token"});
  if (!renewed.access_token || !renewed.expires_in || renewed.expires_in<10) throw new ServiceError("Google OAuth",401,"unusable access token");
  if (renewed.scope) {
    const scopes=new Set(renewed.scope.split(/\s+/));
    if (!scopes.has(inboxScope) || !scopes.has(sendScope)) throw new ServiceError("Google OAuth",403,"mail scopes revoked");
  }
  return {...renewed,access_token:renewed.access_token,expiresAt:now+renewed.expires_in*1000};
}
export async function mailboxAccess(db:DB) {
  const mailbox=mailboxName();
  const row=(await db.query<{ciphertext:string}>("SELECT ciphertext FROM oauth_tokens WHERE mailbox=$1",[mailbox])).rows[0];
  if (!row) throw new ServiceError("Gmail",401,"mailbox not linked");
  const stored=unseal(row.ciphertext,mailbox);
  if (stored.expiresAt && Date.now()>=stored.expiresAt) throw new ServiceError("Google OAuth",401,"reconnect expired Gmail grant");
  const renewed=await refreshAccess({client_id:requireEnv("GOOGLE_GMAIL_CLIENT_ID"),client_secret:requireEnv("GOOGLE_GMAIL_CLIENT_SECRET"),
    refresh_token:stored.refresh});
  if (renewed.refresh_token) {
    const expiresAt=renewed.refresh_token_expires_in ? Date.now()+renewed.refresh_token_expires_in*1000 : stored.expiresAt;
    await db.query("UPDATE oauth_tokens SET ciphertext=$2,refreshed_at=now() WHERE mailbox=$1 AND ciphertext=$3",
      [mailbox,seal({refresh:renewed.refresh_token,expiresAt},mailbox),row.ciphertext]);
  } else {
    await db.query("UPDATE oauth_tokens SET refreshed_at=now() WHERE mailbox=$1 AND ciphertext=$2",[mailbox,row.ciphertext]);
  }
  return {mailbox,access:renewed.access_token,expiresAt:stored.expiresAt};
}
export type Header = {name:string;value:string};
function parseRaw(input:Buffer) {
  const raw=input.toString("utf8").replace(/\r\n/g,"\n");
  const split=raw.indexOf("\n\n");
  if (split<0 || split>64_000) return null;
  const fields=raw.slice(0,split).replace(/\n[\t ]+/g," ").split("\n").map(line => {
    const colon=line.indexOf(":");
    return {name:line.slice(0,colon).toLowerCase(),value:line.slice(colon+1).trim()};
  });
  return {fields,body:raw.slice(split+2)};
}
const values=(headers:Header[],name:string)=>headers.filter(header=>header.name.toLowerCase()===name).map(header=>header.value);
function address(raw:string) {
  const match=raw.match(/^(?:[^@<>\r\n,;]*<([^<>\s]+)>|([^<>\s,;]+))$/);
  return (match?.[1]||match?.[2]||"").toLowerCase();
}
type Signature = {status:{result:string;testing?:boolean};signingDomain?:string;canonBodyLengthLimited?:boolean;
  signingHeaders?:{keys:string};signatureTimeValid?:boolean;id?:string};
function trustedSignature(signatures:Signature[],required:string[]) {
  return signatures.find(sig=>sig.status.result==="pass" && !sig.status.testing && sig.signingDomain?.toLowerCase()===domain &&
    sig.canonBodyLengthLimited===false && sig.signatureTimeValid===true && sig.id &&
    required.every(header=>sig.signingHeaders?.keys.split(":").map(key=>key.trim().toLowerCase()).includes(header)));
}
export function gmailMetadata(headers:Header[]) {
  const google=values(headers,"authentication-results").find(value=>/^mx\.google\.com\s*;/i.test(value));
  if (!google) return false;
  return google.split(";").some(segment=>{
    if (!/^\s*dkim=pass\b/i.test(segment)) return false;
    const identity=segment.match(/\bheader\.i=[^\s;]*@([^\s;]+)/i)?.[1];
    const signing=segment.match(/\bheader\.d=([^\s;]+)/i)?.[1];
    return [identity,signing].some(value=>value?.toLowerCase()===domain);
  });
}
function decodeText(body:string,encoding:string) {
  if (encoding==="base64") {
    const cleaned=body.replace(/\s+/g,"");
    if (!/^[a-z0-9+/]+={0,2}$/i.test(cleaned)) return null;
    return Buffer.from(cleaned,"base64").toString("utf8");
  }
  if (encoding==="quoted-printable") {
    const bytes=body.replace(/=\n/g,"").replace(/=([0-9A-F]{2})/gi,(_,hex:string)=>String.fromCharCode(parseInt(hex,16)));
    return Buffer.from(bytes,"latin1").toString("utf8");
  }
  return /^(7bit|8bit|binary)?$/i.test(encoding) ? body : null;
}
function signedText(fields:Header[],body:string,signature:Signature) {
  if (!body || body.length>120_000) return null;
  // MIME headers inside the signed body are trusted. For multipart, derive the boundary from the body itself.
  const boundary=body.match(/^--([a-zA-Z0-9_'()+,./:=?-]{8,100})[\t ]*\n/)?.[1];
  if (boundary) {
    const start=body.indexOf("\n")+1;
    const end=body.indexOf("\n--"+boundary,start);
    const part=end>start ? parseRaw(Buffer.from(body.slice(start,end))) : null;
    if (!part || values(part.fields,"content-type").length!==1 ||
      !/^text\/plain(?:\s*;|\s*$)/i.test(values(part.fields,"content-type")[0]) ||
      values(part.fields,"content-transfer-encoding").length>1) return null;
    return decodeText(part.body, (values(part.fields,"content-transfer-encoding")[0]||"").toLowerCase());
  }
  const encoding=values(fields,"content-transfer-encoding");
  if (encoding.length>1) return null;
  const signed=signature.signingHeaders?.keys.split(":").map(key=>key.trim().toLowerCase()).includes("content-transfer-encoding");
  return decodeText(body,signed ? (encoding[0]||"").toLowerCase() : "");
}
type Verified = {ok:true;subject:string;content:string;fingerprint:string;messageId:string} |
  {ok:false;reason:string;sender?:string;subject?:string};
type Verify = (raw:Buffer)=>Promise<{results:Signature[]}>;
const dns=new Resolver({timeout:1800,tries:1});
const verify:Verify = raw => dkimVerify(raw,{strict:true, maxSignatures:5,minBitLength:1024,
  resolver: async (name,type) => {
    if (type!=="TXT" || !/^[a-z0-9._-]{1,253}$/i.test(name) || !name.toLowerCase().endsWith("._domainkey."+domain)) {
      const error=new Error("Untrusted DKIM key namespace") as NodeJS.ErrnoException;
      error.code="ENOTFOUND";
      throw error;
    }
    return dns.resolveTxt(name);
  }});
export async function inspectMail(raw:Buffer,receivedAt:Date,mailbox:string,validator:Verify=verify,now=Date.now()):Promise<Verified> {
  if (+receivedAt<now-30*3600_000 || +receivedAt>now+5*60_000 || raw.length>180_000) return {ok:false,reason:"Message outside trusted intake limits"};
  const message=parseRaw(raw);
  if (!message) return {ok:false,reason:"Unreadable headers"};
  const {fields,body}=message;
  const required=["from","to","subject","date","message-id"];
  const subject=values(fields,"subject")[0];
  const sender=address(values(fields,"from")[0]||"");
  if (!domain || required.some(header=>values(fields,header).length!==1) || sender!==FACULTY ||
    !values(fields,"to")[0].split(",").some(value=>address(value.trim())===mailbox) ||
    fields.some(header=>/^resent-|^list-id$/.test(header.name)) || /^\s*(fw|fwd|re)\s*:/i.test(subject||"")) {
    return {ok:false,sender,subject,reason:"Sender, direct delivery or required headers did not match"};
  }
  const messageId=values(fields,"message-id")[0];
  const signedTime=Date.parse(values(fields,"date")[0]);
  if (!/^<[^<>\s]{3,240}>$/.test(messageId) || !Number.isFinite(signedTime) ||
    Math.abs(+receivedAt-signedTime)>4*3600_000 || !gmailMetadata(fields)) {
    return {ok:false,sender,subject,reason:"Google authentication metadata or signed delivery time did not match"};
  }
  const checked=await validator(raw);
  const signature=trustedSignature(checked.results,required);
  if (!signature && checked.results.some(item=>item.status.result==="temperror" && item.signingDomain===domain)) {
    throw new ServiceError("Gmail DKIM",503,"temporary signing key lookup failure");
  }
  if (!signature) return {ok:false,sender,subject,reason:"No fully signed, aligned and verifiable policy message"};
  const content=signedText(fields,body,signature);
  if (!content || /(?:^|\n)\s*(?:>{1,3}|-{2,}\s*forwarded|begin forwarded message|on .{3,130} wrote:)/i.test(content)) {
    return {ok:false,sender,subject,reason:"Unsupported or forwarded mail content"};
  }
  return {ok:true,subject:subject.slice(0,500),content,fingerprint:sha(FACULTY+":"+messageId.toLowerCase()),messageId};
}
type PolicyResult = {status:"applied";settings:Policy;reason:string;effectiveDate?:string}|{status:"question"|"clarify"|"rejected";reason:string};
export function policyFromMail(subject:string,body:string,existing:Policy):PolicyResult {
  const content=body.replace(/\r/g,"").trim();
  const policySubject=/\b(policy|pilot conditions|risk settings|strategy change|pause|resume)\b/i.test(subject);
  const direct=/^(?:please\s+)?(?:set|change|update|increase|decrease|reduce|raise|lower|pause|resume|anchorline policy)\b/im.test(content);
  if (!policySubject && !direct) return {status:"question",reason:"Received as ordinary correspondence. A policy change needs an explicit instruction."};
  const withoutSignoff=content.split(/\n(?:--\s*|thanks[,.!]?|regards[,.!]?|best[,.!]?)\s*(?:\n|$)/i)[0]
    .replace(/^(?:(?:hi|hello|dear)[^\n]*[,!]?\s*\n+|anchorline policy\s*:\s*\n+)/i,"").trim();
  if (/\b(real.money|live trading|secret|credential|password|api key|override|arbitrary|three\s+(?:trading\s+)?days|10% cap)\b/i.test(withoutSignoff)) {
    return {status:"rejected",reason:"Instructions involving mandatory safeguards or credentials cannot be applied."};
  }
  const patch: Record<string,number|boolean>={};
  const fields: Record<string,keyof Policy> = {reservepct:"reservePct",cashreserve:"reservePct",positionpct:"positionPct",
    positionsize:"positionPct",confidencemin:"confidenceMin",minimumconfidence:"confidenceMin",maxpositions:"maxPositions",
    maximumpositions:"maxPositions",stoppct:"stopPct",stoploss:"stopPct",profitpct:"profitPct",
    takeprofit:"profitPct",drawdownpct:"drawdownPct",drawdownlimit:"drawdownPct",maxstockpct:"maxStockPct",maxperstock:"maxStockPct",
    singlestocklimit:"maxStockPct",stocklimit:"maxStockPct"};
  const cap=withoutSignoff.match(/no single (?:stock|position|holding)\b[^.]*?\b(?:more than|over|above|exceed(?:s|ing)?)\s+(\d+(?:\.\d+)?)\s*%/i);
  if (cap) patch.maxStockPct=Number(cap[1]);
  const from=withoutSignoff.match(/\b(?:from|starting|effective)\b[\s\S]{0,80}?\b(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})/i);
  const month=from ? ["january","february","march","april","may","june","july","august","september","october","november","december"].indexOf(from[2].toLowerCase())+1 : 0;
  const effectiveDate=from ? `${from[3]}-${String(month).padStart(2,"0")}-${from[1].padStart(2,"0")}` : undefined;
  const clauses=withoutSignoff.split(/[\n;]+/).map(line=>line.trim()).filter(Boolean);
  if (!clauses.length) return {status:"clarify",reason:"Specify one setting and its new value per line."};
  for (const line of clauses) {
    if (/^(?:please )?(pause|resume)(?: (?:new entries|paper entries|trading))?[.!]?$/i.test(line)) {
      if ("paused" in patch) return {status:"clarify",reason:"Conflicting pause instructions."};
      patch.paused=/pause/i.test(line);
      continue;
    }
    const match=line.match(/^(?:(?:please )?(?:set|change|update|increase|decrease|reduce|raise|lower) (?:the )?)?([a-z][a-z _-]{2,28}?)\s*(?:=|:|\bto\b)\s*(\d+(?:\.\d+)?)\s*(%)?[.!]?$/i);
    if (cap && !match) continue;
    const field=match ? fields[match[1].toLowerCase().replace(/[ _-]/g,"")] : undefined;
    if (!match || !field || field in patch || (field==="maxPositions" && match[3])) return {status:"clarify",reason:"Specify supported settings and absolute values, for example cash reserve = 30%."};
    patch[field]=Number(match[2]);
  }
  const parsed=policySchema.safeParse({...existing,...patch});
  if (!parsed.success) return {status:"rejected",reason:"At least one value is outside the allowable policy range."};
  return {status:"applied",reason:"Policy update applied.",settings:parsed.data,effectiveDate};
}

const emailPattern=/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const wrap64=(value:string)=>Buffer.from(value).toString("base64").match(/.{1,76}/g)?.join("\r\n")||"";
export const escapeHTML=(value:unknown)=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
  .replace(/"/g,"&quot;").replace(/'/g,"&#39;");
export function messageMime({mailbox,recipient,subject,plain,html,id,reply}:{
  mailbox:string;recipient:string;subject:string;plain:string;html?:string;id:string;reply?:string}) {
  if (![mailbox,recipient].every(value=>emailPattern.test(value))) throw new Error("Invalid mail address");
  const messageId=`<${sha(id)}@anchorline.local>`;
  const boundary="anchorline_"+sha(id).slice(0,32);
  const lines=[`From: Anchorline Capital <${mailbox}>`,`To: ${recipient}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject.slice(0,120)).toString("base64")}?=`,
    `Message-ID: ${messageId}`,"MIME-Version: 1.0",
    ...(reply && /^<[^<>\s]{3,240}>$/.test(reply) ? [`In-Reply-To: ${reply}`,`References: ${reply}`] : []),
    `Content-Type: multipart/alternative; boundary="${boundary}"`,"",`--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',"Content-Transfer-Encoding: base64","",wrap64(plain),
    `--${boundary}`,'Content-Type: text/html; charset="UTF-8"',"Content-Transfer-Encoding: base64","",
    wrap64(html??`<pre style="white-space:pre-wrap">${escapeHTML(plain)}</pre>`),`--${boundary}--`,""];
  return {messageId,raw:Buffer.from(lines.join("\r\n")).toString("base64url")};
}
type OutboundMail={id:string;recipient:string;subject:string;plain:string;html?:string;reply?:string};
type MailSender={access:string;mailbox:string};

export function reportTestRecipient() {
  return process.env.REPORT_DELIVERY_MODE==="faculty" ? undefined :
    process.env.REPORT_TEST_RECIPIENT?.trim().toLowerCase() || undefined;
}

export async function sendOnce(db:DB,auth:MailSender,mail:OutboundMail) {
  if (!mailEnabled()) return "disabled";
  const test=reportTestRecipient();
  if (mail.recipient!==FACULTY && mail.recipient!==test) throw new Error("Mail recipient outside allowed configuration");
  if (test && mail.recipient!==test) return "test-recipient-only";
  return deliverOnce(db,auth,mail);
}

export async function sendControlledReportTest(db:DB,now:Date) {
  if (process.env.REPORT_DELIVERY_MODE==="faculty") throw new ServiceError("Gmail",409,"controlled delivery unavailable in faculty mode");
  const recipient=reportTestRecipient();
  if (!recipient || !FACULTY || recipient===FACULTY || !emailPattern.test(recipient)) {
    throw new ServiceError("Gmail",400,"a distinct controlled report test recipient is required");
  }
  const auth=await mailboxAccess(db);
  const mailbox=await profile(auth.access);
  if (mailbox.emailAddress.toLowerCase()!==auth.mailbox) throw new ServiceError("Gmail",403,"wrong operational mailbox");
  const delivery=await deliverOnce(db,auth,{id:"validation:report:"+sessionDate(now),recipient,
    subject:"Anchorline Capital controlled delivery test",
    plain:"This controlled test verifies Gmail access and report delivery. It is not a trading report."});
  return {refreshVerified:true,mailboxVerified:true,delivery};
}

async function deliverOnce(db:DB,auth:MailSender,mail:OutboundMail) {
  const mime=messageMime({...auth,...mail});
  await db.query(`INSERT INTO outgoing_mail(id,recipient,subject,plain,status,reply_to)
    VALUES ($1,$2,$3,$4,'queued',$5) ON CONFLICT DO NOTHING`,
  [mail.id,mail.recipient,mail.subject,mail.plain,mail.reply??null]);
  const reserve=await db.query(`UPDATE outgoing_mail SET status='reserved',updated_at=now()
    WHERE id=$1 AND status='queued' RETURNING id`,[mail.id]);
  if (!reserve.rowCount) {
    const prior=(await db.query<{status:string}>("SELECT status FROM outgoing_mail WHERE id=$1",[mail.id])).rows[0]?.status;
    if (prior==="sent") return "sent";
    const query=new URLSearchParams({q:`in:sent rfc822msgid:${mime.messageId.slice(1,-1)}`,maxResults:"1"});
    const response=await gmailRequest<{messages?:{id:string}[]}>(auth.access,`/messages?${query}`);
    const match=response.messages?.[0]?.id;
    if (match) {
      await db.query("UPDATE outgoing_mail SET status='sent',gmail_id=$2,updated_at=now() WHERE id=$1",[mail.id,match]);
      return "sent";
    }
    return "delivery uncertain";
  }
  try {
    const result=await gmailRequest<{id:string}>(auth.access,"/messages/send",{method:"POST",body:JSON.stringify({raw:mime.raw})});
    if (!result.id) throw new ServiceError("Gmail",502,"send confirmation missing");
    await db.query("UPDATE outgoing_mail SET status='sent',gmail_id=$2,updated_at=now() WHERE id=$1",[mail.id,result.id]);
    return "sent";
  } catch (error) {
    await db.query("UPDATE outgoing_mail SET status='uncertain',updated_at=now() WHERE id=$1",[mail.id]);
    throw error;
  }
}

export async function pollInbox(db:DB,now:Date,verifyMessage:typeof inspectMail=inspectMail) {
  const date=sessionDate(now);
  if (date<PILOT_START) return {stage:"outside pilot"};
  const auth=await mailboxAccess(db).catch(error => {
    if (error instanceof ServiceError && error.service==="Gmail" &&
        error.status===401 && error.message==="Gmail 401 (mailbox not linked)") return null;
    throw error;
  });
  if (!auth) return {stage:"waiting for Gmail authorization"};
  const label=process.env.GMAIL_ASSIGNMENT_LABEL?.trim();
  if (![FACULTY,auth.mailbox].every(value=>emailPattern.test(value)) ||
      (label && !/^[a-z0-9_/-]{1,64}$/i.test(label))) throw new Error("Invalid assignment email configuration");
  const scope=label ? `label:${label}` : '{subject:anchorline subject:pilot}';
  const query=new URLSearchParams({
    q:`in:inbox from:${FACULTY} to:${auth.mailbox} ${scope} after:${Math.floor((+now-30*3600_000)/1000)}`,maxResults:"70",
  });
  const result=await gmailRequest<{messages?:{id:string}[];nextPageToken?:string}>(auth.access,`/messages?${query}`);
  const items=result.messages??[];
  const known=new Set((await db.query<{id:string}>("SELECT id FROM incoming_mail WHERE id=ANY($1)",[items.map(item=>item.id)])).rows.map(row=>row.id));
  const incoming=[];
  for (const {id} of items.filter(item=>!known.has(item.id)).slice(0,12)) {
    if (!/^[a-z0-9_-]{1,140}$/i.test(id)) continue;
    const mail=await gmailRequest<{id:string;internalDate:string;raw?:string}>(auth.access,`/messages/${id}?format=raw`);
    const receivedAt=new Date(Number(mail.internalDate));
    if (!Number.isFinite(+receivedAt)) continue;
    const checked=await verifyMessage(Buffer.from(mail.raw||"","base64url"),receivedAt,auth.mailbox,verify,+now);
    incoming.push({id,receivedAt,checked});
  }
  let acknowledged=0;
  for (const {id,receivedAt,checked} of incoming.sort((a,b)=>+a.receivedAt-+b.receivedAt)) {
    const acknowledgment=await transaction(db,async () => {
      if (!checked.ok) {
        await db.query(`INSERT INTO incoming_mail(id,sender,subject,received_at,status,reason) VALUES ($1,$2,$3,$4,'untrusted',$5) ON CONFLICT DO NOTHING`,
          [id,checked.sender?.slice(0,250),checked.subject?.slice(0,500),receivedAt,checked.reason]);
        return null;
      }
      const inserted=await db.query(`INSERT INTO incoming_mail(id,fingerprint,sender,subject,received_at,status,reason)
        VALUES ($1,$2,$3,$4,$5,'processing','Verified direct message') ON CONFLICT DO NOTHING RETURNING id`,
      [id,checked.fingerprint,FACULTY,checked.subject,receivedAt]);
      if (!inserted.rowCount) {
        await db.query(`INSERT INTO incoming_mail(id,sender,subject,received_at,status,reason)
          VALUES ($1,$2,$3,$4,'duplicate','Signed Message-ID already processed') ON CONFLICT DO NOTHING`,
        [id,FACULTY,checked.subject,receivedAt]);
        return null;
      }
      await db.query("SELECT pg_advisory_xact_lock($1)",[POLICY_LOCK]);
      const prior=policySchema.parse((await db.query<{settings:unknown}>("SELECT settings FROM policy_versions ORDER BY id DESC LIMIT 1")).rows[0]?.settings);
      const newest=(await db.query<{received_at:Date}>("SELECT received_at FROM incoming_mail WHERE status='applied' ORDER BY received_at DESC LIMIT 1")).rows[0];
      const parsed:PolicyResult=newest && +newest.received_at>+receivedAt ?
        {status:"rejected",reason:"A newer policy instruction is already effective. Please resend the current intended settings."} :
        policyFromMail(checked.subject,checked.content,prior);
      let reason=parsed.reason;
      if (parsed.status==="applied") {
        const later=parsed.effectiveDate ? sessionTime(parsed.effectiveDate,"09:30") : null;
        const updated=(await db.query<{id:string}>(`INSERT INTO policy_versions(settings,origin,effective_at) VALUES ($1,$2,COALESCE($3,now())) RETURNING id`,
          [JSON.stringify(parsed.settings),"gmail:"+id,later && +later>+now ? later : null])).rows[0];
        await audit(db,"policy.updated",{id:updated.id,source:"gmail",mailId:id});
        reason+=` Version ${updated.id}${later && +later>+now ? `, effective ${later.toISOString()}` : ""}. ${Object.entries(parsed.settings).map(([key,value])=>`${key}=${value}`).join(", ")}.`;
      }
      await db.query("UPDATE incoming_mail SET status=$2,reason=$3 WHERE id=$1",[id,parsed.status,reason]);
      if (mailEnabled() && !reportTestRecipient()) {
        await db.query(`INSERT INTO outgoing_mail(id,recipient,subject,plain,status,reply_to)
          VALUES ($1,$2,'Anchorline received your message',$3,'queued',$4) ON CONFLICT DO NOTHING`,
          ["ack:"+id,FACULTY,reason,checked.messageId]);
      }
      return true;
    });
    if (acknowledgment) acknowledged++;
  }
  if (mailEnabled() && !reportTestRecipient()) {
    const outbox=(await db.query<{id:string;recipient:string;subject:string;plain:string;reply_to:string|null}>(`
      SELECT id,recipient,subject,plain,reply_to FROM outgoing_mail WHERE id LIKE 'ack:%'
      AND status IN ('queued','reserved','uncertain') AND created_at>now()-interval '2 days'
      ORDER BY (status='queued') DESC,updated_at LIMIT 6`)).rows;
    for (const mail of outbox) await sendOnce(db,auth,{...mail,reply:mail.reply_to??undefined});
  }
  return {scanned:items.length,processed:incoming.length,senderVerified:acknowledged,
    scanPageCapReached:Boolean(result.nextPageToken),refreshGrantExpiresAt:auth.expiresAt??null};
}
