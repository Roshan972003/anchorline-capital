"use client";
import { useEffect, useState } from "react";

export function HoldingCountdown({deadline}:{deadline:string|null}) {
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{
    if (!deadline) return;
    const update=()=>setNow(Date.now());
    const frame=requestAnimationFrame(update);
    const timer=setInterval(update,30_000);
    return ()=>{
      cancelAnimationFrame(frame);
      clearInterval(timer);
    };
  },[deadline]);
  if (!deadline || now===null) return null;
  const remaining=Math.ceil((Date.parse(deadline)-now)/60_000);
  const label=remaining<=0?"Due or overdue":remaining>=60?`${Math.floor(remaining/60)}h ${remaining%60}m remaining`:`${remaining}m remaining`;
  return <small className={remaining<=0?"bad":"muted"}>{label}</small>;
}
