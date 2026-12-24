"use client";
import FeatureIcon from "./FeatureIcon";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PreferencesProps } from "./PreferencesMenu";
import { useLanguage } from "../lib/LanguageContext";
import { getHiddenFeatures, setHiddenFeatures, DEFAULT_FEATURE_ITEMS, getStoredFeatureOrderMode, setStoredFeatureOrderMode, getStoredCustomFeatureOrder, setStoredCustomFeatureOrder, type FeatureOrderMode } from "../lib/featurePreferences";
import DataSourcesAndCopyright from "./DataSourcesAndCopyright";
import HelpGuide from "./HelpGuide";

const sections = ["一般", "使用說明", "意見回饋", "關於 Nexus"] as const;
export default function SettingsDialog({ onClose }: PreferencesProps & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useLanguage();
  const [section, setSection] = useState<typeof sections[number]>("一般");
  const [showSources,setShowSources]=useState(false);
  const [hidden,setHidden]=useState(getHiddenFeatures);
  const [orderMode, setOrderMode] = useState(getStoredFeatureOrderMode);
  const [order, setOrder] = useState(getStoredCustomFeatureOrder);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const update = () => { setOrderMode(getStoredFeatureOrderMode()); setOrder(getStoredCustomFeatureOrder()); };
    window.addEventListener("nexus-feature-order-changed", update);
    return () => { dialog?.close(); window.removeEventListener("nexus-feature-order-changed", update); };
  }, []);
  const changeMode = (mode: FeatureOrderMode) => { setOrderMode(mode); setStoredFeatureOrderMode(mode); };
  const move = (index: number, step: number) => {
    const next = [...order];
    const target = index + step;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setOrder(next);
    setStoredCustomFeatureOrder(next);
  };
  const sectionLabel = (name:typeof sections[number]) => name === "一般" ? (t("settings.一般")==="一般"?"介面與導覽":t("settings.一般")) : name === "意見回饋" ? t("settings.feedback") : t(`settings.${name}`);
  const control = "rounded-lg border bg-transparent px-3 py-2 text-sm";
  return createPortal(<dialog ref={ref} aria-labelledby="settings-title" onCancel={onClose} className="m-auto h-[min(720px,90dvh)] max-h-[90dvh] w-[min(880px,94vw)] max-w-none overflow-hidden nexus-surface-overlay border p-0">
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex shrink-0 items-center justify-between border-b px-5 py-4" style={{ borderColor: "var(--color-border)" }}><h2 id="settings-title" className="text-lg font-semibold">{t("settings.title")}</h2><button autoFocus type="button" aria-label={t("settings.close")} onClick={onClose} className="rounded-lg px-3 py-1 text-xl hover:bg-zinc-500/10">×</button></header>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <nav aria-label={t("settings.categories")} className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 sm:w-44 sm:flex-col sm:border-b-0 sm:border-r" style={{ borderColor: "var(--color-border)", backgroundColor: "var(--surface-sidebar)", color: "var(--surface-sidebar-ink)" }}>{sections.map((name) => <button key={name} type="button" onClick={() => setSection(name)} aria-current={section === name ? "page" : undefined} className="shrink-0 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm hover:bg-zinc-500/10" style={{ backgroundColor: section === name ? "var(--theme-selected)" : undefined, color: section === name ? "var(--theme-selected-fg)" : undefined, borderInlineStart: section === name ? "3px solid var(--theme-accent)" : "3px solid transparent" }}>{sectionLabel(name)}</button>)}</nav>
        <section aria-label={section} className="min-h-0 min-w-0 flex-1 overflow-y-auto p-5 sm:p-7">
          <h3 className="mb-5 text-lg font-semibold">{sectionLabel(section)}</h3>
          {section === "一般" && <div className="space-y-4 rounded-xl bg-[var(--surface-card)] p-4 text-sm">
            <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-3"><legend className="mb-3 font-medium">{t("ui.featureOrder")}</legend>{([['recent', '最新使用排列（預設）'], ['default', '預設排列'], ['custom', '自訂排列']] as const).map(([value]) => <label key={value} className="flex cursor-pointer items-center justify-center gap-2 rounded-lg px-2 py-3 text-center" style={{ backgroundColor: orderMode===value?"var(--theme-accent)":"var(--surface-field)",color:orderMode===value?"var(--theme-accent-fg)":"var(--surface-field-ink)" }}><input className="sr-only" type="radio" name="feature-order" value={value} checked={orderMode === value} onChange={() => changeMode(value)} />{t("ui.order."+value)}</label>)}</fieldset>
            {orderMode === "custom" && <ol className="space-y-2">{order.map((id, index) => { const feature = DEFAULT_FEATURE_ITEMS.find((item) => item.id === id); if (!feature) return null; return <li key={id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2" style={{ borderColor: "var(--color-border)" }}><span><FeatureIcon feature={feature.id} className="mr-2"/>{index + 1}. {t("ui.feature."+feature.id)}</span><div className="flex gap-1"><button className="rounded px-2 py-1 hover:bg-zinc-500/10 disabled:opacity-30" type="button" aria-label={t("ui.moveUp",{name:t("ui.feature."+feature.id)})} disabled={index === 0} onClick={() => move(index, -1)}>↑</button><button className="rounded px-2 py-1 hover:bg-zinc-500/10 disabled:opacity-30" type="button" aria-label={t("ui.moveDown",{name:t("ui.feature."+feature.id)})} disabled={index === order.length - 1} onClick={() => move(index, 1)}>↓</button></div></li>; })}</ol>}
          </div>}
          {section === "一般" && <div className="mt-4 rounded-xl bg-[var(--surface-card)] p-4"><h4 className="text-sm font-medium">{t('ui.overview')}</h4><p className="my-3 text-xs opacity-70">{t('ui.visibilityHelp')}</p><div className="grid gap-2 sm:grid-cols-2">{DEFAULT_FEATURE_ITEMS.map(feature=><label key={feature.id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input className="peer sr-only" type="checkbox" checked={!hidden.includes(feature.id)} onChange={e=>{const next=e.target.checked?hidden.filter(id=>id!==feature.id):[...hidden,feature.id];setHidden(next);setHiddenFeatures(next);}}/><FeatureIcon feature={feature.id}/>{t('ui.feature.'+feature.id)}<span aria-hidden="true" className="relative ml-auto h-5 w-9 shrink-0 rounded-full bg-[var(--color-border)] after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-[var(--surface-field)] after:content-[''] peer-checked:bg-[var(--theme-accent)] peer-checked:after:translate-x-4 peer-focus-visible:ring-2"/></label>)}</div></div>}
          {section === "使用說明" && <div className="space-y-5 text-sm leading-7">
            <div><h4 className="font-semibold">選擇適合的功能排序</h4><p className="opacity-75">經常切換工作類型，可使用「最新使用排列」；希望位置保持一致，可選「預設排列」或「自訂排列」。</p></div>
            <div><h4 className="font-semibold">備份與同步</h4><p className="opacity-75">帳號入口位於側欄底部，可查看同步狀態；也可從「備份」匯出工作區，保留一份獨立副本。</p></div>
          </div>}
          {section === "關於 Nexus" && (showSources?<div className="space-y-4"><button type="button" className={control} onClick={()=>setShowSources(false)}>← 關於 Nexus</button><DataSourcesAndCopyright/></div>:<div className="flex flex-wrap gap-3"><button type="button" className={control} onClick={()=>setShowSources(true)}>資料來源與版權</button></div>)}
          {section === "使用說明" && <div className="mt-5"><HelpGuide /></div>}
          {section === "意見回饋" && <a href="https://ordo-web-sigma.vercel.app/feedback.html?product=nexus" target="_blank" rel="noopener noreferrer" className="flex items-center justify-between rounded-xl bg-[var(--surface-card)] p-4 text-sm"><span>{t("settings.feedback")}</span><span aria-hidden="true">↗</span></a>}
        </section>
      </div>
    </div>
  </dialog>, document.body);
}
