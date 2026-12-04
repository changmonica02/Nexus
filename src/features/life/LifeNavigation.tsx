import { TitleSwitchButton } from "../../components/WorkspaceNavigation";
import { CalendarDays, HeartPulse, LayoutDashboard, ListTree, PanelLeftClose, PanelLeftOpen, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { LifeModule } from "./dashboard/model";

const entries = ["overview", "calendar", "finance", "records"] as const;
const icons = { overview: LayoutDashboard, calendar: CalendarDays, finance: Wallet, records: ListTree };
export default function LifeNavigation({ enabled, active, title, navigationLabel = title, label, open }: {
  enabled: LifeModule[]; active: LifeModule | "overview" | "records"; title: string; navigationLabel?: string;
  label: (tab: LifeModule | "overview" | "records") => string; open: (tab: LifeModule | "overview" | "records") => void;
}) {
  const primaryActive = entries.some(item => item === active) ? active : "records";
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { try { setCollapsed(localStorage.getItem("nexus-life-sidebar-collapsed") === "true"); } catch {} }, []);
  const [header,setHeader]=useState<HTMLElement|null>(null);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>setHeader(document.getElementById("life-header-navigation")));
    return ()=>cancelAnimationFrame(frame);
  },[]);
  useEffect(()=>{
    if(!expanded)return;
    const close=(event:KeyboardEvent)=>{if(event.key==="Escape")setExpanded(false);};
    const outside=(event:PointerEvent)=>{if(header&&!header.contains(event.target as Node))setExpanded(false);};
    document.addEventListener("keydown",close);
    document.addEventListener("pointerdown",outside);
    return ()=>{document.removeEventListener("keydown",close);document.removeEventListener("pointerdown",outside);};
  },[expanded,header]);
  const toggle=<h1 className="min-w-0" aria-label={`${title} ${label(active)}`}><TitleSwitchButton className="life-nav-toggle max-w-[min(58vw,24rem)] text-sm"
    label={`${title} ${label(active)}，切換生活分頁`} expanded={expanded} onToggle={()=>setExpanded(value=>!value)}>
    <span className="shrink-0 border-l border-[var(--color-border)] pl-2 sm:pl-3">{title}</span>
    <span className="min-w-0 truncate border-l border-[var(--color-border)] pl-2 sm:pl-3">{label(active)}</span>
  </TitleSwitchButton></h1>;
  const choices=<div role="tablist" aria-label={navigationLabel} className="life-nav-items" onKeyDown={event => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      const index = tabs.indexOf(event.target as HTMLButtonElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : tabs[(index + (event.key === "ArrowUp" ? -1 : 1) + tabs.length) % tabs.length];
      next?.focus(); next?.click();
    }}>
      {entries.filter(item => item === "overview" || item === "records" || enabled.includes(item) || item === "calendar" && enabled.some(id => ["schedule", "tasks", "habits", "milestones"].includes(id))).map(item => {
        const Icon = icons[item], name = item === "overview" ? "今日" : item === "calendar" ? "行事曆" : item === "finance" ? "財務" : "生活紀錄";
        return <button key={item} type="button" role="tab" title={name} aria-label={name} aria-controls="life-content" aria-selected={primaryActive === item}
          className={"flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-zinc-500/10 " + (primaryActive === item ? "bg-zinc-500/15 font-semibold" : "")}
          onClick={() => { open(item); setExpanded(false); }}><Icon size={18} className="shrink-0" aria-hidden="true"/><span className="life-nav-label">{name}</span></button>;
      })}
    </div>
  ;
  const mobileChoices=<nav className="life-mobile-nav" aria-label="生活主要導覽">
    {entries.map(item=><button key={item} type="button" aria-current={primaryActive===item?"page":undefined}
      aria-label={item==="overview"?"今日":item==="calendar"?"行事曆":item==="finance"?"財務":"生活紀錄"}
      onClick={()=>open(item)}><span aria-hidden="true">{item==="overview"?"今日":item==="calendar"?"行事曆":item==="finance"?"財務":"紀錄"}</span></button>)}
  </nav>;
  return <>
    {mobileChoices}
    {header ? createPortal(<div className="life-header-menu">{toggle}
      {expanded&&<div className="life-header-options">{choices}</div>}
    </div>,header) : null}
    <nav aria-label={navigationLabel} className={"life-navigation "+(collapsed?"is-collapsed ":"")+(!header?"life-navigation-inline":"")}>
      {!header&&toggle}
      <button type="button" className="life-sidebar-toggle min-h-11 w-full rounded-lg p-3" aria-label={collapsed ? "展開生活側邊欄" : "收合生活側邊欄"}
        aria-expanded={!collapsed} onClick={() => { const next = !collapsed; setCollapsed(next); try { localStorage.setItem("nexus-life-sidebar-collapsed", String(next)); } catch {} }}>
        {collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}
      </button>
      <div className={expanded?"life-inline-open":undefined}>{choices}</div>
    </nav>
  </>;
}
