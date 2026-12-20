import { timingSafeEqual } from "node:crypto";

export const INITIAL_CAPITAL = 100_000;
export const FACULTY = process.env.FACULTY_EMAIL?.trim().toLowerCase() || "";
export const PILOT_START = "2026-12-14";
export const PILOT_END = process.env.PILOT_END?.match(/^\d{4}-\d{2}-\d{2}$/)?.[0] ?? "2026-12-18";
export const TIMEZONE = "America/New_York";
export const IST = "Asia/Kolkata";
export const entryEnabled = () => process.env.PAPER_EXECUTION_ENABLED === "true";
export const databaseConnectionString=()=>process.env.DATABASE_URL_UNPOOLED?.trim() ||
  process.env.POSTGRES_URL_NON_POOLING?.trim() || process.env.DATABASE_URL?.trim();
export const hasPaperCredentials=()=>Boolean(process.env.ALPACA_PAPER_KEY_ID && process.env.ALPACA_PAPER_SECRET_KEY);
export const hasMailboxCredentials=()=>Boolean(process.env.GOOGLE_GMAIL_CLIENT_ID && process.env.GOOGLE_GMAIL_CLIENT_SECRET &&
  process.env.OPERATIONAL_GMAIL_ADDRESS && FACULTY && process.env.TOKEN_ENCRYPTION_KEY);
export const mailEnabled = () => process.env.EMAIL_DELIVERY_ENABLED === "true";

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}
export function secureEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
export function authorizedCron(header: string | null, secret = process.env.CRON_SECRET) {
  return Boolean(secret && secret.length >= 32 && header && secureEqual(header, `Bearer ${secret}`));
}
export function appOrigin() {
  const url = new URL(requireEnv("APP_URL"));
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) {
    throw new Error("APP_URL requires HTTPS");
  }
  return url.origin;
}
export function sessionDate(now: Date) {
  return new Intl.DateTimeFormat("en-CA", {timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit"}).format(now);
}
export function datePlus(date: string, days: number) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10);
}
export function safeError(error: unknown) {
  if (error instanceof ServiceError) return error.message;
  return "Operation failed. Check provider configuration and database connectivity.";
}
export class ServiceError extends Error {
  constructor(public service: string, public status: number, detail?: string) {
    super(`${service} ${status}${detail ? ` (${detail})` : ""}`);
  }
}
export async function jsonRequest<T>(service: string, url: string | URL, init: RequestInit = {}, timeout = 7500): Promise<T> {
  let result: Response;
  try {
    result = await fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(timeout) });
  } catch {
    throw new ServiceError(service, 0, "connection or timeout");
  }
  if (!result.ok) throw new ServiceError(service, result.status);
  if (result.status === 204) return undefined as T;
  try {
    return await result.json() as T;
  } catch {
    throw new ServiceError(service, 502, "invalid JSON");
  }
}
