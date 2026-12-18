"use client";
import { useMenuDismiss } from "./useMenuDismiss";
import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../lib/LanguageContext";

export default function FileMenu({
  onExportPdf,
  onExportNexus,
  onPrint,
  onDeleteBlankPages,
}: {
  onExportPdf?: () => void;
  onExportNexus?: () => void;
  onPrint?: () => void;
  onDeleteBlankPages?: () => void;
}) {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [mounted, setMounted] = useState(false);
  useMenuDismiss(isOpen,[buttonRef,popupRef],()=>setIsOpen(false));

  useEffect(() => setMounted(true), []);

  const updatePos = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    let left = rect.left;
    let top = rect.bottom + 6;
    const w = 272;
    if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;
    if (top + 520 > window.innerHeight - 8) {
      top = rect.top - 520 - 6;
      if (top < 8) top = 8;
    }
    setPos({ top, left });
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updatePos();
    const onResize = () => updatePos();

    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {

      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [isOpen, updatePos]);


  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setIsOpen((v) => !v)}
        className="flex items-center gap-0.5 rounded px-2 py-1 text-[13px] transition-colors hover:bg-zinc-200/70"
        style={{ border: "none", color: "var(--color-text)", backgroundColor: isOpen ? "rgba(0,0,0,0.07)" : "transparent" }}
        title="檔案選單"
      >
        <span>{t("file.title")}</span>
        <span className="text-[9px] opacity-40">▾</span>
      </button>

      {mounted && isOpen && createPortal(
        <div
          ref={popupRef}
          className="rounded-xl overflow-hidden shadow-2xl z-[9999] max-h-[80vh] overflow-y-auto"
          style={{
            position: "fixed",
            top: pos.top,
            left: pos.left,
            width: 272,
            backgroundColor: "var(--color-bg)",
            border: "1px solid var(--color-border)",
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="px-3 pt-1 pb-1 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">頁面管理</div>
          <button onClick={() => { onDeleteBlankPages?.(); setIsOpen(false); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-zinc-100" style={{ color: "var(--color-text)" }}><span>🧹</span> 刪除空白頁</button>

          <div className="my-1 border-t" style={{ borderColor: "var(--color-border)" }} />
          <div className="px-3 pt-1 pb-1 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">匯出 / 列印</div>
              <button onClick={() => { onExportPdf?.(); setIsOpen(false); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-zinc-100" style={{ color: "var(--color-text)" }}><span>🖨️</span> 匯出為 PDF</button>
              <button onClick={() => { onExportNexus?.(); setIsOpen(false); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-zinc-100" style={{ color: "var(--color-text)" }}><span>💾</span> 匯出為 Nexus JSON</button>
          <button onClick={() => { onPrint?.(); setIsOpen(false); }} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left hover:bg-zinc-100" style={{ color: "var(--color-text)" }}><span>🖨️</span> 列印 (瀏覽器列印)</button>
        </div>,
        document.body
      )}
    </>
  );
}

