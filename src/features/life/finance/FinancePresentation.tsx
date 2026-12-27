import { Inbox, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
export const financeSurface = "min-w-0 nexus-surface-card border p-4";
export const financeSoft = "min-w-0 nexus-soft-card p-4";
export const financeNet = "min-w-0 nexus-metric-card theme-net p-5";
export const moneyValue = "break-words font-semibold tabular-nums";
export const incomeColor = "text-[var(--finance-income,#39765b)]";
export const expenseColor = "text-[var(--finance-expense,#a64e55)]";
export const financeLink = "min-h-10 px-1 text-sm opacity-75 hover:opacity-100";
export const financeTabClass = (active:boolean) => "min-h-10 rounded-lg px-3 text-sm transition-colors " + (active?"bg-[var(--theme-accent)] font-semibold":"bg-zinc-500/15 opacity-70 hover:opacity-100");
export function FinanceEmpty({ title, description, action, onAction, loading=false }: {title:string;description?:string;action?:string;onAction?:()=>void;loading?:boolean}) {
  return <div className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--color-border)] px-4 py-6 text-center">
    {loading?<RefreshCw size={23} className="animate-spin opacity-50"/>:<Inbox size={25} className="opacity-40"/>}
    <p className="text-sm font-medium">{title}</p>{description&&<p className="max-w-sm text-xs opacity-70">{description}</p>}
    {action&&onAction&&<button type="button" className={financeLink+" font-medium"} onClick={onAction}>{action}</button>}
  </div>;
}
export function FinanceMetric({label, children, tone=""}: {label:ReactNode;children:ReactNode;tone?:string}) {
  return <div className="min-w-0"><dt className="text-xs opacity-70 sm:text-sm">{label}</dt><dd className={moneyValue+" mt-1 text-lg sm:text-2xl "+tone}>{children}</dd></div>;
}
