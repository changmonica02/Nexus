"use client";
import type {StorageAdapter} from "../infrastructure/storage/StorageAdapter";
import {QuickDraw,modes,type Mode} from "../features/draw/QuickDraw";
import {ToolLayout,ToolTabs,ToolSectionTitle,toolButton,toolOutline,toolPrimary,toolInput,toolSurface} from "./ToolLayout";
import FloatingPanel from "./FloatingPanel";
import {OutlinedField} from "./OutlinedField";
import {Hash,Shuffle,CircleDot,Dice5,Users,ListChecks,Plus,Minus,RotateCcw,Database,ChevronRight,ListOrdered} from "lucide-react";
import {readDatabase} from "../features/draw/engine";
import {readCounters} from "../features/tools/CounterWorkspace";
import ToolsTimer from "../features/life/ToolsTimer";
import {useEffect,useState} from "react";
import type {Page} from "../lib/types";
import {CollectionItemMenu,type PageActions} from "./PageCollection";
type Kind="draw"|"counter"|"timer";
const tabs=[["draw","抽選"],["counter","計數"],["timer","計時"]] as const;
function QuickCounter({owner}:{owner:string|null}){
 const key="nexus-quick-counter:"+JSON.stringify(owner);
 const [value,setValue]=useState(()=>{try{const n=Number(localStorage.getItem(key));return Number.isSafeInteger(n)?n:0;}catch{return 0;}});
 useEffect(()=>{try{localStorage.setItem(key,String(value));}catch{}},[key,value]);
 return <><ToolSectionTitle title="快速計數" actions={<button className={toolButton} onClick={()=>setValue(0)}><RotateCcw size={16}/>歸零</button>}/><div className={toolSurface+" space-y-4 text-center"}><p className="text-5xl font-semibold tabular-nums">{value}</p><div className="flex justify-center gap-4"><button className={toolOutline+" w-20"} aria-label="快速計數減一" onClick={()=>setValue(v=>v-1)}><Minus size={22}/></button><button className={toolPrimary+" w-20"} aria-label="快速計數加一" onClick={()=>setValue(v=>v+1)}><Plus size={22}/></button></div></div></>;
}
export default function ToolsOverview({pages,storage,onOpen,onCreate,kind,onKind,...actions}:PageActions&{kind:Kind;storage?:StorageAdapter;onKind:(kind:Kind)=>void;pages:Page[];onOpen:(id:string)=>void;onCreate:(kind:"counter"|"draw",title?:string)=>void}){
 const [creating,setCreating]=useState(false),[quick,setQuick]=useState<Mode|null>(null),[name,setName]=useState("");
 const owner=storage?.getWorkspaceOwner?.()??null;
 const rows=pages.filter(p=>p.kind===kind&&!p.deleted_at);
 const listTitle=kind==="draw"?"抽選資料庫":"計數清單";
 const uniqueName=(value:string)=>{const base=value.trim()||(kind==="draw"?"未命名資料庫":"未命名計數");const used=new Set(rows.map(p=>p.title));let n=base,i=1;while(used.has(n))n=base+"（"+i+++"）";return n;};
 if(kind==="draw"&&quick)return <QuickDraw key={quick+":"+owner} mode={quick} owner={owner} onBack={()=>setQuick(null)}/>;
 return <ToolLayout title="工具"><ToolTabs value={kind} options={tabs} label="工具分類" onChange={v=>{setCreating(false);setQuick(null);onKind(v);}}/>
 {kind==="draw"?<><ToolSectionTitle title="快速抽選"/><div className="grid grid-cols-3 gap-2">{modes.map(([v,l],i)=>{const Icon=[Hash,Shuffle,CircleDot,Dice5,Users,ListChecks][i];return <button key={v} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-[var(--color-border)] px-1 py-3 hover:bg-zinc-500/10" onClick={()=>setQuick(v)}><Icon size={24} strokeWidth={1.7}/><span className="text-sm">{l}</span></button>;})}</div></>:kind==="counter"?<QuickCounter key={owner??"anonymous"} owner={owner}/>:storage?<ToolsTimer key={owner??"anonymous"} storage={storage} pages={pages}/>:<p className="text-sm opacity-60">計時工具尚未就緒。</p>}
 {kind!=="timer"&&<section className="border-t border-[var(--color-border)] pt-3"><ToolSectionTitle title={listTitle} actions={<button className={toolButton} aria-label={"新增"+listTitle} onClick={()=>{setName("");setCreating(true);}}><Plus size={20}/></button>}/><div className="divide-y divide-[var(--color-border)]">{rows.map(p=>{const db=readDatabase(p.content_json);const summary=kind==="draw"?db.items.length+" 筆資料 · "+db.tags.length+" 個標籤":readCounters(p).length+" 個項目";const Icon=kind==="draw"?Database:ListOrdered;return <div key={p.id} className="flex min-w-0 items-center gap-1"><button className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-3 text-left" onClick={()=>onOpen(p.id)}><Icon size={20} className="shrink-0 opacity-60"/><span className="min-w-0 flex-1"><span className="block break-words font-medium">{p.title||"未命名"}</span><span className="text-xs opacity-60">{summary}</span></span><ChevronRight size={18} className="shrink-0 opacity-60"/></button><CollectionItemMenu page={p} {...actions}/></div>;})}</div>{!rows.length&&<p className="py-6 text-center text-sm opacity-60">尚無{listTitle}</p>}</section>}
 {creating&&kind!=="timer"&&<FloatingPanel open label={"新增"+listTitle} onClose={()=>setCreating(false)}><form className="space-y-4" onSubmit={e=>{e.preventDefault();setCreating(false);onCreate(kind,uniqueName(name));}}><h2 className="font-semibold">新增{listTitle}</h2><OutlinedField label="名稱"><input className={toolInput} value={name} placeholder={uniqueName("")} onChange={e=>setName(e.target.value)}/></OutlinedField><div className="flex justify-end gap-2"><button type="button" className={toolButton} onClick={()=>setCreating(false)}>取消</button><button type="submit" className={toolPrimary}>新增</button></div></form></FloatingPanel>}
 </ToolLayout>;
}
