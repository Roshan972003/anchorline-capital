"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Menu, Moon, Search, Sun } from "lucide-react";

const themeEvent="anchorline-theme";
const subscribe=(callback:()=>void)=>{
  window.addEventListener(themeEvent,callback);
  window.addEventListener("storage",callback);
  return ()=>{
    window.removeEventListener(themeEvent,callback);
    window.removeEventListener("storage",callback);
  };
};
const themeSnapshot=()=>document.documentElement.dataset.theme==="light";
export function ThemeToggle() {
  const light=useSyncExternalStore(subscribe,themeSnapshot,()=>false);
  return <button type="button" className="icon-button" aria-label="Light theme" aria-pressed={light} title={light?"Switch to dark theme":"Switch to light theme"}
    onClick={()=>{
      const choice=light?"dark":"light";
      document.documentElement.dataset.theme=choice;
      try {localStorage.setItem("anchorline-theme",choice);} catch {}
      window.dispatchEvent(new Event(themeEvent));
    }}>{light?<Moon size={17}/>:<Sun size={17}/>}</button>;
}

type Destination = {label:string;href:string};
function CommandPalette({items}:{items:Destination[]}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState("");
  const open=()=>{
    setQuery("");
    if (!dialog.current?.open) dialog.current?.showModal();
  };
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==="k") {
        event.preventDefault();
        if (!dialog.current?.open) {
          setQuery("");
          dialog.current?.showModal();
        }
      }
    };
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
  },[]);
  const results=items.filter(item=>item.label.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <button type="button" className="icon-button" title="Find a view (Ctrl or Command + K)" aria-label="Find a view" onClick={open}><Search size={17}/></button>
    <dialog ref={dialog} className="command-palette" aria-labelledby="command-title" onKeyDown={event=>{
      if (event.key==="Escape") {
        event.preventDefault();
        dialog.current?.close();
      }
    }}>
      <div className="command-heading"><h2 id="command-title">Find a view</h2><button type="button" className="outline" onClick={()=>dialog.current?.close()}>Close</button></div>
      <label>Search navigation<input type="search" autoFocus value={query} onChange={event=>setQuery(event.target.value)}/></label>
      {results.length?<nav aria-label="Matching views">{results.map(item=><Link href={item.href} key={item.href}
        onClick={()=>dialog.current?.close()}>{item.label}<ChevronRight size={15}/></Link>)}</nav>:<p className="empty">No matching views.</p>}
    </dialog>
  </>;
}

export function Workspace({brand,navigation,footer,topbar,children,commands,className=""}:{
  commands?:Destination[];brand:ReactNode;navigation:ReactNode;footer?:ReactNode;topbar:ReactNode;children:ReactNode;className?:string;
}) {
  const [collapsed,setCollapsed]=useState(false);
  const [mobile,setMobile]=useState(false);
  return <div className={`workspace ${className} ${collapsed?"rail-small":""} ${mobile?"rail-open":""}`}>
    <a href="#main-content" className="skip-link">Skip to content</a>
    <aside className="workspace-rail" id="workspace-navigation">
      <div className="rail-heading">{brand}</div>
      <div className="rail-links" onClick={event=>{
        if (event.target instanceof Element && event.target.closest("a")) setMobile(false);
      }}>{navigation}</div>
      <div className="rail-foot">{footer}</div>
      <button type="button" className="rail-toggle" title={collapsed?"Expand sidebar":"Collapse sidebar"}
        aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>
        {collapsed?<ChevronRight size={16}/>:<ChevronLeft size={16}/>}<span>Collapse sidebar</span>
      </button>
    </aside>
    <div className="workspace-body">
      <div className="workspace-topbar">
        <button type="button" className="icon-button mobile-menu" aria-label="Workspace navigation" aria-expanded={mobile}
          aria-controls="workspace-navigation" onClick={()=>setMobile(!mobile)}><Menu size={19}/></button>
        <div className="topbar-context">{topbar}</div>{commands?.length?<CommandPalette items={commands}/>:null}<ThemeToggle/>
      </div>
      <main id="main-content" className="dashboard-content">{children}</main>
    </div>
  </div>;
}
