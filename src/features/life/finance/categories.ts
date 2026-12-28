import type { FinanceCategory, FinanceFolder, FinancePayloads, FinanceRecord } from "./model";

export const categoryColor = "#668377";

export function categoryReferences(row: FinanceRecord): string[] {
  const payload = row.payload;
  if (!("category" in payload)) return [];
  return [payload.category, ...("overrides" in payload ? Object.values(payload.overrides ?? {}).map(terms => terms.category) : [])].filter(Boolean);
}

export function financeCategories(prefs: FinancePayloads["preferences"], records: FinanceRecord[]): FinanceCategory[] {
  const saved = [...(prefs.categorySettings ?? [])];
  if (!saved.some(c=>c.id==="income-adjustment")) saved.push({id:"income-adjustment",name:"調整",type:"income",color:"#367bb5",archived:false});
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

/** Recolor only the requested type. Root groups span the palette; descendants share their root hue. */
export function recolorFinanceCategories(categories: FinanceCategory[], folders: FinanceFolder[], type: FinanceCategory["type"]) {
  const roots = [...folders.filter(f => f.type === type && !f.parent), ...categories.filter(c => c.type === type && !c.folder)];
  const colors = new Map<string, string>();
  const hues = type === "expense" ? [46, 34, 23, 12, 3, 355, 350] : [184, 195, 205, 215, 225, 235, 240];
  const hex = (h: number, s: number, l: number) => {
    const a = s * Math.min(l, 100 - l) / 100;
    const channel = (n: number) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) / 100).toString(16).padStart(2, "0");
    };
    return "#" + channel(0) + channel(8) + channel(4);
  };
  const paint = (id: string, hue: number, depth: number) => {
    const children = [...folders.filter(f => f.type === type && f.parent === id), ...categories.filter(c => c.type === type && c.folder === id)];
    children.forEach((child, i) => {
      const light = children.length === 1 ? 53 : 74 - 40 * i / (children.length - 1);
      colors.set(child.id, hex(hue, Math.max(50, 78 - depth * 5), light));
      paint(child.id, hue, depth + 1);
    });
  };
  roots.forEach((root, i) => {
    const pos = roots.length === 1 ? (hues.length - 1) / 2 : i * (hues.length - 1) / (roots.length - 1);
    const low = Math.floor(pos), high = Math.ceil(pos);
    // Interpolate across red without crossing the opposite side of the color wheel.
    const a = hues[low], b = hues[high], delta = ((b - a + 540) % 360) - 180;
    const hue = (a + delta * (pos - low) + 360) % 360;
    colors.set(root.id, hex(hue, 68, 61 - 22 * i / Math.max(1, roots.length - 1)));
    paint(root.id, hue, 1);
  });
  return {
    categories: categories.map(c => c.type === type && colors.has(c.id) ? {...c, color: colors.get(c.id)!} : c),
    folders: folders.map(f => f.type === type && colors.has(f.id) ? {...f, color: colors.get(f.id)!} : f),
  };
}

/** Render a gradient from any saved HEX color without changing the persisted format. */
export function financeCategoryGradient(color: string): string {
  return `linear-gradient(135deg, color-mix(in srgb, ${color} 62%, white), ${color} 60%, color-mix(in srgb, ${color} 76%, black))`;
}
