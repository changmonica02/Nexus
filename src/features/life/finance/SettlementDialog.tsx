import { useRef, useState } from "react";
import ModalDialog from "../../../components/ModalDialog";
import { localDateInput } from "../../../lib/todoCalendar";
import type { LifeRepository } from "../LifeRepository";
import { control } from "../dashboard/styles";
import { currencyDigits, decimalText, minorUnits, money } from "./money";
import { financeRows, type FinanceRecord } from "./model";
import { planPeople, settlementPeriods } from "./settlement";

export default function SettlementDialog({ row, records, repository, hide, close, initialPerson, initialPeriod }: {
  row: FinanceRecord<"subscription">; records: FinanceRecord[]; repository: LifeRepository; hide: boolean; close: () => void;
  initialPerson?: string; initialPeriod?: string;
}) {
  const today = localDateInput(new Date());
  const [date, setDate] = useState(today);
  const [person, setPerson] = useState(initialPerson ?? row.payload.participants?.[0] ?? "");
  const [advanceThrough, setAdvanceThrough] = useState("");
  const through = advanceThrough > date ? advanceThrough : date;
  const [batch, setBatch] = useState(false);
  const [batchDates, setBatchDates] = useState<Record<string, string[]>>({});
  const [selected, select] = useState<string[]>(initialPeriod ? [initialPeriod] : []);
  const [part, setPart] = useState("");
  const [account, setAccount] = useState(row.payload.account);
  const [notes, setNotes] = useState("");
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { currency } = row.payload;
  const accounts = financeRows(records, "account").filter(row => !row.payload.archived && row.payload.currency === currency);
  const usableAccount = accounts.some(row => row.id === account);
  const periods = settlementPeriods(row, records, through, person);
  const amount = periods.reduce((sum, period) => selected.includes(period.date) ? sum + period.remaining : sum, BigInt(0));

  const members = planPeople(row.payload).map(name => ({
    name, periods: settlementPeriods(row, records, through, name),
  }));
  const payments = members.flatMap(({ name, periods }) => {
    const chosen = periods.filter(period => (Object.hasOwn(batchDates, name) ? batchDates[name] : []).includes(period.date));
    return chosen.length ? [{ person: name, dates: chosen.map(period => period.date),
      amount: chosen.reduce((sum, period) => sum + period.remaining, BigInt(0)) }] : [];
  });

  return <ModalDialog aria-label="結算週期交易" busy={busy} onDismiss={close}
    className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-auto rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-5 text-[var(--color-text)] backdrop:bg-black/40">
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (submitting.current || !usableAccount) return;
      submitting.current = true;
      setBusy(true);
      setError("");
      try {
        if (batch) await repository.settleRecurringBatch(row, payments, date, account, notes, !!advanceThrough);
        else await repository.settleRecurringFinance(row, person, selected, date, part.trim() ? minorUnits(part, currency) : amount, { account, notes, advance: !!advanceThrough });
        close();
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "結算失敗");
      } finally { submitting.current = false; setBusy(false); }
    }}>
      <h2 className="font-semibold">結算{row.payload.type === "income" ? "應收" : "應付"} · {row.payload.title}</h2>
      <fieldset disabled={busy} className="space-y-3">
        <label><input type="checkbox" checked={batch} onChange={event => setBatch(event.target.checked)}/> 批次結算</label>
        {!batch && <label className="grid gap-1">結算對象<select className={control} value={person} onChange={event => {
          setPerson(event.target.value); select([]); setPart("");
        }}>{planPeople(row.payload).map(name => <option key={name}>{name}</option>)}</select></label>}
        <label className="grid gap-1">實際結算日<input type="date" required max={today} className={control} value={date} onChange={event => {
          setDate(event.target.value); setBatchDates({}); select([]); setPart("");
        }}/></label>
        <label className="grid gap-1">提前結算至指定期別（選填）
          <input type="date" min={date} className={control} value={advanceThrough} onChange={event => {
            setAdvanceThrough(event.target.value); select([]); setBatchDates({}); setPart("");
          }}/></label>
        <label className="grid gap-1">結算帳戶<select required className={control} value={usableAccount ? account : ""} onChange={event => setAccount(event.target.value)}>
          <option value="" disabled>請選擇帳戶</option>
          {accounts.map(row => <option key={row.id} value={row.id}>{row.payload.title} · {currency}</option>)}
        </select></label>
        {batch ? <div className="max-h-64 overflow-auto">{members.map(({ name, periods }) => <fieldset key={name}>
          <legend>{name}</legend>{periods.map(period => <label className="flex min-h-11 gap-2" key={period.date}>
            <input type="checkbox" checked={(Object.hasOwn(batchDates, name) ? batchDates[name] : []).includes(period.date) ?? false} onChange={event => {
              const checked = event.target.checked;
              setBatchDates(current => ({ ...current, [name]: checked ? [...(Object.hasOwn(current, name) ? current[name] : []), period.date]
                : (Object.hasOwn(current, name) ? current[name] : []).filter(day => day !== period.date) }));
            }}/>{period.date} · {hide ? "••••" : money(period.remaining, currency)}</label>)}</fieldset>)}
          {payments.map(payment => <p key={payment.person}>{payment.person} · {new Set(payment.dates.map(day => row.payload.expenseByPeriod?.[day] ?? row.payload.originalExpense ?? "")).size} 筆交易 · {hide ? "••••" : money(payment.amount, currency)}</p>)}
        </div> : <><fieldset className="max-h-48 overflow-auto"><legend>未結算期數</legend>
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
        </>}
        <label className="grid gap-1">備註<textarea className={control} maxLength={4000} value={notes} onChange={event => setNotes(event.target.value)}/></label>
        <p className="text-sm">留空時結清所選期數。部分結算時，依期數日期由早至晚抵扣。</p>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-2">
        <button className={control} disabled={busy || !usableAccount || (batch ? !payments.length : amount <= BigInt(0))}>確認結算</button>
        <button className={control} type="button" disabled={busy} onClick={close}>取消</button>
      </div>
    </form>
  </ModalDialog>;
}
