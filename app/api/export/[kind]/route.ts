import { identity, MAY_OPERATE } from "@/lib/auth";
import { tradeQuery } from "@/lib/dashboard";
import { database } from "@/lib/db";

export const dynamic="force-dynamic";
function cell(input:unknown) {
  const value=input instanceof Date ? input.toISOString() : typeof input==="object" && input!==null ? JSON.stringify(input) : String(input??"");
  return '"'+(/^[\s]*[=+@-]/.test(value) && !/^-?\d+(?:\.\d+)?$/.test(value) ? "'"+value : value).replace(/"/g,'""')+'"';
}
export async function GET(_request:Request,{params}:{params:Promise<{kind:string}>}) {
  const user=await identity();
  if (!user) return new Response(null,{status:401});
  if (!MAY_OPERATE(user.role)) return new Response(null,{status:403});
  const {kind}=await params;
  if (kind!=="trades" && kind!=="audit") return new Response(null,{status:404});
  const db=database();
  const result=kind==="trades" ? await db.query(tradeQuery+" ORDER BY i.created_at DESC") :
    await db.query("SELECT id,created_at,kind,detail FROM audit_events ORDER BY id DESC");
  const keys=result.fields.map(field=>field.name);
  const csv=[keys.map(cell).join(","),...result.rows.map(row=>keys.map(key=>cell(row[key])).join(","))].join("\r\n")+"\r\n";
  return new Response(csv,{headers:{"Content-Type":"text/csv; charset=utf-8",
    "Content-Disposition":`attachment; filename="anchorline-${kind}.csv"`,"Cache-Control":"no-store"}});
}
