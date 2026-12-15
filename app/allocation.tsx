const value=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n);
export function Allocation({mix}:{mix:{cash:number;equities:number}|null}) {
  const total=mix?mix.cash+mix.equities:0;
  const cash=mix&&total>0?mix.cash/total*100:null;
  return <section className="panel allocation-panel"><header className="panel-head"><h2>Capital allocation</h2></header>
    {mix && cash!==null?<div className="allocation-content">
      <div className="allocation-bar" role="img" aria-label={`${cash.toFixed(2)}% cash, ${(100-cash).toFixed(2)}% allocated to equities`}>
        <span style={{width:`${cash}%`}}/><span style={{width:`${100-cash}%`}}/>
      </div>
      <div className="allocation-row"><i/><span>Cash</span><strong>{value(mix.cash)}</strong><span>{cash.toFixed(1)}%</span></div>
      <div className="allocation-row"><i/><span>Net capital in equities</span><strong>{value(mix.equities)}</strong><span>{(100-cash).toFixed(1)}%</span></div>
    </div>:<p className="empty">Capital allocation is awaiting a usable broker observation.</p>}
  </section>;
}
