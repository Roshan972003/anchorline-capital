import { randomUUID } from "node:crypto";
import { audit, database, POLICY_LOCK, transaction } from "./db";
import { policySchema } from "./risk";

export const riskFields=[
  {name:"reservePct",label:"Cash reserve floor",min:10,max:75,step:.5},
  {name:"positionPct",label:"Target position size",min:.5,max:8,step:.1},
  {name:"confidenceMin",label:"Minimum confidence",min:70,max:99,step:1},
  {name:"maxPositions",label:"Maximum positions",min:1,max:12,step:1},
  {name:"stopPct",label:"Stop threshold",min:.5,max:5,step:.1},
  {name:"profitPct",label:"Take-profit threshold",min:.5,max:15,step:.1},
  {name:"drawdownPct",label:"Drawdown pause",min:1,max:10,step:.1},
  {name:"maxStockPct",label:"Maximum per stock",min:1,max:10,step:.5},
] as const;

export function parsePolicyForm(form:FormData) {
  const allowed=new Set(["version","paused",...riskFields.map(field=>field.name)]);
  for (const key of form.keys()) if (!allowed.has(key) || form.getAll(key).length!==1) return null;
  const expected=form.get("version");
  if (typeof expected!=="string" || !/^\d+$/.test(expected)) return null;
  const values=Object.fromEntries(riskFields.map(field=>{
    const value=form.get(field.name);
    return [field.name,typeof value==="string" && /^\d+(?:\.\d+)?$/.test(value.trim())?Number(value):NaN];
  }));
  const paused=form.get("paused");
  if (paused!==null && paused!=="yes") return null;
  const parsed=policySchema.safeParse({...values,paused:paused==="yes"});
  return parsed.success ? {expected,settings:parsed.data} : null;
}

export async function saveDashboardPolicy(input:NonNullable<ReturnType<typeof parsePolicyForm>>) {
  const db=await database().connect();
  try {
    return await transaction(db,async () => {
      await db.query("SELECT pg_advisory_xact_lock($1)",[POLICY_LOCK]);
      const prior=(await db.query<{id:string}>("SELECT id FROM policy_versions ORDER BY id DESC LIMIT 1")).rows[0];
      if (prior?.id!==input.expected) return "stale" as const;
      const created=(await db.query<{id:string}>(`INSERT INTO policy_versions(settings,origin) VALUES ($1,$2) RETURNING id`,
        [JSON.stringify(input.settings),"dashboard:"+randomUUID()])).rows[0];
      await audit(db,"policy.updated",{id:created.id,source:"super-admin"});
      return "saved" as const;
    });
  } finally {
    db.release();
  }
}
