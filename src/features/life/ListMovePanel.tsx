"use client";
import { OutlinedField } from "../../components/OutlinedField";
import {useState} from "react";
import type {LifeList,LifeItem,LifeCategory} from "./lists";
import {compatibleField,defaultMapping} from "./listMove";
import type {LifeRepository} from "./LifeRepository";
const control="min-h-11 max-w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-editor-bg)] px-2";
export function ListMovePanel({source,targets,items,categories,repo,done}:{source:LifeList;targets:LifeList[];items:LifeItem[];categories:LifeCategory[];repo:LifeRepository;done:()=>Promise<void>}){
 const [targetId,setTarget]=useState(""),[copy,setCopy]=useState(false),[category,setCategory]=useState(""),[mapping,setMapping]=useState<Record<string,string>>({});
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const target=targets.find(row=>row.id===targetId);
 return <details className="rounded-lg border border-[var(--color-border)] p-2"><summary>跨清單搬移或複製</summary>
  <form className="mt-2 grid gap-2" onSubmit={async event=>{event.preventDefault();if(!target||!items.length||busy)return;setBusy(true);setError("");
   try{await repo.transferItems(source,target,items,mapping,category||null,copy);await done();}
   catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }}>
   <OutlinedField label="搬移或複製"><select aria-label="搬移或複製" className={control} value={copy?"copy":"move"} onChange={e=>setCopy(e.target.value==="copy")}><option value="move">搬移原項目</option><option value="copy">複製基本資料</option></select></OutlinedField>
   <OutlinedField label="目的清單"><select aria-label="目的清單" className={control} required value={targetId} onChange={e=>{
    const next=targets.find(row=>row.id===e.target.value);setTarget(next?.id??"");setCategory("");setMapping(next?defaultMapping(source,next):{});
   }}><option value="">選擇目的清單</option>{targets.filter(row=>row.id!==source.id).map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></OutlinedField>
   {target&&<>
    <OutlinedField label={"目的分類"}><select className={control} value={category} onChange={e=>setCategory(e.target.value)}><option value="">未分類</option>{categories.filter(row=>row.list_id===target.id&&!row.deleted_at).map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></OutlinedField>
    {source.fields.filter(field=>items.some(item=>Object.hasOwn(item.values,field.id))).map(field=><OutlinedField key={field.id} className="flex flex-wrap items-center gap-2" label={field.name}><select className={control} value={mapping[field.id]??"+"} onChange={e=>setMapping({...mapping,[field.id]:e.target.value})}>
      <option value="+">新增相容欄位</option>{target.fields.filter(row=>compatibleField(field,row)).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
     </select></OutlinedField>)}
    <p className="text-sm">{copy?"建立新項目並沿用附件參照。庫存與購入歷史保留在來源項目。":"原項目、附件、庫存及歷史一起搬移；分類改用上方選定的目的分類。"}</p>
    <button className={control} disabled={!items.length||busy}>確認{copy?"複製":"搬移"} {items.length} 項</button>
   </>}{error&&<p role="alert">{error}</p>}
  </form>
 </details>;
}
