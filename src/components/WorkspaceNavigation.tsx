"use client";
import { createContext, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {observeWindowControls} from "./windowControls";
import Link from "next/link";
import { OutlinedField } from "./OutlinedField";
import { ArrowLeft, Menu, Pencil } from "lucide-react";
import { usePaginationLanguage } from "../lib/LanguageContext";
const Navigation = createContext<null | (() => void)>(null);
const HeaderContext=createContext<{changed?:(present:boolean)=>void;actions?:ReactNode;openSwitcher?:(trigger:HTMLButtonElement)=>void;titleSwitcherOpen?:boolean}>({});
export function WorkspaceNavigationProvider({
  open,
  children,
  onHeaderPresenceChange, actions, openSwitcher, titleSwitcherOpen,
}: {
  open: () => void;
  children: ReactNode;
  onHeaderPresenceChange?:(present:boolean)=>void;actions?:ReactNode;
  openSwitcher?:(trigger:HTMLButtonElement)=>void;titleSwitcherOpen?:boolean;
}) {
  useLayoutEffect(observeWindowControls, []);
  return <Navigation.Provider value={open}><HeaderContext.Provider value={{changed:onHeaderPresenceChange,actions,openSwitcher,titleSwitcherOpen}}>{children}</HeaderContext.Provider></Navigation.Provider>;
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
      data-window-leading
      onClick={open}
      aria-label={t("ui.navigation")}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-[var(--color-text)] hover:bg-zinc-500/10"
    >
      <Menu size={20} strokeWidth={1.75} />
    </button>
  ) : null;
}

/** One title strip per page; the shell yields its generic header while this is mounted. */
export function workspaceTitle(feature: string, item?: string) {
  return ["Nexus", feature, item].filter(Boolean).join(" ｜ ");
}

export function PageHeader({title: rawTitle,feature,onBack,backHref,backLabel,actions,backDisabled=false,globalActions=true,autoFocusBack=false,divider=true}:{title:ReactNode;feature?:string;onBack?:()=>void;backHref?:string;backLabel?:string;actions?:ReactNode;backDisabled?:boolean;globalActions?:boolean;autoFocusBack?:boolean;divider?:boolean}){
 const context=useContext(HeaderContext),{t}=usePaginationLanguage();
 const title = typeof rawTitle === "string"
   ? workspaceTitle(feature ?? rawTitle, feature ? rawTitle : undefined)
   : rawTitle;
 const control="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-zinc-500/10";
 const back=backLabel??t('ui.back');
 return <header data-page-header className={"flex min-w-0 shrink-0 items-center gap-1 h-14 text-[var(--color-text)] "+(divider?"border-b border-[var(--color-border)]":"")}><SidebarToggle/>{backHref?<Link href={backHref} aria-label={back} className={control}><ArrowLeft size={20}/></Link>:onBack?<button type="button" onClick={onBack} autoFocus={autoFocusBack} disabled={backDisabled} aria-label={back} className={control}><ArrowLeft size={20}/></button>:null}<h1 className="min-w-0 flex-1 truncate text-base font-semibold" title={typeof title==='string'?title:undefined} aria-label={typeof title==='string'?title:undefined}>
   {globalActions && typeof title === "string" ? <WorkspaceTitleSwitch title={title}/> : title}
 </h1><div className="flex shrink-0 items-center gap-1">{actions}{globalActions&&context.actions}</div></header>;
}

export function WorkspaceTitleSwitch({ title, className = "" }: { title: string; className?: string }) {
  const { openSwitcher, titleSwitcherOpen } = useContext(HeaderContext);
  const { t } = usePaginationLanguage();
  return openSwitcher
    ? <TitleSwitchButton className={"max-w-full align-middle " + className} label={title + " · " + t("ui.overview")}
        expanded={titleSwitcherOpen ?? false} onToggle={event => openSwitcher(event.currentTarget)}>
        <span className="min-w-0 truncate">{title}</span>
      </TitleSwitchButton>
    : <span className={"truncate " + className}>{title}</span>;
}

export function EditableWorkspaceTitle({ feature, title, placeholder, renameLabel, onChange, className = "" }: {
  feature: string; title: string; placeholder: string; renameLabel: string; onChange: (title: string) => void; className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const rename = useRef<HTMLButtonElement>(null);
  return <span className={"flex min-w-0 items-center gap-1 " + className}>
    {editing ? <OutlinedField label={placeholder} className="w-full">
      <input autoFocus value={title} onChange={event => onChange(event.target.value)} onBlur={() => setEditing(false)}
        onKeyDown={event => {
          if (!event.nativeEvent.isComposing && (event.key === "Enter" || event.key === "Escape")) {
            event.preventDefault();
            event.stopPropagation();
            setEditing(false);
            requestAnimationFrame(() => rename.current?.focus());
          }
        }}/>
    </OutlinedField> : <>
      <WorkspaceTitleSwitch title={workspaceTitle(feature,title || placeholder)}/>
      <button ref={rename} type="button" aria-label={renameLabel} title={renameLabel} onClick={() => setEditing(true)}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-zinc-500/10">
        <Pencil size={16} aria-hidden="true"/>
      </button>
    </>}
  </span>;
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
