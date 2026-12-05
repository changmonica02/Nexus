import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import { OutlinedField } from "../../../components/OutlinedField";
import { useId, useRef, useState } from "react";
import {confirmDialog} from "../../../lib/confirmDialog";
import { FinancePanel, FinancePanelActions } from "./FinancePanels";
import { localDateInput } from "../../../lib/todoCalendar";
import type { LifeRepository } from "../LifeRepository";
import { control } from "../dashboard/styles";
import { currencyDigits, decimalText, minorUnits, money } from "./money";
import { financeRows, type FinanceRecord } from "./model";
import { planPeople, settlementPeriods } from "./settlement";

type SettlementDraft = {
  batchAmounts: Record<string, string>; date: string; person: string; advanceThrough: string; batch: boolean;
  batchDates: Record<string, string[]>; selected: string[]; part: string; account: string; notes: string;
};

export default function SettlementDialog({ row, records, repository, hide, close, initialPerson, initialPeriod }: {
  row: FinanceRecord<"subscription">; records: FinanceRecord[]; repository: LifeRepository; hide: boolean; close: () => void;
  initialPerson?: string; initialPeriod?: string;
}) {
  const today = localDateInput(new Date());
  const formId=useId();
  const draftKey = workspaceKey(row.workspace_owner_id, "finance.settlement", row.id, row.revision, initialPerson, initialPeriod);
  const [temporary] = useState(() => readWorkspaceDraft<SettlementDraft>(draftKey));
  const defaultPerson = initialPerson ?? row.payload.participants?.[0] ?? "";
  const [batchAmounts,setBatchAmounts]=useState<Record<string,string>>(temporary?.batchAmounts ?? {});
  const [date, setDate] = useState(temporary?.date ?? today);
  const [person, setPerson] = useState(temporary?.person ?? defaultPerson);
  const [advanceThrough, setAdvanceThrough] = useState(temporary?.advanceThrough ?? "");
  const through = advanceThrough > date ? advanceThrough : date;
  const [batch, setBatch] = useState(temporary?.batch ?? false);
  const [batchDates, setBatchDates] = useState<Record<string, string[]>>(temporary?.batchDates ?? {});
  const [selected, select] = useState<string[]>(temporary?.selected ?? (initialPeriod ? [initialPeriod] : []));
  const [part, setPart] = useState(temporary?.part ?? "");
  const [account, setAccount] = useState(temporary?.account ?? row.payload.account);
  const [notes, setNotes] = useState(temporary?.notes ?? "");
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

  const dirty = selected.join(",") !== (initialPeriod ?? "") || person !== defaultPerson || batch ||
    Object.values(batchDates).some(dates => dates.length > 0) || Object.values(batchAmounts).some(value => !!value) ||
    !!part || !!notes || !!advanceThrough || date !== today || account !== row.payload.account;
  useUnsavedDraft(dirty, busy, undefined, draftKey ? () => stashWorkspaceDraft(draftKey, {
    batchAmounts, date, person, advanceThrough, batch, batchDates, selected, part, account, notes,
  }) : undefined);
  async function dismiss() {
    if (!busy && (!dirty || await confirmDialog({title:"捨棄結算修改",message:"要關閉這次結算嗎？"}))) {
      discardWorkspaceDraft(draftKey);
      close();
    }
  }
  return <FinancePanel aria-label="結算週期交易" busy={busy} onDismiss={()=>void dismiss()}
    className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] open:flex open:flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)] backdrop:bg-black/40">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] p-4">
      <h2 className="min-w-0 break-words font-semibold">結算{row.payload.type==="income"?"應收":"應付"} · {row.payload.title}</h2>

    </header>
    <form id={formId} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" onSubmit={async event => {
      event.preventDefault();
      if (submitting.current || !usableAccount) return;
      submitting.current = true;
      setBusy(true);
      setError("");
      try {
        if (batch) await repository.settleRecurringBatch(row, payments.map(payment=>{
          const entered=Object.hasOwn(batchAmounts,payment.person) ? batchAmounts[payment.person].trim() : "";
          const amount=entered ? minorUnits(entered,currency) : payment.amount;
          if (amount<=BigInt(0) || amount>payment.amount) throw Error(payment.person+" 的金額須大於零，且不得超過未結算金額");
          return {...payment,amount};
        }), date, account, notes, !!advanceThrough);
        else await repository.settleRecurringFinance(row, person, selected, date, part.trim() ? minorUnits(part, currency) : amount, { account, notes, advance: !!advanceThrough });
        discardWorkspaceDraft(draftKey);
        close();
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : "結算失敗");
      } finally { submitting.current = false; setBusy(false); }
    }}>
      <fieldset disabled={busy} className="space-y-3">
        <label><input type="checkbox" checked={batch} onChange={event => setBatch(event.target.checked)}/> 批次結算</label>
        {!batch && <OutlinedField className="grid gap-1" label={"結算對象"}><select className={control} value={person} onChange={event => {
          setPerson(event.target.value); select([]); setPart("");
        }}>{planPeople(row.payload).map(name => <option key={name}>{name}</option>)}</select></OutlinedField>}
        <OutlinedField className="grid gap-1" label={"實際結算日"}><input type="date" required max={today} className={control} value={date} onChange={event => {
          setDate(event.target.value); setBatchDates({}); setBatchAmounts({}); select([]); setPart("");
        }}/></OutlinedField>
        <OutlinedField className="grid gap-1" label={"提前結算至指定期別（選填）"}><input type="date" min={date} className={control} value={advanceThrough} onChange={event => {
            setAdvanceThrough(event.target.value); select([]); setBatchDates({}); setBatchAmounts({}); setPart("");
          }}/></OutlinedField>
        <OutlinedField className="grid gap-1" label={"結算帳戶"}><select required className={control} value={usableAccount ? account : ""} onChange={event => setAccount(event.target.value)}>
          <option value="" disabled>請選擇帳戶</option>
          {accounts.map(row => <option key={row.id} value={row.id}>{row.payload.title} · {currency}</option>)}
        </select></OutlinedField>
        {batch ? <div className="max-h-64 overflow-auto">{members.map(({ name, periods }) => <fieldset key={name}>
          <legend>{name}</legend>{periods.map(period => <label className="flex min-h-11 gap-2" key={period.date}>
            <input type="checkbox" checked={(Object.hasOwn(batchDates, name) ? batchDates[name] : []).includes(period.date) ?? false} onChange={event => {
              const checked = event.target.checked;
              setBatchDates(current => ({ ...current, [name]: checked ? [...(Object.hasOwn(current, name) ? current[name] : []), period.date]
                : (Object.hasOwn(current, name) ? current[name] : []).filter(day => day !== period.date) }));
            }}/>{period.date} · {hide ? "••••" : money(period.remaining, currency)}</label>)}</fieldset>)}
          {payments.map(payment => <label key={payment.person} className="grid gap-1">
            {payment.person} 實際金額（{currency}，選填）
            <input className={control} inputMode="decimal" value={Object.hasOwn(batchAmounts,payment.person)?batchAmounts[payment.person]:""}
              placeholder={decimalText(payment.amount,currencyDigits(currency))}
              onChange={event=>setBatchAmounts({...batchAmounts,[payment.person]:event.target.value})}/>
          </label>)}
        </div> : <><fieldset className="max-h-48 overflow-auto"><legend>未結算期數</legend>
          {periods.length === 0 && <p>目前沒有未結算期數。</p>}
          {periods.map(period => <label className="flex min-h-11 items-center gap-2" key={period.date}>
            <input type="checkbox" checked={selected.includes(period.date)} onChange={event =>
              select(current => event.target.checked ? [...current, period.date] : current.filter(item => item !== period.date))}/>
            {period.date} · {hide ? "••••" : money(period.remaining, currency)}
          </label>)}
        </fieldset>
        <label className="grid gap-1">部分結算金額（{currency}，選填）
          <input className={control} type="text" inputMode="decimal" autoCorrect="off" value={part}
            placeholder={decimalText(amount, currencyDigits(currency))} onChange={event => setPart(event.target.value)}/>
        </label>
        </>}
        <OutlinedField className="grid gap-1" label={"備註"}><textarea className={control} maxLength={4000} value={notes} onChange={event => setNotes(event.target.value)}/></OutlinedField>
        <p className="text-sm">留空時結清所選期數。部分結算時，依期數日期由早至晚抵扣。</p>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
    <FinancePanelActions>
        <button className={control} type="button" disabled={busy} onClick={()=>void dismiss()}>取消</button>
        <button className={control} form={formId} disabled={busy || !usableAccount || (batch ? !payments.length : amount<=BigInt(0))}>確認結算</button>
      </FinancePanelActions>
  </FinancePanel>;
}
