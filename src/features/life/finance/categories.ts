import type { FinanceCategory, FinancePayloads, FinanceRecord } from "./model";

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
    color: categoryColor, archived: !prefs.categories.includes(id),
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

export function categoryPath(category: FinanceCategory, folders: NonNullable<FinancePayloads["preferences"]["categoryFolders"]>): string {
  const folder=folders.find(f=>f.id===category.folder), parent=folders.find(f=>f.id===folder?.parent);
  return [parent?.name,folder?.name,category.name].filter(Boolean).join(" › ");
}

export function categoryBreakdown(values: Map<string,bigint>, categories: FinanceCategory[], folders: NonNullable<FinancePayloads["preferences"]["categoryFolders"]>, level: number) {
  const result=new Map<string,{id:string;label:string;color?:string;value:bigint}>();
  for(const [id,value] of values) {
    const category=categories.find(c=>c.id===id), folder=folders.find(f=>f.id===category?.folder), parent=folders.find(f=>f.id===folder?.parent);
    const group=level===1?(parent??folder):level===2&&parent?folder:undefined;
    const key=group?"folder:"+group.id:id;
    const current=result.get(key);
    result.set(key,{id:key,label:group?.name??category?.name??id,color:group?.color??category?.color,value:(current?.value??BigInt(0))+value});
  }
  return [...result.values()].sort((a,b)=>a.value===b.value?0:a.value>b.value?-1:1);
}
