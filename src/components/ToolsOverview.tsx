"use client";
import type { StorageAdapter } from "../infrastructure/storage/StorageAdapter";
import {QuickDraw,modes,type Mode} from "../features/draw/QuickDraw";
import {PageHeader} from "./WorkspaceNavigation";
import FloatingPanel from "./FloatingPanel";
import {OutlinedField} from "./OutlinedField";
import {Hash,Shuffle,CircleDot,Dice5,Users,ListChecks,Plus,Database,ChevronRight} from "lucide-react";
import {readDatabase} from "../features/draw/engine";
import ToolsTimer from "../features/life/ToolsTimer";
import { useState } from "react";
import type { Page } from "../lib/types";
import { useLanguage } from "../lib/LanguageContext";
import type { PageActions } from "./PageCollection";
import FeatureOverview from "./FeatureOverview";
import FeatureIcon from "./FeatureIcon";
import CreationChoiceDialog from "./CreationChoiceDialog";
export default function ToolsOverview({
  pages,
  storage,
  onOpen,
  onCreate,
  kind,
  onKind,
  ...actions
}: PageActions & {
  kind: "counter" | "draw" | "timer";
  storage?: StorageAdapter;
  onKind: (kind: "counter" | "draw" | "timer") => void;
  pages: Page[];
  onOpen: (id: string) => void;
  onCreate: (kind: "counter" | "draw",title?:string) => void;
}) {
  const { t } = useLanguage(),
    [creating, setCreating] = useState(false);
  const [quick,setQuick]=useState<Mode|null>(null),[name,setName]=useState("");
  const drawPages=pages.filter(p=>p.kind==="draw"&&!p.deleted_at);
  const uniqueName=(value:string)=>{const base=value.trim()||"未命名資料庫";const used=new Set(drawPages.map(p=>p.title));let n=base,i=1;while(used.has(n))n=base+"（"+i+++"）";return n;};
  if(kind==="draw"&&quick)return <QuickDraw key={quick+":"+(storage?.getWorkspaceOwner?.()??"anonymous")} mode={quick} owner={storage?.getWorkspaceOwner?.()??null} onBack={()=>setQuick(null)}/>;
  if(kind==="draw")return <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--color-editor-bg)] text-[var(--color-text)]"><section className="mx-auto max-w-3xl space-y-4 p-4 sm:px-10"><PageHeader title="抽選"/><nav className="flex gap-2">{(["counter","draw","timer"] as const).map(v=><button key={v} className={"min-h-11 rounded-lg px-4 "+(v==="draw"?"bg-zinc-500/15 font-semibold":"")} onClick={()=>{setCreating(false);setQuick(null);onKind(v);}}>{v==="counter"?"計數":v==="draw"?"抽選":"計時工具"}</button>)}</nav><h2 className="font-semibold">快速抽選</h2><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{modes.map(([v,l],i)=>{const Icon=[Hash,Shuffle,CircleDot,Dice5,Users,ListChecks][i];return <button key={v} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-[var(--color-border)]" onClick={()=>setQuick(v)}><Icon size={25}/><span className="text-sm">{l}</span></button>;})}</div><div className="flex items-center justify-between border-t border-[var(--color-border)] pt-3"><h2 className="font-semibold">抽選資料庫</h2><button className="min-h-11 px-3" aria-label="新增抽選資料庫" onClick={()=>{setName("");setCreating(true);}}><Plus size={20}/></button></div><div className="divide-y divide-[var(--color-border)]">{drawPages.map(p=>{const db=readDatabase(p.content_json);return <button key={p.id} className="flex w-full items-center gap-3 py-3 text-left" onClick={()=>onOpen(p.id)}><Database size={20}/><span className="min-w-0 flex-1"><span className="block break-words font-medium">{p.title||"未命名資料庫"}</span><span className="text-xs opacity-60">{db.items.length} 筆資料 · {db.tags.length} 個標籤</span></span><ChevronRight size={18}/></button>;})}</div>{!drawPages.length&&<p className="py-6 text-center text-sm opacity-60">尚無抽選資料庫</p>}{creating&&<FloatingPanel open label="新增抽選資料庫" onClose={()=>setCreating(false)}><form className="space-y-4" onSubmit={e=>{e.preventDefault();setCreating(false);onCreate("draw",uniqueName(name));}}><h2 className="text-lg font-semibold">新增抽選資料庫</h2><OutlinedField label="名稱"><input className="min-h-11 w-full bg-transparent px-3" value={name} placeholder={uniqueName("")} onChange={e=>setName(e.target.value)}/></OutlinedField><div className="flex justify-end gap-2"><button type="button" className="min-h-11 px-3" onClick={()=>setCreating(false)}>取消</button><button type="submit" className="min-h-11 rounded-lg bg-blue-600 px-4 text-white">新增</button></div></form></FloatingPanel>}</section></main>;
  if (kind === "timer" && storage) return <section className="flex min-h-0 min-w-0 flex-1 flex-col"><div className="flex flex-wrap items-center gap-3 p-4"><button type="button" className="min-h-11 rounded-lg border border-[var(--color-border)] px-3" onClick={()=>onKind("counter")}>返回工具</button><h2 className="text-2xl font-semibold">計時工具</h2></div><ToolsTimer key={storage.getWorkspaceOwner?.()??"anonymous"} storage={storage} pages={pages}/></section>;
  return (
    <FeatureOverview title={t("ui.tools")} description="" feature="tools" actionLabel={t("ui.create")} onCreate={()=>setCreating(true)}
      pages={pages.filter(p=>p.kind===kind&&!p.deleted_at)} onSelectPage={onOpen} viewStorageKey={"nexus-tools-"+kind+"-view"} {...actions}
      beforeList={
        <div className="space-y-3"><nav aria-label={t("ui.tools")} className="flex gap-2">
          {(["counter", "draw"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={kind === value}
              onClick={() => onKind(value)}
              className="flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm hover:bg-zinc-500/10"
              style={{
                background: kind === value ? "var(--color-border)" : undefined,
              }}
            >
              <FeatureIcon feature={value} />
              {t("ui.feature." + value)}
            </button>
          ))}
          {storage&&<button type="button" className="min-h-11 rounded-lg px-4 text-sm hover:bg-zinc-500/10" onClick={()=>onKind("timer")}>計時工具</button>}
        </nav></div>
      }>
        {creating && (
          <CreationChoiceDialog
            title={t("ui.create")}
            options={(["counter", "draw"] as const).map((id) => ({
              id,
              label: t("ui.create." + id),
            }))}
            onChoose={(id) => {
              setCreating(false);
              onCreate(id as "counter" | "draw");
            }}
            onClose={() => setCreating(false)}
          />
        )}
    </FeatureOverview>
  );
}
