"use client";
import { useId, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axisDate=new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
const tickMoney=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:1,notation:"compact"});
const spans=[{label:"4 hours",hours:4},{label:"24 hours",hours:24},{label:"Pilot",hours:Infinity}];

export function EquityChart({series,variant="market"}:{series:{at:string;value:number}[];variant?:"market"|"wealth"}) {
  const [range,setRange]=useState("Pilot");
  const id=useId().replace(/[^a-z0-9]/gi,"");
  const latest=series.at(-1);
  if (!latest) return <div className="chart-empty">Awaiting the first broker observation.</div>;
  const end=Date.parse(latest.at);
  const available=spans.filter(span=>span.hours===Infinity || Date.parse(series[0].at)<end-span.hours*3_600_000);
  const chosen=available.find(span=>span.label===range)??spans[2];
  const points=series.filter(item=>Date.parse(item.at)>=end-chosen.hours*3_600_000);
  const flat=points.every(point=>point.value===points[0].value);
  const low=Math.min(...points.map(point=>point.value));
  const high=Math.max(...points.map(point=>point.value));
  const useExactTicks=high-low<Math.max(200,Math.abs(high)*.004);
  const padding=Math.max((high-low)*.15,Math.abs(high)*.001,1);
  return <div className={`chart chart-${variant}`}>
    <div className="chart-toolbar">
      <span>{points.length} {points.length===1?"observation":"observations"} <span className="chart-unit">· USD / IST</span></span>
      <div className="range-control" role="group" aria-label="Equity chart time range">{available.map(span=>
        <button key={span.label} type="button" aria-pressed={chosen.label===span.label} onClick={()=>setRange(span.label)}>{span.label}</button>
      )}</div>
    </div>
    <div className="chart-canvas" aria-label={`Portfolio values from ${money.format(points[0].value)} to ${money.format(latest.value)}`}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={points} margin={{top:18,right:20,bottom:12,left:0}} accessibilityLayer>
          <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--chart-ink)" stopOpacity={0.22}/><stop offset="100%" stopColor="var(--chart-ink)" stopOpacity={0.015}/></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="var(--rule)" strokeDasharray="3 5"/>
          <XAxis dataKey="at" axisLine={false} tickLine={false} minTickGap={32} tickFormatter={value=>axisDate.format(new Date(String(value)))} tick={{fill:"var(--muted)",fontSize:10}} tickMargin={13}/>
          <YAxis width={58} axisLine={false} tickLine={false} domain={[low-padding,high+padding]} tickFormatter={value=>useExactTicks?Number(value).toLocaleString("en-US",{maximumFractionDigits:0}):tickMoney.format(Number(value))} tick={{fill:"var(--muted)",fontSize:10}}
            ticks={flat?[low-padding,low,high+padding]:undefined}/>
          <Tooltip labelFormatter={value=>axisDate.format(new Date(String(value)))+" IST"} formatter={value=>[money.format(Number(value)),"Equity"]}
            contentStyle={{background:"var(--surface-strong)",border:"1px solid var(--rule)",borderRadius:4,color:"var(--text)"}} itemStyle={{color:"var(--chart-ink)"}}/>
          <ReferenceDot x={latest.at} y={latest.value} ifOverflow="visible" shape={({cx,cy}:{cx?:number;cy?:number})=>
            <g><circle className="live-pulse" cx={cx} cy={cy} r={4}/><circle cx={cx} cy={cy} r={4} fill="var(--chart-ink)" stroke="var(--surface)" strokeWidth={2}/></g>}/>
          <Area dataKey="value" type="linear" isAnimationActive={false} fill={`url(#${id})`} strokeWidth={2} stroke="var(--chart-ink)" dot={points.length===1}/>
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </div>;
}
