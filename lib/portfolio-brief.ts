export type BriefFacts = {
  equity:number;
  cash:number;
  completed:number;
  drawdown:number|null;
  cashPositive:boolean|null;
  reserveMet:boolean|null;
  exposure:number;
};

export function briefKey(facts:BriefFacts) {
  return JSON.stringify([
    Math.round(facts.equity),Math.round(facts.cash),facts.completed,
    facts.drawdown===null?null:Math.round(facts.drawdown*100),
    facts.cashPositive,facts.reserveMet,Math.round(facts.exposure*100),
  ]);
}

export function briefParagraphs(facts:BriefFacts,initial:number) {
  const usd=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
  const move=facts.equity-initial;
  return {
    capital:`The portfolio is valued at ${usd.format(facts.equity)}, ${move===0?"equal to its starting capital":`${usd.format(Math.abs(move))} ${move>0?"above":"below"} its starting capital`}.`,
    activity:facts.completed===0?"The broker ledger shows no completed round trips.":`The broker ledger shows ${facts.completed} completed round ${facts.completed===1?"trip":"trips"}.`,
    risk:`The latest observation showed ${usd.format(facts.cash)} in cash and ${facts.exposure.toFixed(2)}% in the largest stock exposure.`,
  };
}
