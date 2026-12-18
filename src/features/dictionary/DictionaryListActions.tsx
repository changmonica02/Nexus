"use client";
import {useEffect, useId, useRef, useState, type ReactNode} from "react";
import {Ellipsis, Plus} from "lucide-react";
import {usePaginationLanguage} from "../../lib/LanguageContext";

const icon = "inline-flex size-11 shrink-0 items-center justify-center border-0 bg-transparent text-current hover:opacity-70 focus-visible:outline-2 disabled:opacity-40";
export const actionRow = "flex min-h-11 w-full items-center px-4 py-2 text-left text-sm hover:bg-zinc-500/10 focus-visible:bg-zinc-500/10 disabled:opacity-40";

export function DictionaryListActions({busy,onNew,children}:{
  busy:boolean;onNew:()=>void;children:ReactNode;
}){
  const {t}=usePaginationLanguage();
  const [open,setOpen]=useState(false);
  const menuId=useId();
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const outside=(e:Event)=>{
      if(!root.current?.contains(e.target as Node))setOpen(false);
    };
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("focusin",outside);
    };
  },[open]);
  const close=()=>{setOpen(false);trigger.current?.focus({preventScroll:true});};
  return <div className="flex items-center gap-1">
    <button type="button" className={icon} title={t("ui.new")} aria-label={t("ui.new")} disabled={busy} onClick={onNew}>
      <Plus size={24} aria-hidden="true"/>
    </button>
    <div ref={root} className="relative" onKeyDown={e=>{
      if(open&&e.key==="Escape"){e.preventDefault();e.stopPropagation();close();}
    }}>
      <button type="button" ref={trigger} className={icon} title={t("ui.more")} aria-label={t("ui.more")}
        aria-expanded={open} aria-controls={open?menuId:undefined} onClick={()=>setOpen(value=>!value)}>
        <Ellipsis size={24} aria-hidden="true"/>
      </button>
      {open&&<div id={menuId} role="group" aria-label={t("ui.more")}
        className="absolute right-0 top-full z-50 mt-1 max-h-[70dvh] w-60 max-w-[calc(100vw-5rem)] overflow-y-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] py-1 text-[var(--color-text)] shadow-lg"
        onClick={e=>{if((e.target as Element).closest('button:not(:disabled),a'))close();}}>
        {children}
      </div>}
    </div>
  </div>;
}
