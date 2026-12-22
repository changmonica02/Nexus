"use client";
import { createContext, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {observeWindowControls} from "./windowControls";
import Link from "next/link";
import { OutlinedField } from "./OutlinedField";
import { ArrowLeft, Menu, Pencil } from "lucide-react";
import { usePaginationLanguage } from "../lib/LanguageContext";
const Navigation = createContext<null | (() => void)>(null);
const HeaderContext=createContext<{goHome?:()=>void;goStudy?:()=>void;changed?:(present:boolean)=>void;actions?:ReactNode;openSwitcher?:(trigger:HTMLButtonElement)=>void;titleSwitcherOpen?:boolean}>({});
export function WorkspaceNavigationProvider({
  open,
  children,
  onHeaderPresenceChange, actions, openSwitcher, titleSwitcherOpen, goHome, goStudy,
}: {
  open: () => void;
  goHome?: () => void;
  goStudy?: () => void;
  children: ReactNode;
  onHeaderPresenceChange?:(present:boolean)=>void;actions?:ReactNode;
  openSwitcher?:(trigger:HTMLButtonElement)=>void;titleSwitcherOpen?:boolean;
}) {
  useLayoutEffect(observeWindowControls, []);
  return <Navigation.Provider value={open}><HeaderContext.Provider value={{goHome,goStudy,changed:onHeaderPresenceChange,actions,openSwitcher,titleSwitcherOpen}}>{children}</HeaderContext.Provider></Navigation.Provider>;
}
/** Inserted in existing title strips, never a second editor header. */
export function SidebarToggle({ register = true }: { register?: boolean } = {}) {
  const open = useContext(Navigation),
    { t } = usePaginationLanguage();
  const {changed}=useContext(HeaderContext);
  useLayoutEffect(()=>{if(!register)return;changed?.(true);return()=>changed?.(false);},[register,changed]);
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

const headerControl = "inline-flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-zinc-500/10";

export function useStudyHomeNavigation(){ return useContext(HeaderContext).goStudy; }

export function PageHeader({
  title, feature, onFeatureClick, featureHref, breadcrumbs, onBack, backHref, backLabel, actions, backDisabled = false, primary = false,
  globalActions = true, autoFocusBack = false, divider = true, shell = false, standaloneTitle,
}: {
  title?: ReactNode;
  standaloneTitle?: ReactNode;
  feature?: string;
  onFeatureClick?:()=>void;
  featureHref?:string;
  primary?:boolean;
  breadcrumbs?:{label:string;onClick?:()=>void}[];
  onBack?: () => void;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
  backDisabled?: boolean;
  globalActions?: boolean;
  autoFocusBack?: boolean;
  divider?: boolean;
  shell?: boolean;
}) {
  const { goHome, actions: workspaceActions } = useContext(HeaderContext);
  const { t } = usePaginationLanguage();
  const featureName = feature ?? (typeof title === "string" ? title : undefined);
  const item = feature ? title : undefined;
  const back = backLabel ?? t("ui.back");
  const goBack = onBack ?? (!primary && featureName ? goHome : undefined);

  return <header data-page-header={shell ? undefined : ""} data-workspace-header={shell ? "" : undefined}
    className={"workspace-topbar" + (divider ? " workspace-topbar-divider" : "")} data-feature-breadcrumb={featureName && (primary || featureHref || onFeatureClick) ? "" : undefined}>
    <SidebarToggle register={!shell}/>
    {backHref ? <Link href={backHref} aria-label={back} className={headerControl}><ArrowLeft size={20}/></Link> :
      goBack && <button type="button" onClick={goBack} autoFocus={autoFocusBack} disabled={backDisabled} aria-label={back} className={headerControl}><ArrowLeft size={20}/></button>}
    <div className="workspace-title">
      {standaloneTitle ?? <>
      {goHome?<button type="button" className="workspace-brand hover:underline" onClick={goHome}>Nexus</button>:<span className="workspace-brand">Nexus</span>}
      {featureName && <div className="workspace-title-segment" data-workspace-feature>
        {featureHref ? <Link href={featureHref} className="truncate hover:underline">{featureName}</Link> : feature && (onFeatureClick || onBack) ? <button type="button" className="min-w-0 truncate hover:underline" onClick={onFeatureClick ?? onBack} title={featureName}>{featureName}</button> : feature && backHref ? <Link href={backHref} className="truncate hover:underline">{featureName}</Link> : <span className="truncate">{featureName}</span>}
      </div>}
      {breadcrumbs?.map((crumb,i)=><div key={i} className="workspace-title-segment workspace-title-item">{crumb.onClick?<button type="button" className="min-w-0 truncate hover:underline" onClick={crumb.onClick} title={crumb.label}>{crumb.label}</button>:<span className="truncate" aria-current="page" title={crumb.label}>{crumb.label}</span>}</div>)}
      {!breadcrumbs&&item && <div className="workspace-title-segment workspace-title-item" data-workspace-item>
        {typeof item === "string" ? <span className="truncate" title={item}>{item}</span> : item}
      </div>}
      </>}
    </div>
    <div className="workspace-topbar-actions">{actions}{globalActions && workspaceActions}</div>
  </header>;
}

export function EditableWorkspaceTitle({ title, placeholder, renameLabel, onChange, className = "" }: {
  title: string; placeholder: string; renameLabel: string; onChange: (title: string) => void; className?: string;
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
      <span className="min-w-0 truncate" title={title || placeholder}>{title || placeholder}</span>
      <button ref={rename} type="button" aria-label={renameLabel} title={renameLabel} onClick={() => setEditing(true)}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-zinc-500/10">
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
    </button>
  );
}
