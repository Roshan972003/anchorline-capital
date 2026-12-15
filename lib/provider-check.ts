import { PaperBroker } from "./alpaca";
import {
  databaseConnectionString, hasMailboxCredentials, hasPaperCredentials, INITIAL_CAPITAL, jsonRequest, safeError,
} from "./config";
import { database } from "./db";

type CheckState = "verified" | "missing" | "review";
export type ProviderCheck = {provider:string;state:CheckState;detail:string};

async function probe(provider:string, configured:boolean, run:()=>Promise<Omit<ProviderCheck,"provider">>):Promise<ProviderCheck> {
  if (!configured) return {provider,state:"missing",detail:"Configuration needed"};
  try {
    return {provider,...await run()};
  } catch (error) {
    return {provider,state:"review",detail:safeError(error)};
  }
}

export function checkProviders():Promise<ProviderCheck[]> {
  const model=process.env.GEMINI_MODEL;
  const geminiKey=process.env.GEMINI_API_KEY;
  return Promise.all([
    probe("Neon",Boolean(databaseConnectionString()),async () => {
      await database().query("SELECT 1");
      return {state:"verified",detail:"Database connection established"};
    }),
    probe("Alpaca Paper",hasPaperCredentials(),async () => {
      const broker=new PaperBroker();
      const [account,clock,positions,orders]=await Promise.all([broker.account(),broker.clock(),broker.positions(),broker.openOrders()]);
      if (account.status!=="ACTIVE" || account.currency!=="USD" || account.account_blocked || account.trading_blocked) {
        return {state:"review",detail:"Paper account status, currency or trading restrictions need review"};
      }
      const cleanBaseline=Number(account.cash)===INITIAL_CAPITAL && Number(account.equity)===INITIAL_CAPITAL &&
        positions.length===0 && orders.length===0;
      return {state:"verified",detail:[
        clock.is_open?"Market open":"Market closed",
        cleanBaseline?"Starting balance with no open positions or orders":"Starting balance or prior activity needs reconciliation",
      ].join(" · ")};
    }),
    probe("Gemini",Boolean(model && geminiKey),async () => {
      if (!model || !/^[a-z0-9][a-z0-9.-]*$/i.test(model) || !geminiKey) {
        return {state:"review",detail:"Check the configured Gemini model and key"};
      }
      const response=await jsonRequest<{supportedGenerationMethods?:string[]}>("Gemini",
        "https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model),
        {headers:{"x-goog-api-key":geminiKey}});
      return response.supportedGenerationMethods?.includes("generateContent")
        ? {state:"verified",detail:"Authenticated model metadata lists text generation"}
        : {state:"review",detail:"The configured model does not list text generation"};
    }),
    probe("Gmail",hasMailboxCredentials(),async () => {
      const result=await database().query<{refreshed_at:Date|null}>(
        "SELECT refreshed_at FROM oauth_tokens WHERE mailbox=$1",
        [process.env.OPERATIONAL_GMAIL_ADDRESS?.trim().toLowerCase()],
      );
      if (!result.rowCount) return {state:"review",detail:"Mailbox consent needed"};
      return result.rows[0].refreshed_at
        ? {state:"verified",detail:"Mailbox consent and a prior access refresh recorded"}
        : {state:"review",detail:"Mailbox consent recorded. Awaiting the first access refresh."};
    }),
  ]);
}
