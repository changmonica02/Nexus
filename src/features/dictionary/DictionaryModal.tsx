"use client";
import {createPortal} from 'react-dom';
import {X} from 'lucide-react';
import {createContext,useContext,useState,useId,type ReactNode} from 'react';
import ModalDialog from '../../components/ModalDialog';
const HeaderSlot=createContext<HTMLDivElement|null>(null);
export function VersionTabs({children}:{children:ReactNode}){
  const slot=useContext(HeaderSlot);
  return slot?createPortal(children,slot):children;
}
/** Native dialog provides the same focus/escape behaviour as the card editor. */
export function DictionaryModal({title,children,onClose,busy=false,dismissOnBackdrop=false,editor=false,headerActions,iconClose=true,hideClose=false}:{title:string;children:ReactNode;onClose:()=>void;busy?:boolean;dismissOnBackdrop?:boolean;editor?:boolean;headerActions?:ReactNode;iconClose?:boolean;hideClose?:boolean}){
  const id=useId();
  const [slot,setSlot]=useState<HTMLDivElement|null>(null);
  return <ModalDialog aria-labelledby={id} onDismiss={onClose} busy={busy} dismissOnBackdrop={dismissOnBackdrop} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)] shadow-xl backdrop:bg-black/50">
    {hideClose?<header className="border-b border-[var(--color-border)] px-4 py-4"><h2 id={id} className="font-semibold">{title}</h2></header>:editor?<header className="sticky top-0 z-30 flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2"><h2 id={id} className="min-w-0 flex-1 font-semibold">{title}</h2><div ref={setSlot} className="order-last flex w-full min-w-0 flex-wrap items-center justify-end gap-1 empty:hidden"/><div className="ml-auto flex shrink-0 items-center justify-end gap-2"><button type="button" disabled={busy} aria-label="關閉" className="grid size-11 shrink-0 place-items-center border-0 bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40" onClick={onClose}><X size={20}/></button>{headerActions}</div></header>:
    <header className={"sticky top-0 z-10 flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-bg)] "+(iconClose?"gap-2 px-4 py-2":"flex-wrap gap-3 p-4")}><h2 id={id} className="min-w-0 font-semibold">{title}</h2><div className={"ml-auto flex items-center justify-end "+(iconClose?"shrink-0 gap-1":"flex-wrap gap-2")}>{iconClose?<>{headerActions}<button type="button" disabled={busy} aria-label="關閉" className="grid size-11 shrink-0 place-items-center border-0 bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40" onClick={onClose}><X size={20}/></button></>:<><button type="button" disabled={busy} aria-label="關閉" className="grid size-11 shrink-0 place-items-center border-0 bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40" onClick={onClose}><X size={20}/></button>{headerActions}</>}</div></header>}
    <HeaderSlot.Provider value={slot}><div className={"space-y-4 p-4 "+(editor?"[--editor-top:0px] [&_section>header]:static":"[--editor-top:3.875rem]")}>{children}</div></HeaderSlot.Provider>
  </ModalDialog>;
}
