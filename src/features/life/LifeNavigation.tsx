import { TitleSwitchButton } from "../../components/WorkspaceNavigation";
import { CalendarDays, CalendarHeart, HeartPulse, LayoutDashboard, ListTree, PanelLeftClose, PanelLeftOpen, Trophy } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { LifeModule } from "./dashboard/model";

const entries = ["calendar", "planning", "milestones", "achievements", "health", "records"] as const;
const icons = { overview: LayoutDashboard, calendar: CalendarDays, planning: ListTree, milestones: CalendarHeart, achievements: Trophy, health: HeartPulse, records: ListTree };
export default function LifeNavigation({ enabled, active, title, navigationLabel = title, mobileLabel = '生活主要導覽', label, open }: {
  enabled: LifeModule[]; active: LifeModule | "overview" | "records" | "planning" | "achievements"; title: string; navigationLabel?: string; mobileLabel?: string;
  label: (tab: LifeModule | "overview" | "records" | "planning" | "achievements") => string; open: (tab: LifeModule | "overview" | "records" | "planning" | "achievements") => void;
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
  const toggle=<div className="min-w-0"><TitleSwitchButton className="life-nav-toggle max-w-full"
    label={`${title} ${label(active)}，切換生活分頁`} expanded={expanded} onToggle={()=>setExpanded(value=>!value)}>
    <span className="min-w-0 truncate">{label(active)}</span>
  </TitleSwitchButton></div>;
  const visibleEntries=entries.filter(item => item === "records" || item === "achievements" || (item !== "planning" && item !== "achievements" && enabled.includes(item)) || (item === "calendar" || item === "planning") && enabled.some(id => ["schedule", "tasks", "habits", "milestones"].includes(id)));
  const choices=<div role="tablist" aria-label={navigationLabel} className="life-nav-items" onKeyDown={event => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
      const index = tabs.indexOf(event.target as HTMLButtonElement);
      if (index < 0) return;
      event.preventDefault();
      const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : tabs[(index + (event.key === "ArrowUp" ? -1 : 1) + tabs.length) % tabs.length];
      next?.focus(); next?.click();
    }}>
      {visibleEntries.map(item => {
        const Icon = icons[item], name = label(item);
        return <div key={item}>{item===visibleEntries.find(entry=>entry==="milestones"||entry==="achievements"||entry==="health"||entry==="records")&&<div role="separator" className="my-2 border-t border-[var(--color-border)]"/>}<button type="button" role="tab" title={name} aria-label={name} aria-controls="life-content" aria-selected={primaryActive === item}
          className={"flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-zinc-500/10 " + (primaryActive === item ? "bg-zinc-500/15 font-semibold" : "")}
          onClick={() => { open(item); setExpanded(false); }}><Icon size={18} className="shrink-0" aria-hidden="true"/><span className="life-nav-label">{name}</span></button></div>;
      })}
    </div>
  ;
  const mobileChoices=<nav className="life-mobile-nav" aria-label={mobileLabel}>
    {visibleEntries.map(item=><button key={item} type="button" aria-current={primaryActive===item?"page":undefined}
      aria-label={label(item)}
      onClick={()=>open(item)}><span className="flex flex-col items-center gap-1" aria-hidden="true">{(() => {const Icon=icons[item];return <Icon size={18}/>;})()}<span className="text-xs">{label(item)==="生活紀錄"?"紀錄":label(item)==="健康紀錄"?"健康":label(item)}</span></span></button>)}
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
