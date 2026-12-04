import type { ComponentProps, ReactNode } from "react";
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
