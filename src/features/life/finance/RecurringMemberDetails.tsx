import { useState } from "react";
import { civilAdvance } from "../civilPeriods";
import { control } from "../dashboard/styles";
import type { FinanceRecord } from "./model";
import { money } from "./money";
import { planPeople, memberPeriods } from "./settlement";

const views = { current: "當期", history: "歷史期別", future: "未來期別", total: "累計" } as const;

export default function RecurringMemberDetails({ row, records, today, hide }: {
  row: FinanceRecord<"subscription">; records: FinanceRecord[]; today: string; hide: boolean;
}) {
  const [view, setView] = useState<keyof typeof views>("current");
  const through = view === "future" ? civilAdvance(today, "year", 1) : today;
  const display = (value: bigint) => hide ? "••••" : money(value, row.payload.currency);
  const people = planPeople(row.payload).map(person => ({
    person,
    periods: memberPeriods(row, records, through, person),
  }));
  const current = people.map(({periods}) => periods.at(-1)?.date ?? "").sort().at(-1);
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-1" role="group" aria-label="結算期別檢視">
      {Object.entries(views).map(([key, label]) => <button key={key} type="button"
        className={control + " aria-pressed:bg-zinc-500/15"} aria-pressed={view === key}
        onClick={() => setView(key as keyof typeof views)}>{label}</button>)}
    </div>
    {view === "future" && <p className="text-sm opacity-75">未來一年預估</p>}
    {people.map(({person,periods}) => {
      const filtered = periods.filter(period => view === "history" ? period.date !== current :
        view === "future" ? period.date > today : view === "current" ? period.date === current : true);
      return <section key={person} className="rounded border border-[var(--color-border)] p-2 text-sm">
        <h5 className="font-semibold">{person}</h5>
        {!filtered.length ? <p>沒有期別</p> : view === "total" ? <p>
          應結算 {display(filtered.reduce((sum, period) => sum + period.amount, BigInt(0)))} ·
          已結算 {display(filtered.reduce((sum, period) => sum + period.settled, BigInt(0)))} ·
          剩餘 {display(filtered.reduce((sum, period) => sum + period.remaining, BigInt(0)))}
        </p> : <ul className="max-h-40 overflow-auto">
          {filtered.toReversed().map(period => <li className="py-1" key={period.date}>
            {period.date} · {display(period.amount)} · {period.date > today ? (period.settled > BigInt(0) ? "提前結算" : "未到期") :
              period.remaining === BigInt(0) ? "已結清" : period.settled > BigInt(0) ? "部分結算" : "未結算"}
            {period.date <= today && period.remaining > BigInt(0) && <> · 剩餘 {display(period.remaining)}</>}
          </li>)}
        </ul>}
      </section>;
    })}
  </div>;
}
