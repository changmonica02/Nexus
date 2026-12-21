import { FinanceNumericField } from "./FinanceKeypad";
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { OutlinedField } from "../../../components/OutlinedField";
import {useRef,useState} from "react";
import { FinancePanel, FinancePanelActions } from "./FinancePanels";
import {confirmDialog} from "../../../lib/confirmDialog";
import {localDateInput} from "../../../lib/todoCalendar";
import {useUnsavedDraft} from "../../dictionary/useUnsavedDraft";
import {control} from "../dashboard/styles";
import type {LifeRepository} from "../LifeRepository";
import {financeCategories} from "./categories";
import {recurringTerms} from "./ledger";
import {isSharedBilling} from "./sharedBalance";
import {defaultPreferences,financeRows,type FinanceRecord} from "./model";
import {currencyDigits,decimalText,minorUnits} from "./money";

export default function RecurringPaymentDialog({row,records,repository,hidden,close}: {
  row: FinanceRecord<"subscription">; records: FinanceRecord[]; repository: LifeRepository; hidden: boolean; close:()=>void;
}) {
  const baseTerms=recurringTerms(row.payload,row.payload.next);
  const shared=isSharedBilling(row.payload)?row.payload.sharedBalance:undefined;
  const terms=shared?.payTotal?{...baseTerms,type:"expense" as const,amount:shared.total,account:shared.debitAccount,category:shared.category??baseTerms.category}:baseTerms;
  const transfer=terms.type==="transfer";
  const title=terms.type==="income"?"確認收款":transfer?"確認轉帳":"確認扣款";
  const accounts=financeRows(records,"account").filter(item=>item.payload.currency===terms.currency && item.id!==terms.target &&
    !item.payload.archived);
  const categories=financeCategories(financeRows(records,"preferences")[0]?.payload??defaultPreferences,records)
    .filter(item=>item.type===(terms.type==="income"?"income":"expense") && (!item.archived || item.id===terms.category));
  const [initial]=useState(()=>({date:localDateInput(new Date()),amount:decimalText(BigInt(terms.amount),currencyDigits(terms.currency)),
    account:accounts.some(item=>item.id===terms.account&&!item.payload.archived)?terms.account:(accounts.filter(item=>!item.payload.archived).length===1?accounts.find(item=>!item.payload.archived)!.id:""),category:terms.category}));
  const draftKey = workspaceKey(row.workspace_owner_id, "finance.payment", row.id, row.revision, row.payload.next);
  const [draft,setDraft]=useState(() => readWorkspaceDraft<typeof initial>(draftKey) ?? initial);
  const [busy,setBusy]=useState(false);
  const [problem,setProblem]=useState("");
  const submitting=useRef(false);
  const dirty=JSON.stringify(draft)!==JSON.stringify(initial);
  useUnsavedDraft(dirty,busy,undefined,draftKey ? () => stashWorkspaceDraft(draftKey,draft) : undefined);
  async function dismiss() {
    if (!busy && (!dirty || await confirmDialog({title:"捨棄修改",message:"要捨棄這筆入帳修改嗎？"}))) {
      discardWorkspaceDraft(draftKey);
      close();
    }
  }
  async function submit() {
    if (submitting.current) return;
    submitting.current=true;
    setBusy(true);setProblem("");
    try {
      const amount=minorUnits(draft.amount,terms.currency);
      if (amount<=BigInt(0)) throw Error("金額須大於零");
      if (!accounts.some(item=>item.id===draft.account&&!item.payload.archived)) throw Error("請選擇有效的入帳帳戶");
      await repository.confirmSubscription(row,draft.date,{amount:String(amount),account:draft.account,category:draft.category});
      discardWorkspaceDraft(draftKey);
      close();
    } catch(error) {setProblem(error instanceof Error?error.message:"無法入帳");}
    finally {submitting.current=false;setBusy(false);}
  }
  return <FinancePanel aria-label={title} busy={busy} onDismiss={()=>void dismiss()}
    size="small">
    <form onSubmit={event=>{event.preventDefault();void submit();}} className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border)] p-4">
        <h2 className="text-xl font-semibold">{title}</h2>
  
      </header>
      <fieldset className="grid min-h-0 min-w-0 flex-1 gap-3 overflow-auto p-4" disabled={busy}>
        <p className="break-words">{terms.title} · {row.payload.next} 期</p>
        <OutlinedField className="grid gap-1" label={<>金額（{terms.currency}）</>}><FinanceNumericField className={control} required digits={currencyDigits(terms.currency)} hidden={hidden} readOnly={transfer}
          value={draft.amount} onValueChange={amount=>setDraft(current=>({...current,amount}))}/></OutlinedField>
        <OutlinedField className="grid gap-1" label={"實際日期"}><input className={control} required type="date" value={draft.date}
          onChange={event=>setDraft({...draft,date:event.target.value})}/></OutlinedField>
        <OutlinedField className="grid gap-1" label={"帳戶"}><select className={control} required value={draft.account} disabled={transfer}
          onChange={event=>setDraft({...draft,account:event.target.value})}>
          <option value="">選擇帳戶</option>{accounts.map(item=><option key={item.id} value={item.id}>{item.payload.title}</option>)}</select></OutlinedField>
        {!transfer && <OutlinedField className="grid gap-1" label={"分類"}><select className={control} value={draft.category}
          onChange={event=>setDraft({...draft,category:event.target.value})}>
          <option value="">未指定</option>{categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></OutlinedField>}
        {problem && <p role="alert">{problem}</p>}
      </fieldset>
      <FinancePanelActions><button type="button" className={control} disabled={busy} onClick={()=>void dismiss()}>取消</button>
          <button className={control} disabled={busy}>{title}</button></FinancePanelActions>
    </form>
  </FinancePanel>;
}
