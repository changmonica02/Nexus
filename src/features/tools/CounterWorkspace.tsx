"use client";
import {useState} from "react";
import {Plus,Minus,MoreVertical,RotateCcw} from "lucide-react";
import type {Page} from "../../lib/types";
import {ToolLayout,ToolSectionTitle,toolButton,toolInput,toolOutline,toolPrimary,toolSurface} from "../../components/ToolLayout";
import {EditableWorkspaceTitle} from "../../components/WorkspaceNavigation";
import FloatingPanel from "../../components/FloatingPanel";
import {OutlinedField} from "../../components/OutlinedField";
import {confirmDialog} from "../../lib/confirmDialog";
export type CounterItem={id:string;name:string;value:number;group?:string};
export function readCounters(page:Page):CounterItem[]{const data=page.content_json as {counters?:CounterItem[]}|null;return Array.isArray(data?.counters)?data.counters:[];}
export default function CounterWorkspace({page,onUpdate,onBack}:{page:Page;onUpdate:(patch:Partial<Page>)=>void;onBack:()=>void}){
 const items=readCounters(page),[edit,setEdit]=useState<CounterItem|null>(null),[menu,setMenu]=useState<string|null>(null),[number,setNumber]=useState("0");
 const save=(counters:CounterItem[])=>onUpdate({content_json:{...page.content_json,counters},content_text:JSON.stringify({...page.content_json,counters})});
 const adjust=(id:string,delta:number)=>save(items.map(x=>x.id===id?{...x,value:x.value+delta}:x));
 const open=(item?:CounterItem)=>{setMenu(null);setEdit(item?{...item}:{id:crypto.randomUUID(),name:"",group:"",value:0});setNumber(String(item?.value??0));};
 const groups=new Map<string,CounterItem[]>();for(const item of items){const name=item.group?.trim()||"未分組";groups.set(name,[...(groups.get(name)??[]),item]);}
 const target=items.find(x=>x.id===menu);
 return <ToolLayout title={<EditableWorkspaceTitle feature={"工具"} title={page.title} placeholder="未命名計數" renameLabel="重新命名" onChange={title=>onUpdate({title})}/>} onBack={onBack} actions={<button className={toolButton} aria-label="新增計數項目" onClick={()=>open()}><Plus size={20}/></button>}>
 <div className={toolSurface+" text-center"}><p className="text-xs opacity-60">全部合計</p><p className="my-2 text-4xl font-semibold tabular-nums">{items.reduce((sum,x)=>sum+x.value,0)}</p></div>
 {Array.from(groups.entries()).map(([name,rows])=><section key={name}><ToolSectionTitle title={name} actions={<span className="text-sm tabular-nums opacity-60">合計 {rows.reduce((s,x)=>s+x.value,0)}</span>}/><div className="divide-y divide-[var(--color-border)]">{rows.map(item=><div key={item.id} className="flex min-w-0 flex-wrap items-center gap-2 py-3"><span className="min-w-0 flex-1 break-words font-medium">{item.name||"未命名項目"}</span><div className="flex shrink-0 items-center gap-1"><button className={toolOutline} aria-label={item.name+"減一"} onClick={()=>adjust(item.id,-1)}><Minus size={18}/></button><span className="min-w-12 text-center text-lg font-semibold tabular-nums">{item.value}</span><button className={toolPrimary} aria-label={item.name+"加一"} onClick={()=>adjust(item.id,1)}><Plus size={18}/></button><button className={toolButton} aria-label={item.name+"更多操作"} onClick={()=>setMenu(item.id)}><MoreVertical size={18}/></button></div></div>)}</div></section>)}
 {!items.length&&<p className="py-8 text-center text-sm opacity-60">尚無計數項目，請點擊加號新增。</p>}
 {target&&<FloatingPanel open label="計數項目操作" onClose={()=>setMenu(null)}><div className="space-y-1"><button className={toolButton+" w-full justify-start"} onClick={()=>open(target)}>編輯項目</button><button className={toolButton+" w-full justify-start"} onClick={()=>{save(items.map(x=>x.id===target.id?{...x,value:0}:x));setMenu(null);}}><RotateCcw size={16}/>歸零</button><button className={toolButton+" w-full justify-start text-red-500"} onClick={()=>{setMenu(null);void confirmDialog("確定刪除此計數項目？").then(ok=>{if(ok)save(items.filter(x=>x.id!==target.id));});}}>刪除項目</button></div></FloatingPanel>}
 {edit&&<FloatingPanel open label="計數項目" onClose={()=>setEdit(null)}><form className="space-y-4" onSubmit={e=>{e.preventDefault();if(!number.trim()||!Number.isFinite(Number(number)))return;const next={...edit,name:edit.name.trim()||"未命名項目",group:edit.group?.trim()||"",value:Number(number)};save(items.some(x=>x.id===next.id)?items.map(x=>x.id===next.id?next:x):[...items,next]);setEdit(null);}}><h2 className="font-semibold">{items.some(x=>x.id===edit.id)?"編輯項目":"新增項目"}</h2><OutlinedField label="項目名稱"><input className={toolInput} value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})}/></OutlinedField><OutlinedField label="大組名稱"><input className={toolInput} value={edit.group??""} onChange={e=>setEdit({...edit,group:e.target.value})}/></OutlinedField><OutlinedField label="數值"><input type="number" step="any" className={toolInput} value={number} onChange={e=>setNumber(e.target.value)}/></OutlinedField><div className="flex justify-end gap-2"><button type="button" className={toolButton} onClick={()=>setEdit(null)}>取消</button><button type="submit" className={toolPrimary} disabled={!number.trim()||!Number.isFinite(Number(number))}>完成</button></div></form></FloatingPanel>}
 </ToolLayout>;
}
