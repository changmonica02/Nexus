// The cloud hydration status is distinct from local IndexedDB reads and outbox pushes.
export type FinanceSyncStatus = { state: "loading" | "ready" | "error" | "offline"; message?: string };
const states = new Map<string, FinanceSyncStatus>();
export const FINANCE_SYNC_EVENT = "nexus-finance-sync-status";
export function financeSyncStatus(owner: string | null): FinanceSyncStatus | undefined {
  return owner ? states.get(owner) : undefined;
}
export function setFinanceSyncStatus(owner: string, status: FinanceSyncStatus) {
  states.set(owner, status);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FINANCE_SYNC_EVENT));
}
