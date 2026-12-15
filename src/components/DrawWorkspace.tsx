"use client";
import {useState} from "react";
import {Plus,ChevronRight,Shuffle,Trash2} from "lucide-react";
import type {Page} from "../lib/types";
import {PageHeader,EditableWorkspaceTitle} from "./WorkspaceNavigation";
import {confirmDialog} from "../lib/confirmDialog";
import {readDatabase,drawGroups,type DrawDatabase,type DrawPlan,type DrawItem} from "../features/draw/engine";
import DrawItems from "../features/draw/DrawItems";
import DrawTags from "../features/draw/DrawTags";
import DrawPlanEditor,{newPlan} from "../features/draw/DrawPlanEditor";
import DrawResults from "../features/draw/DrawResults";
import {btn,primary} from "../features/draw/DrawControls";
export default function DrawWorkspace({page,onUpdate,onBack}:{page:Page;onUpdate:(patch:Partial<Page>)=>void;onBack:()=>void}){
 const db=readDatabase(page.content_json);
 const [tab,setTab]=useState<"draw"|"items"|"tags">("draw"),[plan,setPlan]=useState<DrawPlan|null>(null),[single,setSingle]=useState(false),[results,setResults]=useState<DrawItem[][][]|null>(null),[error,setError]=useState("");
 const save=(next:DrawDatabase)=>onUpdate({content_json:next,content_text:next.items.map(x=>x.label).join("\n")});
 const open=(p:DrawPlan,temporary=false)=>{setPlan(structuredClone(p));setSingle(temporary);setResults(null);setError("");};
 const close=()=>{setPlan(null);setResults(null);setError("");};
 const persist=()=>{if(!plan||single)return;const p={...plan,name:plan.name.trim()||"未命名方案"};save({...db,plans:db.plans.some(x=>x.id===p.id)?db.plans.map(x=>x.id===p.id?p:x):[...db.plans,p]});};
 const run=(p:DrawPlan)=>{setError("");try{setResults(drawGroups(db,p));}catch(e){setResults(null);setError(e instanceof Error?e.message:"抽選失敗");}};
 const back=()=>{if(results){setResults(null);setError("");}else if(plan)close();else onBack();};
 return <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--color-editor-bg)] text-[var(--color-text)]"><section className="mx-auto max-w-3xl space-y-4 p-4 sm:px-10"><PageHeader onBack={back} title={plan?(results?"抽選結果":single?"單次抽選":"編輯抽選方案"):<EditableWorkspaceTitle key={page.id} title={page.title} placeholder="未命名資料庫" renameLabel="重新命名" onChange={title=>onUpdate({title})}/>}/>
 {!plan&&<nav className="grid grid-cols-3 rounded-xl bg-zinc-500/10 p-1">{([["draw","抽選"],["items","資料"],["tags","標籤"]] as const).map(([v,l])=><button key={v} aria-pressed={tab===v} className={btn+(tab===v?" bg-[var(--color-bg)] font-semibold shadow-sm":"")} onClick={()=>setTab(v)}>{l}</button>)}</nav>}
 {error&&<p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm">{error}</p>}
 {plan?(results?<DrawResults plan={plan} groups={results} onAgain={()=>run(plan)} onBack={()=>{setResults(null);setError("");}}/>:<DrawPlanEditor db={db} plan={plan} single={single} onChange={p=>{setPlan(p);setError("");}} onDone={()=>{persist();close();}} onRun={()=>{run(plan);}}/>):tab==="items"?<DrawItems db={db} save={save}/>:tab==="tags"?<DrawTags db={db} save={save}/>:<><div className="space-y-2 rounded-xl border border-[var(--color-border)] p-4"><h2 className="flex items-center gap-2 font-semibold"><Shuffle size={20}/>單次抽選</h2><p className="text-sm opacity-60">臨時設定條件，不建立方案。</p><button className={primary+" w-full"} onClick={()=>open(newPlan("單次抽選"),true)}>設定抽選條件</button></div><div className="flex items-center justify-between"><h2 className="font-semibold">已儲存方案</h2><button className={btn} aria-label="新增方案" onClick={()=>open(newPlan())}><Plus size={20}/></button></div>{db.plans.map(p=><div key={p.id} className="space-y-2 rounded-xl border border-[var(--color-border)] p-3"><div className="flex items-center gap-2"><button className="min-w-0 flex-1 text-left" onClick={()=>open(p)}><span className="block break-words font-medium">{p.name||"未命名方案"}</span><span className="block text-xs opacity-60">{p.groups} 組 · {p.rules.map((r,i)=>(r.name||"條件 "+(i+1))+" ×"+r.amount).join("、")}</span></button><button className={btn} aria-label="編輯方案" onClick={()=>open(p)}><ChevronRight size={18}/></button><button className={btn} aria-label="刪除方案" onClick={()=>void (async()=>{if(await confirmDialog("確定刪除此方案？"))save({...db,plans:db.plans.filter(x=>x.id!==p.id)});})()}><Trash2 size={18}/></button></div><button className={btn+" w-full border border-[var(--color-border)]"} onClick={()=>{open(p);run(p);}}>開始抽選</button></div>)}{!db.plans.length&&<p className="py-6 text-center text-sm opacity-60">尚無儲存方案</p>}</>}
 </section></main>;
}
