import {useEffect,useRef,useState,type ReactNode} from "react";
import {MoreHorizontal,Pencil,SkipForward,Pause,Play,Trash2,CalendarClock} from "lucide-react";
import {FinancePanel} from "./FinancePanels";

export type RecurringAction={kind:"edit"|"period"|"skip"|"pause"|"resume"|"delete";label:string;run:()=>void};
const icons={edit:Pencil,period:CalendarClock,skip:SkipForward,pause:Pause,resume:Play,delete:Trash2};
export function RecurringDetailLayout({title,busy,onDismiss,actions=[],back,children}:{title:string;busy:boolean;onDismiss:()=>void;actions?:RecurringAction[];back?:()=>void;children:ReactNode}){
  const [menu,setMenu]=useState(false);
  const menuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!menu)return;const outside=(e:PointerEvent)=>{if(!menuRef.current?.contains(e.target as Node))setMenu(false);};const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenu(false);};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};},[menu]);
  useEffect(()=>setMenu(false),[title]);
  return <FinancePanel aria-label={title} busy={busy} dismissOnBackdrop onDismiss={onDismiss}>
    <header className="flex shrink-0 items-center justify-between gap-2 p-4"><h2 className="min-w-0 break-words text-xl font-semibold">{title}</h2>
      {back?<button type="button" className="rounded-full px-3 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10" disabled={busy} onClick={back}>返回</button>:actions.length>0&&<div className="relative" ref={menuRef}>
        <button type="button" aria-label="更多操作" aria-haspopup="menu" aria-expanded={menu} disabled={busy} className="grid size-10 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10" onClick={()=>setMenu(!menu)}><MoreHorizontal size={20}/></button>
        {menu&&<div className="absolute right-0 top-full z-30 mt-1 grid min-w-40 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-2 shadow-lg" role="menu">{actions.map(a=>{const Icon=icons[a.kind];return <button type="button" key={a.kind} role="menuitem" disabled={busy} className={"flex min-h-11 items-center gap-3 px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10 "+(a.kind==="delete"?"mt-1 border-t border-[var(--color-border)] text-red-600":"rounded-lg")} onClick={()=>{setMenu(false);a.run();}}><Icon size={16}/>{a.label}</button>;})}</div>}
      </div>}
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">{children}</div>
  </FinancePanel>;
}
export function RecurringDetailSummary({subtitle,metrics,dateLabel,date,overdue=false,action,busy}:{subtitle:string;metrics:{label:string;value:ReactNode;color?:string}[];dateLabel:string;date:ReactNode;overdue?:boolean;action?:{label:string;run:()=>void};busy:boolean}){
  return <><p className="text-sm opacity-70">{subtitle}</p><div className={"grid gap-2 "+(metrics.length===3?"grid-cols-3":metrics.length===2?"grid-cols-2":"grid-cols-1")}>{metrics.map(m=><div key={m.label} className="min-w-0"><p className="text-xs opacity-70">{m.label}</p><strong className={"block break-words text-xl tabular-nums "+(m.color??"")}>{m.value}</strong></div>)}</div>
    <div className="flex justify-between gap-2"><span className="text-sm opacity-70">{dateLabel}</span><strong className={overdue?"text-red-700 dark:text-red-300":""}>{date}</strong></div>
    {action&&<button type="button" className="w-full rounded-full bg-neutral-900 px-4 py-3 font-medium text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-black" disabled={busy} onClick={action.run}>{action.label}</button>}</>;
}
export function RecurringDetailTabs({primary,history,onChange}:{primary:string;history:boolean;onChange:(history:boolean)=>void}){
  return <nav aria-label="週期方案詳情" className="flex gap-2 border-t border-[var(--color-border)] pt-3">{[primary,"歷史紀錄"].map((label,i)=><button key={label} type="button" aria-pressed={history===(i===1)} className={"rounded-full px-4 py-2 text-sm "+(history===(i===1)?"bg-black/10 font-semibold dark:bg-white/15":"opacity-60")} onClick={()=>onChange(i===1)}>{label}</button>)}</nav>;
}
export const recurringHistoryClass="space-y-1 border-b border-[var(--color-border)] py-2";
