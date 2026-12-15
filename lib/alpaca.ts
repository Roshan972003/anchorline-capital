import { jsonRequest, requireEnv, ServiceError } from "./config";

export const PAPER_ORIGIN = "https://paper-api.alpaca.markets";
const DATA_ORIGIN = "https://data.alpaca.markets";
export type Account = {id:string; equity:string;cash:string; buying_power:string; status:string; trading_blocked:boolean; account_blocked:boolean; currency:string};
export type Position = {symbol:string; qty:string; market_value:string; current_price:string; avg_entry_price:string; unrealized_pl:string; side:string; asset_class:string};
export type Order = {id:string;client_order_id:string;symbol:string;side:"buy"|"sell";qty:string|null;
  filled_qty:string;status:string;limit_price:string|null;updated_at:string;created_at:string};
export type Fill = {id:string;order_id:string;symbol:string;side:"buy"|"sell";qty:string;price:string;transaction_time:string};
export type Session = {date:string;open:string;close:string};
export type Clock = {timestamp:string;is_open:boolean;next_open:string;next_close:string};
export type Quote = {ap:number;bp:number;as:number;bs:number;t:string};
export type MarketSnapshot = {latestQuote?:Quote; dailyBar?:{v:number;vw:number;t:string}; prevDailyBar?:{v:number;vw:number;t:string}};
export type NewsArticle = {id:number;headline:string;summary:string;content:string;url:string;created_at:string;updated_at?:string;symbols:string[];source:string};
export type NewOrder = {symbol:string;qty:string;side:"buy"|"sell";type:"limit"|"market";time_in_force:"day";limit_price?:string;client_order_id:string};

export function providerURL(host: string, path: string, query?: Record<string,string>) {
  if (!/^\/v[12](beta1)?\/[a-zA-Z0-9_:/.-]+$/.test(path)) throw new Error("Unsupported Alpaca path");
  const url = new URL(path, host);
  if (url.origin !== host) throw new Error("Unsupported Alpaca host");
  if (query) url.search = new URLSearchParams(query).toString();
  return url;
}
const terminal = new Set(["filled","canceled","expired","rejected"]);
export const isTerminal = (status: string) => terminal.has(status);
export class PaperBroker {
  constructor(
    private key = requireEnv("ALPACA_PAPER_KEY_ID"),
    private secret = requireEnv("ALPACA_PAPER_SECRET_KEY"),
  ) {}
  private request<T>(host: string, path: string, query?: Record<string,string>, init?: RequestInit) {
    return jsonRequest<T>("Alpaca", providerURL(host, path, query), { ...init, headers: {
      "APCA-API-KEY-ID": this.key, "APCA-API-SECRET-KEY": this.secret, "Content-Type": "application/json",
    }});
  }
  account = () => this.request<Account>(PAPER_ORIGIN,"/v2/account");
  positions = () => this.request<Position[]>(PAPER_ORIGIN,"/v2/positions");
  clock = () => this.request<Clock>(PAPER_ORIGIN,"/v2/clock");
  calendar = (start: string, end: string) => this.request<Session[]>(PAPER_ORIGIN,"/v2/calendar",{start,end});
  orders = (after: string) => this.request<Order[]>(PAPER_ORIGIN,"/v2/orders",{status:"all",after,limit:"500",direction:"asc"});
  openOrders = () => this.request<Order[]>(PAPER_ORIGIN,"/v2/orders",{status:"open",limit:"500"});
  async lookup(clientId: string) {
    try {
      return await this.request<Order>(PAPER_ORIGIN,"/v2/orders:by_client_order_id",{client_order_id:clientId});
    } catch (error) {
      if (error instanceof ServiceError && error.status === 404) return null;
      throw error;
    }
  }
  submit = (order: NewOrder) => this.request<Order>(PAPER_ORIGIN,"/v2/orders",undefined,{method:"POST",body:JSON.stringify(order)});
  cancel = (id: string) => this.request<void>(PAPER_ORIGIN,`/v2/orders/${id}`,undefined,{method:"DELETE"});
  asset = (symbol: string) => this.request<{class:string;status:string;tradable:boolean;exchange:string;name:string}>(PAPER_ORIGIN,`/v2/assets/${symbol}`);
  snapshots = (symbols: string[]) => this.request<Record<string,MarketSnapshot>>(DATA_ORIGIN,"/v2/stocks/snapshots",{
    symbols:symbols.join(","),feed:process.env.ALPACA_DATA_FEED || "iex",
  });
  historicalQuotes = (symbol:string,start:string,end:string) =>
    this.request<{quotes:Record<string,Quote[]>}>(DATA_ORIGIN,"/v2/stocks/quotes",{
      symbols:symbol,start,end,limit:"50",sort:"desc",feed:process.env.ALPACA_DATA_FEED || "iex",
    });
  news = (start: string, token?: string) => this.request<{news:NewsArticle[]|null; next_page_token?:string}>(
    DATA_ORIGIN,"/v1beta1/news",{start,limit:"50",sort:"desc",include_content:"true",exclude_contentless:"true",...(token ? {page_token:token} : {})},
  );
  historicalNews = (start:string,end:string,token?:string) => this.request<{news:NewsArticle[]|null;next_page_token?:string}>(
    DATA_ORIGIN,"/v1beta1/news",{start,end,limit:"50",sort:"desc",include_content:"true",exclude_contentless:"true",
      ...(token?{page_token:token}:{})},
  );
  async fills(after: string) {
    const result: Fill[] = [];
    let token: string | undefined;
    for (let page=0; page<12; page++) {
      const batch = await this.request<Fill[]>(PAPER_ORIGIN,"/v2/account/activities/FILL",{
        after,direction:"asc",page_size:"100",...(token ? {page_token:token} : {}),
      });
      result.push(...batch);
      if (batch.length < 100) return result;
      const next = batch.at(-1)?.id;
      if (!next || next === token) break;
      token = next;
    }
    throw new ServiceError("Alpaca", 502, "incomplete fill pagination");
  }
}
