export type StockShortcut = { amount: number; unit: string };
export interface StockPreferences {
  shortcuts: [StockShortcut | null, StockShortcut | null];
  container: string | null;
  afterOpeningDays?: number;
  minimumContainers?: number;
}

export function emptyStockPreferences(): StockPreferences {
  return { shortcuts: [null, null], container: null };
}

export function validStockPreferences(p: StockPreferences): boolean {
  return !!p && Array.isArray(p.shortcuts) && p.shortcuts.length === 2
    && p.shortcuts.every(slot => slot === null || (slot && Number.isFinite(slot.amount)
      && slot.amount > 0 && slot.amount <= 1e9 && Number(slot.amount.toFixed(6)) === slot.amount
      && typeof slot.unit === "string" && !!slot.unit.trim() && slot.unit.length <= 20))
    && (p.container === null || typeof p.container === "string" && !!p.container && p.container.length <= 160)
    && [p.afterOpeningDays,p.minimumContainers].every(value => value === undefined ||
      Number.isSafeInteger(value) && value >= 0 && value <= 100000);
}
