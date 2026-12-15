import { readFile, readdir } from "node:fs/promises";
import { Client } from "pg";

const connectionString=process.env.DATABASE_URL_UNPOOLED?.trim() || process.env.POSTGRES_URL_NON_POOLING?.trim() || process.env.DATABASE_URL?.trim();
if (!connectionString || new URL(connectionString).hostname.includes("-pooler")) throw new Error("A direct database connection URL is required");
const target=new URL(connectionString);
if (!["localhost","127.0.0.1","[::1]"].includes(target.hostname)) target.searchParams.set("sslmode","verify-full");
const client = new Client({ connectionString:target.href, connectionTimeoutMillis: 10000 });
try {
  await client.connect();
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(717001)");
  await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (id text PRIMARY KEY, applied_at timestamptz DEFAULT now())");
  for (const name of (await readdir("db")).filter(name => name.endsWith(".sql")).sort()) {
    const existing = await client.query("SELECT 1 FROM schema_migrations WHERE id = $1", [name]);
    if (existing.rowCount) continue;
    await client.query(await readFile(`db/${name}`, "utf8"));
    await client.query("INSERT INTO schema_migrations(id) VALUES ($1)", [name]);
    console.log(`Applied ${name}`);
  }
  await client.query("COMMIT");
} catch {
  process.exitCode = 1;
  console.error("Migration failed. Verify the connection and SQL migration state.");
  await client.query("ROLLBACK").catch(() => {});
} finally {
  await client.end();
}
