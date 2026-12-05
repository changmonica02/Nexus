import { useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { OutlinedField } from "../../../components/OutlinedField";
import { useRef, useState } from "react";
import { confirmDialog } from "../../../lib/confirmDialog";
import { FinancePanel, FinancePanelActions } from "./FinancePanels";
import { control, surface } from "../dashboard/styles";
import CategoryAppearanceFields from "../CategoryAppearanceFields";
import type { LifeRepository } from "../LifeRepository";
import { categoryColor, categoryReferences } from "./categories";
import { financeRow, preferencesId, type FinanceCategory, type FinancePayloads, type FinanceRecord } from "./model";

type CategoryType = FinanceCategory["type"];

export default function CategoryManager({ categories, records, prefs, row, owner, repository }: {
  categories: FinanceCategory[]; records: FinanceRecord[]; prefs: FinancePayloads["preferences"];
  row?: FinanceRecord<"preferences">; owner: string | null; repository: LifeRepository;
}) {
  const [type, setType] = useState<CategoryType>("expense");
  const [draft, setDraft] = useState<FinanceCategory>();
  const [baseline, setBaseline] = useState<FinanceCategory>();
  const [transfer, setTransfer] = useState<FinanceCategory>();
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [problem, setProblem] = useState("");
  const visible = categories.filter(category => category.type === type);
  const references = (id: string) => records.filter(record => categoryReferences(record).includes(id));
  const keyFor = (category: FinanceCategory) => workspaceKey(owner, "finance.category",
    row?.revision, categories.some(item => item.id === category.id) ? category.id : ["new", category.type]);
  const draftKey = baseline ? keyFor(baseline) : undefined;
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(baseline);
  useUnsavedDraft(dirty, busy, undefined, draft && draftKey ? () => stashWorkspaceDraft(draftKey, draft) : undefined);
  const open = (category: FinanceCategory) => {
    setProblem("");
    setDraft(readWorkspaceDraft<FinanceCategory>(keyFor(category)) ?? category);
    setBaseline(category);
  };
  const save = async (next: FinanceCategory[], operation?: Parameters<LifeRepository["saveFinanceCategories"]>[2]) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem("");
    try {
      const payload = { ...prefs, categories: next.filter(category => !category.archived).map(category => category.id), categorySettings: next };
      await repository.saveFinanceCategories(row ? { ...row, payload } : financeRow(owner, "preferences", payload, preferencesId(owner)), row, operation);
      discardWorkspaceDraft(draftKey);
      setDraft(undefined);
      setTransfer(undefined);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "分類儲存失敗");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const dismiss = async () => {
    if (!busy && (JSON.stringify(baseline) === JSON.stringify(draft) || await confirmDialog({
      title: "捨棄修改", message: "要捨棄分類變更嗎？",
    }))) {
      discardWorkspaceDraft(draftKey);
      setDraft(undefined);
    }
  };
  const update = (category: FinanceCategory) => categories.map(item => item.id === category.id ? category : item);
  const dialogClass = "m-auto max-h-[90dvh] w-[min(94vw,30rem)] rounded-xl border border-[var(--color-border)]";
  return <section className={surface + " space-y-3"} aria-label="分類管理">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">分類管理</h3>
      <button type="button" className={control} disabled={busy} onClick={() => open({
        id: crypto.randomUUID(), type, name: "", color: categoryColor, archived: false,
      })}>新增分類</button>
    </div>
    <div className="flex gap-2" role="group" aria-label="分類類型">
      {(["expense", "income"] as const).map(key => <button type="button" key={key} className={control} aria-pressed={type === key}
        onClick={() => setType(key)}>{key === "expense" ? "支出分類" : "收入分類"}</button>)}
    </div>
    {!visible.length && <p>尚無分類。</p>}
    <ul className="divide-y divide-[var(--color-border)]">
      {visible.map((category, index) => {
        const affected = references(category.id);
        return <li key={category.id} className="flex flex-wrap items-center gap-2 py-2">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span aria-hidden="true" style={{ color: category.color }}>●</span>
            <span className="break-all">{category.name}{category.archived && "（已封存）"}</span>
          </span>
          <button type="button" className={control} disabled={busy} onClick={() => open(category)}>編輯</button>
          {[-1, 1].map(direction => <button key={direction} type="button" className={control}
            aria-label={direction < 0 ? "上移 " + category.name : "下移 " + category.name}
            disabled={busy || !visible[index + direction]} onClick={() => {
              const next = [...categories];
              const from = next.indexOf(category), to = next.indexOf(visible[index + direction]);
              [next[from], next[to]] = [next[to], next[from]];
              void save(next);
            }}>{direction < 0 ? "↑" : "↓"}</button>)}
          <button type="button" className={control} disabled={busy} onClick={() => void save(update({
            ...category, archived: !category.archived,
          }))}>{category.archived ? "恢復" : "封存"}</button>
          {affected.length > 0 && <button type="button" className={control} disabled={busy} onClick={() => {
            setProblem(""); setTarget(""); setTransfer(category);
          }}>轉移／合併</button>}
          {!affected.length && <button type="button" className={control} disabled={busy} onClick={async () => {
            if (await confirmDialog({ title: "刪除分類", message: `確定刪除「${category.name}」？`, danger: true })) {
              void save(categories.filter(item => item.id !== category.id), { source: category.id, affected });
            }
          }}>刪除</button>}
        </li>;
      })}
    </ul>
    {problem && !draft && !transfer && <p role="alert">{problem}</p>}
    {draft && <FinancePanel className={dialogClass} aria-label="編輯分類" dismissOnBackdrop busy={busy} onDismiss={() => void dismiss()}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={event => {
        event.preventDefault();
        const name = draft.name.trim();
        if (!name || categories.some(item => item.id !== draft.id && item.type === draft.type && item.name === name)) {
          setProblem("請輸入同類型中未使用的分類名稱。");
          return;
        }
        const item = { ...draft, name };
        void save(categories.some(category => category.id === draft.id) ? update(item) : [...categories, item]);
      }}>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <h4 className="font-semibold">編輯分類</h4>
        <OutlinedField className="grid gap-1" label={"名稱"}><input className={control} required maxLength={160} value={draft.name} disabled={busy}
          onChange={event => setDraft({ ...draft, name: event.target.value })}/></OutlinedField>
        <CategoryAppearanceFields color={draft.color} disabled={busy} onChange={patch=>setDraft({ ...draft, ...patch })}/>
        {problem && <p role="alert">{problem}</p>}
        </div>
        <FinancePanelActions>
          <button className={control} disabled={busy}>儲存</button>
          <button type="button" className={control} disabled={busy} onClick={() => void dismiss()}>取消</button>
        </FinancePanelActions>
      </form>
    </FinancePanel>}
    {transfer && <FinancePanel className={dialogClass} aria-label="轉移分類引用" busy={busy} onDismiss={() => setTransfer(undefined)}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      <h4 className="font-semibold">轉移「{transfer.name}」</h4>
      <p>將更新 {references(transfer.id).length} 筆交易、週期交易、預算或預估支出紀錄。</p>
      <OutlinedField className="grid gap-1" label={"目的分類"}><select className={control} value={target} disabled={busy} onChange={event => setTarget(event.target.value)}>
        <option value="">請選擇分類</option>
        {visible.filter(item => !item.archived && item.id !== transfer.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></OutlinedField>
      {problem && <p role="alert">{problem}</p>}
      </div>
      <FinancePanelActions>
        <button type="button" className={control} disabled={busy || !target}
          onClick={() => void save(categories, { source: transfer.id, target, affected: references(transfer.id) })}>確認轉移</button>
        <button type="button" className={control} disabled={busy || !target}
          onClick={() => void save(update({ ...transfer, archived: true }), { source: transfer.id, target, affected: references(transfer.id) })}>確認合併並封存</button>
        <button type="button" className={control} disabled={busy} onClick={() => setTransfer(undefined)}>取消</button>
      </FinancePanelActions>
    </FinancePanel>}
  </section>;
}
