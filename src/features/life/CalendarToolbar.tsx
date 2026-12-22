import { ArrowLeft, ArrowRight, RotateCw } from "lucide-react";
import { useRef, useState } from "react";
import { localDateInput } from "../../lib/todoCalendar";
import type { CalendarView } from "./CalendarPeriod";

const views = [
  ["year", "年檢視", "年"],
  ["month", "月檢視", "月"],
  ["week", "週檢視", "週"],
  ["day", "日檢視", "日"],
  ["list", "清單檢視", "清單"],
] as const;

export function CalendarViewControls({ view, onView }: { view: CalendarView; onView: (view: CalendarView) => void }) {
  return <div className="life-calendar-segments" role="group" aria-label="行事曆檢視">
    {views.map(([id, label, shortLabel]) => <button key={id} type="button" aria-label={label} title={label}
      aria-pressed={view === id} onClick={() => onView(id)}>
      <span className="life-calendar-view-label">{label}</span>
      <span className="life-calendar-view-short">{shortLabel}</span>
    </button>)}
  </div>;
}

const dateControl = "grid size-10 shrink-0 place-items-center rounded-lg hover:bg-zinc-500/10";

export function CalendarDateControls({ date, locale, onDate, onToday, onMove }: {
  date: Date; locale: string; onDate: (date: Date) => void; onToday: () => void; onMove: (direction: -1 | 1) => void;
}) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const display = date.toLocaleDateString(locale, { year: "numeric", month: locale.startsWith("zh") ? "long" : "short", day: "numeric" });

  const finish = (field: HTMLInputElement, save: boolean, restoreFocus: boolean) => {
    if (save && field.value && field.validity.valid && field.value !== localDateInput(date)) {
      const next = new Date(field.value + "T00:00:00");
      if (Number.isFinite(next.getTime())) onDate(next);
    }
    setEditing(false);
    if (restoreFocus) requestAnimationFrame(() => trigger.current?.focus());
  };

  return <div className="life-calendar-date-controls flex min-w-0 items-center justify-center gap-1">
    <button type="button" aria-label="上一期間" title="上一期間" className={dateControl} onClick={() => onMove(-1)}><ArrowLeft size={18}/></button>
    {editing ? <input type="date" aria-label="日曆日期" autoFocus defaultValue={localDateInput(date)}
      className="h-10 w-36 min-w-0 rounded-lg border border-[var(--color-border)] bg-transparent px-2 text-sm"
      onBlur={event => finish(event.currentTarget, true, false)}
      onKeyDown={event => {
        if (event.key !== "Escape" && event.key !== "Enter") return;
        event.preventDefault();
        finish(event.currentTarget, event.key === "Enter", true);
      }}/> : <h2 className="text-base font-bold">
      <button ref={trigger} type="button" title="編輯日期" aria-label={`編輯日期，${display}`}
        className="min-h-10 whitespace-nowrap rounded-lg px-1 hover:bg-zinc-500/10"
        onClick={() => setEditing(true)}>{display}</button>
    </h2>}
    <button type="button" aria-label="今天" title="回到今天" className={dateControl} onClick={onToday}><RotateCw size={17}/></button>
    <button type="button" aria-label="下一期間" title="下一期間" className={dateControl} onClick={() => onMove(1)}><ArrowRight size={18}/></button>
  </div>;
}
