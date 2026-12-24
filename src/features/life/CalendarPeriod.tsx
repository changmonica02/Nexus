import { Wallet, ArrowDownLeft, ArrowLeftRight, CalendarHeart, CalendarDays, ListTodo, HeartPulse, Repeat } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { addDays, localDateKey, localDateInput } from "../../lib/todoCalendar";
import { calendarEventClass, calendarEventKey, sortCalendarEvents, type LifeCalendarEvent } from "./calendarSources";
import { statusLabels } from "./taskPlan";
import { layoutTimeline, minutesOnDay } from "./calendarTimeline";

export type CalendarView = "year" | "month" | "week" | "day" | "list";

export function calendarWeek(date: Date) {
  const first = addDays(date, -date.getDay());
  return Array.from({ length: 7 }, (_, index) => addDays(first, index));
}

type PeriodProps = {
  days: Date[];
  events: Map<string, LifeCalendarEvent[]>;
  locale: string;
  select: (date: Date) => void;
};

export function CalendarSourceIcon({item,size=18}:{item:LifeCalendarEvent;size?:number}){
 const Icon=item.source==="finance"?item.title.startsWith("預計收入")?ArrowDownLeft:item.title.startsWith("預計轉帳")?ArrowLeftRight:Wallet:item.source==="milestones"?CalendarHeart:item.source==="schedule"?CalendarDays:item.source==="health"?HeartPulse:item.source==="habits"?Repeat:ListTodo;
 return <Icon size={size} className="shrink-0" aria-hidden="true"/>;
}
export function CalendarItem({ item, locale, activate, showTime = false, compact = false }: {
  item: LifeCalendarEvent;
  locale: string;
  activate?: React.MouseEventHandler<HTMLButtonElement>;
  showTime?: boolean;
  compact?: boolean;
}) {
  const finance = compact && item.source === "finance" ? /^(預計扣款|預計收入|預計轉帳|待確認|待結算|已跳過|已入帳|貸款到期|信用卡繳款|負債到期|目標日期) · (.+)$/.exec(item.title) : null;
  return <div className={"life-calendar-item " + calendarEventClass(item)}>
    <button type="button" title={item.title} aria-label={finance ? item.title : undefined} onClick={activate}>
      {showTime && !item.allDay && item.startsAt != null && <time>
        {new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(item.startsAt)}{" "}
      </time>}
      {item.recurring && <span aria-label="週期性">↻ </span>}
      {item.source==="tasks"&&item.taskSlot?.dueAt!=null&&<span className="opacity-75">截止 · </span>}{finance ? <span className="flex min-w-0 items-center gap-1"><CalendarSourceIcon item={item} size={12}/><span className="truncate">{finance[2]}</span></span> : compact ? <span className="flex min-w-0 items-center gap-1"><CalendarSourceIcon item={item} size={12}/><span className="truncate">{item.title}</span></span> : item.title}{item.taskSlot&&item.taskSlot.status!=="pending"&&<span className="opacity-75"> · {statusLabels[item.taskSlot.status]}</span>}
    </button>
  </div>;
}

export function CalendarList({ days, events, locale, select }: PeriodProps) {
  const populated = days.filter(day => events.get(localDateKey(day))?.length);
  return <div className="life-calendar-list">
    {populated.length === 0 && <p className="p-3 text-sm opacity-75">這段期間沒有事項</p>}
    {populated.map(day => <section key={localDateKey(day)}>
      <h3>{day.toLocaleDateString(locale, { weekday: "short", month: "numeric", day: "numeric" })}</h3>
      <div className="grid min-w-0 gap-1">{sortCalendarEvents(events.get(localDateKey(day))!).map(item =>
        <div key={calendarEventKey(item)}>
          <CalendarItem item={item} locale={locale} activate={() => select(day)} showTime/>
        </div>)}</div>
    </section>)}
  </div>;
}

type Adjust = (item: LifeCalendarEvent, start: number, end: number) => void;
type Gesture = { x: number; y: number; item: LifeCalendarEvent; day: Date; resize: boolean };
const hourHeight = 48;

export function CalendarPeriod({ days, events, locale, select, selected, create, adjust, activate, canAdjust, taskDrop, renderAllDay, scrollMemory, orderAllDay }: PeriodProps & {
  selected: Date;
  create?: (date: Date) => void;
  adjust?: Adjust;
  activate?: (item:LifeCalendarEvent)=>void;
  canAdjust?: (item:LifeCalendarEvent)=>boolean;
  taskDrop?:boolean;
  renderAllDay?: (item:LifeCalendarEvent)=>React.ReactNode;
  scrollMemory?: Map<string,number>;
  orderAllDay?: (items:LifeCalendarEvent[])=>LifeCalendarEvent[];
}) {
  const [allDayOpen,setAllDayOpen]=useState(true);
  const [now, setNow] = useState(() => new Date());
  const scroll = useRef<HTMLDivElement>(null);
  const scrollReady=useRef<string|undefined>(undefined);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);
  const renderedDays = days.map(day => {
    const items = sortCalendarEvents(events.get(localDateKey(day)) ?? []);
    const allDay=items.filter(item => item.allDay || item.startsAt == null);
    return { day, allDay: orderAllDay?orderAllDay(allDay):allDay,
      timed: layoutTimeline(items.filter(item => !item.allDay && item.startsAt != null), day) };
  });
  const hasAllDay=renderedDays.some(row=>row.allDay.length>0);
  const showAllDay=hasAllDay&&(!renderAllDay||allDayOpen);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const rangeKey=days.map(localDateKey).join(",");
  const selectedKey=localDateKey(selected);
  useLayoutEffect(() => {
    const el=scroll.current;if(!el)return;
    scrollReady.current=undefined;
    const selectedDay=renderedDays.find(row=>localDateKey(row.day)===selectedKey);
    const first=selectedDay?.timed[0]?.start;
    const currentTime=new Date();
    const minute=selectedKey===localDateKey(currentTime)?Math.max(0,minutesOnDay(currentTime.getTime())-60):first??480;
    const requested=scrollMemory?.get(rangeKey)??(scrollMemory?minute/60*hourHeight:8*hourHeight);
    let frame=0;
    // Wait for the bounded scroll container to acquire a real viewport.
    const apply=()=>{
      if(el.clientHeight<=0||el.scrollHeight<=el.clientHeight)return;
      el.scrollTop=requested;
      scrollReady.current=rangeKey;
      observer.disconnect();
    };
    const observer=new ResizeObserver(()=>{if(scrollReady.current!==rangeKey){cancelAnimationFrame(frame);frame=requestAnimationFrame(apply);}});
    observer.observe(el);
    frame=requestAnimationFrame(apply);
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();};
  // Keep the user's position while events refresh or a different day in the same week is selected.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey,scrollMemory]);
  useLayoutEffect(()=>{
    const el=scroll.current;if(!el||days.length===1)return;
    const column=days.findIndex(day=>localDateKey(day)===selectedKey);
    const frame=requestAnimationFrame(()=>{
      const cell=el.querySelector<HTMLElement>(`[data-calendar-column="${column}"]`);
      const gutter=el.querySelector<HTMLElement>(".life-timeline-gutter");
      if(!cell||!gutter)return;
      const rect=el.getBoundingClientRect(),bounds=cell.getBoundingClientRect();
      const left=rect.left+gutter.offsetWidth,right=rect.left+el.clientWidth;
      if(bounds.left<left)el.scrollLeft+=bounds.left-left;
      else if(bounds.right>right)el.scrollLeft+=bounds.right-right;
    });
    return ()=>cancelAnimationFrame(frame);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[rangeKey,selectedKey]);
  return <div className="life-timeline" style={{ "--calendar-days": days.length, "--calendar-hour": hourHeight + "px" } as React.CSSProperties}>
    <div ref={scroll} className="life-timeline-scroll" onScroll={event=>{if(scrollReady.current===rangeKey)scrollMemory?.set(rangeKey,event.currentTarget.scrollTop);}}>
      {(days.length>1||hasAllDay||!renderAllDay)&&<div className="life-timeline-grid life-timeline-header" data-has-all-day={hasAllDay}>
        <div className="life-timeline-gutter">{hasAllDay&&(renderAllDay?<button type="button" aria-expanded={allDayOpen} aria-label={allDayOpen?"收合當日事項":"展開當日事項"} onClick={()=>setAllDayOpen(open=>!open)}>全天 {allDayOpen?"▾":"▸"}</button>:"全天")}</div>
        {renderedDays.map(({ day, allDay }) => <div key={localDateKey(day)} className="life-timeline-heading">
          {(!renderAllDay||days.length>1)&&<button type="button" aria-pressed={localDateKey(selected) === localDateKey(day)}
            aria-current={localDateKey(now) === localDateKey(day) ? "date" : undefined} onClick={() => select(day)}>
            {day.toLocaleDateString(locale, { weekday: "short", day: "numeric" })}
          </button>}
          {showAllDay&&<div className="life-all-day">{allDay.map(item =>
            <div key={calendarEventKey(item)} data-planning-row={calendarEventKey(item)} className="flex min-w-0 items-center gap-1">{renderAllDay?.(item)}<div className="min-w-0 flex-1"><CalendarItem item={item} locale={locale} activate={() => activate ? activate(item) : select(day)}/></div></div>)}</div>}
        </div>)}
      </div>}
      <div className="life-timeline-grid">
        <div className="life-timeline-gutter" aria-hidden="true">{Array.from({ length: 24 }, (_, hour) =>
          <div key={hour} style={{ height: hourHeight }}>{String(hour).padStart(2, "0")}:00</div>)}</div>
        {renderedDays.map(({ day, timed }, column) => <div key={localDateKey(day)} className="life-timeline-day" data-selected={localDateKey(day)===selectedKey} data-calendar-column={column} data-planning-time={taskDrop?localDateInput(day):undefined}>
          {Array.from({ length: 24 }, (_, hour) => create &&
            <button type="button" key={hour} aria-label={`新增行程 ${localDateKey(day)} ${hour}:00`}
              className="life-timeline-slot" onClick={event => {
                const date = new Date(day);
                const rect = event.currentTarget.getBoundingClientRect();
                const quarter = event.detail ? Math.max(0, Math.min(3, Math.floor((event.clientY - rect.top) / rect.height * 4))) : 0;
                date.setHours(hour, quarter * 15, 0, 0);
                create(date);
              }}/>)}
          {timed.map(({ item, start, end, lane, lanes }) => {
            const movable = !!adjust && (canAdjust?canAdjust(item):item.source === "schedule") && item.endsAt != null;
            return <div key={calendarEventKey(item)} className="life-timeline-event"
              style={{ top: start / 60 * hourHeight, height: Math.max(18, (end - start) / 60 * hourHeight),
                left: (lane / lanes * 100) + "%", width: (100 / lanes) + "%" }}
              onPointerDown={event => {
                suppressClick.current = false;
                if (!movable || event.button !== 0) return;
                const target = event.target as HTMLElement;
                const resize = target.hasAttribute("data-resize");
                if (event.pointerType !== "mouse" && !resize && !target.hasAttribute("data-move")) return;
                gesture.current = { x: event.clientX, y: event.clientY, item, day, resize };
                target.setPointerCapture(event.pointerId);
              }}
              onPointerCancel={() => { gesture.current = null; }}
              onPointerUp={event => {
                const drag = gesture.current;
                gesture.current = null;
                if (!drag || drag.item !== item || Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
                suppressClick.current = true;
                const delta = Math.round((event.clientY - drag.y) / hourHeight * 4) * 15 * 60_000;
                const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-calendar-column]");
                if(!target&&!drag.resize)return;
                const targetDay = target ? days[Number(target.dataset.calendarColumn)] : drag.day;
                const daysApart = calendarDayDifference(drag.day, targetDay);
                const startAt = item.startsAt!;
                const endAt = item.endsAt!;
                if (drag.resize) {
                  if (delta) adjust?.(item, startAt, Math.max(startAt + 15 * 60_000, endAt + delta));
                }
                else {
                  const next = new Date(startAt);
                  next.setDate(next.getDate() + daysApart);
                  next.setMinutes(next.getMinutes() + delta / 60_000);
                  if (next.getTime() !== startAt) adjust?.(item, next.getTime(), next.getTime() + endAt - startAt);
                }
              }}>
              <CalendarItem item={item} locale={locale} activate={event => { if (!suppressClick.current || !event.detail) {if(activate)activate(item);else select(day);} suppressClick.current = false; }} showTime/>
              {movable && <><span data-move aria-hidden="true" className="life-timeline-move">⠿</span>
                <span data-resize aria-hidden="true" className="life-timeline-resize"/></>}
            </div>;
          })}
          {localDateKey(day) === localDateKey(now) && <span className="life-timeline-now" style={{ top: minutesOnDay(now.getTime()) / 60 * hourHeight }}/>}
        </div>)}
      </div>
    </div>
  </div>;
}

function calendarDayDifference(from: Date, to: Date) {
  const civil = (day: Date) => Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  return (civil(to) - civil(from)) / 86_400_000;
}

