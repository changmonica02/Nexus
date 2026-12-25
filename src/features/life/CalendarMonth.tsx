import { calendarDayLabel, type HolidayFilters } from "./calendarHolidays";
import { calendarDaysForMonth, localDateKey } from "../../lib/todoCalendar";
import { calendarEventKey, sortCalendarEvents, type LifeCalendarEvent } from "./calendarSources";
import { CalendarItem } from "./CalendarPeriod";

export default function CalendarMonth({ days, events, selected, today, month, locale, select, holidayFilters }: {
  days: Date[]; events: Map<string, LifeCalendarEvent[]>; selected: Date; today: Date; month: Date; locale: string;
  select: (date: Date) => void; holidayFilters?:HolidayFilters;
}) {
  const selectedKey = localDateKey(selected), todayKey = localDateKey(today);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
  return <div className="life-month">
    <div className="life-month-weekdays">{days.slice(0, 7).map(day =>
      <span key={localDateKey(day)}>{weekday.format(day)}</span>)}</div>
    <div className="life-month-grid">
      {days.map(date => {
        const key = localDateKey(date);
        const items = sortCalendarEvents(events.get(key) ?? []);
        const marker=calendarDayLabel(date,items,holidayFilters);
        const ordinary=items.filter(item=>item.source!=="milestones");
        return <div key={key} className="life-month-cell" data-outside={date.getMonth() !== month.getMonth()}
          data-selected={key === selectedKey} onClick={() => select(date)}>
          <button data-calendar-day type="button" className="life-month-date"
            aria-label={`${date.toLocaleDateString(locale)} · ${items.length} 筆事項`}
            aria-pressed={key === selectedKey} aria-current={key === todayKey ? "date" : undefined}>
            <span>{date.getDate()}</span>
          </button>
          {marker&&<span title={marker} className="block w-full min-w-0 truncate px-1 text-center text-[10px] opacity-80">{marker}</span>}
          {ordinary.slice(0, 2).map(item =>
            <CalendarItem key={calendarEventKey(item)} item={item} locale={locale} showTime compact/>)}
          {ordinary.length > 2 && <button type="button" className="life-month-more">＋{ordinary.length - 2} 筆</button>}
        </div>;
      })}
    </div>
  </div>;
}

export function CalendarYear({ months, events, selected, today, locale, select, holidayFilters }: {
  months: Date[];
  events: Map<string, LifeCalendarEvent[]>;
  selected: Date;
  today: Date;
  locale: string;
  select: (date: Date) => void; holidayFilters?:HolidayFilters;
}) {
  const selectedKey = localDateKey(selected), todayKey = localDateKey(today);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const monthName = new Intl.DateTimeFormat(locale, { month: "long" });
  return <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
    {months.map(month => {
      const days = calendarDaysForMonth(month);
      return <section key={month.getTime()} className="rounded border border-[var(--color-border)] p-2">
        <h3 className="mb-1 text-sm font-medium"><button type="button" className="w-full rounded px-1 py-1 text-left hover:bg-zinc-500/10" onClick={()=>select(new Date(month.getFullYear(),month.getMonth(),1))}>{monthName.format(month)}</button></h3>
        <div className="grid grid-cols-7 text-center text-xs">
          {days.slice(0, 7).map(date => <span key={localDateKey(date)}>{weekday.format(date)}</span>)}
          {days.map(date => {
            const key = localDateKey(date);
            if (date.getMonth() !== month.getMonth()) return <span key={key} />;
            const items=events.get(key)??[],count=items.length;
            const marker=calendarDayLabel(date,items,holidayFilters);
            return <button key={key} type="button" aria-label={`${date.toLocaleDateString(locale)} · ${count} 筆事項${marker?" · "+marker:""}`} title={marker}
              aria-current={key === todayKey ? "date" : undefined} aria-pressed={key === selectedKey}
              className="relative min-h-9 rounded tabular-nums aria-pressed:bg-[var(--color-sidebar-bg)] aria-pressed:ring-1 aria-pressed:ring-current"
              onClick={() => select(date)}>
              {date.getDate()}
              {(count > 0 || marker) && <span aria-hidden="true" className="absolute inset-x-0 bottom-0.5 mx-auto size-1 rounded-full bg-current" />}
            </button>;
          })}
        </div>
      </section>;
    })}
  </div>;
}
