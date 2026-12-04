"use client";
import { OutlinedField, OutlinedFieldGroup } from "../../components/OutlinedField";
import { useState } from "react";
import { editableBatchField, prepareBatch, type BatchMode } from "./batchFields";
import type { LifeCategory, LifeItem, LifeList } from "./lists";

const control = "min-h-11 max-w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-editor-bg)] px-2";
export default function ListBatchEditor({list, categories, selected, onSave, onCancel}: {
  list: LifeList; categories: LifeCategory[]; selected: LifeItem[];
  onSave: (items: LifeItem[]) => Promise<void>; onCancel: () => void;
}) {
  const [key,setKey]=useState("category");
  const [mode,setMode]=useState<BatchMode>("keep");
  const [raw,setRaw]=useState("");
  const [options,setOptions]=useState<string[]>([]);
  const [currency,setCurrency]=useState("TWD");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const field=list.fields.find(row=>"field:"+row.id===key);
  const fields=list.fields.filter(editableBatchField);
  const choose=(value:string)=>{setKey(value);setMode("keep");setRaw("");setOptions([]);setError("");};
  return <form aria-label="批次編輯" className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-emerald-500/10 p-2" onSubmit={async e=>{
    e.preventDefault();if(busy)return;setError("");setBusy(true);
    try {
      const rows=prepareBatch(list,selected,key,mode,raw,currency,options,new Set(categories.map(row=>row.id)));
      if(!rows.length)throw Error("所選項目沒有需要變更的值");
      await onSave(rows);onCancel();
    }catch(e){setError(e instanceof Error?e.message:String(e));}
    finally{setBusy(false);}
  }}>
    <span className="text-sm">已選 {selected.length} 項</span>
    <OutlinedField label="批次欄位"><select  className={control} value={key} onChange={e=>choose(e.target.value)}>
      <option value="category">分類</option>{fields.map(row=><option key={row.id} value={"field:"+row.id}>{row.name}</option>)}
    </select></OutlinedField>
    <OutlinedField label="批次操作"><select  className={control} value={mode} onChange={e=>setMode(e.target.value as BatchMode)}>
      <option value="keep">保留原值</option><option value="set">設定新值</option><option value="clear">清除欄位值</option>
      {field?.type==="multiselect"&&<><option value="add">增加選項</option><option value="remove">移除選項</option></>}
    </select></OutlinedField>
    {mode!=="keep"&&mode!=="clear"&&(
      field?.type==="multiselect"?<OutlinedFieldGroup label="選項" className="flex flex-wrap gap-2">{field.options?.map(option=><label key={option}><input type="checkbox" checked={options.includes(option)} onChange={e=>setOptions(e.target.checked?[...options,option]:options.filter(value=>value!==option))}/>{option}</label>)}</OutlinedFieldGroup>
      :key==="category"||field?.type==="select"||field?.type==="checkbox"?<OutlinedField label="批次新值"><select className={control} value={raw}  onChange={e=>setRaw(e.target.value)}>
        <option value="">請選擇</option>{key==="category"?categories.map(row=><option key={row.id} value={row.id}>{row.title}</option>):field?.type==="checkbox"?<><option value="true">已勾選</option><option value="false">未勾選</option></>:field?.options?.map(option=><option key={option}>{option}</option>)}
      </select></OutlinedField>:<><OutlinedField label="批次新值" className="min-w-0 flex-1"><input className={control} type={field?.type==="date"?"date":field?.type==="time"?"time":field?.type==="url"?"url":"text"} value={raw} onChange={e=>setRaw(e.target.value)}/></OutlinedField>
      {field?.type==="money"&&<OutlinedField label="幣別" className="min-w-0 flex-1"><input className={control+" w-20"} value={currency} maxLength={3} onChange={e=>setCurrency(e.target.value.toUpperCase())}/></OutlinedField>}</>
    )}
    <button className={control} disabled={busy||!selected.length||mode==="keep"}>套用至 {selected.length} 項</button>
    <button type="button" className={control} disabled={busy} onClick={onCancel}>取消多選</button>
    {error&&<p role="alert" className="w-full">{error}</p>}
  </form>;
}
