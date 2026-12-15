"use client";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axisDate=new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
export function EquityChart({series}:{series:{at:string;value:number}[]}) {
  return <div className="chart" role="img" aria-label={`Portfolio value series with ${series.length} observations, from ${money.format(series[0].value)} to ${money.format(series.at(-1)!.value)}`}>
    <ResponsiveContainer width="100%" height={270} minWidth={0}>
      <AreaChart data={series} margin={{top:14,right:12,bottom:8,left:4}}>
        <defs><linearGradient id="equity" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#69cdb0" stopOpacity={0.24}/><stop offset="100%" stopColor="#69cdb0" stopOpacity={0.01}/></linearGradient></defs>
        <CartesianGrid vertical={false} stroke="#263649" strokeDasharray="2 4"/>
        <XAxis dataKey="at" axisLine={false} tickLine={false} minTickGap={36} tickFormatter={date=>axisDate.format(new Date(String(date)))} tick={{fill:"#9eb0c0",fontSize:11}} tickMargin={13}/>
        <YAxis width={76} axisLine={false} tickLine={false} domain={["dataMin - 1","dataMax + 1"]} tickFormatter={value=>money.format(Number(value))} tick={{fill:"#9eb0c0",fontSize:11}}/>
        <Tooltip labelFormatter={value=>axisDate.format(new Date(String(value)))+" IST"} formatter={value=>[money.format(Number(value)),"Equity"]}
          contentStyle={{background:"#172536",border:"1px solid #34485d",borderRadius:5,color:"#fff"}} itemStyle={{color:"#97e0c8"}}/>
        <Area dataKey="value" type="linear" isAnimationActive={false} fill="url(#equity)" strokeWidth={2} stroke="#8adac1" dot={series.length===1}/>
      </AreaChart>
    </ResponsiveContainer>
  </div>;
}
