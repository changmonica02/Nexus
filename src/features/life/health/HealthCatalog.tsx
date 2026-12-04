import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { OutlinedField } from "../../../components/OutlinedField";
import { useState } from "react";
import ModalDialog from "../../../components/ModalDialog";
import { confirmDialog } from "../../../lib/confirmDialog";
import { useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import CategoryAppearanceFields from "../CategoryAppearanceFields";
import { control, surface } from "../dashboard/styles";
import { bodyGroups, catalog, measurementLabel, newOption, physiologyPresets, workoutFields, type Catalog, type HealthOption } from "./catalog";
import { body, type Fields } from "./model";

export const catalogLabels:Record<Catalog,string>={measurements:"健康指標管理",physiology:"生理紀錄分類",workouts:"運動類型",measurementTemplates:"測量範本",workoutTemplates:"運動範本"};

export default function HealthCatalog({settings,kind,save,busy,owner=null}:{owner?:string|null;settings:Fields;kind:Catalog;save:(patch:Fields)=>Promise<boolean|undefined>;busy:boolean}){
 const options=catalog(settings,kind);
 const [draft,setDraft]=useState<HealthOption>();
 const [initial,setInitial]=useState<HealthOption>();
 const [error,setError]=useState("");
 const dirty=JSON.stringify(draft)!==JSON.stringify(initial);
 const keyFor=(item:HealthOption)=>workspaceKey(owner, "health.catalog", kind,
  options.some(row=>row.id===item.id) ? item : item.name ? ["preset",item.id] : "new");
 const key=initial ? keyFor(initial) : undefined;
 useUnsavedDraft(dirty,busy&&!!draft,undefined,key && draft ? () => stashWorkspaceDraft(key,draft) : undefined);
 const open=(item:HealthOption)=>{setDraft(readWorkspaceDraft<HealthOption>(keyFor(item)) ?? item);setInitial(item);setError("");};
 const close=()=>{discardWorkspaceDraft(key);setDraft(undefined);setInitial(undefined);};
 const dismiss=async()=>{if(!busy&&(!dirty||await confirmDialog({title:"捨棄修改",message:"要捨棄尚未儲存的設定嗎？",confirmLabel:"捨棄",cancelLabel:"繼續編輯"})))close();};
 const saveOptions=(next:HealthOption[])=>save({[kind]:JSON.stringify(next)});
 const put=(item:HealthOption)=>saveOptions(options.some(row=>row.id===item.id)?options.map(row=>row.id===item.id?item:row):[...options,item]);
 const fieldChoices=kind==="measurementTemplates"?Object.fromEntries(catalog(settings,"measurements").filter(row=>!row.archived).map(row=>[row.id,measurementLabel(row)])):workoutFields;
 return <section className="space-y-2" aria-label={catalogLabels[kind]}>
  <button type="button" className={control} disabled={busy} onClick={()=>open(newOption(kind))}>新增{catalogLabels[kind].replace("管理","")}</button>
  {kind==="physiology"&&physiologyPresets.filter(preset=>!options.some(item=>item.id===preset.id)).map(preset=>
   <button key={preset.id} type="button" className={control} disabled={busy} onClick={()=>open(preset)}>選用{preset.name}範本</button>)}
  <ul className="divide-y divide-[var(--color-border)]">{options.map((item,index)=><li key={item.id} className="flex flex-wrap items-center gap-2 py-1">
   <span className="min-w-24 flex-1 break-words"><span aria-hidden style={{color:item.color}}>●</span> {kind==="measurements"?measurementLabel(item):item.name}
   {item.archived?"（已封存）":item.disabled?"（停用）":""}</span>
   <button type="button" className={control} disabled={busy} onClick={()=>open(item)}>編輯</button>
   <button type="button" className={control} aria-label={"上移 "+item.name} disabled={busy||index===0} onClick={()=>{
    const next=[...options];[next[index-1],next[index]]=[next[index],next[index-1]];void saveOptions(next);
   }}>↑</button>
   <button type="button" className={control} disabled={busy} onClick={()=>void put({...item,archived:!item.archived})}>{item.archived?"恢復":"封存"}</button>
  </li>)}</ul>
  {draft&&<ModalDialog aria-label={"編輯"+catalogLabels[kind]} dismissOnBackdrop busy={busy} onDismiss={()=>void dismiss()}
   className={surface+" m-auto max-h-[88dvh] w-[min(94vw,32rem)] overflow-auto bg-[var(--color-bg)] text-[var(--color-text)]"}>
   <form className="grid gap-3" onSubmit={async event=>{
    event.preventDefault();
    const name=draft.name.trim();
    if(!name||options.some(item=>item.id!==draft.id&&item.name===name)){setError("請輸入未使用的名稱。");return;}
    if(kind==="measurementTemplates"&&!draft.fields?.length){setError("請選擇至少一項指標。");return;}
    if(await put({...draft,name,unit:draft.unit?.trim()}))close();
    else setError("設定儲存失敗，請重試。");
   }}>
   <fieldset className="grid gap-2" disabled={busy}>
    <OutlinedField label={"名稱"}><input className={control} required maxLength={100} value={draft.name} onChange={event=>setDraft({...draft,name:event.target.value})}/></OutlinedField>
    <CategoryAppearanceFields color={draft.color} disabled={busy} onChange={patch=>setDraft({...draft,...patch})}/>
    {kind==="measurements"&&<>
     <OutlinedField label={"分類"}><select className={control} value={draft.category} onChange={event=>setDraft({...draft,category:event.target.value})}>{bodyGroups.map(group=><option key={group}>{group}</option>)}</select></OutlinedField>
     <OutlinedField label={"單位"}><input className={control} required maxLength={24} readOnly={Object.hasOwn(body,draft.id)||draft.id==="oxygen"} value={draft.unit} onChange={event=>setDraft({...draft,unit:event.target.value})}/></OutlinedField>
     <OutlinedField label={"小數位數"}><input className={control} type="number" min={0} max={6} required value={draft.precision??2} onChange={event=>setDraft({...draft,precision:event.target.valueAsNumber})}/></OutlinedField>
     <label><input type="checkbox" checked={!!draft.overview} onChange={event=>setDraft({...draft,overview:event.target.checked})}/> 可顯示於總覽</label>
    </>}
    {kind==="workouts"&&<>
     <OutlinedField label={"分類"}><input className={control} value={draft.category??""} onChange={event=>setDraft({...draft,category:event.target.value})}/></OutlinedField>
     <label><input type="checkbox" checked={!!draft.favorite} onChange={event=>setDraft({...draft,favorite:event.target.checked})}/> 常用運動</label>
    </>}
    {kind==="workoutTemplates"&&<OutlinedField label={"訓練動作（以頓號分隔）"}><input className={control} value={draft.movements??""} onChange={event=>setDraft({...draft,movements:event.target.value})}/></OutlinedField>}
    {kind==="workoutTemplates"&&<OutlinedField label={"運動類型"}><select className={control} value={draft.category??""} onChange={event=>setDraft({...draft,category:event.target.value})}>
     <option value="">自訂運動</option>{catalog(settings,"workouts").filter(item=>!item.archived).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></OutlinedField>}
    {kind!=="measurements"&&kind!=="physiology"&&<fieldset><legend>適用欄位</legend>
     {Object.entries(fieldChoices).map(([key,label])=><label key={key} className="mr-3 inline-flex items-center gap-1"><input type="checkbox" checked={draft.fields?.includes(key)??false}
      onChange={event=>setDraft({...draft,fields:event.target.checked?[...draft.fields??[],key]:(draft.fields??[]).filter(item=>item!==key)})}/>{label}</label>)}</fieldset>}
    <label><input type="checkbox" checked={!draft.disabled} onChange={event=>setDraft({...draft,disabled:!event.target.checked})}/> 啟用</label>
   </fieldset>
   {error&&<p role="alert">{error}</p>}
   <div className="flex gap-2"><button className={control} disabled={busy}>儲存</button><button type="button" className={control} disabled={busy} onClick={()=>void dismiss()}>取消</button></div>
   </form>
  </ModalDialog>}
 </section>;
}
