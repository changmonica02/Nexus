import {useState,useRef,useEffect} from "react";
import {useUnsavedDraft} from "../dictionary/useUnsavedDraft";
import {discardWorkspaceDraft,readWorkspaceDraft,stashWorkspaceDraft,workspaceKey} from "./workspaceSession";
import type {Page} from "../../lib/types";
import type {ScheduleEvent} from "./syncRecords";
import type {LifeRepository} from "./LifeRepository";
import {LifeItemKindSelect,LifeItemTitle,type LifeItemKind} from "./LifeItemEditorFields";
import {localDateTimeInput} from "../../lib/todoCalendar";
import {control} from "./dashboard/styles";
import ModalDialog from "../../components/ModalDialog";
import {confirmDialog} from "../../lib/confirmDialog";
import {newScheduleEvent,saveScopedSchedule} from "./SchedulePanel";
import {scheduleOccurrence} from "./scheduleRecurrence";

import TaskPlanFields from "./TaskPlanFields";
import {defaultTaskSettings,editTaskPlan,legacyTaskSettings,type TaskSlot,type TaskScope} from "./taskPlan";
import type {ScheduleRule} from "./scheduleRecurrence";

export default function LifeItemEditor({page,event,repository,update,remove,close,advanced,slot,occurrence}:{
 page?:Page;event?:ScheduleEvent;repository:LifeRepository;
 update:(id:string,patch:Partial<Page>)=>void|Promise<unknown>;
 remove:(id:string)=>void|Promise<unknown>;close:()=>void;advanced?:()=>void;slot?:TaskSlot;occurrence?:string;
}){
 const original:LifeItemKind=event?"schedule":"task";
 const [scope,setScope]=useState<TaskScope>((slot&&slot.settings.recurrence.mode!=="once")||(occurrence&&event?.repeat_rule)?"future":"all");
 const [allDay,setAllDay]=useState(event?.all_day??false);
 const [kind,setKind]=useState<LifeItemKind>(original);
 const [title,setTitle]=useState(event?.title??page?.title??"");
 const [start,setStart]=useState(event?.all_day?new Date(event.starts_at).toISOString().slice(0,10)+"T00:00":localDateTimeInput(event?.starts_at??slot?.startsAt??page?.task_plan?.segments.at(-1)?.settings.startsAt??page?.task_start_at));
 const [end,setEnd]=useState(event&&event.ends_at!==event.starts_at?(event.all_day?new Date(event.ends_at).toISOString().slice(0,10)+"T00:00":localDateTimeInput(event.ends_at)):"");
 const [date,setDate]=useState(localDateTimeInput(slot?.dueAt??page?.due_date??event?.starts_at).slice(0,10));
 const [notes,setNotes]=useState(event?.notes??page?.task_plan?.segments.at(-1)?.settings.notes??page?.life_schedule?.notes??"");
 const [settings,setSettings]=useState(()=>slot?.settings??page?.task_plan?.segments.at(-1)?.settings??(page?legacyTaskSettings(page):defaultTaskSettings(new Date(event?.starts_at??Date.now()))));
 const [repeat,setRepeat]=useState<ScheduleRule|null>(event?.repeat_rule??null);
 const [visible,setVisible]=useState(page?.life_calendar_visible!==false);
 const recurring=!!event?.repeat_rule||settings.recurrence.mode!=="once";
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const snapshot=JSON.stringify({kind,title,start,end,date,notes,settings,repeat,allDay,visible,scope});
 const initial=useRef(snapshot);
 const draftKey=useRef(workspaceKey(page?.workspace_owner_id??event?.workspace_owner_id,page?"life.task":"life.schedule",page?.id??event?.id,page?.updated_at??event?.updated_at,slot?.key??occurrence)).current;
 const [recovered]=useState(()=>readWorkspaceDraft<{kind:LifeItemKind;title:string;start:string;end:string;date:string;notes:string;settings:typeof settings;repeat:ScheduleRule|null;allDay:boolean;visible:boolean;scope:TaskScope}>(draftKey));
 useEffect(()=>{if(!recovered)return;setKind(recovered.kind);setTitle(recovered.title);setStart(recovered.start);setEnd(recovered.end);setDate(recovered.date);setNotes(recovered.notes);setSettings(recovered.settings);setRepeat(recovered.repeat);setAllDay(recovered.allDay);setVisible(recovered.visible);setScope(recovered.scope);},[recovered]);
 useUnsavedDraft(snapshot!==initial.current,busy,undefined,draftKey?()=>stashWorkspaceDraft(draftKey,JSON.parse(snapshot)):undefined);
 const saving=useRef(false);
 const basePlan=useRef(page?.task_plan??{segments:[],excluded:[],overrides:{}});
 const currentEvent=useRef(event);
 const id=page?.id??event!.id;
 const deferred=kind!==original||!!slot||!!occurrence||!!event?.repeat_rule||!!repeat||settings.recurrence.mode!=="once";
 const persist=async()=>{
  if(!title.trim())throw Error("請輸入名稱");
  if(kind==="schedule"){
   const parse=(value:string)=>Date.parse(allDay?value.slice(0,10)+"T00:00:00Z":value);
   const starts_at=parse(start),ends_at=end?parse(end):starts_at;
   if(!Number.isFinite(starts_at)||!Number.isFinite(ends_at)||ends_at<starts_at)throw Error("請確認起訖時間");
   const value:ScheduleEvent={...(event??newScheduleEvent(page?.workspace_owner_id??null,new Date(starts_at),true)),id,title:title.trim(),starts_at,ends_at,notes,repeat_rule:repeat,all_day:allDay};
   if(original==="task"){await repository.convertPlanningItem(id,"schedule",value);}
   else {const latest=currentEvent.current??event!;const item=occurrence?scheduleOccurrence(latest,occurrence):undefined;if(item&&latest.repeat_rule)await saveScopedSchedule(repository,latest,item,scope==="all"?"series":scope==="one"?"single":"future",{...value,revision:latest.revision},false);else {await repository.saveSchedule({...value,revision:latest.revision});currentEvent.current=(await repository.readSchedule()).find(row=>row.id===id)??latest;} }
  }else{
   if(original==="schedule")await repository.convertPlanningItem(id,"task");
   const base=basePlan.current;
   const task_plan=editTaskPlan(base,slot,scope,{...settings,notes,anchor:date||settings.anchor,startsAt:null,endsAt:null,dueAt:null});
   await update(id,scope!=="all"?{task_plan}:{title:title.trim(),task_plan,due_date:date?Date.parse(date+"T00:00:00"):null,task_start_at:null,priority:null,life_calendar_visible:visible,});
   basePlan.current=task_plan;
  }
 };
 const save=async(exit=false)=>{if(saving.current)return;if(snapshot===initial.current){if(exit){discardWorkspaceDraft(draftKey);close();}return;}saving.current=true;setBusy(true);setError("");try{await persist();initial.current=snapshot;discardWorkspaceDraft(draftKey);if(exit)close();}catch(e){setError(e instanceof Error?e.message:"儲存失敗");}finally{saving.current=false;setBusy(false);}};
 const dismiss=()=>{if(!saving.current)void save(true);};
 useEffect(()=>{if(deferred||busy||error||snapshot===initial.current||!title.trim())return;const timer=setTimeout(()=>void save(),500);return ()=>clearTimeout(timer);},[snapshot,deferred,busy,error]);
 const run=async(action:()=>Promise<unknown>)=>{if(saving.current)return;saving.current=true;setBusy(true);setError("");try{await action();discardWorkspaceDraft(draftKey);close();}catch(e){setError(e instanceof Error?e.message:"儲存失敗");}finally{saving.current=false;setBusy(false);}};
 return <ModalDialog dismissOnBackdrop aria-label="事項編輯器" busy={busy} onDismiss={dismiss} className="m-auto max-h-[90dvh] w-[min(94vw,30rem)] overflow-hidden flex flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-5 text-[var(--color-text)]">
 <div className="mb-4 flex items-center gap-3"><h2 className="mr-auto text-lg font-semibold">編輯事項</h2><span role="status" className="text-xs opacity-70">{busy?"儲存中":error?"儲存失敗":snapshot===initial.current?"已儲存":deferred?"關閉時自動儲存":"等待儲存"}</span><button type="button" aria-label="關閉編輯器" disabled={busy} onClick={dismiss} className="px-2 text-xl">×</button></div>
 <fieldset disabled={busy} className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain">
 {recurring&&(slot||occurrence)&&<label>套用範圍<select className={control} value={scope} onChange={e=>{setScope(e.target.value as TaskScope);setKind(original);}}><option value="all">整個系列</option><option value="one">僅本次</option><option value="future">本次及後續</option></select></label>}
 {(!recurring||scope==="all")&&!page?.planning_parent&&<LifeItemKindSelect value={kind} change={setKind}/>}
 <LifeItemTitle value={title} change={setTitle}/>
 {kind==="task"&&!page?.planning_parent&&<label className="flex items-center justify-between gap-3">日期<input type="date" className={control} value={date} onChange={e=>setDate(e.target.value)}/></label>}
 {kind==="schedule"&&!page?.planning_parent&&<label className="flex items-center justify-between gap-3">開始時間<input type={kind==="schedule"&&allDay?"date":"datetime-local"} className={control} value={kind==="schedule"&&allDay?start.slice(0,10):start} onChange={e=>setStart(e.target.value)}/></label>}
 {kind==="schedule"&&<><label><input type="checkbox" checked={allDay} onChange={e=>setAllDay(e.target.checked)}/> 全天行程</label><label className="flex items-center justify-between gap-3">結束時間（選填）<input type={allDay?"date":"datetime-local"} className={control} value={allDay?end.slice(0,10):end} onChange={e=>setEnd(e.target.value)}/></label></>}
 
 {kind==="schedule"&&<label className="flex items-center justify-between gap-3">重複週期<select className={control} value={repeat?.frequency??"none"} onChange={e=>setRepeat(e.target.value==="none"?null:{interval:1,weekdays:[],until:"",count:null,zone:Intl.DateTimeFormat().resolvedOptions().timeZone,exceptions:[],overrides:{},...repeat,frequency:e.target.value as ScheduleRule["frequency"]})}><option value="none">不重複</option><option value="day">每日</option><option value="week">每週</option><option value="month">每月</option><option value="year">每年</option></select></label>}
 {kind==="task"&&<TaskPlanFields value={{...settings,notes}} change={value=>{setSettings(value);setNotes(value.notes);}} child={!!page?.planning_parent} single={scope==="one"} compact/>}

 {kind==="task"&&<label><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/> 顯示於行事曆</label>}
 <label className="grid gap-1">備註<textarea rows={2} className={control+" w-full"} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
 {error&&<p role="alert">{error}</p>}
 <div className="flex flex-wrap justify-end gap-2">{advanced&&<button className={control} type="button" onClick={async()=>{if(saving.current)return;await save();if(snapshot===initial.current)advanced();}}>{slot?"本次執行":"開啟完整任務"}</button>}{error&&<><button className={control} type="button" onClick={()=>void save()}>重試</button><button className={control} type="button" onClick={async()=>{if(await confirmDialog({title:"關閉編輯器",message:"要捨棄尚未儲存的修改嗎？"}))close();}}>捨棄變更</button></>}<button className="text-sm text-red-600 px-2 py-2" type="button" onClick={async()=>{if(await confirmDialog({title:"刪除事項",message:"確定刪除此事項？",danger:true}))void run(()=>event?repository.saveSchedule(currentEvent.current??event,true):Promise.resolve(remove(id)));}}>刪除事項</button></div>
 </fieldset></ModalDialog>;
}
