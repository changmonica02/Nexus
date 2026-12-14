import { useState, type ComponentProps, type ReactNode, type CSSProperties } from "react";
import { control } from "../dashboard/styles";
import ModalDialog from "../../../components/ModalDialog";

const surface = "life-finance-editor open:flex open:flex-col overflow-hidden bg-[var(--color-bg)] text-[var(--color-text)] backdrop:bg-black/40";
const widths = { compact: "28rem", small: "32rem", standard: "35rem", wide: "42rem", editor: "46rem" } as const;

export function FinancePanel({ size = "standard", className = "", style, ...props }:
  ComponentProps<typeof ModalDialog> & { size?: keyof typeof widths }) {
  return <ModalDialog {...props} style={{...style, "--finance-panel-width": widths[size]} as CSSProperties} className={surface + " " + className}/>;
}

export function FinancePanelActions({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <footer className={"flex shrink-0 flex-wrap justify-end gap-2 border-t border-[var(--color-border)] p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] " + className}>{children}</footer>;
}

export function FinanceFilterPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <FinancePanel aria-label={title} dismissOnBackdrop onDismiss={onClose}
    size="compact">
    <header className="shrink-0 border-b border-[var(--color-border)] p-4 font-semibold">{title}</header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">{children}</div>
    <FinancePanelActions><button type="button" className={control} onClick={onClose}>完成</button></FinancePanelActions>
  </FinancePanel>;
}

export function ResponsiveFinanceFilters({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={control + " sm:hidden"} aria-haspopup="dialog" onClick={() => setOpen(true)}>{title}</button>
    <div className="hidden sm:block">{children}</div>
    {open && <FinanceFilterPanel title={title} onClose={() => setOpen(false)}>{children}</FinanceFilterPanel>}
  </>;
}
