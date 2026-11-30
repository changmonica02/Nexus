import type { FinanceCategory, FinancePayloads, FinanceRecord } from "./model";

export const categoryIcons = ["●", "◆", "★", "♥", "🛒", "🚆", "🏠", "🍽", "💼", "🎓", "🎵", "💳"];
export const categoryColor = "#668377";

export function categoryReferences(row: FinanceRecord): string[] {
  const payload = row.payload;
  if (!("category" in payload)) return [];
  return [payload.category, ...("overrides" in payload ? Object.values(payload.overrides ?? {}).map(terms => terms.category) : [])].filter(Boolean);
}

export function financeCategories(prefs: FinancePayloads["preferences"], records: FinanceRecord[]): FinanceCategory[] {
  const saved = prefs.categorySettings ?? [];
  const known = new Set(saved.map(category => category.id));
  const income = new Set<string>(["薪資"]);
  for (const row of records) {
    if (row.kind === "transaction" || row.kind === "subscription") {
      if (row.payload.type === "income") income.add(row.payload.category);
      if (row.kind === "subscription") for (const terms of Object.values(row.payload.overrides ?? {})) {
        if (terms.type === "income") income.add(terms.category);
      }
    }
  }
  const legacy = new Set([...prefs.categories, ...records.flatMap(categoryReferences)]);
  return [...saved, ...Array.from(legacy).filter(id => id && !known.has(id)).map((id): FinanceCategory => ({
    id, name: id, type: income.has(id) ? "income" : "expense",
    icon: categoryIcons[0], color: categoryColor, archived: !prefs.categories.includes(id),
  }))];
}

export function moveCategoryReference(row: FinanceRecord, source: string, target: string): FinanceRecord {
  if (row.kind === "subscription") {
    const payload = row.payload;
    return { ...row, payload: {
      ...payload,
      category: payload.category === source ? target : payload.category,
      ...(payload.overrides && { overrides: Object.fromEntries(Object.entries(payload.overrides).map(([day, terms]) =>
        [day, terms.category === source ? { ...terms, category: target } : terms])) }),
    } };
  }
  if (row.kind === "budget" || row.kind === "estimate" || row.kind === "transaction") {
    return { ...row, payload: { ...row.payload, category: target } } as FinanceRecord;
  }
  return row;
}
