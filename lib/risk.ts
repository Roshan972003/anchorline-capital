import { z } from "zod";
import type { Account, Clock, MarketSnapshot, Order, Position, Session } from "./alpaca";
import { isTerminal } from "./alpaca";
import { PILOT_END, PILOT_START, sessionDate, TIMEZONE } from "./config";

export const policySchema = z.strictObject({
  reservePct: z.number().min(10).max(75),
  positionPct: z.number().min(0.5).max(8),
  confidenceMin: z.number().int().min(70).max(99),
  maxPositions: z.number().int().min(1).max(12),
  stopPct: z.number().min(0.5).max(5),
  profitPct: z.number().min(0.5).max(15),
  drawdownPct: z.number().min(1).max(10),
  maxStockPct: z.number().min(1).max(10).default(10),
  paused: z.boolean(),
});
export type Policy = z.infer<typeof policySchema>;

export function sessionTime(date: string, time: string) {
  const base = new Date(`${date}T${time.slice(0,5)}:00Z`);
  const zone = new Intl.DateTimeFormat("en-US", {timeZone:TIMEZONE,timeZoneName:"longOffset"}).formatToParts(base)
    .find(part => part.type === "timeZoneName")?.value;
  if (!zone || !/^GMT[+-]\d\d:\d\d$/.test(zone)) throw new Error("Invalid market time zone offset");
  const result = new Date(`${date}T${time.slice(0,5)}:00${zone.slice(3)}`);
  if (!Number.isFinite(+result)) throw new Error("Invalid broker session");
  return result;
}
export function holdingDeadline(calendar: Session[], filledAt: Date) {
  const date = sessionDate(filledAt);
  if (!calendar.some(session => session.date === date)) return null;
  const eligible = calendar.filter(session => session.date >= date).sort((a,b) => a.date.localeCompare(b.date));
  const pilotEnd = eligible.findLast(session => session.date <= PILOT_END);
  const deadline = date <= PILOT_END ? (
    eligible[2] && eligible[2].date <= PILOT_END ? eligible[2] : pilotEnd
  ) : eligible[2];
  return deadline ? sessionTime(deadline.date,deadline.close) : null;
}

export function tradingWindow(clock: Clock, session: Session | undefined, now: Date) {
  if (!session || Math.abs(+now-Date.parse(clock.timestamp)) > 30_000 || !clock.is_open) return {exit:false,entry:false};
  const open = +sessionTime(session.date,session.open);
  const close = +sessionTime(session.date,session.close);
  const exit = +now >= open && +now < close;
  return {exit, entry: exit && +now >= open + 5*60_000 && +now < close - 60*60_000 &&
    session.date >= PILOT_START && session.date <= PILOT_END };
}

export function pendingBuys(orders: Order[]) {
  const exposures = new Map<string,number>();
  for (const order of orders.filter(item => item.side === "buy" && !isTerminal(item.status))) {
    if (!order.qty || !order.limit_price || order.filled_qty === "" || order.filled_qty == null) return null;
    const qty = Number(order.qty);
    const filled = Number(order.filled_qty);
    const price = Number(order.limit_price);
    if (![qty,filled,price].every(Number.isFinite) || filled < 0 || qty <= 0 || filled > qty || price <= 0) return null;
    exposures.set(order.symbol, (exposures.get(order.symbol) || 0) + (qty-filled)*price);
  }
  return exposures;
}
export function exposure(account: Account, positions: Position[], pending: Map<string,number>) {
  const equity = Number(account.equity);
  const cash = Number(account.cash);
  if (!account.id || account.status !== "ACTIVE" || account.currency !== "USD" || !Number.isFinite(equity) || equity <= 0 ||
      !Number.isFinite(cash) || account.cash.trim() === "") return null;
  const values = new Map(pending);
  for (const position of positions) {
    const value = Number(position.market_value);
    if (position.side !== "long" || position.asset_class !== "us_equity" || !Number.isFinite(value) || value <= 0 ||
        !Number.isFinite(Number(position.qty)) || Number(position.qty) <= 0) return null;
    values.set(position.symbol, (values.get(position.symbol) || 0) + value);
  }
  return {equity,cash,values,maxPct:100*Math.max(0,...values.values())/equity,
    committed:[...pending.values()].reduce((sum,value) => sum+value,0)};
}
type Exposure = NonNullable<ReturnType<typeof exposure>>;
export function sizeEntry({symbol, book, policy, signal, snapshot, now, peak}: {
  symbol:string; book:Exposure; policy:Policy; signal:{confidence:number;credibility:number;utility:number};
  snapshot?:MarketSnapshot; now:Date; peak:number;
}): {ok:true;qty:number;limit:number}|{ok:false;reason:string} {
  if (policy.paused) return {ok:false,reason:"Strategy is paused"};
  if (signal.confidence < policy.confidenceMin || signal.credibility < 0.65 || signal.utility < 0.3) {
    return {ok:false,reason:"Evidence or source reliability below policy threshold"};
  }
  if (book.values.has(symbol)) return {ok:false,reason:"Existing position or pending order"};
  if (book.values.size >= policy.maxPositions) return {ok:false,reason:"Position count limit"};
  if (book.maxPct > policy.maxStockPct) return {ok:false,reason:`Portfolio exposure already exceeds ${policy.maxStockPct}%`};
  if (!Number.isFinite(peak) || book.equity < peak*(1-policy.drawdownPct/100)) return {ok:false,reason:"Drawdown threshold reached"};
  const q = snapshot?.latestQuote;
  const bar = snapshot?.prevDailyBar;
  const age = q ? +now - Date.parse(q.t) : Infinity;
  if (!q || ![q.ap,q.bp,q.as,q.bs,age].every(Number.isFinite) || age > 90_000 || age < -3_000 ||
      q.ap < 5 || q.bp <= 0 || q.ap < q.bp || q.as < 1 || q.bs < 1) {
    return {ok:false,reason:"Missing, stale or invalid market quote"};
  }
  const previousAge = bar ? +now - Date.parse(bar.t) : Infinity;
  if (!bar || !Number.isFinite(previousAge) || previousAge < 0 || previousAge > 7*86_400_000 ||
      !Number.isFinite(bar.v*bar.vw) || bar.v*bar.vw < 2_000_000 || (q.ap-q.bp)/((q.ap+q.bp)/2)>0.006) {
    return {ok:false,reason:"Liquidity or quoted spread outside limits"};
  }
  const limit = Math.ceil(q.ap * 100) / 100;
  const available = Math.min(
    book.equity*policy.positionPct/100,
    book.equity*policy.maxStockPct/100 - (book.values.get(symbol)||0),
    book.cash-book.committed-book.equity*policy.reservePct/100-1,
  );
  // Alpaca US quote sizes are round lots. A small order limits the impact of partial fills.
  const qty = Math.min(Math.floor(available/limit), Math.floor(q.as*100));
  if (!Number.isFinite(qty) || qty < 1) return {ok:false,reason:"Insufficient free cash for a whole share"};
  return {ok:true,qty,limit};
}
export function exitReason(position: Position, deadline: Date, now: Date, policy: Policy, book:Exposure|null) {
  if (+now >= +deadline-40*60_000) return "Holding deadline";
  const value = Number(position.market_value);
  if (book && value/book.equity >= (policy.maxStockPct-0.5)/100) return "Concentration drift";
  const basis = Number(position.avg_entry_price);
  const current = Number(position.current_price);
  if (!Number.isFinite(basis+current) || basis <= 0 || current <= 0) return null;
  const move = 100*(current/basis-1);
  if (move <= -policy.stopPct) return "Stop threshold";
  if (move >= policy.profitPct) return "Profit threshold";
  return null;
}
