import { calendarDayLabel, type HolidayFilters } from "./calendarHolidays";
import { ArrowLeft, ArrowRight, RotateCw, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { localDateInput, addDays, localDateKey } from "../../lib/todoCalendar";
import type { CalendarView } from "./CalendarPeriod";
import type { LifeCalendarEvent } from "./calendarSources";

const views = [
  ["year", "年檢視", "年"],
  ["month", "月檢視", "月"],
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

export function CalendarDateControls({ date, locale, onDate, onToday, onMove, yearOpen, onToggleYear }: {
  date: Date; locale: string; onDate: (date: Date) => void; onToday: () => void; onMove: (direction: -1 | 1) => void; yearOpen?:boolean; onToggleYear?:()=>void;
}) {
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const display = date.toLocaleDateString(locale, onToggleYear ? (yearOpen?{year:"numeric"}:{year:"numeric",month:"long"}) : { year: "numeric", month: locale.startsWith("zh") ? "long" : "short", day: "numeric" });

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
    {onToggleYear ? <h2 className="text-base"><button type="button" className="flex min-h-10 items-center gap-1 rounded-lg px-2 font-semibold hover:bg-zinc-500/10" aria-expanded={!!yearOpen} aria-label={yearOpen?"返回月檢視":"開啟年檢視"} onClick={onToggleYear}>{display}<ChevronDown size={16} className={yearOpen?"rotate-180":""}/></button></h2> : editing ? <input type="date" aria-label="日曆日期" autoFocus defaultValue={localDateInput(date)}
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

/** Browse cursors are local civil months, independent of the selected day. */
export function dateNavigationMonth(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}
export function dateNavigationWeek(date: Date) {
  return Array.from({length: 7}, (_, i) => addDays(date, i - (date.getDay() + 6) % 7));
}
export function dateNavigationMonthDays(date: Date) {
  const first = dateNavigationMonth(date);
  const offset = (first.getDay() + 6) % 7;
  const length = Math.ceil((offset + new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) / 7) * 7;
  return Array.from({length}, (_, i) => addDays(first, i - offset));
}

export function DateNavigationHeader({date, level, locale, onTitle, onToday, onMove, compact = false, pickerOnly = false, titleFirst = false}: {
  date: Date; level: "week" | "month" | "year"; locale: string; onTitle?: () => void;
  onToday: () => void; onMove: (direction: -1 | 1) => void; compact?: boolean; pickerOnly?: boolean; titleFirst?:boolean;
}) {
  const unit = level === "week" ? "週" : level === "month" ? "月" : "年";
  const previous=<button type="button" className={dateControl} aria-label={`上一${unit}`} onClick={() => onMove(-1)}><ChevronLeft size={19}/></button>;
  return <div className="life-calendar-date-controls flex min-w-0 items-center justify-center gap-1">
    {!titleFirst&&previous}
    <h2 className={compact ? "min-w-0 text-base" : "min-w-0 text-lg"}>{onTitle?<button type="button" className="flex min-h-10 items-center justify-center gap-1 rounded-lg px-1 font-semibold hover:bg-zinc-500/10" aria-expanded={pickerOnly ? level === "year" : level !== "week"} aria-label={`${date.toLocaleDateString(locale,{year:"numeric",month:"long"})}，${level === "year" || (!pickerOnly&&level==="month") ? "收合月曆" : level === "week" ? "展開月曆" : "選擇年份與月份"}`} onClick={onTitle}>
      {date.toLocaleDateString(locale, level === "year" ? {year:"numeric"} : {year:"numeric",month:"long"})}<ChevronDown size={16} className={`shrink-0 transition-transform ${level === "year" || (!pickerOnly&&level==="month") ? "rotate-180" : ""}`}/>
    </button>:<span className="font-semibold">{date.toLocaleDateString(locale,{year:"numeric",month:"long"})}</span>}</h2>
    {titleFirst&&previous}
    <button type="button" className={dateControl+" text-sm"} aria-label="回到今天" onClick={onToday}>今天</button>
    <button type="button" className={dateControl} aria-label={`下一${unit}`} onClick={() => onMove(1)}><ChevronRight size={19}/></button>
  </div>;
}

export function YearMonthPicker({date, today, locale, onYear, onMonth}: {
  date: Date; today: Date; locale: string; onYear: (year: number) => void; onMonth: (date: Date) => void;
}) {
  const year = date.getFullYear();
  const firstYear = Math.min(today.getFullYear() - 100, year), lastYear = Math.max(today.getFullYear() + 100, year);
  return <div className="space-y-3 rounded-xl border border-[var(--color-border)] p-3">
    <label className="flex items-center justify-between gap-2 text-sm font-medium">年份
      <select aria-label="年份" className="min-h-10 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3" value={year} onChange={event => onYear(Number(event.target.value))}>
        {Array.from({length:lastYear-firstYear+1}, (_,i)=>firstYear+i).map(value=><option key={value} value={value}>{value}</option>)}
      </select>
    </label>
    <div className="grid grid-cols-3 gap-2">
      {Array.from({length:12},(_,i)=>new Date(year,i,1)).map(value=><button key={value.getMonth()} type="button" aria-pressed={value.getMonth()===date.getMonth()} aria-current={year===today.getFullYear()&&value.getMonth()===today.getMonth()?"date":undefined} className="life-nav-choice min-h-12 rounded-xl px-2 text-sm font-medium" onClick={()=>onMonth(value)}>{value.toLocaleDateString(locale,{month:"long"})}</button>)}
    </div>
  </div>;
}

function NavigationPanel({open, children}: {open:boolean; children:ReactNode}) {
  return <div className="life-date-panel" data-open={open} aria-hidden={!open} inert={!open}><div className="min-h-0 overflow-hidden">{children}</div></div>;
}

export function PlanningDateNavigation({selected, today, locale, dates, browseMonth, navigationDates, onBrowse, onSelect, compact=false, headerTarget, holidayFilters, showMilestoneLabels=true}: {
  selected:Date; today:Date; locale:string; dates:Map<string,LifeCalendarEvent[]>; browseMonth?:Date;
  navigationDates:Map<string,LifeCalendarEvent[]>; onBrowse:(month:Date|undefined)=>void; onSelect:(date:Date)=>void; compact?:boolean; headerTarget?:HTMLElement|null; holidayFilters?:HolidayFilters; showMilestoneLabels?:boolean;
}) {
  const [level,setLevel]=useState<"week"|"month">("week");
  const touch=useRef<number|null>(null);
  const cursor=browseMonth??dateNavigationMonth(selected);
  const select=(date:Date)=>{setLevel("week");onBrowse(undefined);onSelect(date);};
  const move=(direction:-1|1)=>{
    if(level==="week")select(addDays(selected,7*direction));
    else onBrowse(dateNavigationMonth(cursor,direction));
  };
  const title=()=>{
    if(level==="week"){onBrowse(dateNavigationMonth(selected));setLevel("month");}
    else {setLevel("week");onBrowse(undefined);}
  };
  const dayMarkers=(day:Date,monthView:boolean)=>{
    const items=(monthView?navigationDates:dates).get(localDateKey(day))??[];
    return {items,marker:calendarDayLabel(day,showMilestoneLabels?items:[],holidayFilters),hasDot:items.some(item=>item.source==="schedule"||((item.source==="tasks"||item.source==="taskStart")&&!item.completed))};
  };
  const weekDays=dateNavigationWeek(selected);
  const monthDays=dateNavigationMonthDays(cursor);
  const needsSecondLine=(days:Date[],monthView:boolean)=>days.some(day=>{const {marker,hasDot}=dayMarkers(day,monthView);return !!marker&&hasDot;});
  const weekSecondLine=needsSecondLine(weekDays,false),monthSecondLine=needsSecondLine(monthDays,true);
  const dayButton=(day:Date, monthView:boolean)=>{
    const key=localDateKey(day),{items,marker,hasDot}=dayMarkers(day,monthView),count=items.length;
    const secondLine=monthView?monthSecondLine:weekSecondLine;
    return <button key={key} type="button" data-calendar-day className={`life-nav-choice flex min-w-0 flex-col items-center gap-1 rounded-xl ${compact||monthView?"py-2":"py-3"}`} data-outside={monthView&&day.getMonth()!==cursor.getMonth()} aria-pressed={key===localDateKey(selected)} aria-current={key===localDateKey(today)?"date":undefined} aria-label={`${day.toLocaleDateString(locale)} · ${count} 筆事項${marker?" · "+marker:""}`} onClick={()=>select(day)}>
      {!monthView&&<span className="text-xs opacity-75">{day.toLocaleDateString(locale,{weekday:"short"})}</span>}
      <span className="relative flex justify-center"><span className={`life-nav-day relative tabular-nums font-semibold ${monthView?"text-sm":"text-lg"}`}>{day.getDate()}</span></span>
      <span className="flex h-3 w-full min-w-0 items-center justify-center">{marker?<span title={marker} className="block w-full truncate px-1 text-center text-[10px] leading-tight opacity-80">{marker}</span>:hasDot?<span aria-hidden="true" className="size-1 rounded-full bg-current"/>:null}</span>
      {secondLine&&<span className="flex h-2 w-full items-center justify-center">{marker&&hasDot&&<span aria-hidden="true" className="size-1 rounded-full bg-current"/>}</span>}
    </button>;
  };
  const header=<DateNavigationHeader date={level==="week"?selected:cursor} level={level} locale={locale} compact={compact} titleFirst={!compact} onTitle={title} onToday={()=>select(today)} onMove={move}/>;
  return <div>
    {headerTarget?createPortal(header,headerTarget):header}
    <NavigationPanel open={level==="week"}>
      <div data-no-drawer className="nexus-home-week grid grid-cols-7 gap-1 pt-2" onTouchStart={event=>{touch.current=event.touches[0].clientX;}} onTouchCancel={()=>{touch.current=null;}} onTouchEnd={event=>{if(touch.current===null)return;const dx=event.changedTouches[0].clientX-touch.current;touch.current=null;if(Math.abs(dx)>65)move(dx<0?1:-1);}}>
        {weekDays.map(day=>dayButton(day,false))}
      </div>
    </NavigationPanel>
    <NavigationPanel open={level==="month"}>
      <div className="grid grid-cols-7 gap-1 pt-2">
        {dateNavigationWeek(cursor).map(day=><span key={localDateKey(day)} className="text-center text-xs opacity-60">{day.toLocaleDateString(locale,{weekday:"short"})}</span>)}
        {monthDays.map(day=>dayButton(day,true))}
      </div>
    </NavigationPanel>
  </div>;
}
