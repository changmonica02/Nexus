import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "./workspaceSession";
import { OutlinedField } from "../../components/OutlinedField";
import { useState } from "react";
import ModalDialog from "../../components/ModalDialog";
import { confirmDialog } from "../../lib/confirmDialog";
import { useUnsavedDraft } from "../dictionary/useUnsavedDraft";
import { control, surface } from "./dashboard/styles";
import { civilDay, milestoneText } from "./milestoneDates";
import { newScheduleEvent, OccurrenceScope, saveScopedSchedule, scopedSchedule } from "./SchedulePanel";
import type { LifeRepository } from "./LifeRepository";
import { scheduleOccurrence, yearlyMilestoneRule } from "./scheduleRecurrence";
import type { ScheduleEvent } from "./syncRecords";

type Milestone = NonNullable<ScheduleEvent["milestone"]>;
const defaultDetails: Milestone = { yearly: false, mode: "remaining", style: "green", image: null };
const styles = { green: "bg-emerald-500/10", sand: "bg-amber-500/10", plain: "bg-[var(--color-panel-bg)]" };

export function newMilestone(owner: string | null, anchor: Date): ScheduleEvent {
  return { ...newScheduleEvent(owner, anchor), starts_at: civilDay(anchor), ends_at: civilDay(anchor), all_day: true, milestone: defaultDetails };
}

export function MilestoneRow({ event, anchor, open }: { event: ScheduleEvent; anchor: Date; open: () => void }) {
  const details = event.milestone ?? defaultDetails;
  return <button type="button" className={`flex min-h-16 w-full min-w-0 items-center gap-3 rounded-xl p-3 text-left ${styles[details.style]}`} onClick={open}>
    {/* Images come from a validated local upload and have no remote URL. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {details.image ? <img alt="" src={details.image} className="size-12 shrink-0 rounded-lg object-cover"/> : <span aria-hidden="true">◆</span>}
    <span className="min-w-0 break-words"><strong>{event.title}</strong><span className="block text-sm opacity-75">{milestoneText(event, anchor)}</span></span>
  </button>;
}

export function MilestoneForm({ initial, repository, close, occurrence }: {
  initial: ScheduleEvent; repository: LifeRepository; close: () => void; occurrence?: string;
}) {
  const [scope,setScope] = useState(occurrence ? "single" : "series");
  const series = { ...initial, repeat_rule: yearlyMilestoneRule(initial) };
  const item = occurrence ? scheduleOccurrence(series,occurrence) : undefined;
  const source = item ? scopedSchedule(series,item,scope) : series;
  return <MilestoneFields key={scope} initial={source} close={close} single={!!item&&scope==="single"}
    scopeOptions={item&&<OccurrenceScope value={scope} change={setScope}/>}
    persist={(event,remove)=>item?saveScopedSchedule(repository,series,item,scope,event,remove):repository.saveSchedule(event,remove)}/>;
}

function MilestoneFields({ initial, close, single, scopeOptions, persist }: {
  initial: ScheduleEvent; close: () => void; single: boolean; scopeOptions?: React.ReactNode;
  persist: (event: ScheduleEvent, remove: boolean) => Promise<void>;
}) {
  const draftKey = workspaceKey(initial.workspace_owner_id, "life.milestone", initial.revision ? initial.id : "new", initial.revision, initial.starts_at, single, initial.repeat_rule);
  const [temporary] = useState(() => readWorkspaceDraft<{ details: Milestone; repeat: ScheduleEvent["repeat_rule"]; name: string; date: string }>(draftKey));
  const [details, setDetails] = useState(temporary?.details ?? initial.milestone ?? defaultDetails);
  const [repeat, setRepeat] = useState(temporary ? temporary.repeat : initial.repeat_rule);
  const toggleYearly = (yearly: boolean) => {
    const milestone = { ...details, yearly };
    setDetails(milestone);
    setRepeat(yearly ? yearlyMilestoneRule({ ...initial, milestone }) : null);
  };
  const [name, setName] = useState(temporary?.name ?? initial.title);
  const initialDate = new Date(initial.starts_at).toISOString().slice(0, 10);
  const [date, setDate] = useState(temporary?.date ?? initialDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = name !== initial.title || date !== initialDate || JSON.stringify(details) !== JSON.stringify(initial.milestone) || JSON.stringify(repeat) !== JSON.stringify(initial.repeat_rule);
  useUnsavedDraft(dirty, busy, undefined, draftKey ? () => stashWorkspaceDraft(draftKey,{details,repeat,name,date}) : undefined);
  const dismiss = async () => {
    if (!busy && (!dirty || await confirmDialog({ title: "捨棄修改", message: "要離開重要日期編輯嗎？" }))) { discardWorkspaceDraft(draftKey); close(); }
  };
  const submit = async (remove = false) => {
    setBusy(true);
    setError("");
    try {
      const time = Date.parse(date + "T00:00:00Z");
      const milestone = { ...details, yearly: !single && details.yearly };
      const repeat_rule = milestone.yearly && repeat ? {
        ...repeat, anchorDay: date === initialDate ? repeat.anchorDay : Number(date.slice(8, 10)),
      } : null;
      await persist(remove ? initial : { ...initial, title: name.trim(), repeat_rule,
        starts_at: time, ends_at: time, milestone, updated_at: Date.now() }, remove);
      discardWorkspaceDraft(draftKey);
      close();
    } catch (error) {
      setError(error instanceof Error ? error.message : "重要日期儲存失敗");
    } finally { setBusy(false); }
  };
  return <ModalDialog dismissOnBackdrop aria-label="重要日期編輯" onDismiss={() => void dismiss()} busy={busy}
    className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-auto rounded-2xl border bg-[var(--color-bg)] p-5 text-[var(--color-text)] backdrop:bg-black/40">
    <h2 className="mb-4 text-xl font-semibold">{initial.revision ? "編輯重要日期" : "新增重要日期"}</h2>
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); if (!busy) void submit(); }}>
      {scopeOptions}
      <OutlinedField className="grid gap-1" label={"名稱"}><input required className={control} maxLength={160} value={name} onChange={event => setName(event.target.value)}/></OutlinedField>
      <OutlinedField className="grid gap-1" label={"日期"}><input required className={control} type="date" value={date} onChange={event => setDate(event.target.value)}/></OutlinedField>
      {!single&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={details.yearly}
        onChange={event => toggleYearly(event.target.checked)}/>每年重複</label>}
      {!single&&details.yearly&&repeat&&<div className="grid gap-2 sm:grid-cols-3">
        <OutlinedField className="grid gap-1" label={"間隔年數"}><input type="number" min="1" max="365" className={control}
          value={repeat.interval} onChange={event=>setRepeat({...repeat,interval:Number(event.target.value)})}/></OutlinedField>
        <OutlinedField className="grid gap-1" label={"重複結束日期"}><input type="date" className={control} value={repeat.until}
          onChange={event=>setRepeat({...repeat,until:event.target.value})}/></OutlinedField>
        <OutlinedField className="grid gap-1" label={"重複次數"}><input type="number" min="1" max="10000" className={control}
          value={repeat.count??""} onChange={event=>setRepeat({...repeat,count:event.target.value?Number(event.target.value):null})}/></OutlinedField>
      </div>}
      <OutlinedField className="grid gap-1" label={"天數顯示"}><select className={control} value={details.mode}
        onChange={event => setDetails({ ...details, mode: event.target.value as Milestone["mode"] })}>
        <option value="remaining">倒數至下次日期</option><option value="elapsed">自上次日期累計</option>
      </select></OutlinedField>
      <OutlinedField className="grid gap-1" label={"卡片樣式"}><select className={control} value={details.style}
        onChange={event => setDetails({ ...details, style: event.target.value as Milestone["style"] })}>
        <option value="green">霧綠</option><option value="sand">暖沙</option><option value="plain">素面</option>
      </select></OutlinedField>
      <label className="grid gap-1">圖片（PNG、JPEG、WebP，最多 128 KiB）<input className={control} type="file" accept="image/png,image/jpeg,image/webp"
        onChange={event => {
          const file = event.target.files?.[0];
          if (!file) return;
          if (file.size > 131072 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
            setError("請選擇符合格式及大小的圖片。");
            return;
          }
          setError("");
          setBusy(true);
          const reader = new FileReader();
          reader.onload = () => setDetails(current => ({ ...current, image: String(reader.result) }));
          reader.onerror = () => setError("無法讀取圖片。");
          reader.onloadend = () => setBusy(false);
          reader.readAsDataURL(file);
        }}/></label>
      {details.image && <button type="button" className={control} disabled={busy} onClick={() => setDetails({ ...details, image: null })}>移除圖片</button>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button className={control} disabled={busy}>儲存重要日期</button>
        <button type="button" className={control} disabled={busy} onClick={() => void dismiss()}>取消</button>
        {!!initial.revision && <button type="button" className={control} disabled={busy} onClick={async () => {
          if (await confirmDialog({ title: "刪除重要日期", message: `確定刪除「${initial.title}」？`, danger: true })) await submit(true);
        }}>刪除重要日期</button>}
      </div>
    </form>
  </ModalDialog>;
}

export function MilestonesPanel({ events, anchor, open, create }: {
  events: ScheduleEvent[]; anchor: Date; open: (event: ScheduleEvent) => void; create: () => void;
}) {
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-xl font-semibold">重要日期</h2><button className={control} onClick={create}>新增重要日期</button>
    </div>
    {events.length ? <ul className="grid gap-3 sm:grid-cols-2">{events.map(event =>
      <li key={event.id}><MilestoneRow event={event} anchor={anchor} open={() => open(event)}/></li>)}</ul> : <p className={surface}>尚無重要日期。</p>}
  </section>;
}
