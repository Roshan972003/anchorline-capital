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
          <Pie data={live.length?live:[{name:"None",value:1,color:"var(--rule)"}]} dataKey="value" innerRadius="76%" outerRadius="98%" stroke="none" paddingAngle={live.length>1?2:0} isAnimationActive={false}>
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
  // One tick per trade toward the goal: the target is readable at a glance, even at zero.
  const count=Math.max(1,Math.round(max));
  const done=Math.min(count,Math.max(0,Math.floor(value)));
  const gap=2.6, span=360/count;
  const arc=(index:number)=>{
    const start=(-90+index*span+gap/2)*Math.PI/180, end=(-90+(index+1)*span-gap/2)*Math.PI/180, r=40;
    return `M ${50+r*Math.cos(start)} ${50+r*Math.sin(start)} A ${r} ${r} 0 0 1 ${50+r*Math.cos(end)} ${50+r*Math.sin(end)}`;
  };
  return <svg className="gauge" viewBox="0 0 100 100" role="img" aria-label={`${value} of ${max} ${label}`}>
    {Array.from({length:count},(_,index)=><path key={index} d={arc(index)} fill="none" strokeWidth="7" strokeLinecap="butt"
      stroke={index<done?"var(--gold)":"color-mix(in srgb,var(--text) 16%,transparent)"}/>)}
    <text x="50" y="45" textAnchor="middle" dominantBaseline="central" className="gauge-value">{value}</text>
    <text x="50" y="66" textAnchor="middle" className="gauge-sub">of {max}</text>
  </svg>;
}
