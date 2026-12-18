"use client";
import type {ReactNode} from "react";
import {PageHeader} from "./WorkspaceNavigation";
export const toolButton="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-zinc-500/10 disabled:opacity-40";
export const toolOutline=toolButton+" border border-[var(--color-border)]";
export const toolPrimary=toolButton+" bg-[var(--color-text)] text-[var(--color-editor-bg)] hover:opacity-80";
export const toolInput="min-h-11 w-full min-w-0 bg-transparent px-3 py-2 outline-none";
export const toolSurface="rounded-xl border border-[var(--color-border)] p-4";
export function ToolLayout({title,onBack,actions,children}:{title:ReactNode;onBack?:()=>void;actions?:ReactNode;children:ReactNode}){
 return <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--color-editor-bg)] text-[var(--color-text)]"><div className="mx-auto w-full max-w-3xl shrink-0 px-4 sm:px-10"><PageHeader feature={typeof title==="string"&&title!=="工具"?"工具":undefined} title={title} onBack={onBack} actions={actions}/></div><div className="min-h-0 flex-1 overflow-y-auto"><section className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4 sm:px-10">{children}</section></div></main>;
}
export function ToolTabs<T extends string>({value,options,onChange,label}:{value:T;options:readonly (readonly [T,string])[];onChange:(v:T)=>void;label:string}){
 return <nav aria-label={label} className="flex gap-1 rounded-xl bg-zinc-500/10 p-1">{options.map(([v,text])=><button type="button" key={v} aria-pressed={value===v} onClick={()=>onChange(v)} className={toolButton+" min-w-0 flex-1 "+(value===v?"bg-[var(--color-bg)] font-semibold shadow-sm":"opacity-75")}>{text}</button>)}</nav>;
}
export function ToolSectionTitle({title,actions}:{title:string;actions?:ReactNode}){return <div className="flex min-h-11 items-center justify-between gap-2"><h2 className="font-semibold">{title}</h2>{actions}</div>}
