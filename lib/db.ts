import { Pool, type PoolClient } from "pg";
import { databaseConnectionString, safeError } from "./config";

let pool: Pool | undefined;
export function database() {
  if (!pool) {
    const connectionString=databaseConnectionString();
    if (!connectionString) throw new Error("Missing direct PostgreSQL connection URL");
    const url = new URL(connectionString);
    if (url.hostname.includes("-pooler")) throw new Error("A direct Neon URL is required for session advisory locks");
    if (!["localhost","127.0.0.1","[::1]"].includes(url.hostname)) url.searchParams.set("sslmode","verify-full");
    pool = new Pool({ connectionString: url.toString(), max: 5, connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 5000, allowExitOnIdle: true });
    pool.on("error", () => {});
  }
  return pool;
}
export type DB = Pick<PoolClient, "query">;
export const POLICY_LOCK=717015;
export async function transaction<T>(db: DB, run: () => Promise<T>) {
  await db.query("BEGIN");
  try {
    const result = await run();
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  }
}
export async function audit(db: DB, kind: string, detail: object) {
  await db.query("INSERT INTO audit_events(kind,detail) VALUES ($1,$2)", [kind, JSON.stringify(detail)]);
}
export async function lockedJob<T>(name: string, key: number, run: (db: PoolClient) => Promise<T>) {
  const db = await database().connect();
  let discard: Error | undefined;
  let acquired = false;
  const lost = () => { discard = new Error("Database lock connection lost"); };
  db.on("error", lost);
  try {
    const lock = await db.query<{acquired:boolean}>("SELECT pg_try_advisory_lock($1) AS acquired", [key]);
    acquired = lock.rows[0].acquired;
    if (!acquired) return {name, status: "busy" as const};
    await db.query("UPDATE job_runs SET status='failed',finished_at=now(),detail='Previous worker stopped' WHERE name=$1 AND status='running'", [name]);
    const start = await db.query<{id:string}>("INSERT INTO job_runs(name) VALUES ($1) RETURNING id", [name]);
    const id = start.rows[0].id;
    try {
      const detail = await run(db);
      await db.query("UPDATE job_runs SET status='ok',finished_at=now(),detail=$2 WHERE id=$1", [id, JSON.stringify(detail).slice(0, 3000)]);
      return {name, status: "ok" as const, detail};
    } catch (error) {
      const detail = safeError(error);
      await db.query("UPDATE job_runs SET status='failed',finished_at=now(),detail=$2 WHERE id=$1", [id, detail]).catch(() => {});
      return {name, status: "failed" as const, detail};
    }
  } finally {
    db.off("error", lost);
    if (acquired && !discard) await db.query("SELECT pg_advisory_unlock($1)", [key]).catch(() => {
      discard = new Error("Database lock release failed");
    });
    db.release(discard);
  }
}
