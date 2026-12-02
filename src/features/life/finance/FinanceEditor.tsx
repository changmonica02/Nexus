import { useRef, useState } from "react";
import ModalDialog from "../../../components/ModalDialog";
import { confirmDialog } from "../../../lib/confirmDialog";
import type { LifeRepository } from "../LifeRepository";
import { useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import { control } from "../dashboard/styles";
import { encodeDraft, fieldsFor, initialDraft, kindLabels, populateDraft, type EditableKind } from "./financeFields";
import { recurringTerms } from "./ledger";
import { financeRow, financeRows, type FinanceCategory, type FinanceRecord } from "./model";

export type FinanceEdit = { kind: EditableKind; row?: FinanceRecord; preset?: Record<string, string>; occurrence?: string; quick?: boolean };

const recurringGroups = [
  ["基本資料", ["title", "type", "state", "icon", "url", "notes"]],
  ["成員與分攤", ["participants", "amount"]],
  ["週期規則", ["cycle", "interval", "next", "until", "trial"]],
  ["帳務設定", ["currency", "account", "target", "targetAmount", "category", "originalExpense"]],
] as const;

export default function FinanceEditor({ editor, records, base, categories, categorySettings, date, repository, owner, close, upload, download, hideAmounts, saveLinked }: {
  editor: FinanceEdit; records: FinanceRecord[]; base: string; categories: string[]; categorySettings?: FinanceCategory[]; date: Date;
  repository: LifeRepository; owner: string | null; saveLinked?:(row:FinanceRecord)=>Promise<void>; close: () => void; hideAmounts?: boolean;
  upload?: (file: File) => Promise<string>; download?: (id: string) => Promise<void>;
}) {
  const { kind, row, preset, occurrence, quick } = editor;
  const [scope, setScope] = useState<"single" | "future" | "all">(occurrence ? "single" : "all");
  const [recentTransactions] = useState(() => financeRows(records, "transaction")
    .sort((a, b) => b.created_at - a.created_at).slice(0, 50));
  const [baseline] = useState(() => row ? populateDraft(row.kind === "subscription" && occurrence ? { ...row, payload: { ...row.payload, ...recurringTerms(row.payload, occurrence), next: occurrence } } : row, base, date, records, categories)
    : { ...initialDraft(kind, base, date),
      ...(quick && { account: recentTransactions.find(item => financeRows(records, "account").some(account =>
        account.id === item.payload.account && !account.payload.archived))?.payload.account ?? "" }),
      ...preset });
  const [draft, setDraft] = useState(baseline);
  const [newId] = useState(() => row ? row.id : crypto.randomUUID());
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const dirty = scope !== (occurrence ? "single" : "all") || JSON.stringify(baseline) !== JSON.stringify(draft);
  useUnsavedDraft(dirty, busy);
  const categoryType = draft.type === "income" ? "income" : "expense";
  const options = categorySettings?.filter(item => (!item.archived && item.type === categoryType) || item.id === draft.category);
  const preferred = new Map<string, number>();
  if (quick) for (const [index, item] of recentTransactions.entries()) {
    const id = item.payload.category;
    if (item.payload.type === categoryType && id) preferred.set(id, (preferred.get(id) ?? 0) + 50 - index);
  }
  options?.sort((a, b) => (preferred.get(b.id) ?? 0) - (preferred.get(a.id) ?? 0));
  const fields = fieldsFor(kind, draft, records, options?.map(item => item.id) ?? categories, !!row)
    .map(field => field.key === "category" && options ? { ...field, options: field.options?.map(([id, label]): [string, string] => {
      const item = options.find(option => option.id === id);
      return [id, item ? item.icon + " " + item.name : label];
    }) } : field);

  const displayFields = quick ? [
    ...["type", "amount", "category", "account", "target", "targetAmount"].flatMap(key => fields.filter(field => field.key === key)),
    ...fields.filter(field => !["type", "amount", "category", "account", "target", "targetAmount"].includes(field.key)),
  ] : fields;

  async function submit(remove = false) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem("");
    try {
      if (remove && row) await repository.saveFinance(row, true);
      else {
        const previousNext = row?.kind === "subscription" ? (scope === "all" ? row.payload.next : occurrence ?? row.payload.next) : undefined;
        const namedDraft = quick && !draft.title.trim()
          ? { ...draft, title: options?.find(item => item.id === draft.category)?.name ?? (draft.type === "transfer" ? "轉帳" : draft.type === "income" ? "收入" : "支出") }
          : draft;
        const payload = encodeDraft(kind, namedDraft, fields, { previousNext });
        if (kind === "instrument") {
          const date = String(payload.priceDate);
          delete payload.priceDate;
          const history={...(row?.kind==="instrument"?row.payload.prices:{})};
          if(payload.price)history[date]=String(payload.price);
          else delete history[date];
          Object.assign(payload,{prices:history,price:history[Object.keys(history).sort().at(-1)??""]??""});
        }
        if(row?.kind==="transaction"&&row.payload.taskOccurrence)Object.assign(payload,{
          task:row.payload.task,taskOccurrence:row.payload.taskOccurrence,taskRunOnce:row.payload.taskRunOnce,
        });
        const next = row ? { ...row, payload } as FinanceRecord
          : financeRow(owner, kind, payload as never,
            newId);
        if (row?.kind === "subscription" && next.kind === "subscription") {
          await repository.editRecurringFinance(row, next.payload, scope === "all" ? row.payload.next : occurrence ?? row.payload.next, scope);
        } else if(saveLinked)await saveLinked(next);
        else await repository.saveFinance(next);
      }
      close();
    } catch (error) { setProblem(error instanceof Error ? error.message : "儲存失敗"); }
    finally { saving.current = false; setBusy(false); }
  }

  const title = (row ? "編輯" : "新增") + kindLabels[kind];
  const dismiss = async () => {
    if (!busy && (!dirty || await confirmDialog({ title: "捨棄修改", message: "要捨棄表單中的變更嗎？" }))) close();
  };
  const isRecurring = kind === "subscription";
  const visibleFields = displayFields.filter(item => !occurrence || scope !== "single" ||
    !["cycle", "interval", "next", "until", "trial", "url", "state", "icon", "participants", "originalExpense"].includes(item.key));
  const groups = isRecurring ? recurringGroups.map(([title, keys]) => ({
    title, fields: visibleFields.filter(item => keys.some(key => key === item.key)),
  })).filter(group => group.fields.length) : [{ title: "", fields: visibleFields }];

  return <ModalDialog dismissOnBackdrop={!isRecurring} aria-label={title} busy={busy} onDismiss={() => void dismiss()}
    className={(isRecurring
      ? "fixed inset-y-0 inset-x-auto end-0 m-0 h-dvh max-h-none w-full max-w-[46rem] rounded-none sm:rounded-s-2xl "
      : "m-auto max-h-[90dvh] w-[min(94vw,42rem)] rounded-2xl ") +
      "overflow-auto border border-[var(--color-border)] bg-[var(--color-bg)] p-5 text-[var(--color-text)] backdrop:bg-black/40"}>
    <h2 className="mb-4 text-xl font-semibold">{title}</h2>
    <form onSubmit={event => { event.preventDefault(); void submit(); }} className="space-y-4">
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        {row?.kind === "subscription" && occurrence && <label className="grid gap-1">套用範圍
          <select className={control} value={scope} onChange={event => {
            const value = event.target.value as typeof scope;
            setScope(value);
            setDraft(current => ({ ...current, next: value === "all" ? row.payload.next : occurrence }));
          }}><option value="single">僅本次</option><option value="future">本次及後續</option><option value="all">整個系列</option></select>
        </label>}
        {groups.map(group => <fieldset key={group.title} className={"grid min-w-0 gap-3 sm:grid-cols-2" + (isRecurring ? " rounded-xl border border-[var(--color-border)] p-3" : "")}>
        {group.title && <legend className="px-2 font-semibold">{group.title}</legend>}
        {group.fields.map(item => {
          const update = (value: string) => setDraft(current => ({
            ...current, [item.key]: value,
            ...(item.key === "type" && categorySettings?.some(category => category.id === current.category &&
              category.type !== (value === "income" ? "income" : "expense")) ? { category: "" } : {}),
          }));
          const label=item.label+(item.currency?`（${item.currency}）`:"");
          if (quick && item.key === "category" && options?.length) return <fieldset key={item.key} className="grid gap-2 sm:col-span-2">
            <legend className="mb-1">分類</legend>
            <div className="flex max-h-40 flex-wrap gap-1 overflow-auto">
              <button className={control} type="button" aria-pressed={!draft.category} onClick={() => update("")}>未指定</button>
              {options.map(category => <button key={category.id} className={control} type="button"
                aria-pressed={draft.category === category.id} onClick={() => update(category.id)}>
                <span aria-hidden="true" style={{ color: category.color }}>{category.icon}</span> {category.name}
              </button>)}
            </div>
          </fieldset>;
          if (item.key === "notes") return <details key={item.key} className="sm:col-span-2" open={!!baseline.notes}>
            <summary className="min-h-11 cursor-pointer">備註（選填）</summary>
            <textarea aria-label={label} className={control + " w-full"} autoCorrect="on" spellCheck rows={2}
              maxLength={4000} value={draft[item.key]} onChange={event => update(event.target.value)}/>
          </details>;
          return <label key={item.key} className={item.type === "check" ? "flex min-h-11 items-center gap-2" : "grid min-w-0 gap-1"}>
            {item.type === "check" ? <><input type="checkbox" checked={!!draft[item.key]} onChange={event => update(event.target.checked ? "1" : "")}/>{item.label}</> : <>
              {item.label}{item.currency && <span className="sr-only">（{item.currency}）</span>}
              {item.options ? <select aria-label={label} className={control} value={draft[item.key]} required={item.required} disabled={item.lock}
                onChange={event => update(event.target.value)}>{item.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                : item.type === "textarea" ? <textarea aria-label={label} className={control} autoCorrect="on" spellCheck rows={2} maxLength={4000} value={draft[item.key]} onChange={event => update(event.target.value)}/>
                  : <input aria-label={label} className={control} type={item.type === "money" || item.type === "quantity" ? hideAmounts ? "password" : "text" : item.type ?? "text"}
                    inputMode={item.type === "money" || item.type === "quantity" ? "decimal" : item.type === "number" ? "numeric" : undefined}
                    autoCorrect={item.type === undefined ? "on" : "off"}
                    spellCheck={item.type === undefined}
                    placeholder={item.type === "money" ? "例如 500" : item.type === "quantity" ? "例如 1.25" : item.key === "participants" ? "例如 小安、小宇，留空則逐期結算" : undefined}
                    required={item.required && !(quick && item.key === "title")} autoFocus={quick && item.key === "amount"} value={draft[item.key]} onChange={event => update(event.target.value)}/>}
            </>}
          </label>;
        })}
        </fieldset>)}
        {kind === "transaction" && upload && <label className="grid min-w-0 gap-1">交易附件<input className={control} type="file" onChange={async event => {
          const file = event.target.files?.[0];
          if (!file) return;
          setProblem("");
          setBusy(true);
          try {
            const id = await upload(file);
            setDraft(current => ({ ...current, attachment: id }));
          } catch (error) { setProblem(error instanceof Error ? error.message : "附件上傳失敗"); }
          finally { setBusy(false); }
        }}/></label>}
      </fieldset>
      {kind === "transaction" && draft.attachment && <div className="flex gap-2">
        {download && <button type="button" className={control} onClick={() => void download(draft.attachment).catch(error => setProblem(String(error.message)))}>下載附件</button>}
        <button type="button" className={control} onClick={() => { setDraft(current => ({ ...current, attachment: "" })); }}>解除附件連結</button>
      </div>}
      {problem && <p role="alert">{problem}</p>}
      <div className={"flex flex-wrap gap-2" + (isRecurring ? " sticky bottom-0 bg-[var(--color-bg)] py-2 pb-[max(.5rem,env(safe-area-inset-bottom))]" : "")}>
        <button className={control} disabled={busy}>儲存</button><button type="button" className={control} disabled={busy} onClick={() => void dismiss()}>取消</button>
        {row && row.kind !== "account" && row.kind !== "subscription" && <button type="button" className={control} disabled={busy} onClick={async () => {
          if (await confirmDialog({ title: "刪除財務紀錄", message: `確定刪除「${"title" in row.payload ? row.payload.title : ""}」？`, danger: true })) await submit(true);
        }}>刪除</button>}
      </div>
    </form>
  </ModalDialog>;
}
