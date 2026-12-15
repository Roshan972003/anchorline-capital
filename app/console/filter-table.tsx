"use client";

import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

export type TableRecord = {
  id:string;
  search:string;
  group:string;
  sort:(string|number|null)[];
  cells:ReactNode[];
};

export function FilterTable({heads,records,label,filterLabel,empty}:{
  heads:string[];records:TableRecord[];label:string;filterLabel:string;empty:string;
}) {
  const [query,setQuery]=useState("");
  const [group,setGroup]=useState("");
  const [sort,setSort]=useState<{column:number;direction:1|-1}|null>(null);
  const groups=[...new Set(records.map(record=>record.group))].sort();
  const matches=records.filter(record=>(!group||record.group===group) && record.search.toLowerCase().includes(query.trim().toLowerCase()));
  const sorted=sort?[...matches].sort((a,b)=>{
    const left=a.sort[sort.column];
    const right=b.sort[sort.column];
    if (left==null || right==null) return left==null?right==null?0:1:-1;
    return sort.direction*(typeof left==="number"&&typeof right==="number"?left-right:String(left).localeCompare(String(right)));
  }):matches;
  return <>
    <div className="table-controls"><label>Search {label}<input type="search" value={query} onChange={event=>setQuery(event.target.value)}/></label>
      {groups.length>0&&<label>{filterLabel}<select value={group} onChange={event=>setGroup(event.target.value)}>
        <option value="">All</option>{groups.map(option=><option key={option} value={option}>{option}</option>)}
      </select></label>}<span aria-live="polite" className="subtle">{sorted.length} of {records.length} records</span>
    </div>
    {sorted.length?<div className="table-scroll"><table aria-label={label}><thead><tr>{heads.map((head,column)=>{
      const direction=sort?.column===column?sort.direction:null;
      return <th key={head} scope="col" aria-sort={direction===null?"none":direction===1?"ascending":"descending"}>
        <button type="button" className="ledger-sort" onClick={()=>setSort({column,direction:direction===1?-1:1})}>
          {head} {direction===1?<ArrowUp size={11}/>:direction===-1?<ArrowDown size={11}/>:<ChevronsUpDown size={11}/>}
        </button>
      </th>;
    })}</tr></thead><tbody>{sorted.map(record=><tr key={record.id}>{record.cells.map((cell,column)=>
      <td key={column}>{cell}</td>)}</tr>)}</tbody></table></div>:<p className="empty">{records.length?"No records match the selected filters.":empty}</p>}
  </>;
}
