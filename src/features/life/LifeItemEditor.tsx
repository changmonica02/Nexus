import {useState} from "react";
import type {Page} from "../../lib/types";
import type {ScheduleEvent} from "./syncRecords";
import type {LifeRepository} from "./LifeRepository";
import {LifeItemKindSelect,LifeItemTitle,type LifeItemKind} from "./LifeItemEditorFields";
import {localDateTimeInput} from "../../lib/todoCalendar";
import {control} from "./dashboard/styles";
import ModalDialog from "../../components/ModalDialog";
import {confirmDialog} from "../../lib/confirmDialog";
import {newScheduleEvent} from "./SchedulePanel";
import TaskDetails from "./TaskDetails";

export default function LifeItemEditor({page,event,repository,update,remove,close,advanced}:{
 page?:Page;event?:ScheduleEvent;repository:LifeRepository;
 update:(id:string,patch:Partial<Page>)=>void|Promise<unknown>;
 remove:(id:string)=>void|Promise<unknown>;close:()=>void;advanced?:()=>void;
}){
 const original:LifeItemKind=event?"schedule":"task";
 const [kind,setKind]=useState<LifeItemKind>(original);
 const [title,setTitle]=useState(event?.title??page?.title??"");
 const [start,setStart]=useState(localDateTimeInput(event?.starts_at??page?.task_start_at));
 const [end,setEnd]=useState(event&&event.ends_at!==event.starts_at?localDateTimeInput(event.ends_at):"");
 const [date,setDate]=useState(localDateTimeInput(page?.due_date??event?.starts_at).slice(0,10));
 const [notes,setNotes]=useState(event?.notes??page?.life_schedule?.notes??"");
 const [visible,setVisible]=useState(page?.life_calendar_visible!==false);
 const [draft,setDraft]=useState(page);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const id=page?.id??event!.id;
 const run=async(action:()=>Promise<unknown>)=>{if(busy)return;setBusy(true);setError("");try{await action();close();}catch(e){setError(e instanceof Error?e.message:"儲存失敗");}finally{setBusy(false);}};
 const save=()=>run(async()=>{
  if(!title.trim())throw Error("請輸入名稱");
  if(kind==="schedule"){
   const starts_at=Date.parse(start),ends_at=end?Date.parse(end):starts_at;
   if(!Number.isFinite(starts_at)||!Number.isFinite(ends_at)||ends_at<starts_at)throw Error("請確認起訖時間");
   const value:ScheduleEvent={...(event??newScheduleEvent(page?.workspace_owner_id??null,new Date(starts_at),true)),id,title:title.trim(),starts_at,ends_at,notes,all_day:false};
   if(original==="task"){await repository.convertPlanningItem(id,"schedule",value);}
   else await repository.saveSchedule(value);
  }else{
   if(original==="schedule")await repository.convertPlanningItem(id,"task");
   await update(id,{title:title.trim(),due_date:date?Date.parse(date+"T00:00:00"):null,task_start_at:start?Date.parse(start):null,life_calendar_visible:visible,...(draft?{task_steps:draft.task_steps,priority:draft.priority,task_repeat:draft.task_repeat,task_repeat_day:draft.task_repeat_day}:{})});
  }
 });
 return <ModalDialog dismissOnBackdrop aria-label="事項編輯器" busy={busy} onDismiss={()=>{if(!busy)void confirmDialog({title:"關閉編輯器",message:"要捨棄尚未儲存的修改嗎？"}).then(ok=>{if(ok)close();});}} className="m-auto max-h-[90dvh] w-[min(94vw,38rem)] overflow-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-5 text-[var(--color-text)]">
 <h2 className="mb-4 text-lg font-semibold">編輯事項</h2>
 <fieldset disabled={busy} className="grid gap-3">
 <LifeItemKindSelect value={kind} change={setKind}/>
 <LifeItemTitle value={title} change={setTitle}/>
 {kind==="task"&&!page?.planning_parent&&<label>日期<input type="date" className={control} value={date} onChange={e=>setDate(e.target.value)}/></label>}
 {!page?.planning_parent&&<label>開始時間<input type="datetime-local" className={control} value={start} onChange={e=>setStart(e.target.value)}/></label>}
 {kind==="schedule"&&<><label>結束時間（選填）<input type="datetime-local" className={control} value={end} onChange={e=>setEnd(e.target.value)}/></label><label>備註<textarea className={control} value={notes} onChange={e=>setNotes(e.target.value)}/></label></>}
 {kind==="task"&&draft&&<TaskDetails page={draft} apply={patch=>setDraft({...draft,...patch})}/>}
 {kind==="task"&&<label><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/> 顯示於行事曆</label>}
 {error&&<p role="alert">{error}</p>}
 <div className="flex flex-wrap gap-2"><button className={control} type="button" onClick={()=>void save()}>儲存</button><button className={control} type="button" onClick={close}>取消</button>{advanced&&<button className={control} type="button" onClick={advanced}>更多設定</button>}<button className={control} type="button" onClick={async()=>{if(await confirmDialog({title:"刪除事項",message:"確定刪除此事項？",danger:true}))void run(()=>event?repository.saveSchedule(event,true):Promise.resolve(remove(id)));}}>刪除</button></div>
 </fieldset></ModalDialog>;
}
