import { validateRequiredFields, type LifeField, type LifeItem, type LifeList } from "./lists";

export type BatchMode = "keep" | "set" | "clear" | "add" | "remove";

export function editableBatchField(field: LifeField) {
  return !field.archived && !field.formula && !field.relation && field.type !== "image" && field.type !== "attachment";
}

export function batchFieldValue(field: LifeField, raw: string, currency: string, options: string[]) {
  if (field.type === "multiselect") {
    if (!options.length || !options.every(value => field.options?.includes(value))) throw Error("請選擇有效選項");
    return [...new Set(options)];
  }
  if (!raw.trim()) throw Error("請先輸入新值，或明確選擇清除");
  if (field.type === "checkbox") {
    if (!["true", "false"].includes(raw)) throw Error("請選擇勾選狀態");
    return raw === "true";
  }
  if (["number", "duration", "rating"].includes(field.type)) {
    const number = Number(raw);
    if (!Number.isFinite(number) || field.type === "duration" && number < 0 ||
      field.type === "rating" && (!Number.isInteger(number) || number < 0 || number > 5)) throw Error("數值超出欄位範圍");
    return number;
  }
  if (field.type === "money") {
    if (!/^-?\d+(\.\d+)?$/.test(raw) || !/^[A-Z]{3}$/.test(currency)) throw Error("請輸入金額與三碼幣別");
    return { amount: raw, currency };
  }
  if (field.type === "select" && !field.options?.includes(raw)) throw Error("請選擇有效選項");
  return raw;
}

export function prepareBatch(list: LifeList, items: LifeItem[], fieldId: string, mode: BatchMode,
  raw: string, currency: string, options: string[], categoryIds: Set<string>): LifeItem[] {
  if (mode === "keep") return [];
  const category = fieldId === "category";
  const field = list.fields.find(row => "field:" + row.id === fieldId && editableBatchField(row));
  if (!category && !field) throw Error("欄位已變更，請重新選擇");
  if (category && mode === "set" && !categoryIds.has(raw)) throw Error("請選擇此清單的分類");
  if ((mode === "add" || mode === "remove") && field?.type !== "multiselect") throw Error("此欄位不支援多選操作");
  const nextValue = field && mode !== "clear" ? batchFieldValue(field, raw, currency, options) : undefined;
  const changed: LifeItem[] = [];
  for (const item of items) {
    if (item.list_id !== list.id || item.workspace_owner_id !== list.workspace_owner_id || item.deleted_at != null) throw Error("項目已變更，請重新選擇");
    const next = { ...item, schema_version: list.schema_version, updated_at: Date.now(), values: { ...item.values } };
    if (category) {
      next.category_id = mode === "clear" ? null : raw;
      if (next.category_id === item.category_id) continue;
    } else if (field) {
      const previous = item.values[field.id];
      if (mode === "clear") delete next.values[field.id];
      else if (mode === "add" || mode === "remove") {
        const old = Array.isArray(previous) ? previous as string[] : [];
        next.values[field.id] = mode === "add" ? [...new Set([...old, ...options])] : old.filter(value => !options.includes(value));
      } else next.values[field.id] = nextValue;
      if (JSON.stringify(previous) === JSON.stringify(next.values[field.id])) continue;
    }
    validateRequiredFields(list, next);
    changed.push(next);
  }
  return changed;
}
