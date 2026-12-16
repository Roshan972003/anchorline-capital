import Link from "next/link";
import { Activity, ArrowUpRight, ClipboardCheck, House, LayoutDashboard, Landmark, ListChecks, Lock, Mail, Newspaper, ShieldCheck } from "lucide-react";
import { AnchorMark } from "@/app/anchor-mark";
import { Workspace } from "@/app/workspace-tools";

type ViewId="investment"|"owner"|"family"|"intelligence"|"scorecard";
const groups:{title:string;items:{label:string;href:string;icon:typeof Activity;view?:ViewId}[]}[]=[
  {title:"Overview",items:[
    {label:"Portfolio overview",href:"/assessment/investment",icon:LayoutDashboard,view:"investment"},
    {label:"Executive overview",href:"/assessment/owner",icon:Landmark,view:"owner"},
    {label:"Private wealth portal",href:"/assessment/family",icon:House,view:"family"},
  ]},
  {title:"Intelligence",items:[
    {label:"Market intelligence",href:"/assessment/intelligence#discovery",icon:Newspaper,view:"intelligence"},
    {label:"Trade intelligence",href:"/assessment/investment#ledger",icon:ListChecks},
    {label:"Risk management",href:"/assessment/investment#risk",icon:ShieldCheck},
    {label:"Autonomous operations",href:"/assessment/intelligence#operations",icon:Activity},
    {label:"Learning and email",href:"/assessment/intelligence#learning",icon:Mail},
  ]},
  {title:"Assessment",items:[{label:"Pilot assessment",href:"/assessment/scorecard",icon:ClipboardCheck,view:"scorecard"}]},
];
const people=[{id:"investment",label:"Karthik",href:"/assessment/investment"},{id:"owner",label:"Mr Anand",href:"/assessment/owner"},{id:"family",label:"Family",href:"/assessment/family"}] as const;

export function AssessmentShell({view,market,fresh,children}:{view:ViewId;market?:React.ReactNode;fresh?:string;children:React.ReactNode}) {
  const all=groups.flatMap(group=>group.items);
  return <Workspace className={`assessment-shell ac persona-${view}`} brand={<AnchorMark/>}
    commands={all.map(({label,href})=>({label,href}))}
    navigation={<>{groups.map(group=><nav key={group.title} aria-label={group.title}>
      <span className="rail-group">{group.title}</span>
      {group.items.map(({label,href,icon:Icon,view:target})=><Link key={href} href={href} title={label} aria-current={target===view?"page":undefined}>
        <Icon size={16}/><span>{label}</span>
      </Link>)}
    </nav>)}</>}
    footer={<>
      <a href="https://github.com/Roshan972003/anchorline-capital" title="Public GitHub repository" className="rail-external">
        <ArrowUpRight size={16}/><span>GitHub repository</span>
      </a>
      <Link href="/admin" title="Admin login" className="rail-external rail-admin"><Lock size={15}/><span>Admin login</span></Link>
    </>}
    topbar={<><span className="pill paper"><i/>Paper trading · simulated funds</span>{market}{fresh&&<span className="fresh">{fresh}</span>}
      <nav className="people" aria-label="Stakeholder view">{people.map(person=><Link key={person.id} href={person.href} aria-current={person.id===view?"page":undefined}>{person.label}</Link>)}</nav></>}>
    {children}
  </Workspace>;
}
