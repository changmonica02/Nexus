"use client";
import type { StorageAdapter } from "../infrastructure/storage/StorageAdapter";
import {QuickDraw} from "./DrawWorkspace";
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
  onCreate: (kind: "counter" | "draw") => void;
}) {
  const { t } = useLanguage(),
    [creating, setCreating] = useState(false);
  const [quick,setQuick]=useState(false);
  if(kind==="draw"&&quick)return <section className="mx-auto w-full max-w-3xl overflow-y-auto p-4 space-y-3"><button type="button" className="min-h-11" onClick={()=>setQuick(false)}>返回抽選資料庫</button><h2 className="text-xl font-semibold">快速抽選</h2><QuickDraw/></section>;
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
        </nav>{kind==="draw"&&<button type="button" className="min-h-11 rounded-lg border border-[var(--color-border)] px-3" onClick={()=>setQuick(true)}>快速抽選</button>}</div>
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
