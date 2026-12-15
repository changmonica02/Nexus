"use client";
import {useState} from "react";
import {Plus,Tag,ChevronRight} from "lucide-react";
import {confirmDialog} from "../../lib/confirmDialog";
import {Field,EditDialog,btn} from "./DrawControls";
import type {DrawDatabase,DrawTag} from "./engine";
export default function DrawTags({db,save}:{db:DrawDatabase;save:(db:DrawDatabase)=>void}){
 const [draft,setDraft]=useState<DrawTag|null>(null);
 const exists=!!draft&&db.tags.some(t=>t.id===draft.id);
 const duplicate=!!draft&&db.tags.some(t=>t.id!==draft.id&&t.name.trim()===draft.name.trim());
 const remove=async()=>{if(!draft)return;const id=draft.id;const affected=db.items.filter(x=>x.tagIds.includes(id)).length;const plans=db.plans.filter(p=>p.rules.some(r=>r.include.includes(id)||r.exclude.includes(id))).length;
 if(!await confirmDialog("刪除此標籤將移除 "+affected+" 筆資料的引用，並刪除 "+plans+" 個引用此標籤的抽選方案，以避免條件被意外放寬。確定繼續？"))return;
 save({...db,tags:db.tags.filter(t=>t.id!==id),items:db.items.map(x=>({...x,tagIds:x.tagIds.filter(t=>t!==id)})),plans:db.plans.filter(p=>!p.rules.some(r=>r.include.includes(id)||r.exclude.includes(id)))});setDraft(null);};
 return <section className="space-y-3"><div className="flex items-center justify-between"><p className="text-sm opacity-60">{db.tags.length} 個標籤</p><button className={btn} aria-label="新增標籤" onClick={()=>setDraft({id:crypto.randomUUID(),name:""})}><Plus size={20}/></button></div><div className="divide-y divide-[var(--color-border)]">{db.tags.map(t=><button key={t.id} className="flex w-full items-center gap-3 py-3 text-left" onClick={()=>setDraft({...t})}><Tag size={18}/><span className="min-w-0 flex-1 break-words">{t.name}</span><span className="text-xs opacity-60">{db.items.filter(x=>x.tagIds.includes(t.id)).length} 筆</span><ChevronRight size={18}/></button>)}</div>{!db.tags.length&&<p className="py-8 text-center text-sm opacity-60">尚無標籤</p>}{draft&&<EditDialog title={exists?"編輯標籤":"新增標籤"} onClose={()=>setDraft(null)} disabled={!draft.name.trim()||duplicate} onSave={()=>{const tag={...draft,name:draft.name.trim()};save({...db,tags:exists?db.tags.map(t=>t.id===tag.id?tag:t):[...db.tags,tag]});setDraft(null);}} onDelete={exists?()=>void remove():undefined}><Field label="標籤名稱" value={draft.name} onChange={name=>setDraft({...draft,name})}/>{duplicate&&<p role="alert" className="text-sm">標籤名稱已存在</p>}</EditDialog>}</section>;
}
