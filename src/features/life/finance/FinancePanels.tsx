import { useState, type ComponentProps, type ReactNode } from "react";
import { control } from "../dashboard/styles";
import ModalDialog from "../../../components/ModalDialog";

const surface = "life-finance-editor open:flex open:flex-col overflow-hidden bg-[var(--color-bg)] text-[var(--color-text)] backdrop:bg-black/40";
const drawer = "sm:fixed sm:inset-y-0 sm:inset-x-auto sm:end-0 sm:m-0 sm:h-dvh sm:max-h-none sm:w-full sm:max-w-lg";

export function FinancePanel({ variant = "center", className = "", ...props }:
  ComponentProps<typeof ModalDialog> & { variant?: "center" | "drawer" }) {
  return <ModalDialog {...props} className={surface + " " + (variant === "drawer" ? drawer : "") + " " + className}/>;
}

export function FinancePanelActions({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <footer className={"flex shrink-0 flex-wrap justify-end gap-2 border-t border-[var(--color-border)] p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] " + className}>{children}</footer>;
}

export function FinanceFilterPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return <FinancePanel aria-label={title} dismissOnBackdrop onDismiss={onClose}
    className="m-auto max-h-[90dvh] w-[min(94vw,28rem)] rounded-xl">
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
