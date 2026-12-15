import { useState } from "react";
import { Folder, ArrowLeft } from "lucide-react";
import type { FinanceCategory, FinanceFolder } from "./model";
import { categoryPath } from "./categories";
import { control } from "../dashboard/styles";

export default function CategoryPicker({categories,folders,value,onChange}:{categories:FinanceCategory[];folders:FinanceFolder[];value:string;onChange:(id:string)=>void}) {
  const [location,setLocation]=useState("");
  const current=folders.find(f=>f.id===location), parent=current?.parent??"";
  const selected=categories.find(c=>c.id===value);
  return <fieldset className="min-w-0 space-y-2 sm:col-span-2">
    <legend className="text-sm font-medium">分類</legend>
    <div className="flex items-center gap-2 text-sm">
      {current&&<button type="button" className={control} onClick={()=>setLocation(parent)} aria-label="返回上層"><ArrowLeft size={16}/></button>}
      <span>{current?[folders.find(f=>f.id===parent)?.name,current.name].filter(Boolean).join(" › "):"所有分類"}</span>
    </div>
    <div className="grid grid-cols-3 gap-2">
      {folders.filter(f=>(f.parent??"")===(current?.id??"")).map(f=><button key={f.id} type="button" className={control+" flex min-h-16 flex-col items-center justify-center gap-1"} onClick={()=>setLocation(f.id)}><Folder size={23} style={{color:f.color}}/><span className="break-all">{f.name}</span></button>)}
      {categories.filter(c=>(c.folder??"")===(current?.id??"")).map(c=><button key={c.id} type="button" aria-pressed={value===c.id} className={control+" flex min-h-16 flex-col items-center justify-center gap-1 "+(value===c.id?"bg-zinc-500/15 font-semibold":"")} onClick={()=>onChange(c.id)}><span className="size-3 rounded-full" style={{background:c.color}}/><span className="break-all">{c.name}</span></button>)}
    </div>
    <div className="flex items-center justify-between gap-2 text-xs"><span>{selected?categoryPath(selected,folders):"未指定分類"}</span><button type="button" className={control} onClick={()=>onChange("")}>清除</button></div>
  </fieldset>;
}
