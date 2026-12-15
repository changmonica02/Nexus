"use client";
import { OutlinedField } from "./OutlinedField";
import { EditableWorkspaceTitle, PageHeader} from "./WorkspaceNavigation";

import DrawWorkspace from "./DrawWorkspace";
import type { Page } from "../lib/types";

type UtilityKind = "web" | "counter" | "draw";
type Link = { id: string; label: string; url: string };
type CounterItem = { id: string; name: string; value: number; group?: string };
const id = () => crypto.randomUUID();

export default function UtilityView({ page, onUpdate, onBack }: { page: Page; onUpdate: (patch: Partial<Page>) => void; onBack: () => void }) {
  const kind = page.kind as UtilityKind;
  const data = (page.content_json || {}) as { links?: Link[]; counters?: CounterItem[]; intro?: string };
  const update = (patch: object) => onUpdate({ content_json: { ...data, ...patch }, content_text: JSON.stringify({ ...data, ...patch }) });
  const title = kind === "web" ? "網頁" : kind === "counter" ? "計數" : "抽選";

  if(kind==="draw")return <DrawWorkspace key={page.id} page={page} onUpdate={onUpdate} onBack={onBack}/>;
  return <main className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-10" style={{ backgroundColor: "var(--color-editor-bg)", color: "var(--color-text)" }}>
    <section className="mx-auto max-w-3xl">
      <PageHeader onBack={onBack} title={<EditableWorkspaceTitle key={page.id} title={page.title} placeholder={`未命名${title}`} renameLabel="重新命名" onChange={next=>onUpdate({title:next})}/>}/>
      {kind === "web" && <div className="space-y-4"><OutlinedField label="簡短介紹"><textarea value={data.intro || ""} onChange={(event) => update({ intro: event.target.value })} placeholder="簡短介紹…" className="w-full rounded-xl border bg-transparent p-3 text-sm" style={{ borderColor: "var(--color-border)" }} /></OutlinedField>{(data.links || []).map((link) => <div key={link.id} className="flex gap-2"><OutlinedField label="連結名稱"><input value={link.label} onChange={(event) => update({ links: (data.links || []).map((x) => x.id === link.id ? { ...x, label: event.target.value } : x) })} placeholder="連結名稱" className="w-1/3 rounded border bg-transparent px-2" style={{ borderColor: "var(--color-border)" }} /></OutlinedField><OutlinedField label="網址"><input value={link.url} onChange={(event) => update({ links: (data.links || []).map((x) => x.id === link.id ? { ...x, url: event.target.value } : x) })} placeholder="https://" className="min-w-0 flex-1 rounded border bg-transparent px-2" style={{ borderColor: "var(--color-border)" }} /></OutlinedField><button onClick={() => update({ links: (data.links || []).filter((x) => x.id !== link.id) })}>×</button></div>)}<button onClick={() => update({ links: [...(data.links || []), { id: id(), label: "", url: "" }] })} className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: "var(--color-border)" }}>＋ 新增連結</button></div>}
      {kind === "counter" && <div className="space-y-3">{(data.counters || []).map((item) => <div key={item.id} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_8rem_6rem_2rem] gap-2 rounded-xl border p-3" style={{ borderColor: "var(--color-border)" }}><OutlinedField label="小組／項目名稱"><input value={item.name} onChange={(event) => update({ counters: (data.counters || []).map((x) => x.id === item.id ? { ...x, name: event.target.value } : x) })} placeholder="小組／項目名稱" className="bg-transparent outline-none" /></OutlinedField><OutlinedField label="大組名稱"><input value={item.group || ""} onChange={(event) => update({ counters: (data.counters || []).map((x) => x.id === item.id ? { ...x, group: event.target.value } : x) })} placeholder="大組名稱" className="rounded border bg-transparent px-2 text-xs" style={{ borderColor: "var(--color-border)" }} /></OutlinedField><input type="number" value={item.value} onChange={(event) => update({ counters: (data.counters || []).map((x) => x.id === item.id ? { ...x, value: Number(event.target.value) } : x) })} className="rounded border bg-transparent px-2" style={{ borderColor: "var(--color-border)" }} /><button onClick={() => update({ counters: (data.counters || []).filter((x) => x.id !== item.id) })}>×</button></div>)}<div className="grid gap-2 sm:grid-cols-2">{Object.entries((data.counters || []).reduce<Record<string, number>>((groups, item) => { const group = item.group?.trim() || "未分組"; groups[group] = (groups[group] || 0) + (Number(item.value) || 0); return groups; }, {})).map(([group, total]) => <div key={group} className="rounded-lg border p-3 text-sm" style={{ borderColor: "var(--color-border)" }}><span className="opacity-60">{group}</span><strong className="float-right">{total}</strong></div>)}</div><div className="text-sm opacity-70">全部合計：{(data.counters || []).reduce((sum, item) => sum + (Number(item.value) || 0), 0)}</div><button onClick={() => update({ counters: [...(data.counters || []), { id: id(), name: "新小組", group: "", value: 0 }] })} className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: "var(--color-border)" }}>＋ 新增小組</button></div>}
    </section>
  </main>;
}
