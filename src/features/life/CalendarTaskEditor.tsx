import { LifeItemKindSelect, LifeItemTitle, type LifeItemKind } from "./LifeItemEditorFields";
import { newScheduleEvent } from "./SchedulePanel";
import type { ScheduleEvent } from "./syncRecords";
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "./workspaceSession";
import { OutlinedField } from "../../components/OutlinedField";
import { useState } from "react";
import type { Page, TaskSchedulingFields } from "../../lib/types";
import { localDateTimeInput } from "../../lib/todoCalendar";
import { confirmDialog } from "../../lib/confirmDialog";
import ModalDialog from "../../components/ModalDialog";
import { useUnsavedDraft } from "../dictionary/useUnsavedDraft";
import TaskDetails from "./TaskDetails";
import type { ActionSources } from "./taskLink";
import TaskPlanFields from "./TaskPlanFields";
import { defaultTaskSettings, editTaskPlan, legacyTaskSettings, sameTaskData } from "./taskPlan";
import { control } from "./dashboard/styles";

export default function CalendarTaskEditor({ page, update, remove, open, close, convert }: {
  page: Page; update: (id:string, patch:Partial<Page>)=>void | Promise<unknown>;
  remove:(id:string)=>void | Promise<unknown>; open:()=>void; close:()=>void;
  convert?:(event:ScheduleEvent)=>Promise<unknown>;
}) {
  const draftKey = workspaceKey(page.workspace_owner_id, "life.task", page.id, page.updated_at);
  const finish = () => { discardWorkspaceDraft(draftKey); close(); };
  const [draft,setDraft]=useState(() => readWorkspaceDraft<Page>(draftKey) ?? page), [busy,setBusy]=useState(false), [error,setError]=useState("");
  const dirty=JSON.stringify(draft)!==JSON.stringify(page);
  useUnsavedDraft(dirty,busy,undefined,draftKey ? () => stashWorkspaceDraft(draftKey,draft) : undefined);
  const dismiss=async()=>{if(!busy&&(!dirty||await confirmDialog({title:"捨棄修改",message:"要捨棄任務的修改嗎？"})))finish();};
  const save=async()=>{
    if(busy||!draft.title.trim())return;
    setBusy(true);setError("");
    const fields=['title','due_date','task_start_at','priority','task_steps','task_repeat','task_repeat_day','life_calendar_visible'] as const;
    const patch=Object.fromEntries(fields.filter(key=>draft[key]!==page[key]).map(key=>[key,key==='title'?draft.title.trim():draft[key]]));
    try {await update(page.id,patch);finish();}
    catch(error){setError(error instanceof Error?error.message:"儲存失敗，請重試");}
    finally{setBusy(false);}
  };
  return <ModalDialog dismissOnBackdrop aria-label="編輯任務" busy={busy} onDismiss={()=>void dismiss()} className="m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-5 text-[var(--color-text)] backdrop:bg-black/40">
    <h2 className="mb-4 text-xl font-semibold">編輯任務</h2>
    <fieldset disabled={busy} className="grid min-w-0 gap-3">
      <OutlinedField className="grid gap-1" label={"名稱"}><input required maxLength={500} className={control} value={draft.title} onChange={event=>setDraft({...draft,title:event.target.value})}/></OutlinedField>
      <OutlinedField className="grid gap-1" label={"截止日期"}><input type="datetime-local" className={control} value={localDateTimeInput(draft.due_date)} onChange={event=>setDraft({...draft,due_date:event.target.value?new Date(event.target.value).getTime():null})}/></OutlinedField>
      <label className="flex items-center gap-2"><input type="checkbox" checked={draft.life_calendar_visible!==false} onChange={event=>setDraft({...draft,life_calendar_visible:event.target.checked})}/>顯示於行事曆</label>
      <TaskDetails page={draft} apply={patch=>setDraft({...draft,...patch})}/>
      {error&&<p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={control} disabled={!draft.title.trim()} onClick={()=>void save()}>儲存</button>
        <button type="button" className={control} onClick={()=>void dismiss()}>取消</button>
        {convert&&!page.planning_parent&&<button type="button" className={control} disabled={!draft.title.trim()||draft.task_start_at==null} onClick={async()=>{setBusy(true);setError("");try{const event=newScheduleEvent(page.workspace_owner_id??null,new Date(draft.task_start_at!),true);await convert({...event,id:page.id,title:draft.title.trim(),ends_at:event.starts_at});finish();}catch(error){setError(String(error));}finally{setBusy(false);}}}>轉為行程（須設定開始時間）</button>}
        {!page.completed&&<button type="button" className={control} onClick={async()=>{
          setBusy(true);setError("");
          try {
            const task_plan=editTaskPlan({segments:[],excluded:[],overrides:{}},undefined,"all",legacyTaskSettings(draft));
            await update(page.id,{title:draft.title,task_plan,task_repeat:null,task_repeat_day:null,due_date:draft.due_date});
            finish();
          } catch(error) {setError(String(error));}
          finally {setBusy(false);}
        }}>使用完整週期設定</button>}
        <button type="button" className={control} onClick={async()=>{if(!dirty||await confirmDialog({title:"捨棄修改",message:"要捨棄目前修改並開啟完整任務嗎？"})){finish();open();}}}>開啟完整任務</button>
        <button type="button" className={control} onClick={async()=>{
          if(!await confirmDialog({title:"刪除任務",message:`確定將「${page.title}」移至垃圾桶？`,danger:true}))return;
          setBusy(true);setError("");try{await remove(page.id);finish();}catch(error){setError(String(error));}finally{setBusy(false);}
        }}>刪除任務</button>
      </div>
    </fieldset>
  </ModalDialog>;
}

export function NewCalendarTask({ date, owner, create, close, startTracking = false, sources, createSchedule }: {
  date: Date;
  owner: string | null;
  create: (title: string, due: number | null, fields?: TaskSchedulingFields) => void | Promise<unknown>;
  close: () => void;
  startTracking?: boolean;
  createSchedule?: (event:ScheduleEvent)=>Promise<unknown>;
  sources?:ActionSources;
}) {
  const draftKey = workspaceKey(owner, "life.newTask", date.getTime(), startTracking);
  const [temporary] = useState(() => readWorkspaceDraft<{ title: string; settings: ReturnType<typeof defaultTaskSettings>; details: TaskSchedulingFields }>(draftKey));
  const [title, setTitle] = useState(temporary?.title ?? "");
  const [kind,setKind]=useState<LifeItemKind>("task");
  const [schedule]=useState(()=>newScheduleEvent(owner,date));
  const [start,setStart]=useState(localDateTimeInput(schedule.starts_at));
  const [end,setEnd]=useState("");
  const [notes,setNotes]=useState("");
  const [initial] = useState(() => ({...defaultTaskSettings(date), tracking:startTracking}));
  const [settings,setSettings] = useState(temporary?.settings ?? initial);
  const [details,setDetails]=useState<TaskSchedulingFields>(temporary?.details ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = !!title.trim() || !sameTaskData(settings,initial)||Object.keys(details).length>0;
  useUnsavedDraft(dirty, busy, undefined, draftKey ? () => stashWorkspaceDraft(draftKey,{title, settings, details}) : undefined);
  const finish = () => { discardWorkspaceDraft(draftKey); close(); };
  const dismiss = async () => {
    if (!busy && (!dirty || await confirmDialog({ title: "捨棄修改", message: "要捨棄目前的任務嗎？" }))) finish();
  };
  return <ModalDialog dismissOnBackdrop aria-label="新增任務" busy={busy} onDismiss={() => void dismiss()}
    className="m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-[var(--color-text)] backdrop:bg-black/40">
    <h2 className="mb-3 text-lg font-semibold">新增事項</h2>
    <form className="grid gap-3" onSubmit={async event => {
      event.preventDefault();
      if (busy || !title.trim()) return;
      setBusy(true);
      setError("");
      try {
        if(kind==="schedule"&&createSchedule){const starts_at=Date.parse(start),ends_at=end?Date.parse(end):starts_at;if(!Number.isFinite(starts_at)||!Number.isFinite(ends_at)||ends_at<starts_at)throw Error("請確認起訖時間");await createSchedule({...schedule,title:title.trim(),starts_at,ends_at,notes});finish();return;}
        const task_plan=editTaskPlan({segments:[],excluded:[],overrides:{}},undefined,"all",settings);
        await create(title.trim(),settings.dueAt,{...details,task_plan}); finish();
      }
      catch (error) { setError(error instanceof Error?error.message:"儲存失敗"); }
      finally { setBusy(false); }
    }}>
      {createSchedule&&<LifeItemKindSelect value={kind} change={setKind}/>}
      <LifeItemTitle value={title} change={setTitle} maxLength={kind==="task"?500:160}/>
      {kind==="schedule"?<><OutlinedField label="開始時間"><input required type="datetime-local" className={control} value={start} onChange={e=>setStart(e.target.value)}/></OutlinedField><OutlinedField label="結束時間（選填）"><input type="datetime-local" className={control} value={end} onChange={e=>setEnd(e.target.value)}/></OutlinedField><OutlinedField label="備註"><textarea className={control} value={notes} onChange={e=>setNotes(e.target.value)}/></OutlinedField></>:<>
      <TaskPlanFields value={settings} change={setSettings} sources={sources}/>
      <TaskDetails page={{...details} as Page} legacyScheduling={false} apply={patch=>setDetails(current=>({...current,...patch}))}/>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-2"><button className={control} disabled={busy}>儲存事項</button>
        <button type="button" className={control} onClick={() => void dismiss()}>取消</button></div>
    </form>
  </ModalDialog>;
}
