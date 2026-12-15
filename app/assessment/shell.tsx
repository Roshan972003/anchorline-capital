import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness, ChartNoAxesCombined, ClipboardCheck, House, Radar } from "lucide-react";
import { AnchorMark } from "@/app/anchor-mark";
import { Workspace } from "@/app/workspace-tools";

const links=[
  {id:"investment",label:"Investment Head",icon:ChartNoAxesCombined},
  {id:"owner",label:"Owner",icon:BriefcaseBusiness},
  {id:"family",label:"Family Representative",icon:House},
  {id:"intelligence",label:"Signal intelligence",icon:Radar},
  {id:"intelligence",label:"Signal intelligence",icon:Radar},
  {id:"scorecard",label:"Pilot scorecard",icon:ClipboardCheck},
] as const;

export function AssessmentShell({view,market,children}:{view:typeof links[number]["id"];market?:React.ReactNode;children:React.ReactNode}) {
  return <Workspace className={`assessment-shell persona-${view}`} brand={<AnchorMark/>}
    commands={links.map(({id,label})=>({label,href:`/assessment/${id}`}))}
    navigation={<nav aria-label="Assessment views">
      {links.map(({id,label,icon:Icon})=><Link key={id} href={`/assessment/${id}`} title={label} aria-current={view===id?"page":undefined}>
        <Icon size={17}/><span>{label}</span>
      </Link>)}
    </nav>}
    footer={<a href="https://github.com/Roshan972003/anchorline-capital" title="Public GitHub repository" className="rail-external">
      <ArrowUpRight size={16}/><span>GitHub repository</span>
    </a>}
    topbar={<><span>Pilot assessment</span>{market}<span className="workspace-access">Read-only</span></>}>{children}
  </Workspace>;
}
