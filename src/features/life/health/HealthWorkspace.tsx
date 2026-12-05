import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { useLifeViewPreference } from "../useLifeViewPreference";
import { OutlinedField } from "../../../components/OutlinedField";
import { useEffect, useRef, useState } from "react";
import { Activity, CalendarDays, ChevronLeft, ChevronRight, Droplets, Moon, Pencil, Plus, Scale, Settings, Utensils } from "lucide-react";
import { localDateInput } from "../../../lib/todoCalendar";
import AddMenu from "../AddMenu";
import { useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import ModalDialog from "../../../components/ModalDialog";
import { confirmDialog } from "../../../lib/confirmDialog";
import { downloadJsonFile } from "../../../lib/fileDownload";
import type { LifeRepository } from "../LifeRepository";
import { civilAdvance } from "../civilPeriods";
import { control, surface } from "../dashboard/styles";
import { allowed, body, medicationTimes, groups, kindGroup, labels, makeHealth, metricGroup, metrics, nutrition, num, str, toItem, validDay, isMeasurement, isSupplyCare, type Entry, type Fields, type Group, type HealthRecord, type Item, type TrainingSet } from "./model";
import { dayDistance, doseIsDuplicate, medicationDue, medicationState, medicationStock, scheduledDose } from "./sensitive";
import HealthCatalog, { catalogLabels } from "./HealthCatalog";
import PhysiologyView from "./PhysiologyView";
import { bodyGroups, catalog, measurementLabel, measurementUnit, physiologyId, physiologyPresets, selectable, type Catalog } from "./catalog";
import { bmi, dayOf, duration, latest, latestMeasurement, planOn, progress, totals, value } from "./summary";

type Reference={id:string;title:string};
type Field=[key:string,label:string,type?:string,options?:Record<string,string>];
const overviewLabels={body:"身體",meal:"飲食",water:"飲水",exercise:"運動",sleep:"睡眠",recent:"近期紀錄"} as const;
type OverviewBlock=keyof typeof overviewLabels;
const localDay=(day:string)=>new Date(day+"T12:00:00").toLocaleDateString("zh-TW",{year:"numeric",month:"numeric",day:"numeric",weekday:"short"});
const sections = {
 overview:"今日", body:"身體", diet:"飲食", activity:"活動與休息", medication:"照護", analysis:"分析",
} as const;
type HealthSection = keyof typeof sections;
const recordSections = ["body","activity","medication"] as const;
const legacySections = {
 cycle:"body", foods:"diet", exercise:"activity", sleep:"activity", care:"medication", goal:"analysis", goals:"analysis", settings:"privacy",
} as const;
export function healthTabFromUrl(){
 if(typeof window==="undefined")return undefined;
 const key=new URLSearchParams(window.location.search).get("health");
 if(!key)return undefined;
 if(key==="privacy"||Object.hasOwn(sections,key))return key as HealthSection|"privacy";
 return Object.hasOwn(legacySections,key)?legacySections[key as keyof typeof legacySections]:undefined;
}
const sectionGroups: Partial<Record<HealthSection, Group[]>> = {
 body:["body","cycle"], diet:["diet"], activity:["exercise","sleep"], medication:["medication"],
};
const fields:Record<Entry,Field[]> = {
 activity:[["date","活動日期","date"],["steps","步數","number"],["distance","活動距離（km）","number"],["kcal","活動消耗熱量（kcal）","number"]],
 cycle:[["recordMode","紀錄方式","select",{single:"單日紀錄",range:"日期區間",ongoing:"持續中"}],["date","日期／開始日期","date"],["until","結束日期","date"]],
 medication:[["title","名稱"],["category","類型","select",{medicine:"藥物",vitamin:"維生素",supplement:"保健食品",routine:"日常照護",measurement:"定期測量",medical:"醫療事項",custom:"自訂照護"}],["quantity","每次數量","number"],["unit","單位"],["date","起始日期","date"],["until","結束日期","date"],["frequency","服用週期","select",{daily:"每日",weekly:"指定星期",monthly:"每月",interval:"固定間隔",asNeeded:"需要時"}],["weekdays","星期（日 0 至六 6）"],["interval","間隔（日／月）","number"],["times","預定時間（以逗號分隔，例如 08:00,20:00）"],["meal","餐前／餐後"],["stock","起始庫存","number"],["expiry","效期","date"]],
 dose:[["status","服用狀態","select",{taken:"已服用",missed:"未服用",skipped:"略過",cancelled:"已取消"}],["date","紀錄日期","date"],["planned","預定時間","time"],["actual","實際服用時間","datetime-local"],["quantity","實際服用數量","number"]],
 body:[["date","日期","date"],["time","測量時間","time"]],
 goal:[["title","名稱"],["metric","指標","select",metrics],["mode","方向","select",{increase:"增加",decrease:"減少",maintain:"指定範圍",minimum:"至少達到",maximum:"不超過",exact:"指定數值",frequency:"維持頻率",cumulative:"累積達成"}],["date","起始日期","date"],["until","目標日期","date"],["baseline","起始值","number"],["target","目標值／範圍下限","number"],["upper","範圍上限","number"],["current","自訂指標目前值","number"],["period","統計週期","select",{"":"依指標預設",day:"日",week:"週",month:"月"}],["aggregation","彙整方式","select",{"":"依指標預設",total:"累計",average:"每日平均"}],["habit","關聯習慣","habit"],["paused","停用目標","checkbox"]],
 food:[["title","名稱"],["brand","品牌"],["category","分類"],["basis","基準份量（留空沿用單位預設）","number"],["usual","常用份量","number"],["favorite","標為常用","checkbox"],["unit","營養標示基準","select",{g:"每 100 g",ml:"每 100 ml","份":"每份"}],["grams","一份等於幾公克","number"],["ml","一份等於幾毫升","number"],...Object.entries(nutrition).map(([key,label]):Field=>[key,label,"number"]),["archived","封存","checkbox"]],
 recipe:[["title","名稱"],["archived","封存","checkbox"]],
 meal:[["title","名稱"],["date","日期","date"],["time","時間","time"],["meal","餐別","meal"]],
 water:[["date","日期","date"],["time","時間","time"],["amount","容量（ml）","number"],["task","關聯任務","task"]],
 plan:[["title","名稱"],["date","開始日期","date"],["time","時間","time"],["minutes","預計分鐘","number"],["weekdays","重複星期（日 0 至六 6，單次留空）"],["until","重複截止日","date"],["task","關聯任務","task"]],
 exercise:[["title","名稱"],["date","日期","date"],["time","時間","time"],["type","運動類型","exerciseType"],["intensity","強度"],["minutes","實際分鐘","number"],["distance","距離（km）","number"],["pace","配速（分鐘／公里）","number"],["speed","速度（km／h）","number"],["stroke","泳姿"],["movement","動作"],["lift","重量（kg）","number"],["reps","次數","number"],["sets","組數","number"],["kcal","手動消耗熱量（kcal）","number"],["task","關聯任務","task"]],
 sleep:[["bed","上床時間","datetime-local"],["start","入睡時間","datetime-local"],["end","起床時間","datetime-local"],["nap","午睡","checkbox"],["quality","品質（1–5）","number"],["awakeMinutes","清醒分鐘","number"],["wakes","夜間醒來次數","number"]],
};
const element=(label:string,action:()=>void)=><button className={control} type="button" onClick={action}>{label}</button>;
type EditorOptions={metric?:string;finish?:boolean;readOnly?:boolean};
type HealthDraft = { fields: Fields; foodQuery: string; food: string; recipe: string; amount: string; unit: string; manual: Fields };

export function HealthEditor({row,rows,save,close,tasks,habits,preferences,options,today=localDateInput(new Date())}:{row:HealthRecord;rows:HealthRecord[];save:(row:HealthRecord,remove?:boolean)=>Promise<void>;close:()=>void;tasks:Reference[];habits:Reference[];preferences:Fields;options?:EditorOptions;today?:string}){
 const original:Fields=row.kind==="medication"?{...row.data,times:medicationTimes(row.data).join(", ")}
  :row.kind==="cycle"?{...row.data,physiologyId:row.revision?physiologyId(row):row.data.physiologyId,recordMode:options?.finish?"range":row.data.recordMode??(row.data.until?"range":"single"),until:options?.finish?today:row.data.until}:row.data;
 const draftKey=options?.readOnly ? undefined
  : workspaceKey(row.workspace_owner_id, "health.editor", row.kind, row.revision ? row.id : row.data.date, row.revision, options);
 const [temporary]=useState(() => readWorkspaceDraft<HealthDraft>(draftKey));
 const [draft,set]=useState(() => temporary?.fields ?? original),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const saving=useRef(false);
 const measurements=catalog(preferences,"measurements");
 const [shown,setShown]=useState(()=> options?.metric?[options.metric]:[
  ...new Set([...Object.keys(row.data).filter(key=>isMeasurement(key)&&row.data[key]!==undefined),...(!row.revision?["height","weight"].filter(key=>measurements.some(item=>item.id===key&&selectable(item))):[])])
 ]);
 const [quickMeasurement,setQuickMeasurement]=useState(!!options?.metric);
 const [foodQuery,setFoodQuery]=useState(temporary?.foodQuery ?? "");
 const [food,setFood]=useState(temporary?.food ?? ""),[recipe,setRecipe]=useState(temporary?.recipe ?? ""),[amount,setAmount]=useState(temporary?.amount ?? "1"),[unit,setUnit]=useState(temporary?.unit ?? "份"),[manual,setManual]=useState<Fields>(temporary?.manual ?? {});
 const dirty=JSON.stringify(draft)!==JSON.stringify(original)||!!food||!!recipe||amount!=="1"||unit!=="份"||Object.values(manual).some(value=>value!==undefined&&value!=="");
 useUnsavedDraft(dirty,busy,undefined,draftKey ? () => { stashWorkspaceDraft(draftKey,{fields:draft,foodQuery,food,recipe,amount,unit,manual}); } : undefined);
 const dismiss=async()=>{if(!busy&&(!dirty||await confirmDialog({title:"捨棄修改",message:"要捨棄尚未儲存的健康紀錄嗎？",confirmLabel:"捨棄",cancelLabel:"繼續編輯"}))){discardWorkspaceDraft(draftKey);close();}};
 if(row.kind==="privacy")return null;
 const kind=row.kind,label=(options?.readOnly?"查看":row.revision?"編輯":"新增")+labels[kind],write=(key:string,v:Fields[string])=>set(current=>({...current,[key]:v}));
 const choices=(source:Reference[]):Record<string,string>=>Object.fromEntries([["","未關聯"],...source.map(item=>[item.id,item.title])]);
 const items=draft.items??[];
 const physiology=catalog(preferences,"physiology").filter(item=>selectable(item)||item.id===original.physiologyId);
 if(row.kind==="cycle"&&row.revision&&!physiology.some(item=>item.id===original.physiologyId))
  physiology.push(original.physiologyId==="period"?physiologyPresets[0]:{...physiologyPresets[0],id:String(original.physiologyId),name:String(row.data.categoryName??"生理紀錄")});
 const workoutTypes=catalog(preferences,"workouts");
 const workout=workoutTypes.find(item=>item.id===draft.type);
 const workoutTemplate=catalog(preferences,"workoutTemplates").find(item=>item.id===draft.workoutTemplate);
 const typeLabels=Object.fromEntries([["","未指定"],...workoutTypes.filter(item=>selectable(item)||item.id===draft.type)
  .sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite)).map(item=>[item.id,item.name]),
  ...String(preferences.exerciseTypes??"").split(/[、,，]/).filter(id=>id&&!workoutTypes.some(item=>item.id===id)).map(id=>[id,id])]);
 if(draft.type&&!Object.hasOwn(typeLabels,String(draft.type)))typeLabels[String(draft.type)]=String(draft.type);
 const workoutOptions=new Set([...(workout?.fields??[]),...(workoutTemplate?.fields??[]),"kcal"]);
 const training=(draft.training??[]) as TrainingSet[];
 const dynamicFields=kind==="body"?[...fields.body,...shown.flatMap(key=>{
  const item=measurements.find(item=>item.id===key);
  if(!item)return [];
  const unit=str(row,"unit_"+key)||item.unit;
  return [[key,measurementLabel({...item,unit}),"number"] as Field];
 })]:kind==="cycle"?[
  ["physiologyId","分類","select",{"":"請選擇",...Object.fromEntries(physiology.map(item=>[item.id,item.name]))}] as Field,
  ...fields.cycle.filter(([key])=>key!=="until"||draft.recordMode==="range")
 ]:kind==="exercise"?fields.exercise.filter(([key])=>
  ["title","date","time","type","minutes","intensity"].includes(key)||workoutOptions.has(key)||draft[key]!==undefined&&draft[key]!=="").map((field):Field=>field[0]==="type"?["type","運動類型","select",typeLabels]:field)
 :kind==="goal"?fields.goal.map((field):Field=>field[0]==="metric"?[field[0],field[1],field[2],{...metrics,steps:"步數",...Object.fromEntries(measurements.filter(item=>selectable(item)||item.id===draft.metric).map(item=>[item.id,measurementLabel(item)]))}]:field)
 :kind==="medication"&&!isSupplyCare(draft)?fields.medication.filter(([key])=>!["quantity","unit","stock","expiry","meal"].includes(key))
 :kind==="meal"&&draft.mealPreset===true?fields.meal.filter(([key])=>key!=="meal"):fields[kind];
 const report=(error:unknown)=>setError(error instanceof Error?error.message:"操作失敗");
 const run=async(remove=false)=>{
  if(saving.current||options?.readOnly)return;
  saving.current=true;setBusy(true);setError("");
  try{
   let data=draft;
   if(kind==="meal"&&draft.mealPreset!==undefined){data={...draft};delete data.mealPreset;}
   if((kind==="meal"||kind==="recipe")&&!remove&&Object.values(manual).some(value=>value!==undefined&&value!==""))throw Error("請先加入手動輸入的食品，或清除輸入。");
   if(kind==="medication"&&!remove&&!isSupplyCare(draft))data={...draft,quantity:1,unit:"次",stock:undefined,expiry:undefined};
   if(kind==="body"&&!remove){
    data={...draft};
    for(const item of measurements)if(data[item.id]!==undefined&&item.unit)data["unit_"+item.id]=str(row,"unit_"+item.id)||item.unit;
   }
   if(kind==="cycle"&&!remove){
    if(draft.recordMode==="ongoing"&&String(draft.date)>today)throw Error("持續中的開始日期不可晚於今天");
    data={...draft,until:draft.recordMode==="range"?draft.until:undefined,
     physiologyId:row.revision&&!row.data.physiologyId&&draft.physiologyId==="period"?undefined:draft.physiologyId,
     categoryName:physiology.find(item=>item.id===draft.physiologyId)?.name};
    if(!data.physiologyId&&row.revision&&draft.recordMode!=="ongoing")data.recordMode=undefined;
    if(!data.physiologyId&&draft.recordMode==="ongoing")data.physiologyId="period";
    if(!data.physiologyId&&!row.revision)throw Error("請選擇生理紀錄分類");
    if(draft.recordMode==="range"&&!draft.until)throw Error("請填寫結束日期");
   }
   if(kind==="goal"&&!remove){
    const item=measurements.find(item=>item.id===draft.metric);
    data={...draft,baseline:draft.baseline??0,metricName:item?.name??(draft.metric==="steps"?"步數":undefined),metricUnit:item?.id.startsWith("metric_")?
     row.revision&&row.data.metric===draft.metric?row.data.metricUnit??item.unit:item.unit:undefined};
   }
   if(kind==="sleep"&&!remove){
    const timestamp=(key:"start"|"end")=>{
     const offset=String(draft[key+"Offset"]??"");
     if(offset&&!/^[+-](0[0-9]|1[0-4]):[0-5][0-9]$/.test(offset))throw Error("時差格式請使用 +08:00 或 -05:00。");
     if(draft[key]===row.data[key]&&draft[key+"Offset"]===row.data[key+"Offset"]&&row.data[key+"At"])return Number(row.data[key+"At"]);
     return Date.parse(String(draft[key])+offset);
    };
    data={...data,startAt:timestamp("start"),endAt:timestamp("end")};
   }
   if(kind==="goal"&&row.revision&&["metric","mode","baseline","target","upper","date","until"].some(key=>draft[key]!==row.data[key])){
    data={...data,history:[...(row.data.history??[]),`${row.data.date} 至 ${row.data.until} · ${row.data.baseline} → ${row.data.target}${row.data.upper!==undefined?"–"+row.data.upper:""}`]};
   }
   await save({...row,data},remove);discardWorkspaceDraft(draftKey);close();
  }catch(error){report(error);}finally{saving.current=false;setBusy(false);}
 };
 return <ModalDialog dismissOnBackdrop aria-label={label} busy={busy} onDismiss={()=>void dismiss()}
  className="m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)] backdrop:bg-black/40">
  <form className="flex max-h-[90dvh] flex-col" onSubmit={event=>{event.preventDefault();void run();}}>
   <h2 className="px-4 pt-4 text-xl font-semibold">{label}</h2>
   <div className="min-h-0 space-y-3 overflow-y-auto px-4 py-3">
   {kind==="cycle"&&row.revision&&["flow","symptoms","pain","mood","temperature"].some(key=>row.data[key]!==undefined)&&
    <details><summary>原有經期備註</summary><dl>{Object.entries({flow:"經血量",symptoms:"症狀",pain:"疼痛程度",mood:"情緒",temperature:"基礎體溫"}).filter(([key])=>row.data[key]!==undefined).map(([key,title])=>
     <div key={key}><dt className="inline">{title} · </dt><dd className="inline">{str(row,key)}</dd></div>)}</dl></details>}
   {kind==="cycle"&&!physiology.length&&<p>請先在生理紀錄設定選用或新增分類。</p>}
   {kind==="body"&&quickMeasurement&&element("加入其他指標",()=>setQuickMeasurement(false))}
   {kind==="body"&&!quickMeasurement&&<div className="flex flex-wrap gap-2">
    <OutlinedField label="加入測量指標"><select aria-label="加入測量指標" className={control} value="" onChange={event=>event.target.value&&setShown([...shown,event.target.value])}>
     <option value="">加入測量指標</option>{measurements.filter(item=>selectable(item)&&!shown.includes(item.id)).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></OutlinedField>
    <OutlinedField label="套用測量範本"><select aria-label="套用測量範本" className={control} value="" onChange={event=>{
     const template=catalog(preferences,"measurementTemplates").find(item=>item.id===event.target.value);
     if(template)setShown([...new Set([...shown.filter(key=>draft[key]!==undefined),...template.fields?.filter(key=>measurements.some(item=>item.id===key&&selectable(item)))??[]])]);
    }}><option value="">套用測量範本</option>{catalog(preferences,"measurementTemplates").filter(selectable).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></OutlinedField>
   </div>}
   <fieldset disabled={busy||options?.readOnly} className="grid gap-3 sm:grid-cols-2">{dynamicFields.map(([key,title,type,options])=><label key={key} className="grid min-w-0 gap-1 text-sm">{title}
    {options||type==="task"||type==="habit"?<select className={control} aria-label={title} value={String(draft[key]??"")} onChange={event=>write(key,event.target.value)}>
     {Object.entries(options??choices(type==="task"?tasks:habits)).map(([id,name])=><option key={id} value={id}>{String(name)}</option>)}
    </select>:type==="checkbox"?<input className="size-5" type="checkbox" checked={!!draft[key]} onChange={event=>write(key,event.target.checked)}/>:
     <input className={control} aria-label={title} list={type==="meal"?"health-meal":undefined}
      type={type==="meal"?"text":type??"text"} step={type==="number"?"any":undefined} min={type==="number"&&!key.startsWith("metric_")&&!(kind==="goal"&&String(draft.metric).startsWith("metric_")&&["baseline","target","upper"].includes(key))?0:undefined} value={String(draft[key]??"")}
      onChange={event=>write(key,type==="number"?event.target.value===""?undefined:event.target.valueAsNumber:event.target.value)}/>}
   </label>)}</fieldset>
   {kind==="meal"&&<datalist id="health-meal">{[...new Set(["早餐","午餐","晚餐","點心",...String(preferences.mealTypes??"").split(/[、,，]/).filter(Boolean)])].map(value=><option key={value} value={value}/>)}</datalist>}
   {kind==="meal"&&draft.mealPreset===true&&<p>餐別 · {String(draft.meal)}</p>}
   {kind==="exercise"&&<>
    <OutlinedField label="套用運動範本"><select aria-label="套用運動範本" className={control} value={String(draft.workoutTemplate??"")} onChange={event=>{
     const template=catalog(preferences,"workoutTemplates").find(item=>item.id===event.target.value);
     set(current=>({
      ...current,workoutTemplate:template?.id,type:template?.category??current.type,
      training:!current.training&&template?.movements?template.movements.split("、").map(name=>name.trim()).filter(Boolean).map(movement=>({movement,weight:NaN,reps:NaN})):current.training,
     }));
    }}><option value="">套用運動範本</option>{catalog(preferences,"workoutTemplates").filter(selectable).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></OutlinedField>
    {draft.type&&(()=>{
     const previous=rows.filter(item=>item.kind==="exercise"&&item.id!==row.id&&item.data.type===draft.type&&str(item,"date")<=String(draft.date))
      .sort((a,b)=>str(b,"date").localeCompare(str(a,"date"))||b.created_at-a.created_at)[0];
     return previous&&<details><summary>參考上次紀錄</summary>
      <p>{dayOf(previous)} · {str(previous,"minutes")} 分鐘{previous.data.distance!==undefined?" · "+str(previous,"distance")+" km":""}</p>
      {Array.isArray(previous.data.training)&&<p>{(previous.data.training as TrainingSet[]).map(item=>item.movement+" "+item.weight+" kg × "+item.reps).join("、")}</p>}
     </details>;
    })()}
    {(workoutOptions.has("training")||training.length>0)&&<fieldset disabled={busy} className="space-y-2"><legend>重量訓練 · 逐組紀錄</legend>
     {training.map((item,index)=>{
      const update=(patch:Partial<TrainingSet>)=>write("training",training.map((entry,i)=>i===index?{...entry,...patch}:entry));
      return <div className="flex flex-wrap gap-2" key={index}>
       <OutlinedField label={"動作"}><input className={control} value={item.movement} required onChange={event=>update({movement:event.target.value})}/></OutlinedField>
       <OutlinedField label={"重量（kg）"}><input className={control+" w-24"} type="number" min="0" step="any" required value={Number.isFinite(item.weight)?item.weight:""} onChange={event=>update({weight:event.target.valueAsNumber})}/></OutlinedField>
       <OutlinedField label={"次數"}><input className={control+" w-20"} type="number" min="1" required value={Number.isFinite(item.reps)?item.reps:""} onChange={event=>update({reps:event.target.valueAsNumber})}/></OutlinedField>
       {element("移除組別",()=>write("training",training.filter((_,i)=>i!==index)))}
      </div>;
     })}
     {element("新增一組",()=>write("training",[...training,{movement:training.at(-1)?.movement??"",weight:NaN,reps:NaN}]))}
    </fieldset>}
   </>}
   {((kind==="body"&&!quickMeasurement)||kind==="exercise")&&<details><summary>關聯任務</summary>
    <OutlinedField label="關聯任務"><select className={control} aria-label="關聯任務" value={String(draft.task??"")} onChange={event=>write("task",event.target.value)}>
     {Object.entries(choices(tasks)).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select></OutlinedField></details>}
   {(kind==="meal"||kind==="recipe")&&<fieldset className="space-y-3 rounded-xl border border-[var(--color-border)] p-3">
    <legend>食品與份量</legend>
    <ul>{items.map((item,index)=><li className="flex flex-wrap items-center justify-between gap-2" key={index}>{item.title} · {item.amount} {item.unit} · {value(item.values.kcal??null,"kcal")}
     <OutlinedField className="inline-flex items-center gap-1" label={"調整份量"}><input className={control+" w-24"} type="number" min="0.001" step="any" defaultValue={item.amount}
      key={item.amount} onBlur={event=>{
       const next=event.target.valueAsNumber;
       if(!(next>0)){event.target.value=String(item.amount);return;}
       if(next!==item.amount)write("items",items.map((entry,i)=>i===index?{...entry,amount:next,values:Object.fromEntries(Object.entries(entry.values).map(([nutrient,value])=>[nutrient,value*next/entry.amount]))}:entry));
      }}/></OutlinedField>
     {element("移除",()=>write("items",items.filter((_,i)=>i!==index)))}</li>)}</ul>
    <div className="flex flex-wrap items-end gap-2">
     <OutlinedField className="grid gap-1" label={"搜尋常用食品"}><input type="search" className={control} value={foodQuery} onChange={event=>setFoodQuery(event.target.value)}/></OutlinedField>
     <OutlinedField className="grid gap-1" label={"常用食品"}><select aria-label="常用食品" className={control} value={food} onChange={event=>{
      const id=event.target.value;
      setFood(id);
      const selected=rows.find(item=>item.id===id);
      const title=selected?.data.title;
      const snapshot=rows.filter(item=>item.kind==="meal").sort((a,b)=>b.updated_at-a.updated_at)
       .flatMap(item=>item.data.items??[]).find(item=>item.foodId===id||!item.foodId&&item.title===title);
      if(snapshot){setAmount(String(snapshot.amount));setUnit(snapshot.unit);}
      else if(selected){setAmount(String(selected.data.usual??selected.data.basis??(selected.data.unit==="份"?1:100)));setUnit(str(selected,"unit"));}
     }}><option value="">選擇食品</option>
      {rows.filter(item=>item.kind==="food"&&!item.data.archived&&(str(item,"title")+" "+str(item,"brand")).toLowerCase().includes(foodQuery.toLowerCase())).map(item=><option key={item.id} value={item.id}>{str(item,"title")}{item.data.brand?" · "+str(item,"brand"):""}</option>)}</select></OutlinedField>
     <OutlinedField className="grid gap-1" label={"份量"}><input className={control+" w-24"} type="number" step="any" min="0.001" value={amount} onChange={event=>setAmount(event.target.value)}/></OutlinedField>
     <OutlinedField className="grid gap-1" label={"單位"}><select className={control} value={unit} onChange={event=>setUnit(event.target.value)}>{["份","g","ml"].map(key=><option key={key}>{key}</option>)}</select></OutlinedField>
     {element("加入食品",()=>{const item=rows.find(item=>item.id===food);if(item)try{write("items",[...items,toItem(item,Number(amount),unit)]);setError("");}catch(error){report(error);}})}
    </div>
    {kind==="meal"&&<div className="flex flex-wrap items-end gap-2"><OutlinedField className="grid gap-1" label={"常用餐點"}><select className={control} value={recipe} onChange={event=>setRecipe(event.target.value)}>
     <option value="">選擇餐點</option>{rows.filter(item=>item.kind==="recipe"&&!item.data.archived).map(item=><option key={item.id} value={item.id}>{str(item,"title")}</option>)}</select></OutlinedField>
     {element("帶入餐點",()=>{const item=rows.find(item=>item.kind==="recipe"&&item.id===recipe);if(item)write("items",[...items,...(item.data.items??[])]);})}</div>}
    <details><summary>手動輸入食品</summary><div className="my-2 grid gap-2 sm:grid-cols-2">
     <OutlinedField className="grid gap-1" label={"食品名稱"}><input className={control} value={String(manual.title??"")} onChange={event=>setManual({...manual,title:event.target.value})}/></OutlinedField>
     {Object.entries(nutrition).map(([key,label])=><OutlinedField key={key} className="grid gap-1" label={label}><input className={control} type="number" min="0" step="any"
      value={String(manual[key]??"")} onChange={event=>setManual({...manual,[key]:event.target.value===""?undefined:event.target.valueAsNumber})}/></OutlinedField>)}</div>
     {element("加入手動食品",()=>{if(manual.title&&Number(amount)>0){const item:Item={title:String(manual.title),amount:Number(amount),unit,values:Object.fromEntries(Object.keys(nutrition).flatMap(key=>num(manual,key)===null?[]:[[key,num(manual,key)!]]))};
       write("items",[...items,item]);setManual({});}})} {element("清除手動輸入",()=>setManual({}))}</details>
   </fieldset>}
   {kind==="meal"&&<label className="grid gap-1">餐點圖片（最多 128 KiB）<input className={control} type="file" accept="image/png,image/jpeg,image/webp" onChange={event=>{
    const file=event.target.files?.[0];if(!file)return;if(file.size>131072||!["image/png","image/jpeg","image/webp"].includes(file.type)){setError("圖片格式或大小不符");return;}
    setBusy(true);const reader=new FileReader();reader.onload=()=>write("image",String(reader.result));reader.onerror=()=>setError("圖片讀取失敗");reader.onloadend=()=>setBusy(false);
    reader.readAsDataURL(file);
   }}/></label>}
   {draft.image&&element("移除餐點圖片",()=>write("image",undefined))}
   <OutlinedField className="grid gap-1" label={"備註"}><textarea className={control} readOnly={options?.readOnly} value={String(draft.notes??"")} onChange={event=>write("notes",event.target.value)}/></OutlinedField>
   {kind==="sleep"&&<details open={Boolean(draft.startOffset||draft.endOffset)||undefined}><summary>跨時區時間</summary>
    <div className="flex flex-wrap gap-2">{[["startOffset","入睡地時差"],["endOffset","起床地時差"]].map(([key,title])=><OutlinedField key={key} label={title}><input className={control} placeholder="+08:00" value={String(draft[key]??"")} onChange={event=>write(key,event.target.value)}/>
    </OutlinedField>)}</div>
   </details>}
   {kind==="medication"&&<details><summary>照護提醒與關聯</summary>
    <OutlinedField label={"關聯週期任務"}><select className={control} disabled={options?.readOnly} value={String(draft.task??"")} onChange={event=>write("task",event.target.value)}>
     {Object.entries(choices(tasks)).map(([id,title])=><option value={id} key={id}>{title}</option>)}
    </select></OutlinedField>
    <p>提醒與執行期別可在關聯的生活任務設定。</p>
   </details>}
   {kind==="goal"&&draft.history?.length?<details><summary>目標修改歷史</summary>{draft.history.map((line,index)=><p key={index}>{line}</p>)}</details>:null}
   </div>
   {error&&<p className="px-4" role="alert">{error}</p>}
   <div className="flex shrink-0 gap-2 border-t border-[var(--color-border)] px-4 py-3">{!options?.readOnly&&<button className={control} disabled={busy}>儲存</button>}{element(options?.readOnly?"關閉":"取消",()=>void dismiss())}
    {!!row.revision&&!options?.readOnly&&<button className={control} disabled={busy} type="button" onClick={async()=>{
     if(await confirmDialog({title:"永久刪除健康紀錄",message:"確定永久刪除這筆健康紀錄？",danger:true}))await run(true);
    }}>刪除</button>}</div>
  </form>
 </ModalDialog>;
}
export function GoalList({rows,day,open,linked,addWater,group}:{rows:HealthRecord[];day:string;open:(row:HealthRecord)=>void;linked?:Reference[];addWater?:()=>void;group?:Group}){
 return <div className="grid gap-3 sm:grid-cols-2">{rows.filter(row=>row.kind==="goal"&&(!group||metricGroup(str(row,"metric"))===group)&&(!linked||linked.some(item=>item.id===row.data.habit))).map(row=>{
  const p=progress(rows,row,day);
  const habit=linked?.find(item=>item.id===row.data.habit);
  return <article className={surface+" space-y-2"} key={row.id}>
   {element(str(row,"title"),()=>open(row))}
   <p>{metrics[str(row,"metric") as keyof typeof metrics]??str(row,"metricName")} · {value(p.current)} / {str(row,"target")}{row.data.mode==="maintain"?"–"+row.data.upper:""}</p>
   {habit&&<p className="text-sm">關聯習慣：{habit.title}</p>}
   {addWater&&row.data.metric==="water"&&element("記錄飲水",addWater)}
   <p className="text-sm opacity-75">{str(row,"date")} 至 {str(row,"until")}</p>
   {p.ratio!==null&&<><progress className="w-full accent-emerald-600" aria-label="目標進度" max={100} value={p.ratio}/>
    <p>{row.data.mode==="maintain"?p.ratio===100?"在範圍內":"超出範圍":p.ratio+"%"}</p></>}
  </article>;
 })}</div>;
}
function RestingEnergyEstimate({height,weight}:{height:number|null;weight:number|null}){
 const [age,setAge]=useState("");
 const [coefficient,setCoefficient]=useState("");
 const years=Number(age);
 const estimate=height&&weight&&Number.isInteger(years)&&years>=19&&years<=78&&coefficient
  ? Math.round(10*weight+6.25*height-5*years+Number(coefficient)):null;
 return <details className={surface}><summary>選用估算 · 靜息能量消耗</summary>
  <p className="my-2 text-sm">Mifflin–St Jeor 公式使用最新身高與體重。估算結果以 kcal／日顯示，與手動基礎代謝率紀錄分開。</p>
  <div className="flex flex-wrap gap-2"><OutlinedField className="grid gap-1" label={"年齡（19–78 歲）"}><input className={control} type="number" min={19} max={78} value={age} onChange={event=>setAge(event.target.value)}/></OutlinedField>
   <OutlinedField className="grid gap-1" label={"公式係數"}><select className={control} value={coefficient} onChange={event=>setCoefficient(event.target.value)}>
    <option value="">請選擇</option><option value="5">男性公式</option><option value="-161">女性公式</option>
   </select></OutlinedField></div>
  <p className="my-2">{estimate===null?"請確認身高、體重、年齡及公式選項。":estimate+" kcal／日（估算）"}</p>
  <a href="https://pubmed.ncbi.nlm.nih.gov/2305711/" target="_blank" rel="noreferrer" className="underline">公式來源</a>
 </details>;
}

export default function HealthWorkspace({rows,owner,day:initial,taskOpen,tasks,habits,repository,focused,plannedTime,taskFocus,planExercise}:{
 rows:HealthRecord[];owner:string|null;day:string;taskOpen:(id:string)=>void;tasks:Reference[];habits:Reference[];repository:LifeRepository;focused?:string;plannedTime?:string;taskFocus?:{id:string;kind:"water"|"body"|"exercise"};planExercise?:(day:string)=>void;
}){
 const focusRow=rows.find(row=>row.id===focused);
 const focusGroup=focusRow?.kind && focusRow.kind!=="privacy"?kindGroup[focusRow.kind]:undefined;
 const [tab,setTab]=useState<HealthSection|"privacy">(()=>focusGroup==="goal"?"privacy":focusGroup==="medication"?"medication":
  focusGroup==="cycle"||focusGroup==="body"?"body":focusGroup==="exercise"||focusGroup==="sleep"?"activity":
  focusGroup==="diet"||focused==="new-water"?"diet":healthTabFromUrl()??"overview");
 const [day,setDay]=useLifeViewPreference(owner,"health.day",initial,!!focused||!!taskFocus||!!plannedTime),[period,setPeriod]=useState(7),[measurementPeriod,setMeasurementPeriod]=useState(30),[query,setQuery]=useLifeViewPreference(owner, "health.query", "");
 const [custom,setCustom]=useState({from:"",to:""});
 const [analysisDay,setAnalysisDay]=useState(initial);
 const [activityPeriod,setActivityPeriod]=useState(1);
 const [settingsReturn,setSettingsReturn]=useState<HealthSection>("overview");
 const [settingsView,setSettingsView]=useState(()=>focusGroup==="goal"||typeof window!=="undefined"&&["goal","goals"].includes(new URLSearchParams(window.location.search).get("health")??"")?"goal":"privacy");
 const [requestedBodyView,setBodyView]=useState<"metrics"|"history"|"physiology">(()=>focusGroup==="cycle"||typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("health")==="cycle"?"physiology":"metrics");
 const [measurementFilter,setMeasurementFilter]=useLifeViewPreference(owner, "health.measurementFilter", "");
 const [editorOptions,setEditorOptions]=useState<EditorOptions|undefined>(()=>focusRow?.kind==="medication"&&!plannedTime?{readOnly:true}:undefined);
 const [historyLimit,setHistoryLimit]=useState(30);
 const [foodView,setFoodView]=useState("all");
 const [mealHistory,setMealHistory]=useState(false);
 const [analysisView,setAnalysisView]=useLifeViewPreference(owner, "health.analysisView", "body");
 const [comparisonMetric,setComparisonMetric]=useState("");
 const [waterManage,setWaterManage]=useState(false);
 const [shortcut,setShortcut]=useState<number>();
 const shortcutInput=useRef<HTMLInputElement>(null);
 const writing=useRef(false);
 const dismissShortcut=async()=>{
  if(shortcut===undefined||busy)return;
  const original=String(waterPresets[shortcut-1]||"");
  const value=shortcutInput.current?.value??original;
  if(value===original||await confirmDialog({title:"捨棄修改",message:"要捨棄飲水快捷容量的修改嗎？"}))setShortcut(undefined);
 };
 const [allRecords,setAllRecords]=useState(false);
 const [undo,setUndo]=useState<{row:HealthRecord; action:"create"|"delete"}>();
 const [replacedPlan,setReplacedPlan]=useState<HealthRecord>();
 const navigation=useRef<HTMLElement>(null);
 const today=localDateInput(new Date());
 const [edit,setEdit]=useState(()=>{
  const clock=new Date().toTimeString().slice(0,5);
  if(taskFocus)return makeHealth(owner,taskFocus.kind,{date:initial,time:clock,amount:taskFocus.kind==="water"?250:undefined,task:taskFocus.id});
  if(focused==="new-water")return makeHealth(owner,"water",{date:initial,time:clock,amount:250});
  if(focusRow?.kind==="plan"&&planOn(focusRow,initial)){
   return rows.find(row=>row.kind==="exercise"&&row.data.planId===focusRow.id&&dayOf(row)===initial)??makeHealth(owner,"exercise",{date:initial,title:focusRow.data.title,time:focusRow.data.time,task:focusRow.data.task,planId:focusRow.id});
  }
  if(focusRow?.kind==="medication"&&plannedTime&&medicationDue(focusRow,initial)&&medicationTimes(focusRow.data).includes(plannedTime)){
   return scheduledDose(rows,focusRow,initial,plannedTime)??makeHealth(owner,"dose",{date:initial,actual:initial+"T"+clock,
    medication:focusRow.id,title:str(focusRow,"title"),status:"taken",quantity:focusRow.data.quantity,planned:plannedTime});
  }
  return focusRow;
 });
 const [error,setError]=useState(""),[busy,setBusy]=useState(false),[trend,setTrend]=useState("weight");
 const [recentTrends,setRecentTrends]=useState<string[]>([]);
 const [foodLibrary,setFoodLibrary]=useState(()=>typeof window!=="undefined"&&new URLSearchParams(window.location.search).get("health")==="foods");
 const [requestedActivityView,setActivityView]=useState<"all"|"exercise"|"sleep">(()=>{
  const key=typeof window!=="undefined"?new URLSearchParams(window.location.search).get("health"):null;
  return key==="sleep"||key==="exercise"?key:"all";
 });
 const [careView,setCareView]=useLifeViewPreference<"today"|"plans"|"history">(owner, "health.careView", "today");
 const pref=rows.find(row=>row.kind==="privacy");
 const privacy=pref?.data??{},enabled=(group:Group)=>allowed(privacy,group);
 const safe=rows.filter(row=>row.kind!=="privacy"&&enabled(kindGroup[row.kind])&&(row.kind!=="goal"||enabled(metricGroup(str(row,"metric")))));
 const measurements=catalog(privacy,"measurements");
 const availableMeasurements=measurements.filter(selectable);
 const overviewMeasurements=availableMeasurements.filter(item=>item.overview);
 const analysisGroups:Record<string,string>={body:"身體",nutrition:"營養",water:"飲水",activity:"活動",sleep:"睡眠",care:"照護",physiology:"生理紀錄"};
 const analysisMetrics:Record<string,string[]>={body:availableMeasurements.map(item=>item.id),nutrition:Object.keys(nutrition),water:["water"],activity:["steps","minutes","sessions","distance","lift","trainingVolume","activityDistance","activityKcal"],sleep:["sleep","quality"],care:["care"]};
 const analysisLabel=(key:string)=>{
  const measurement=measurements.find(item=>item.id===key);
  return measurement?measurementLabel(measurement):metrics[key as keyof typeof metrics]??
   ({distance:"運動距離（km）",lift:"運動重量（kg）",quality:"睡眠品質（1–5）",steps:"步數",trainingVolume:"訓練量（kg × 次）",
    activityDistance:"活動距離（km）",activityKcal:"活動消耗（kcal）"}[key]??key);
 };
 const chooseMetric=(key:string)=>{
  setTrend(key);
  setAnalysisView(Object.keys(analysisMetrics).find(group=>analysisMetrics[group].includes(key))??"body");
  setRecentTrends(current=>[key,...current.filter(item=>item!==key)].slice(0,5));
 };
 const analysisGroup=(key:string):Group=>key==="nutrition"||key==="water"?"diet":key==="activity"?"exercise":key==="care"?"medication":key==="physiology"?"cycle":key as Group;
 const selectedAnalysis=enabled(analysisGroup(analysisView))?analysisView:Object.keys(analysisGroups).find(key=>enabled(analysisGroup(key)))??"";
 const analysisMetric=analysisMetrics[selectedAnalysis]?.includes(trend)?trend:analysisMetrics[selectedAnalysis]?.[0]??"";
 const active=tab==="privacy"||!sectionGroups[tab]||sectionGroups[tab].some(enabled)?tab:"overview";
 const availableRecords=recordSections.filter(key=>sectionGroups[key]?.some(enabled));
 const isRecordSection=availableRecords.some(key=>key===active);
 const [lastRecord,setLastRecord]=useState<HealthSection>("body");
 const bodyView=requestedBodyView==="physiology"?(enabled("cycle")?"physiology":"metrics"):enabled("body")?requestedBodyView:"physiology";
 const activityView=requestedActivityView==="exercise"&&!enabled("exercise")||requestedActivityView==="sleep"&&!enabled("sleep")?"all":requestedActivityView;
 useEffect(()=>{
  const current=navigation.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
  const nav=navigation.current;
  if(current&&nav){
   const selected=current.getBoundingClientRect(),frame=nav.getBoundingClientRect();
   if(selected.left<frame.left)nav.scrollLeft+=selected.left-frame.left;
   else if(selected.right>frame.right)nav.scrollLeft+=selected.right-frame.right;
  }
 },[active]);
 const displayWeight=(amount:number|null)=>privacy.weightUnit==="lb"?value(amount===null?null:amount/0.45359237,"lb"):value(amount,"kg");
 const displayDistance=(amount:number|null)=>privacy.distanceUnit==="mi"?value(amount===null?null:amount/1.609344,"mi"):value(amount,"km");
 const visibleBlock=(key:OverviewBlock)=>privacy["overview_"+key]!==false;
 const quick=(key:OverviewBlock)=>privacy["quick_"+key]!==false;
 const customValid=period===0&&validDay(custom.from)&&validDay(custom.to)&&custom.from<=custom.to;
 const useCustom=active==="analysis"&&customValid;
 const rangeEnd=active==="analysis"?(useCustom?custom.to:analysisDay):day;
 const to=civilAdvance(rangeEnd,"day",1);
 const analysisStart=active==="analysis"&&period===-1?safe.reduce((first,row)=>{
  const date=dayOf(row);return date&&date<first?date:first;
 },analysisDay):analysisDay;
 const from=active==="analysis"?useCustom?custom.from:period===-1?analysisStart:period===180||period===365?civilAdvance(civilAdvance(rangeEnd,"month",period===180?-6:-12),"day",1):civilAdvance(rangeEnd,"day",1-(period||7)):
  active==="activity"?civilAdvance(day,"day",1-activityPeriod):active==="body"?civilAdvance(day,"day",1-measurementPeriod):day;
 const summary=totals(safe,from,to);
 const dayRows=summary.period.filter(row=>dayOf(row)===day);
 const selectedPeriod=Math.round((Date.parse(to)-Date.parse(from))/86400000);
 const start=(kind:Entry,patch:Fields={},options?:EditorOptions)=>{
  setEditorOptions(options);
  const defaults:Partial<Record<Entry,Fields>>={
   medication:{quantity:1,frequency:"daily",interval:1,category:"medicine",unit:""},
   goal:{metric:"weight",mode:"decrease",until:civilAdvance(day,"day",30)},
   cycle:{recordMode:"single"},
   food:{unit:"份"},
   sleep:{start:civilAdvance(day,"day",-1)+"T23:00",end:day+"T07:00",quality:privacy.undefined,nap:privacy.sleepNapDefault===true},
   meal:{meal:"早餐"},water:{amount:250},
  };
  setEdit(makeHealth(owner,kind,{date:day,time:new Date().toTimeString().slice(0,5),...defaults[kind],...patch}));
 };
 const manage=(key:string)=>{if(active!=="privacy")setSettingsReturn(active);setSettingsView(key);setTab("privacy");};
 const change=async(patch:Fields)=>{
  if(writing.current)return false;writing.current=true;setBusy(true);setError("");
  try{await repository.saveHealth(pref?{...pref,data:{...privacy,...patch}}:makeHealth(owner,"privacy",patch));}
  catch(error){setError(error instanceof Error?error.message:"儲存失敗");return false;}finally{writing.current=false;setBusy(false);}
  return true;
 };
 const list=(kind:Entry,details:(row:HealthRecord)=>React.ReactNode,all=false,match:(row:HealthRecord)=>boolean=()=>true)=>{
  const matches=(all?safe:summary.period).filter(row=>row.kind===kind&&match(row)&&(str(row,"title")+" "+str(row,"brand")).toLowerCase().includes(query.toLowerCase()))
   .sort((a,b)=>dayOf(b).localeCompare(dayOf(a))||b.updated_at-a.updated_at);
  return matches.length?<ul className="divide-y divide-[var(--color-border)]">{matches.slice(0,historyLimit).map(row=><li className="py-2" key={row.id}>
   <button className="min-h-11 w-full break-words text-left font-semibold" type="button" onClick={()=>{if(kind==="medication"&&str(row,"date")<=today)setEditorOptions({readOnly:true});setEdit(row);}}>{str(row,"title")||labels[kind]}</button>{details(row)}
  </li>)}{matches.length>historyLimit&&<li>{element("顯示更多",()=>setHistoryLimit(historyLimit+30))}</li>}</ul>:<p className={surface}>尚無{labels[kind]}紀錄。</p>;
 };

 const byDay=(()=>{
  const index=new Map<string,HealthRecord[]>();
  if(active!=="overview")return index;
  const first=civilAdvance(day,"day",-6);
  for(const row of safe){
   const date=dayOf(row);
   if(date<first||date>day)continue;
   const entries=index.get(date);
   if(entries)entries.push(row);
   else index.set(date,[row]);
  }
  return index;
 })();
 const grain=selectedPeriod<=31?"day":selectedPeriod<=120?"week":"month";
 const analysisBuckets=new Map<string,HealthRecord[]>();
 if(active==="analysis"&&selectedAnalysis!=="physiology"&&(period!==0||customValid)){
  for(const row of summary.period){
   const date=dayOf(row),key=grain==="month"?date.slice(0,7)+"-01":grain==="week"?civilAdvance(date,"day",-((new Date(date+"T00:00:00Z").getUTCDay()+6)%7)):date;
   const bucket=analysisBuckets.get(key);
   if(bucket)bucket.push(row);
   else analysisBuckets.set(key,[row]);
  }
 }
 const series=(metric:string)=>{
  const measurement=measurements.find(item=>item.id===metric);
  return [...analysisBuckets.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,entries])=>{
   if(isMeasurement(metric)){
    const comparable=metric.startsWith("metric_")?entries.filter(item=>str(item,"unit_"+metric)===measurement?.unit):entries;
    return {date,amount:latest(comparable,metric,rangeEnd)};
   }
   const data=totals(entries,from,to);
   const amount=metric==="care"?entries.some(row=>row.kind==="dose")?entries.filter(row=>row.kind==="dose"&&row.data.status==="taken"&&!doseIsDuplicate(row,entries)).length:null:
    metric==="quality"?data.sleepQuality:metric==="sessions"?data.sessions:metric==="water"?data.water:metric==="sleep"?data.sleep:
    metric==="minutes"?data.minutes:metric==="distance"?data.distance:metric==="lift"?data.lift:
    metric==="steps"?data.steps:metric==="trainingVolume"?data.trainingVolume:metric==="activityDistance"?data.activityDistance:
    metric==="activityKcal"?data.activityKcal:data.nutrients[metric]?.missing?null:data.nutrients[metric]?.amount??null;
   return {date,amount};
  });
 };
 const renderSeries=(points:ReturnType<typeof series>,heading?:string)=>{
  if(!points.some(point=>point.amount!==null))return <div>{heading&&<h4 className="font-semibold">{heading}</h4>}<p>尚無這項數據。</p></div>;
  const signed=points.some(point=>(point.amount??0)<0);
  const peak=Math.max(1,...points.map(point=>Math.abs(point.amount??0)));
  return <div className="space-y-2">
   {heading&&<h4 className="font-semibold">{heading}</h4>}
   <div className="flex h-24 gap-px" aria-hidden="true">{points.map(point=>{
    const size=point.amount===null?0:Math.max(2,Math.abs(point.amount)/peak*(signed?50:100));
    return <div className="relative min-w-0 flex-1" key={point.date}>
     {signed&&<div className="absolute inset-x-0 top-1/2 border-t border-[var(--color-border)]"/>}
     <div className={"absolute inset-x-0 rounded-sm "+(point.amount===null?"bg-zinc-500/25":"bg-emerald-600/65")}
      style={{height:point.amount===null?1:size+"%",...(point.amount!==null&&point.amount<0?{top:"50%"}:{bottom:signed?"50%":0})}}/>
    </div>;
   })}</div>
   <details><summary>{grain==="day"?"檢視每日數值":grain==="week"?"檢視每週數值":"檢視每月數值"}</summary>
    {points.map(point=><p key={point.date}>{point.date} · {value(point.amount)}</p>)}</details>
  </div>;
 };
 const analysisPoints=series(analysisMetric);
 const taskLink=(row:HealthRecord)=>tasks.some(task=>task.id===row.data.task)?element("開啟關聯任務",()=>taskOpen(str(row,"task"))):null;
 const goalFor=(group:Group)=>enabled("goal")&&<GoalList rows={safe} day={day} open={()=>manage("goal")} group={group}/>;
 const waterPresets=[num(privacy,"waterShortcut1"),num(privacy,"waterShortcut2")];
 const waterValue=(amount:number|null)=>privacy.waterUnit==="L"?value(amount===null?null:amount/1000,"L"):value(amount,"mL");
 const logWater=async(amount:number)=>{
  if(writing.current)return;
  writing.current=true;setBusy(true);setError("");
  try{
   const row=makeHealth(owner,"water",{date:day,time:new Date().toTimeString().slice(0,5),amount});
   await repository.saveHealth(row);
   setUndo({row,action:"create"});
  }
  catch(error){setError(error instanceof Error?error.message:String(error));}
  finally{writing.current=false;setBusy(false);}
 };
 const waterActions=<div className="flex flex-wrap gap-1">
  <button type="button" className={control+" px-2"} aria-label="新增飲水" onClick={()=>start("water",{amount:undefined})}><Plus size={16}/></button>
  {waterPresets.map((amount,index)=><button key={index} type="button" className={control+" px-2"} disabled={busy}
   aria-label={amount?"記錄 "+amount+" mL":"設定飲水快捷 "+(index+1)}
   onClick={()=>amount?void logWater(amount):setShortcut(index+1)}>{amount?"＋"+waterValue(amount):"＋自訂"}</button>)}
  <button type="button" className={control+" px-2"} aria-label="管理飲水" onClick={()=>setWaterManage(true)}><Pencil size={16}/></button>
 </div>;
 const cards=["water","meal","exercise","sleep","body"] as const;
 const order=[...new Set([...String(privacy.overviewOrder??"").split(",").filter((key):key is typeof cards[number]=>cards.some(card=>card===key)),...cards])];
 const icons={water:Droplets,meal:Utensils,exercise:Activity,sleep:Moon,body:Scale};
 const primaryMeasurement=overviewMeasurements.find(item=>item.id===privacy.overviewBodyMetric)??overviewMeasurements.find(item=>item.id==="weight")??overviewMeasurements[0];
 const bodyMetric=primaryMeasurement?.id??"";
 const bodyEntry=latestMeasurement(safe,bodyMetric,day);
 const waterGoals=safe.filter(row=>row.kind==="goal"&&row.data.metric==="water");
 const lastWater=dayRows.filter(row=>row.kind==="water").reduce<HealthRecord|undefined>((last,row)=>!last||str(row,"time")>str(last,"time")?row:last,undefined);
 const history=active==="overview"?safe.filter(row=>dayOf(row)&&(!["goal","plan","medication","cycle"].includes(row.kind))&&dayOf(row)<=day&&(allRecords||dayOf(row)>=civilAdvance(day,"day",-6)))
  .sort((a,b)=>dayOf(b).localeCompare(dayOf(a))||b.created_at-a.created_at):[];
 const recent=history.slice(0,allRecords?historyLimit:5);
 const metricValue=(kind:typeof cards[number],records:HealthRecord[],date:string)=>{
  if(kind==="body")return latest(records,bodyMetric,date);
  const summary=totals(records,date,civilAdvance(date,"day",1));
  return kind==="water"?summary.water:kind==="meal"?summary.nutrients.kcal.amount:kind==="exercise"?summary.minutes:
   summary.sleep;
 };
 const historyLabel=(row:HealthRecord)=>{
  const stats=totals([row],dayOf(row),civilAdvance(dayOf(row),"day",1));
  return row.kind==="water"?waterValue(stats.water):row.kind==="meal"?value(stats.nutrients.kcal.amount,"kcal"):
   row.kind==="sleep"?value(duration(row),"小時"):row.kind==="exercise"?value(stats.minutes,"分鐘"):
   row.kind==="body"?Object.entries(body).filter(([key])=>num(row.data,key)!==null).slice(0,2).map(([key,label])=>label+" "+num(row.data,key)).join(" · "):"";
 };
 const goalsWithProgress=active==="analysis"?safe.filter(row=>row.kind==="goal"&&str(row,"date")<=rangeEnd&&str(row,"until")>=from).map(row=>progress(safe,row,rangeEnd).ratio):[];
 const knownGoals=goalsWithProgress.filter(ratio=>ratio!==null);
 const careLogs=active==="analysis"?summary.period.filter(row=>row.kind==="dose"&&!doseIsDuplicate(row,safe)):[];
 const careStatus=(dose?:HealthRecord,time="")=>dose?({taken:"已執行",missed:"未執行",skipped:"已略過",cancelled:"已取消"}[str(dose,"status")]??"已記錄"):day<today||day===today&&time&&time<=new Date().toTimeString().slice(0,5)?"未完成":"預定";
 const changeCare=async(row:HealthRecord,state:"paused"|"active"|"ended")=>{
  if(busy||!await confirmDialog({title:{paused:"暫停計畫",active:"恢復計畫",ended:"終止計畫"}[state],message:"變更自今天起生效，保留既有服用紀錄。"}))return;
  setBusy(true);setError("");
  try{
   const lifecycle=(Array.isArray(row.data.lifecycle)?row.data.lifecycle.map(String):[]).filter(event=>event.slice(0,10)<today);
   await repository.saveHealth({...row,data:{...row.data,lifecycle:[...lifecycle,today+":"+state]}});
  }catch(error){setError(error instanceof Error?error.message:String(error));}
  finally{setBusy(false);}
 };
 const startFuturePlan=(row:HealthRecord)=>{
  setReplacedPlan(row);
  const next=civilAdvance(today,"day",1);
  setEdit(makeHealth(owner,"medication",{...row.data,date:next,lifecycle:[],stock:undefined}));
 };
 const openDose=(row:HealthRecord,time:string,dose?:HealthRecord)=>setEdit(dose??makeHealth(owner,"dose",{
  date:day,actual:day+"T"+new Date().toTimeString().slice(0,5),medication:row.id,title:str(row,"title"),status:"taken",quantity:row.data.quantity,planned:time,
 }));
const mealTypes=[...new Set(["早餐","午餐","晚餐","點心",...String(privacy.mealTypes??"").split(/[、,，]/).map(item=>item.trim()).filter(Boolean)])];
 const selectedEntries:Entry[]=active==="body"?bodyView==="physiology"?["cycle"]:["body"]:
  active==="diet"?foodLibrary?["food","recipe"]:["meal","food"]:
  active==="activity"?activityView==="sleep"?["sleep"]:activityView==="exercise"?["exercise"]:["exercise","sleep"]:
  active==="medication"?careView==="history"?[]:["medication"]:[];
 const showDay=active==="overview"||active==="diet"&&!foodLibrary||active==="activity"||active==="medication"&&careView==="today"||active==="body"&&bodyView==="history"||active==="analysis";
 const chooseSection=(key:HealthSection)=>{
  if(recordSections.some(section=>section===key))setLastRecord(key);
  setFoodLibrary(false);setMealHistory(false);setHistoryLimit(30);setTab(key);
 };
 const pickerDay=active==="analysis"?analysisDay:day;
 const pickDay=active==="analysis"?setAnalysisDay:setDay;
 return <section className="min-w-0 space-y-3" aria-label="健康管理">
  <header className="flex flex-wrap items-center gap-2">
   {showDay&&<div className="flex min-w-0 items-center gap-1">
   <button type="button" aria-label="前一天" className={control+" px-2"} onClick={()=>pickDay(civilAdvance(pickerDay,"day",-1))}><ChevronLeft size={16}/></button>
   <label className={control+" relative inline-flex items-center gap-2 whitespace-nowrap focus-within:ring-2"}>
    <span aria-hidden="true">{pickerDay.slice(5,7).replace(/^0/,"")+" 月 "+pickerDay.slice(8).replace(/^0/,"")+" 日 "+new Date(pickerDay+"T12:00:00").toLocaleDateString("zh-TW",{weekday:"short"})}</span><CalendarDays size={16} aria-hidden="true"/>
    <input aria-label="紀錄日期" type="date" lang="zh-TW" className="absolute inset-0 size-full cursor-pointer opacity-0"
     value={pickerDay} onChange={event=>event.target.value&&pickDay(event.target.value)}/>
   </label>
   <button type="button" aria-label="後一天" className={control+" px-2"} onClick={()=>pickDay(civilAdvance(pickerDay,"day",1))}><ChevronRight size={16}/></button>
   {pickerDay!==today&&<button type="button" className={control} onClick={()=>pickDay(today)}>今天</button>}</div>}
   {(active==="analysis"||active==="body"&&bodyView==="history")&&<OutlinedField label="統計期間"><select aria-label="統計期間" className={control} value={active==="analysis"?period:measurementPeriod}
    onChange={event=>{(active==="analysis"?setPeriod:setMeasurementPeriod)(Number(event.target.value));setHistoryLimit(30);}}>{[[7,"7 日"],[30,"30 日"],[90,"90 日"],[180,"半年"],[365,"一年"],[-1,"全部"],[0,"自訂期間"]].filter(([key])=>active==="analysis"||Number(key)>0).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></OutlinedField>}
   {active==="activity"&&<OutlinedField label="活動期間"><select aria-label="活動期間" className={control} value={activityPeriod} onChange={event=>setActivityPeriod(Number(event.target.value))}>
    <option value={1}>所選日</option><option value={7}>7 日</option><option value={30}>30 日</option><option value={90}>90 日</option></select></OutlinedField>}
   {active==="activity"&&activityView==="all"&&enabled("exercise")&&element("記錄活動摘要",()=>dayRows.some(row=>row.kind==="activity")?setEdit(dayRows.filter(row=>row.kind==="activity").sort((a,b)=>b.updated_at-a.updated_at)[0]):start("activity"))}
   {(selectedEntries.length>0||active==="activity"&&activityView!=="sleep"&&planExercise)&&<AddMenu iconOnly items={[
    ...selectedEntries.filter(kind=>enabled(kindGroup[kind])).map(kind=>({
     label:"新增"+labels[kind],action:()=>start(kind)
    })),
    ...(active==="activity"&&activityView!=="sleep"&&enabled("exercise")&&planExercise?[{label:"安排運動任務",action:()=>planExercise(day)}]:[]),
   ]}/>}
   <button type="button" className={control+" ml-auto"} aria-label="隱私與資料" aria-pressed={active==="privacy"}
    onClick={()=>active==="privacy"?setTab(settingsReturn):manage("privacy")}><Settings size={17}/></button>
  </header>
  <nav ref={navigation} aria-label="健康功能" className="flex gap-1 overflow-x-auto rounded-xl bg-[var(--color-panel-bg)] p-1">
   {(["overview","diet","records","analysis"] as const).map(key=>{
    const target=key==="records"?availableRecords.find(section=>section===lastRecord)??availableRecords[0]:key;
    if(!target||sectionGroups[target]&&!sectionGroups[target].some(enabled))return null;
    const selected=key==="records"?isRecordSection:active===key;
    return <button key={key} type="button" aria-pressed={selected} className={"min-h-11 flex-1 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm "+(selected?"bg-zinc-500/15 font-semibold":"")}
     onClick={()=>chooseSection(target)}>{key==="records"?"紀錄":sections[key]}</button>;
   })}</nav>
  {isRecordSection&&<nav aria-label="健康紀錄分類" className="flex flex-wrap gap-1">
   {availableRecords.map(key=><button key={key} type="button" className={control} aria-pressed={active===key}
    onClick={()=>chooseSection(key)}>{sections[key]}</button>)}
  </nav>}
  {error&&<p role="alert">{error}</p>}
  {active==="overview"&&<>
   <div className="grid items-start gap-2 sm:grid-cols-2 xl:grid-cols-3">
    {order.filter(kind=>enabled(kindGroup[kind])&&visibleBlock(kind)).map(kind=>{
     const Icon=icons[kind], group=kind==="water"||kind==="meal"?"diet":kind;
     const metric=kind==="body"?latest(safe,bodyMetric,day):metricValue(kind,dayRows,day);
     const target=kind==="body"?"body":kind==="water"||kind==="meal"?"diet":"activity";
     const inCard=(key:string)=>kind==="water"?key==="water":kind==="meal"?key!=="water"&&metricGroup(key)==="diet":metricGroup(key)===group;
     const trend=Array.from({length:7},(_,index)=>{
      const date=civilAdvance(day,"day",index-6);
      return metricValue(kind,byDay.get(date)??[],date);
     });
     const peak=Math.max(1,...trend.map(point=>point??0));
     return <section key={kind} className={surface+" grid min-w-0 gap-2 "+(kind==="water"?"border-emerald-600/35":"")}>
      <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 font-semibold"><Icon size={17} className="text-emerald-700 dark:text-emerald-400"/>{overviewLabels[kind]}</h3>
       <button type="button" className="min-h-11 px-2 text-xs hover:underline" onClick={()=>{setFoodLibrary(false);setTab(target);}}>詳細</button></div>
      <p className="text-xl font-semibold tabular-nums">{kind==="water"?waterValue(metric):kind==="body"&&bodyMetric==="weight"?displayWeight(metric):
       value(metric,kind==="meal"?"kcal":kind==="exercise"?"分鐘":kind==="sleep"?"小時":kind==="body"&&bodyEntry&&primaryMeasurement?measurementUnit(bodyEntry,primaryMeasurement):"")}</p>
      {kind==="water"&&lastWater&&<p className="text-xs opacity-75">最近飲水 {str(lastWater,"time")} · {waterValue(num(lastWater.data,"amount"))}</p>}
      {kind==="meal"&&summary.nutrients.kcal.missing>0&&<p className="text-xs">部分食品未填熱量</p>}
      {kind==="meal"&&<p className="text-xs opacity-75">{Object.entries(nutrition).filter(([key])=>key!=="kcal").flatMap(([key,name])=>{
       const entry=summary.nutrients[key];
       return entry.amount===null?[]:[name+" "+value(entry.amount)+(entry.missing?"（部分）":"")];
      }).slice(0,3).join(" · ")}</p>}
      {kind==="meal"&&dayRows.filter(row=>row.kind==="meal").map(row=><p key={row.id} className="text-xs opacity-75">{str(row,"meal")} · {str(row,"title")}</p>)}
      {kind==="exercise"&&summary.sessions!==null&&<p className="text-xs opacity-75">{summary.sessions} 次運動</p>}
      {kind==="body"&&bodyEntry&&<p className="text-xs opacity-75">{primaryMeasurement?.name} · {dayOf(bodyEntry)}</p>}
      {kind==="sleep"&&dayRows.filter(row=>row.kind==="sleep").map(row=><p key={row.id} className="text-xs opacity-75">{str(row,"start").replace("T"," ")} 至 {str(row,"end").replace("T"," ")}{row.data.quality!==undefined?" · 品質 "+str(row,"quality")+"/5":""}</p>)}
      {enabled("goal")&&privacy.overviewTargets!==false&&safe.filter(row=>row.kind==="goal"&&row.data.paused!==true&&inCard(str(row,"metric"))&&str(row,"date")<=day&&str(row,"until")>=day).map(row=>{
       const ratio=progress(safe,row,day).ratio;
       return <div key={row.id} className="text-xs"><p>{str(row,"title")} · 目標 {kind==="water"?waterValue(num(row.data,"target")):str(row,"target")}</p>
        {ratio!==null&&<progress aria-label={str(row,"title")} max={100} value={ratio} className="w-full accent-emerald-600"/>}
        {kind==="water"&&metric!==null&&["increase","minimum","cumulative"].includes(str(row,"mode"))&&<p>尚差 {waterValue(Math.max(0,Number(row.data.target)-metric))}</p>}</div>;
      })}
      {privacy.overviewTrends!==false&&trend.filter(point=>point!==null).length>=2&&<div role="img" aria-label="近七日趨勢" className="flex h-5 items-end gap-1">
       {trend.map((point,index)=><span key={index} className="w-2 rounded-sm bg-emerald-600/60" style={{height:point===null?0:Math.max(8,point/peak*100)+"%"}}/>)}</div>}
      {kind==="water"&&quick(kind)?waterActions:kind!=="water"&&quick(kind)&&element("新增"+labels[kind],()=>start(kind,{},kind==="body"&&bodyMetric?{metric:bodyMetric}:undefined))}
     </section>;
    })}
   </div>
   {visibleBlock("recent")&&<section className={surface+" space-y-2"}><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">近期紀錄</h3>
    {element(allRecords?"收合紀錄":"查看全部紀錄",()=>setAllRecords(!allRecords))}</div>
    {[...new Set(recent.map(dayOf))].map(date=><section key={date}><h4 className="text-xs opacity-75">{localDay(date)}</h4>
     <ul className="divide-y divide-[var(--color-border)]">{recent.filter(row=>dayOf(row)===date).map(row=>{
      const Icon=icons[row.kind as keyof typeof icons]??Activity;
      return <li key={row.id}><button type="button" onClick={()=>setEdit(row)} className="flex min-h-11 w-full items-center gap-2 text-left">
       <Icon size={16}/><span className="min-w-0 flex-1 truncate">{str(row,"title")||labels[row.kind as Entry]} {row.kind==="meal"&&str(row,"meal")}</span>
       <span className="text-xs opacity-75">{str(row,"time")||str(row,"end").slice(11)}</span><strong className="text-sm">{historyLabel(row)}</strong>
      </button></li>;
     })}</ul></section>)}
    {!recent.length&&<p>尚無紀錄</p>}{allRecords&&history.length>historyLimit&&element("顯示更多",()=>setHistoryLimit(historyLimit+30))}
   </section>}
  </>}
  {active==="analysis"&&<>
   <nav aria-label="分析分類" className="flex flex-wrap gap-1">
    {Object.entries(analysisGroups).filter(([key])=>enabled(analysisGroup(key))).map(([key,label])=>
     <button key={key} type="button" className={control} aria-pressed={selectedAnalysis===key} onClick={()=>setAnalysisView(key)}>{label}</button>)}
   </nav>
   {period===0&&<div className="flex flex-wrap gap-2">
    <OutlinedField label={"開始日期"}><input type="date" className={control} value={custom.from} onChange={event=>setCustom({...custom,from:event.target.value})}/></OutlinedField>
    <OutlinedField label={"結束日期"}><input type="date" className={control} value={custom.to} onChange={event=>setCustom({...custom,to:event.target.value})}/></OutlinedField>
   </div>}
   <p className="text-sm">{period===0&&!customValid?"請選擇有效起訖日期":localDay(from)+" 至 "+localDay(rangeEnd)}</p>
   {(period!==0||customValid)&&(selectedAnalysis==="physiology"?(()=>{
    const records=safe.filter(row=>row.kind==="cycle"&&dayOf(row)<to&&(str(row,"until")|| (row.data.recordMode==="ongoing"?today:dayOf(row)))>=from);
    const groups=[...new Set(records.map(physiologyId))];
    return <section className={surface}><h3 className="font-semibold">生理紀錄基本統計</h3>
     {!groups.length&&<p>尚無紀錄</p>}
     {groups.map(id=>{
      const matching=records.filter(row=>physiologyId(row)===id);
      const lengths=matching.filter(row=>row.data.until||row.data.recordMode==="single").map(row=>dayDistance(dayOf(row),str(row,"until")||dayOf(row))+1);
      return <div className="py-2" key={id}><p>{catalog(privacy,"physiology").find(item=>item.id===id)?.name??(id==="period"?"經期":str(matching[0],"categoryName"))} · {matching.length} 次 · 平均 {value(lengths.length?lengths.reduce((a,b)=>a+b,0)/lengths.length:null,"天")}</p>
       <p className="text-sm">{matching.map(row=>dayOf(row)+(row.data.until?" 至 "+str(row,"until"):row.data.recordMode==="ongoing"?" 起，持續中":"")).join("、")}</p></div>;
     })}
    </section>;
   })():<section className={surface+" space-y-3"}>
    <OutlinedField label={"趨勢指標"}><select className={control} value={analysisMetric} onChange={event=>chooseMetric(event.target.value)}>
     {recentTrends.some(key=>Object.entries(analysisMetrics).some(([group,keys])=>enabled(analysisGroup(group))&&keys.includes(key)))&&
      <optgroup label="近期選取">{recentTrends.filter(key=>Object.entries(analysisMetrics).some(([group,keys])=>
       enabled(analysisGroup(group))&&keys.includes(key))).map(key=><option key={key} value={key}>{analysisLabel(key)}</option>)}</optgroup>}
     {enabled("body")&&overviewMeasurements.length>0&&<optgroup label="常用身體指標">{overviewMeasurements.map(item=>
      <option key={item.id} value={item.id}>{measurementLabel(item)}</option>)}</optgroup>}
     {Object.entries(analysisMetrics).filter(([group])=>enabled(analysisGroup(group))).map(([group,keys])=>
      <optgroup key={group} label={analysisGroups[group]}>{keys.map(key=><option key={key} value={key}>{analysisLabel(key)}</option>)}</optgroup>)}
    </select></OutlinedField>
    {selectedAnalysis==="sleep"&&<p>平均睡眠 {value(summary.sleep,"小時")}</p>}
    {selectedAnalysis==="care"&&careLogs.length>0&&(()=>{
     const assessable=careLogs.filter(row=>row.data.status!=="cancelled");
     const completed=assessable.filter(row=>row.data.status==="taken").length;
     return <p>照護完成 {completed} ／ {assessable.length} 筆可評估回報
      {assessable.length?" · "+Math.round(completed/assessable.length*100)+"%":""}</p>;
    })()}
    {selectedAnalysis==="nutrition"&&summary.nutrients[analysisMetric]?.missing>0&&<p>期間有 {summary.nutrients[analysisMetric].missing} 個食品缺少此營養數值。</p>}
    {selectedAnalysis==="body"&&(()=>{
     const points=analysisPoints.flatMap(point=>point.amount??[]);
     if(!points.length)return null;
     const unit=measurements.find(item=>item.id===analysisMetric)?.unit;
     return <p>最新 {value(points.at(-1)!,unit)} · 期間平均 {value(points.reduce((sum,point)=>sum+point,0)/points.length,unit)}
      {points.length>1?" · 期間變化 "+value(points.at(-1)!-points[0],unit):""}</p>;
    })()}
    {renderSeries(analysisPoints)}
    {selectedAnalysis==="body"&&<div className="space-y-2 border-t border-[var(--color-border)] pt-2">
     <OutlinedField label={"比較指標"}><select className={control} value={comparisonMetric===analysisMetric?"":comparisonMetric} onChange={event=>setComparisonMetric(event.target.value)}>
      <option value="">選擇比較指標</option>{availableMeasurements.filter(item=>item.id!==analysisMetric).map(item=><option key={item.id} value={item.id}>{measurementLabel(item)}</option>)}
     </select></OutlinedField>
     {comparisonMetric&&comparisonMetric!==analysisMetric&&availableMeasurements.some(item=>item.id===comparisonMetric)&&renderSeries(series(comparisonMetric),measurementLabel(availableMeasurements.find(item=>item.id===comparisonMetric)!))}
    </div>}
   </section>)}
   {enabled("goal")&&<section className="space-y-2"><h3 className="font-semibold">健康目標</h3>
    {knownGoals.length>0&&<p>期末已達成 {knownGoals.filter(ratio=>ratio===100).length} ／ {knownGoals.length} 項可評估目標</p>}
    {element("管理健康目標",()=>manage("goal"))}<GoalList rows={safe} day={rangeEnd} open={()=>manage("goal")}/>
   </section>}
  </>}
  {active==="body"&&<nav aria-label="身體檢視" className="flex flex-wrap gap-1">
   {([["metrics","身體指標"],["history","測量紀錄"],["physiology","生理紀錄"]] as const).filter(([key])=>enabled(key==="physiology"?"cycle":"body")).map(([key,label])=>
    <button type="button" className={control} aria-pressed={bodyView===key} key={key} onClick={()=>{setBodyView(key);setHistoryLimit(30);}}>{label}</button>)}
  </nav>}
  {active==="body"&&bodyView==="metrics"&&enabled("body")&&<>
   {element("管理健康指標",()=>manage("measurements"))}
   {bodyGroups.map(group=>{
    const items=availableMeasurements.filter(item=>item.category===group);
    return items.length>0&&<section className={surface+" space-y-2"} key={group}><h3 className="font-semibold">{group}</h3>
     <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{items.map(item=>{
      const row=latestMeasurement(safe,item.id,today);
      const amount=row?num(row.data,item.id):null;
      const unit=row?measurementUnit(row,item):item.unit;
      if(amount===null)return <div key={item.id}>{element("記錄"+item.name,()=>start("body",{}, {metric:item.id}))}</div>;
      return <div key={item.id} className="min-w-0"><p><span style={{color:item.color}} aria-hidden>●</span> {item.name}</p>
       <p className="font-semibold">{amount.toFixed(item.precision??2)+" "+unit}</p>
       {row&&<p className="text-sm">{dayOf(row)} {str(row,"time")}</p>}
       {row&&(()=>{
        const prior=latestMeasurement(safe.filter(record=>record.id!==row.id&&
         (!str(record,"unit_"+item.id)||measurementUnit(record,item)===unit)),item.id,today);
        const previous=prior?num(prior.data,item.id):null;
        return previous!==null&&amount!==null?<p className="text-xs">較前次 {amount>=previous?"+":""}{value(amount-previous,unit)}</p>:null;
       })()}
       <div className="flex flex-wrap gap-1">{element("記錄"+item.name,()=>start("body",{}, {metric:item.id}))}
        {row&&element("紀錄",()=>{setMeasurementFilter(item.id);setBodyView("history");})}
        {row&&element("趨勢",()=>{chooseMetric(item.id);setTab("analysis");})}
        {enabled("goal")&&element("設定目標",()=>{manage("goal");start("goal",{metric:item.id,mode:"exact",baseline:undefined});})}</div>
      </div>;
     })}</div></section>;
   })}
   <section className={surface}><h3 className="font-semibold">BMI</h3><p>{value(bmi(safe,today))}</p>
    {bmi(safe,today)!==null&&<p className="text-sm">依身高（{dayOf(latestMeasurement(safe,"height",today)!)}）及體重（{dayOf(latestMeasurement(safe,"weight",today)!)}）計算。</p>}</section>
   <RestingEnergyEstimate height={latest(safe,"height",today)} weight={latest(safe,"weight",today)}/>
  </>}
  {active==="body"&&bodyView==="history"&&enabled("body")&&<>
   <OutlinedField label="篩選測量指標"><select aria-label="篩選測量指標" className={control} value={measurementFilter} onChange={event=>{setMeasurementFilter(event.target.value);setHistoryLimit(30);}}>
    <option value="">全部指標</option>{measurements.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></OutlinedField>
   {list("body",row=><p>{dayOf(row)} {str(row,"time")} · {measurements.filter(item=>num(row.data,item.id)!==null).map(item=>item.name+" "+num(row.data,item.id)+" "+measurementUnit(row,item)).join(" ・")}</p>,false,row=>!measurementFilter||num(row.data,measurementFilter)!==null)}
  </>}
  {active==="body"&&bodyView==="physiology"&&enabled("cycle")&&<PhysiologyView rows={safe} settings={privacy} day={day} today={today} open={setEdit}
   finish={row=>{setEditorOptions({finish:true});setEdit(row);}} busy={busy} manage={()=>manage("physiology")}/>}
  {active==="diet"&&<div className="flex flex-wrap gap-2">
   {element(foodLibrary?"返回飲食紀錄":"個人食品庫",()=>{setQuery("");setHistoryLimit(30);setFoodLibrary(!foodLibrary);})}
   {!foodLibrary&&element(mealHistory?"關閉歷史餐點":"查看歷史餐點",()=>setMealHistory(!mealHistory))}
  </div>}
  {active==="diet"&&!foodLibrary&&<>
   <dl className={surface+" grid grid-cols-2 gap-3 sm:grid-cols-4"}>{Object.entries(nutrition).filter(([key])=>["kcal","protein","carbs","lipid"].includes(key)||privacy["nutrient_"+key]===true).map(([key,label])=><div key={key}><dt>{label}</dt><dd>{value(summary.nutrients[key].amount)}{summary.nutrients[key].missing?"（"+summary.nutrients[key].missing+" 項未填）":""}</dd></div>)}</dl>
   {mealHistory?<section className={surface}><h3 className="font-semibold">歷史餐點</h3>
    {list("meal",row=><p>{dayOf(row)} · {str(row,"meal")} · {row.data.items?.map(item=>item.title).join("、")} {element("複製到所選日",()=>start("meal",{...row.data,date:day,time:new Date().toTimeString().slice(0,5)}))}</p>,true,row=>dayOf(row)<day)}
   </section>:<>
    {[...new Set([...mealTypes,...dayRows.filter(row=>row.kind==="meal").map(row=>str(row,"meal")||"未分類")])].map(meal=>{
     const atMeal=(row:HealthRecord)=>(str(row,"meal")||"未分類")===meal;
     const current=dayRows.filter(row=>row.kind==="meal"&&atMeal(row));
     const previous=safe.filter(row=>row.kind==="meal"&&dayOf(row)===civilAdvance(day,"day",-1)&&atMeal(row));
     return <section className="border-b border-[var(--color-border)] py-2" key={meal}><div className="flex flex-wrap items-center gap-2">
      <h3 className="mr-auto font-semibold">{meal}</h3>{element("新增"+meal,()=>start("meal",{meal,mealPreset:true,title:meal}))}
      {previous.length>0&&element("複製昨日"+meal,()=>start("meal",{title:meal,meal,mealPreset:true,items:previous.flatMap(row=>row.data.items??[])}))}
      {current.length>0&&element("儲存整餐為範本",()=>start("recipe",{title:meal,items:current.flatMap(row=>row.data.items??[])}))}
     </div>
     {current.length>0&&list("meal",row=><div><p>{str(row,"time")} · {row.data.items?.map(item=>item.title).join("、")}</p>
      <p>{value(totals([row],day, to).nutrients.kcal.amount,"kcal")}</p>
      {element("複製餐點",()=>start("meal",{...row.data,date:day,time:new Date().toTimeString().slice(0,5)}))}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {row.data.image&&<img alt="餐點紀錄" className="max-h-32 rounded-lg object-cover" src={str(row,"image")}/>}</div>,false,row=>(str(row,"meal")||"未分類")===meal)}
     </section>;
    })}
   </>}
   <section className={surface+" space-y-2"}><h3 className="font-semibold">飲水 · {waterValue(summary.water)}</h3>
    {waterActions}{list("water",row=><p>{str(row,"time")} · {waterValue(num(row.data,"amount"))}</p>)}</section>
  </>}
  {active==="diet"&&foodLibrary&&<>
   <nav aria-label="食品庫檢視" className="flex flex-wrap gap-1">{Object.entries({all:"全部食品",favorite:"常用食品",recent:"最近使用",recipe:"餐點範本"}).map(([key,label])=>
    <button key={key} type="button" className={control} aria-pressed={foodView===key} onClick={()=>{setFoodView(key);setHistoryLimit(30);}}>{label}</button>)}</nav>
   <OutlinedField label={"搜尋名稱或品牌"}><input type="search" className={control} value={query} onChange={event=>setQuery(event.target.value)}/></OutlinedField>
   {foodView==="recipe"?list("recipe",row=><p>{row.data.archived?"已封存 · ":""}{row.data.items?.length} 個項目</p>,true):
    list("food",row=><p>{[str(row,"brand"),str(row,"category"),row.data.archived?"已封存":""].filter(Boolean).join(" · ")} {value(num(row.data,"kcal"),"kcal")} ／{num(row.data,"basis")??(row.data.unit==="份"?1:100)} {str(row,"unit")}</p>,true,row=>
     foodView==="all"||!row.data.archived&&(foodView==="favorite"?row.data.favorite===true:safe.some(meal=>meal.kind==="meal"&&dayOf(meal)>=civilAdvance(today,"day",-29)&&dayOf(meal)<=today&&meal.data.items?.some(item=>item.foodId===row.id||!item.foodId&&item.title===row.data.title))))}
  </>}
  {active==="activity"&&<nav aria-label="活動與休息檢視" className="flex flex-wrap gap-1">
   {([["all","活動摘要"],["exercise","運動"],["sleep","睡眠"]] as const).filter(([key])=>key==="all"||enabled(key)).map(([key,label])=>
    <button key={key} type="button" className={control} aria-pressed={activityView===key} onClick={()=>setActivityView(key)}>{label}</button>)}
  </nav>}
  {active==="activity"&&activityView!=="sleep"&&enabled("exercise")&&<>{goalFor("exercise")}
   {activityView==="exercise"&&<div className="flex flex-wrap gap-2">
    <OutlinedField label={"篩選運動名稱"}><input type="search" className={control} value={query} onChange={event=>setQuery(event.target.value)}/></OutlinedField>
    {element("管理運動類型",()=>manage("workouts"))}</div>}
   {activityView==="all"&&<dl className={surface+" grid grid-cols-2 gap-3 sm:grid-cols-4"}>
    <div><dt>步數</dt><dd>{value(summary.steps,"步")}</dd></div>
    <div><dt>活動距離</dt><dd>{displayDistance(summary.activityDistance)}</dd></div>
    <div><dt>運動時間</dt><dd>{value(summary.minutes,"分鐘")}</dd></div>
    <div><dt>活動消耗熱量（手動）</dt><dd>{value(summary.activityKcal,"kcal")}</dd></div>
   </dl>}
   {activityView==="all"&&summary.period.some(row=>row.kind==="activity")&&list("activity",row=><p>{dayOf(row)} · {value(num(row.data,"steps"),"步")} · {displayDistance(num(row.data,"distance"))} · {value(num(row.data,"kcal"),"kcal")}</p>)}
   {activityView==="exercise"&&<div className={surface}>完成 {value(summary.sessions,"次")} ・{value(summary.minutes,"分鐘")} ・{displayDistance(summary.distance)}</div>}
   {activityView==="exercise"&&safe.some(row=>row.kind==="plan")&&<section><h3 className="font-semibold">既有運動計畫</h3>{list("plan",row=><div className="space-y-2"><p>{dayOf(row)} · {str(row,"time")} · 預計 {str(row,"minutes")} 分鐘{row.data.weekdays?" · 每週 "+str(row,"weekdays").split("").map(value=>"日一二三四五六"[Number(value)]).join("、"):""}</p>
    {planOn(row,day)&&!dayRows.some(item=>item.kind==="exercise"&&item.data.planId===row.id)&&element("記錄實際完成",()=>start("exercise",{title:row.data.title,time:row.data.time,task:row.data.task,planId:row.id}))} {taskLink(row)}</div>,true)}</section>}
   {list("exercise",row=><div><p>{dayOf(row)} {str(row,"time")} · {str(row,"minutes")} 分鐘{row.data.distance!==undefined?" · "+row.data.distance+" km":""}{row.data.lift!==undefined?" · "+row.data.lift+" kg":""}</p>{Array.isArray(row.data.training)&&<p>{(row.data.training as TrainingSet[]).map(item=>item.movement+" "+item.weight+" kg × "+item.reps).join("、")}</p>}
    {taskLink(row)}</div>)}
  </>}
  {active==="activity"&&activityView!=="exercise"&&enabled("sleep")&&<>{goalFor("sleep")}<div className={surface}>期間平均 {value(summary.sleep,"小時")}</div>
   {(()=>{
    const nights=summary.period.filter(row=>row.kind==="sleep"&&!row.data.nap).sort((a,b)=>Number(b.data.endAt)-Number(a.data.endAt));
    const wakeMinutes=nights.map(row=>str(row,"end").slice(11).split(":").map(Number)).filter(parts=>parts.length===2).map(([hour,minute])=>hour*60+minute);
    const baseline=wakeMinutes[0];
    const typicalDeviation=wakeMinutes.length>1?wakeMinutes.slice(1).reduce((total,minute)=>{
     const difference=Math.abs(minute-baseline);return total+Math.min(difference,1440-difference);
    },0)/(wakeMinutes.length-1):null;
    return <p>最近睡眠 {nights[0]?str(nights[0],"start")+" 至 "+str(nights[0],"end"):"尚無紀錄"}{typicalDeviation!==null?" · 起床時間相對最近一筆平均差 "+value(typicalDeviation,"分鐘"):""}</p>;
   })()}
   {list("sleep",row=><p>{row.data.nap?"午睡":"睡眠"} · {str(row,"start")} 至 {str(row,"end")} · {value(duration(row),"小時")}{row.data.quality!==undefined?" · 品質 "+str(row,"quality")+"/5":""}</p>)}</>}
  {active==="medication"&&<>
   <nav aria-label="照護檢視" className="flex flex-wrap gap-1">
    {([["today","所選日照護"],["plans","照護計畫"],["history","歷史紀錄"]] as const).map(([key,label])=>
     <button key={key} type="button" className={control} aria-pressed={careView===key} onClick={()=>setCareView(key)}>{label}</button>)}
   </nav>
   {goalFor("medication")}
   {careView==="today"&&<>
    <h3 className="font-semibold">所選日執行進度</h3>
    {(()=>{
     const slots=safe.filter(row=>medicationDue(row,day)).flatMap(row=>medicationTimes(row.data).map(time=>scheduledDose(safe,row,day,time))).filter(row=>row?.data.status!=="cancelled");
     return slots.length?<p>{slots.filter(row=>row?.data.status==="taken").length} ／ {slots.length} 項完成</p>:<p>當日無預定照護。</p>;
    })()}
    {list("medication",row=>{
     const due=medicationDue(row,day),stock=medicationStock(row,safe);
     const state=medicationState(row,day);
     const wasDue=state!=="active"&&medicationDue({...row,data:{...row.data,lifecycle:[]}},day);
     const slots=due||wasDue?medicationTimes(row.data):row.data.frequency==="asNeeded"&&state==="active"?[""]:[];
     return <div className="space-y-1"><p>{str(row,"quantity")} {str(row,"unit")} · {str(row,"meal")}</p>
      {stock!==null&&<p>剩餘庫存 {value(stock,str(row,"unit"))}{stock<=0?" · 庫存不足":""}</p>}
      {slots.map(time=>{
       const dose=time?scheduledDose(safe,row,day,time):undefined;
       return <div key={time} className="flex flex-wrap items-center gap-2">
        {time&&<span>{time} · {wasDue&&!dose?"已取消":careStatus(dose,time)}</span>}
        {(!wasDue||dose)&&element(dose?"查看當日服用紀錄":"新增服用紀錄",()=>openDose(row,time,dose))}
       </div>;
      })}
     </div>;
    },true,row=>medicationDue({...row,data:{...row.data,lifecycle:[]}},day)||row.data.frequency==="asNeeded"&&medicationState(row,day)==="active"&&day>=str(row,"date")&&(!row.data.until||day<=str(row,"until")))}
   </>}
   {careView==="plans"&&list("medication",row=>{
    const state=medicationState(row,today),stock=medicationStock(row,safe),expiry=str(row,"expiry");
    return <div className="space-y-1">
     <p>{str(row,"date")} 起{row.data.until?" 至 "+str(row,"until"):""} · {{active:"進行中",paused:"暫停",ended:"已終止"}[state]}</p>
     <p>{str(row,"quantity")} {str(row,"unit")} · {medicationTimes(row.data).filter(Boolean).join("、")}</p>{taskLink(row)}
     {stock!==null&&<p>剩餘庫存 {value(stock,str(row,"unit"))}</p>}
     {expiry&&<p>有效期限 {expiry}{expiry<today?" · 已到期":expiry<=civilAdvance(today,"day",7)?" · 即將到期":""}</p>}
     {state!=="ended"&&<div className="flex flex-wrap gap-1">
      {state==="paused"?element("恢復計畫",()=>void changeCare(row,"active")):element("暫停計畫",()=>void changeCare(row,"paused"))}
      {element("終止計畫",()=>void changeCare(row,"ended"))}
      {str(row,"date")<=today&&(!row.data.until||str(row,"until")>today)&&element("修改未來計畫",()=>startFuturePlan(row))}
     </div>}
    </div>;
   },true)}
   {careView==="history"&&<><h3 className="font-semibold">歷史服用紀錄</h3>
    {list("dose",row=><p>{str(row,"date")} · {careStatus(row)} · {str(row,"actual").replace("T"," ")}{doseIsDuplicate(row,safe)?" · 同時段重複，未計入庫存":""}</p>,true)}
   </>}
  </>}
  {active==="privacy"&&<div className={surface+" space-y-4"}>
   <OutlinedField label={"健康設定"}><select className={control} value={settingsView} onChange={event=>setSettingsView(event.target.value)}>
    {Object.entries({overview:"總覽配置",...catalogLabels,diet:"飲食與食品管理",water:"飲水設定",sleep:"睡眠設定",goal:"健康目標",integration:"日曆與任務整合",privacy:"隱私與資料管理"}).map(([key,label])=><option value={key} key={key}>{label}</option>)}
   </select></OutlinedField>
   {Object.hasOwn(catalogLabels,settingsView)&&<HealthCatalog owner={owner} key={settingsView} settings={privacy} kind={settingsView as Catalog} save={change} busy={busy}/>}
   {settingsView==="goal"&&<>{element("新增健康目標",()=>start("goal"))}<GoalList rows={safe} day={today} open={setEdit}/></>}
   {settingsView==="water"&&waterActions}
   {settingsView==="sleep"&&<fieldset disabled={busy} className="grid gap-2"><legend>新增睡眠預設</legend>
    <label><input type="checkbox" checked={privacy.sleepNapDefault===true} onChange={event=>void change({sleepNapDefault:event.target.checked})}/> 標記為午睡</label>
   </fieldset>}
   {settingsView==="overview"&&<>
   <fieldset disabled={busy} className="space-y-2"><legend className="font-semibold">總覽配置</legend>
    {Object.entries(overviewLabels).map(([key,label])=><div key={key} className="flex flex-wrap gap-3">
     <label><input type="checkbox" checked={visibleBlock(key as OverviewBlock)} onChange={event=>void change({["overview_"+key]:event.target.checked})}/> 顯示{label}</label>
     {["body","meal","water","exercise","sleep"].includes(key)&&<label><input type="checkbox" checked={quick(key as OverviewBlock)}
      onChange={event=>void change({["quick_"+key]:event.target.checked})}/> 快捷紀錄</label>}
    </div>)}
   </fieldset>
   <fieldset className="flex flex-wrap gap-2"><legend>卡片排列與指標</legend>
    {order.map((key,index)=><button key={key} type="button" className={control} disabled={busy||index===0}
     onClick={()=>{const ordered=[...order];[ordered[index-1],ordered[index]]=[ordered[index],ordered[index-1]];void change({overviewOrder:ordered.join(",")});}}>上移{overviewLabels[key]}</button>)}
    <OutlinedField label={"身體主要指標"}><select className={control} value={bodyMetric} onChange={event=>void change({overviewBodyMetric:event.target.value})}>
     {overviewMeasurements.map(item=><option key={item.id} value={item.id}>{measurementLabel(item)}</option>)}</select></OutlinedField>
    <label><input type="checkbox" checked={privacy.overviewTargets!==false} onChange={event=>void change({overviewTargets:event.target.checked})}/> 顯示目標</label>
    <label><input type="checkbox" checked={privacy.overviewTrends!==false} onChange={event=>void change({overviewTrends:event.target.checked})}/> 顯示趨勢</label>
   </fieldset></>}
   {settingsView==="diet"&&<><form className="flex flex-wrap items-end gap-2" onSubmit={event=>{
    event.preventDefault();const form=new FormData(event.currentTarget);
    void change({mealTypes:String(form.get("mealTypes")).trim()});
   }}>
    <OutlinedField className="grid gap-1" label={"餐別（以頓號分隔）"}><input className={control} name="mealTypes" defaultValue={mealTypes.join("、")}/></OutlinedField>
    <button className={control} disabled={busy}>儲存餐別</button>
   </form>
   {["sugar","sodium","fiber"].map(key=><label key={key} className="mr-3"><input type="checkbox" checked={privacy["nutrient_"+key]===true} onChange={event=>void change({["nutrient_"+key]:event.target.checked})}/> {nutrition[key as keyof typeof nutrition]}</label>)}
   {element("管理食品與餐點範本",()=>{setTab("diet");setFoodLibrary(true);})}</>}
   {settingsView==="privacy"&&<>
   <fieldset disabled={busy} className="flex flex-wrap gap-2"><legend className="font-semibold">顯示單位</legend>
    <OutlinedField className="grid gap-1" label={"體重"}><select className={control} value={String(privacy.weightUnit??"kg")} onChange={event=>void change({weightUnit:event.target.value})}><option>kg</option><option>lb</option></select></OutlinedField>
    <OutlinedField className="grid gap-1" label={"運動距離"}><select className={control} value={String(privacy.distanceUnit??"km")} onChange={event=>void change({distanceUnit:event.target.value})}><option>km</option><option>mi</option></select></OutlinedField>
   </fieldset>
   <fieldset disabled={busy} className="space-y-2"><legend>子功能與跨頁顯示</legend>
    {Object.entries(groups).map(([key,label])=><div key={key} className="flex flex-wrap gap-4">
     <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={enabled(key as Group)} onChange={event=>void change({["off_"+key]:!event.target.checked})}/>啟用{label}</label>
     <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!enabled(key as Group)} checked={enabled(key as Group)&&privacy["share_"+key]===true}
      onChange={event=>void change({["share_"+key]:event.target.checked})}/>允許顯示{label}摘要</label></div>)}
    <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={!enabled("goal")} checked={enabled("goal")&&privacy.habits===true}
     onChange={event=>void change({habits:event.target.checked})}/>在習慣頁顯示已授權的關聯健康目標</label></fieldset>
   {element("匯出我的健康資料",()=>downloadJsonFile("nexus-health-"+day+".json",{version:1,records:rows.map(({id,kind,data,created_at,updated_at})=>({id,kind,data,created_at,updated_at}))}))}
   </>}
   {settingsView==="privacy"&&element("管理日曆與任務整合",()=>setSettingsView("integration"))}
   {settingsView==="integration"&&<fieldset className="flex flex-wrap gap-4"><legend>日曆顯示</legend>{([["cycle","calendarCycle","舊有經期紀錄"],["medication","calendarMedication","服用提醒"],["body","calendar_body","身體數據"],["diet","calendar_diet","飲食飲水"],["sleep","calendar_sleep","睡眠"],["exercise","calendar","運動"]] as const).map(([group,key,label])=><label key={key} className="flex min-h-11 items-center gap-2">
    <input type="checkbox" disabled={busy||!enabled(group)} checked={enabled(group)&&privacy[key]===true} onChange={event=>void change({[key]:event.target.checked})}/>在行事曆顯示{label}</label>)}</fieldset>}
  </div>}
  {shortcut!==undefined&&<ModalDialog dismissOnBackdrop aria-label="飲水快捷容量" busy={busy} onDismiss={()=>void dismissShortcut()} className={surface+" m-auto w-[min(90vw,22rem)] bg-[var(--color-bg)] text-[var(--color-text)]"}>
   <form className="grid gap-3" onSubmit={async event=>{
    event.preventDefault();const amount=Number(new FormData(event.currentTarget).get("amount"));
    if(!Number.isFinite(amount)||amount<0||amount>100000)return;
    if(await change({["waterShortcut"+shortcut]:amount}))setShortcut(undefined);
   }}>
    <label>快捷 {shortcut}（mL）<input className={control+" w-full"} ref={shortcutInput} name="amount" type="number" min="0.01" max="100000" step="any" defaultValue={waterPresets[shortcut-1]||""}/></label>
    <p className="text-xs">留空可清除快捷。</p>{error&&<p role="alert">{error}</p>}<div className="flex gap-2"><button className={control} disabled={busy}>儲存</button><button type="button" className={control} disabled={busy} onClick={()=>void dismissShortcut()}>取消</button></div>
   </form>
  </ModalDialog>}
  {waterManage&&shortcut===undefined&&!edit&&<ModalDialog dismissOnBackdrop aria-label="飲水管理" busy={busy} onDismiss={()=>setWaterManage(false)} className={surface+" m-auto max-h-[85dvh] w-[min(94vw,36rem)] overflow-y-auto bg-[var(--color-bg)] text-[var(--color-text)]"}>
   <div className="grid gap-3"><h2 className="font-semibold">飲水管理</h2>
    <section><h3>飲水目標</h3>{element("管理健康目標",()=>{setWaterManage(false);manage("goal");})}
     <ul className="divide-y divide-[var(--color-border)]">{waterGoals.map(row=><li key={row.id} className="flex flex-wrap items-center gap-1 py-1">
      <span className="flex-1">{str(row,"title")}</span>{element("查看目標",()=>{setWaterManage(false);manage("goal");})}

     </li>)}</ul>
    </section>
    <section><h3>快捷容量</h3><div className="flex gap-1">{waterPresets.map((amount,index)=>
     <button key={index} type="button" className={control} onClick={()=>setShortcut(index+1)}>修改快捷 {index+1}{amount?" · "+waterValue(amount):""}</button>)}</div></section>
    <OutlinedField label={"顯示單位"}><select className={control} value={String(privacy.waterUnit??"mL")} onChange={event=>void change({waterUnit:event.target.value})}><option>mL</option><option>L</option></select></OutlinedField>
    <section><h3>{localDay(day)}飲水紀錄</h3>{list("water",row=><p>{str(row,"time")} · {waterValue(num(row.data,"amount"))}</p>,true,row=>dayOf(row)===day)}</section>
    {element("關閉",()=>setWaterManage(false))}
   </div>
  </ModalDialog>}
  {undo&&<aside className="sticky bottom-0 flex items-center justify-between gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-1 text-sm" role="status">
   {undo.action==="create"?"已記錄":"已刪除"} {str(undo.row,"amount")} ml
   <button type="button" className={control} disabled={busy} onClick={async()=>{
    setBusy(true);
    try{
     if(undo.action==="create"){
      const current=(await repository.readHealth()).find(row=>row.id===undo.row.id);
      if(!current||JSON.stringify(current.data)!==JSON.stringify(undo.row.data))throw Error("飲水紀錄已變更，請由清單編輯。");
      await repository.saveHealth(current,true);
     }else{
      const {row}=undo;
      await repository.saveHealth({...makeHealth(owner,"water",row.data),created_at:row.created_at});
     }
     setUndo(undefined);
    }
    catch(error){setError(error instanceof Error?error.message:String(error));}
    finally{setBusy(false);}
   }}>復原</button>
  </aside>}
  {edit&&edit.kind!=="privacy"&&enabled(kindGroup[edit.kind])&&<HealthEditor key={edit.id} row={edit} rows={safe} tasks={tasks} habits={habits} preferences={privacy} options={editorOptions} today={today} close={()=>{setEdit(undefined);setEditorOptions(undefined);setReplacedPlan(undefined);}} save={async(row,remove)=>{
    if(replacedPlan)await repository.replaceMedication(replacedPlan,row,today);
    else await repository.saveHealth(row,remove);
    if(row.kind==="water"){if(remove)setUndo({row:edit,action:"delete"});else if(!edit.revision)setUndo({row,action:"create"});}
   }}/>}
 </section>;
}
