"use client";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});

export function Donut({parts,center,sub}:{parts:{name:string;value:number;color:string}[];center:string;sub:string}) {
  const live=parts.filter(part=>part.value>0);
  const total=live.reduce((sum,part)=>sum+part.value,0);
  return <div className="donut">
    <div className="donut-chart" role="img" aria-label={`${sub}: ${live.map(part=>`${part.name} ${money.format(part.value)}`).join(", ")||"no data"}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <PieChart>
          <Pie data={live.length?live:[{name:"None",value:1,color:"var(--rule)"}]} dataKey="value" innerRadius="68%" outerRadius="96%" stroke="none" paddingAngle={live.length>1?2:0} isAnimationActive={false}>
            {(live.length?live:[{name:"None",value:1,color:"var(--rule)"}]).map(part=><Cell key={part.name} fill={part.color}/>)}
          </Pie>
          {live.length>0&&<Tooltip formatter={(value,name)=>[`${money.format(Number(value))} · ${(100*Number(value)/total).toFixed(1)}%`,String(name)]}
            contentStyle={{background:"var(--surface-strong)",border:"1px solid var(--rule)",borderRadius:6,color:"var(--text)",fontSize:12}} itemStyle={{color:"var(--text)"}}/>}
        </PieChart>
      </ResponsiveContainer>
      <div className="donut-center"><strong>{center}</strong><span>{sub}</span></div>
    </div>
    <ul className="donut-legend">{parts.map(part=><li key={part.name}><i style={{background:part.color}}/><span>{part.name}</span>
      <b>{money.format(part.value)}</b><small>{total>0?`${(100*part.value/total).toFixed(1)}%`:"—"}</small></li>)}</ul>
  </div>;
}

export function Ring({value,max,label}:{value:number;max:number;label:string}) {
  const radius=40;
  const circumference=2*Math.PI*radius;
  const share=Math.min(1,value/max);
  return <svg className="gauge" viewBox="0 0 100 100" role="img" aria-label={`${value} of ${max} ${label}`}>
    <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--rule)" strokeWidth="8"/>
    <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--gold)" strokeWidth="8" strokeLinecap="round"
      strokeDasharray={`${share*circumference} ${circumference}`} transform="rotate(-90 50 50)"/>
    <text x="50" y="50" textAnchor="middle" dominantBaseline="central" className="gauge-value">{value}</text>
    <text x="50" y="68" textAnchor="middle" className="gauge-sub">of {max}</text>
  </svg>;
}
