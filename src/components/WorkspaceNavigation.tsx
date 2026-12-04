"use client";
import { createContext, useContext, useLayoutEffect, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Menu } from "lucide-react";
import { usePaginationLanguage } from "../lib/LanguageContext";
const Navigation = createContext<null | (() => void)>(null);
const HeaderContext=createContext<{changed?:(present:boolean)=>void;actions?:ReactNode;openSwitcher?:(trigger:HTMLButtonElement)=>void;activeSwitcher?:HTMLButtonElement|null}>({});
export function WorkspaceNavigationProvider({
  open,
  children,
  onHeaderPresenceChange, actions, openSwitcher, activeSwitcher,
}: {
  open: () => void;
  children: ReactNode;
  onHeaderPresenceChange?:(present:boolean)=>void;actions?:ReactNode;
  openSwitcher?:(trigger:HTMLButtonElement)=>void;activeSwitcher?:HTMLButtonElement|null;
}) {
  return <Navigation.Provider value={open}><HeaderContext.Provider value={{changed:onHeaderPresenceChange,actions,openSwitcher,activeSwitcher}}>{children}</HeaderContext.Provider></Navigation.Provider>;
}
/** Inserted in existing title strips, never a second editor header. */
export function SidebarToggle() {
  const open = useContext(Navigation),
    { t } = usePaginationLanguage();
  const {changed}=useContext(HeaderContext);
  useLayoutEffect(()=>{changed?.(true);return()=>changed?.(false);},[changed]);
  return open ? (
    <button
      type="button"
      onClick={open}
      aria-label={t("ui.navigation")}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-[var(--color-text)] hover:bg-zinc-500/10"
    >
      <Menu size={20} strokeWidth={1.75} />
    </button>
  ) : null;
}

/** One title strip per page; the shell yields its generic header while this is mounted. */
export function PageHeader({title,onBack,backHref,backLabel,actions,backDisabled=false,globalActions=true,autoFocusBack=false,divider=true}:{title:ReactNode;onBack?:()=>void;backHref?:string;backLabel?:string;actions?:ReactNode;backDisabled?:boolean;globalActions?:boolean;autoFocusBack?:boolean;divider?:boolean}){
 const context=useContext(HeaderContext),{t}=usePaginationLanguage();
 const control="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-zinc-500/10";
 const back=backLabel??t('ui.back');
 return <header data-page-header className={"flex min-w-0 shrink-0 items-center gap-1 py-1 text-[var(--color-text)] "+(divider?"border-b border-[var(--color-border)]":"")}><SidebarToggle/>{backHref?<Link href={backHref} aria-label={back} className={control}><ArrowLeft size={20}/></Link>:onBack?<button type="button" onClick={onBack} autoFocus={autoFocusBack} disabled={backDisabled} aria-label={back} className={control}><ArrowLeft size={20}/></button>:null}<h1 className="min-w-0 flex-1 truncate text-base font-semibold" title={typeof title==='string'?title:undefined}>
   {globalActions&&context.openSwitcher&&typeof title==="string"
     ? <TitleSwitchButton className="max-w-full align-middle" label={title+" · "+t("ui.overview")}
         expanded={context.activeSwitcher?.hasAttribute("data-title-switch")??false}
         onToggle={event=>context.openSwitcher?.(event.currentTarget)}>
         <span className="min-w-0 truncate">{title}</span>
       </TitleSwitchButton>
     : title}
 </h1><div className="flex shrink-0 items-center gap-1">{actions}{globalActions&&context.actions}</div></header>;
}

export function TitleSwitchButton({ children, label, expanded, onToggle, className = "" }: {
  children: ReactNode; label: string; expanded: boolean; onToggle: (event: MouseEvent<HTMLButtonElement>) => void; className?: string;
}) {
  return (
    <button type="button" data-title-switch className={"inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-1 hover:bg-zinc-500/10 focus-visible:outline-2 " + className}
      aria-label={label} aria-expanded={expanded} onClick={onToggle}>
      {children}
      <span aria-hidden="true" className="shrink-0">▾</span>
    </button>
  );
}
