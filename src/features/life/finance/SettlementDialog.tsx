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
import { financeDate, financeRows, type FinanceRecord } from "./model";
import { allocateSettlement, planPeople, settlementPeriods } from "./settlement";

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
  const defaultPerson = initialPerson ?? planPeople(row.payload)[0] ?? "";
  const [batchAmounts,setBatchAmounts]=useState<Record<string,string>>(temporary?.batchAmounts ?? {});
  const [date, setDate] = useState(temporary?.date ?? today);
  const [person, setPerson] = useState(temporary?.person ?? defaultPerson);
  const [advanceThrough, setAdvanceThrough] = useState(temporary?.advanceThrough ?? "");
  const through = advanceThrough > date ? advanceThrough : date;
  const [batch, setBatch] = useState(temporary?.batch ?? false);
  const [batchDates, setBatchDates] = useState<Record<string, string[]>>(temporary?.batchDates ?? {});
  const [selected, select] = useState<string[]>(temporary?.selected ?? (initialPeriod ? [initialPeriod] : settlementPeriods(row,records,today,defaultPerson).map(period=>period.date)));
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

  const initialDates=initialPeriod?[initialPeriod]:settlementPeriods(row,records,today,defaultPerson).map(period=>period.date);
  const dirty = selected.join(",") !== initialDates.join(",") || person !== defaultPerson || batch ||
    Object.values(batchDates).some(dates => dates.length > 0) || Object.values(batchAmounts).some(value => !!value) ||
    !!part || !!notes || !!advanceThrough || date !== today || account !== row.payload.account;
  const preview=(()=>{try{if(!financeDate(date)||date>today||(advanceThrough&&(!financeDate(advanceThrough)||advanceThrough<date)))return null;const requested=batch?payments.map(payment=>({person:payment.person,dates:payment.dates,amount:batchAmounts[payment.person]?.trim()?minorUnits(batchAmounts[payment.person],currency):payment.amount})): [{person,dates:selected,amount:part.trim()?minorUnits(part,currency):amount}];if(!requested.length)return null;return requested.flatMap(payment=>allocateSettlement(settlementPeriods(row,records,through,payment.person),payment.dates,payment.amount).map(allocation=>({...allocation,person:payment.person})));}catch{return null;}})();
  const previewTotal=preview?.reduce((sum,p)=>sum+BigInt(p.amount),BigInt(0))??BigInt(0);
  const prepaidTotal=preview?.filter(p=>p.date>date).reduce((sum,p)=>sum+BigInt(p.amount),BigInt(0))??BigInt(0);
  const display=(value:bigint)=>hide?"••••":money(value,currency);
  useUnsavedDraft(dirty, busy, undefined, draftKey ? () => stashWorkspaceDraft(draftKey, {
    batchAmounts, date, person, advanceThrough, batch, batchDates, selected, part, account, notes,
  }) : undefined);
  async function dismiss() {
    if (!busy && (!dirty || await confirmDialog({title:"捨棄結算修改",message:"要關閉這次結算嗎？"}))) {
      discardWorkspaceDraft(draftKey);
      close();
    }
  }
  return <FinancePanel aria-label="週期收付款" busy={busy} onDismiss={()=>void dismiss()}
    className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] open:flex open:flex-col overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text)] backdrop:bg-black/40">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] p-4">
      <h2 className="min-w-0 break-words font-semibold">{row.payload.type==="income"?"收款":"付款"} · {row.payload.title}</h2>

    </header>
    <form id={formId} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" onSubmit={async event => {
      event.preventDefault();
      if (submitting.current || !usableAccount || !preview || previewTotal<=BigInt(0)) return;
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
        <label><input type="checkbox" checked={batch} onChange={event => setBatch(event.target.checked)}/> 批次收付款</label>
        {!batch && <OutlinedField className="grid gap-1" label={"成員"}><select className={control} value={person} onChange={event => {
          setPerson(event.target.value); select(settlementPeriods(row,records,date,event.target.value).map(period=>period.date)); setPart("");
        }}>{planPeople(row.payload).map(name => <option key={name}>{name}</option>)}</select></OutlinedField>}
        <OutlinedField className="grid gap-1" label={"日期"}><input type="date" required max={today} className={control} value={date} onChange={event => {
          setDate(event.target.value); setBatchDates({}); setBatchAmounts({}); select(settlementPeriods(row,records,event.target.value,person).map(period=>period.date)); setPart("");
        }}/></OutlinedField>
        <details><summary className="cursor-pointer py-2 text-sm">預繳未來期別</summary><OutlinedField className="grid gap-1" label={"提前結算至指定期別（選填）"}><input type="date" min={date} className={control} value={advanceThrough} onChange={event => {
            setAdvanceThrough(event.target.value); select(settlementPeriods(row,records,event.target.value>date?event.target.value:date,person).map(period=>period.date)); setBatchDates({}); setBatchAmounts({});
          }}/></OutlinedField></details>
        <OutlinedField className="grid gap-1" label={"收付款帳戶"}><select required className={control} value={usableAccount ? account : ""} onChange={event => setAccount(event.target.value)}>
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
        </div> : <><details><summary className="cursor-pointer py-2 text-sm">調整期別（已選 {selected.length} 期）</summary><fieldset className="max-h-48 overflow-auto"><legend>未結算期數</legend>
          {periods.length === 0 && <p>目前沒有未結算期數。</p>}
          {periods.map(period => <label className="flex min-h-11 items-center gap-2" key={period.date}>
            <input type="checkbox" checked={selected.includes(period.date)} onChange={event =>
              select(current => event.target.checked ? [...current, period.date] : current.filter(item => item !== period.date))}/>
            {period.date} · {hide ? "••••" : money(period.remaining, currency)}
          </label>)}
        </fieldset></details>
        <label className="grid gap-1">金額（{currency}，選填）
          <input className={control} type="text" inputMode="decimal" autoCorrect="off" value={part}
            placeholder={decimalText(amount, currencyDigits(currency))} onChange={event => setPart(event.target.value)}/>
        </label>
        </>}
        <OutlinedField className="grid gap-1" label={"備註"}><textarea className={control} maxLength={4000} value={notes} onChange={event => setNotes(event.target.value)}/></OutlinedField>
        <section className="space-y-2 rounded-xl bg-zinc-500/5 p-3"><h3 className="text-sm font-semibold">收付款摘要</h3>
          {preview?<><div className="flex justify-between gap-2 text-sm"><span>到期款項</span><strong>{display(previewTotal-prepaidTotal)}</strong></div>{prepaidTotal>BigInt(0)&&<div className="flex justify-between gap-2 text-sm"><span>預繳款項</span><strong>{display(prepaidTotal)}</strong></div>}
          <details><summary className="cursor-pointer text-xs">查看分配期別</summary><ul className="text-xs">{preview.map((p,i)=><li key={i} className="flex justify-between gap-2 py-1"><span>{batch?p.person+" · ":""}{p.date}{p.date>date?" · 預繳":""}</span><span>{display(BigInt(p.amount))}</span></li>)}</ul></details></>:<p className="text-xs opacity-75">請選擇期別並輸入有效金額，不得超過所選期別餘額。</p>}
        </section>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
    <FinancePanelActions><div className="mr-auto"><p className="text-xs opacity-70">本次入帳</p><strong className="text-lg tabular-nums">{display(previewTotal)}</strong></div>
        <button className={control} type="button" disabled={busy} onClick={()=>void dismiss()}>取消</button>
        <button className={control} form={formId} disabled={busy || !usableAccount || !preview || previewTotal<=BigInt(0)}>確認{row.payload.type==="income"?"收款":"付款"}</button>
      </FinancePanelActions>
  </FinancePanel>;
}
