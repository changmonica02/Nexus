import { useState } from "react";
import ModalDialog from "../../../components/ModalDialog";
import { localDateInput } from "../../../lib/todoCalendar";
import type { LifeRepository } from "../LifeRepository";
import { control } from "../dashboard/styles";
import { currencyDigits, decimalText, minorUnits, money } from "./money";
import type { FinanceRecord } from "./model";
import { settlementPeriods } from "./settlement";

export default function SettlementDialog({ row, records, repository, hide, close }: {
  row: FinanceRecord<"subscription">; records: FinanceRecord[]; repository: LifeRepository; hide: boolean; close: () => void;
}) {
  const today = localDateInput(new Date());
  const [date, setDate] = useState(today);
  const [person, setPerson] = useState(row.payload.participants?.[0] ?? "");
  const [selected, select] = useState<string[]>([]);
  const [part, setPart] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { currency } = row.payload;
  const periods = settlementPeriods(row, records, date, person);
  const amount = periods.reduce((sum, period) => selected.includes(period.date) ? sum + period.remaining : sum, BigInt(0));

  return <ModalDialog aria-label="結算週期交易" busy={busy} onDismiss={close}
    className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-5 text-[var(--color-text)] backdrop:bg-black/40">
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setError("");
      try {
        await repository.settleRecurringFinance(row, person, selected, date, part.trim() ? minorUnits(part, currency) : amount);
        close();
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "結算失敗");
      } finally { setBusy(false); }
    }}>
      <h2 className="font-semibold">結算{row.payload.type === "income" ? "應收" : "應付"} · {row.payload.title}</h2>
      <fieldset disabled={busy} className="space-y-3">
        <label className="grid gap-1">結算對象<select className={control} value={person} onChange={event => {
          setPerson(event.target.value); select([]); setPart("");
        }}>{row.payload.participants?.map(name => <option key={name}>{name}</option>)}</select></label>
        <label className="grid gap-1">實際結算日<input type="date" required max={today} className={control} value={date} onChange={event => {
          setDate(event.target.value); select([]); setPart("");
        }}/></label>
        <fieldset className="max-h-48 overflow-auto"><legend>未結算期數</legend>
          {periods.length === 0 && <p>目前沒有未結算期數。</p>}
          {periods.map(period => <label className="flex min-h-11 items-center gap-2" key={period.date}>
            <input type="checkbox" checked={selected.includes(period.date)} onChange={event =>
              select(current => event.target.checked ? [...current, period.date] : current.filter(item => item !== period.date))}/>
            {period.date} · {hide ? "••••" : money(period.remaining, currency)}
          </label>)}
        </fieldset>
        <label className="grid gap-1">部分結算金額（{currency}，選填）
          <input className={control} type={hide ? "password" : "text"} inputMode="decimal" autoCorrect="off" value={part}
            placeholder={hide ? undefined : decimalText(amount, currencyDigits(currency))} onChange={event => setPart(event.target.value)}/>
        </label>
        <p className="text-sm">留空時結清所選期數。部分結算時，依期數日期由早至晚抵扣。</p>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-2">
        <button className={control} disabled={busy || !selected.length}>確認結算</button>
        <button className={control} type="button" disabled={busy} onClick={close}>取消</button>
      </div>
    </form>
  </ModalDialog>;
}
