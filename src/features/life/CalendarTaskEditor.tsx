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

export default function CalendarTaskEditor({ page, update, remove, open, close }: {
  page: Page; update: (id:string, patch:Partial<Page>)=>void | Promise<unknown>;
  remove:(id:string)=>void | Promise<unknown>; open:()=>void; close:()=>void;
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
    const fields=['title','due_date','task_start_at','priority','task_steps','task_repeat','task_repeat_day'] as const;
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
      <TaskDetails page={draft} apply={patch=>setDraft({...draft,...patch})}/>
      {error&&<p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={control} disabled={!draft.title.trim()} onClick={()=>void save()}>儲存</button>
        <button type="button" className={control} onClick={()=>void dismiss()}>取消</button>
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

export function NewCalendarTask({ date, owner, create, close, startTracking = false, sources }: {
  date: Date;
  owner: string | null;
  create: (title: string, due: number | null, fields?: TaskSchedulingFields) => void | Promise<unknown>;
  close: () => void;
  startTracking?: boolean;
  sources?:ActionSources;
}) {
  const draftKey = workspaceKey(owner, "life.newTask", date.getTime(), startTracking);
  const [temporary] = useState(() => readWorkspaceDraft<{ title: string; settings: ReturnType<typeof defaultTaskSettings>; details: TaskSchedulingFields }>(draftKey));
  const [title, setTitle] = useState(temporary?.title ?? "");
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
    <h2 className="mb-3 text-lg font-semibold">新增任務</h2>
    <form className="grid gap-3" onSubmit={async event => {
      event.preventDefault();
      if (busy || !title.trim()) return;
      setBusy(true);
      setError("");
      try {
        const task_plan=editTaskPlan({segments:[],excluded:[],overrides:{}},undefined,"all",settings);
        await create(title.trim(),settings.dueAt,{...details,task_plan}); finish();
      }
      catch (error) { setError(error instanceof Error?error.message:"儲存失敗"); }
      finally { setBusy(false); }
    }}>
      <OutlinedField className="grid gap-1" label={"名稱"}><input autoFocus className={control} maxLength={500} required value={title} onChange={event => setTitle(event.target.value)}/></OutlinedField>
      <TaskPlanFields value={settings} change={setSettings} sources={sources}/>
      <TaskDetails page={{...details} as Page} legacyScheduling={false} apply={patch=>setDetails(current=>({...current,...patch}))}/>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-2"><button className={control} disabled={busy}>儲存任務</button>
        <button type="button" className={control} onClick={() => void dismiss()}>取消</button></div>
    </form>
  </ModalDialog>;
}
