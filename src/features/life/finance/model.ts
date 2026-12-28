import { categoryColor, recolorFinanceCategories } from "./categories";
import { isSharedBilling, decodeSharedSettings, validateSharedSettings, type StoredSharedSettings, type StoredSharedEvent } from "./sharedBalance";
import { sharedAmounts, type SplitMethod } from "./sharedAmounts";
import type { TaskLink } from "../taskLink";
import type { LifeSyncBase } from "../syncRecords";
import { currencies, decimalUnits, isUnits, roundRatio } from "./money";

export const accountKinds = { cash: "現金", bank: "銀行帳戶", card: "信用卡", wallet: "電子錢包", broker: "投資帳戶", loan: "貸款", other: "其他" } as const;
export const walletIconLabels = {
  cash: "鈔票", wallet: "錢包", bank: "銀行", card: "卡片", savings: "存錢筒", coins: "硬幣",
  payment: "行動付款", receipt: "收據", building: "建築", gem: "寶石", money: "貨幣", shield: "盾牌",
} as const;
export const transactionKinds = { income: "收入", expense: "支出", transfer: "轉帳", cardPayment: "信用卡繳款", adjustment: "餘額調整", repayment: "清償貸款" } as const;
export const optionalFinanceSections = { budget:"預算", subscription:"週期交易", asset:"負債", goal:"財務目標", instrument:"投資" } as const;
export type OptionalFinanceSection = keyof typeof optionalFinanceSections;

export type FinanceFolder = { id: string; name: string; type: "income" | "expense"; color: string; parent?: string };
export type FinanceCategory = {
  id: string; name: string; type: "income" | "expense"; color: string; archived: boolean; folder?: string; icon?: string;
};
export const overviewSections = {
  net: "目前資產", cashFlow: "月份收支", recent: "近期交易", budget: "預算進度",
  categories: "支出分類", pending: "待處理財務事項", goals: "財務目標",
} as const;
export type OverviewSection = keyof typeof overviewSections;
type Common = { title: string; notes: string };
export type RecurringTerms = Common & {
  participants?: string[];
  participantIds?: Record<string,string>;
  memberAmounts?: Record<string,string>;
  split?: {payer?: string; method: SplitMethod; total: string; inputs: string[]};
  amount: string; currency: string; account: string; category: string;
  type?: "expense" | "income" | "transfer"; target?: string; targetAmount?: string;
};
type RecurringPlan = RecurringTerms & {
  billingMode?: "manual" | "automatic"; sharedBalance?: StoredSharedSettings; sharedSequence?: number;
  scenario?: "subscription" | "expense" | "shared" | "income";
  cycle: "week" | "month" | "quarter" | "year" | "custom"; interval: number; anchorDay: number; next: string;
  state: "active" | "paused" | "cancelled"; trial: string; url: string; billingPausedOn?: string; accrualPausedAt?: string; originalExpense?: string;
  until?: string; skipped?: string[]; deleted?: boolean; expenseByPeriod?: Record<string,string>;
  versions?: Record<string, RecurringTerms>; overrides?: Record<string, RecurringTerms>;
};
export type BudgetTerms = { month: string; category: string; amount: string; currency: string; mode?: "repeat"|"once"|"off"; folder?: string; title?: string };
export function budgetMode(p: BudgetTerms, month: string): "repeat"|"once"|"off" {
  if(p.month>month)return "off";
  return p.mode==="repeat"?"repeat":p.mode==="off"||p.month!==month?"off":"once";
}
export function budgetAt(p: FinancePayloads["budget"], month:string): BudgetTerms|undefined {
  const snapshot=p.history?.[month];
  if(snapshot)return snapshot;
  return budgetMode(p,month)!=="off"?p:undefined;
}
export function budgetSpent(p: BudgetTerms, totals: {expense:bigint;categories:Map<string,bigint>}, categories:FinanceCategory[], folders:FinanceFolder[]) {
  if(!p.folder)return p.category?totals.categories.get(p.category)??BigInt(0):totals.expense;
  const included=new Set([p.folder]);
  for(let i=0;i<folders.length;i++)for(const f of folders)if(f.parent&&included.has(f.parent))included.add(f.id);
  return categories.filter(c=>c.type==="expense"&&c.folder&&included.has(c.folder)).reduce((sum,c)=>sum+(totals.categories.get(c.id)??BigInt(0)),BigInt(0));
}
export function budgetHistory(p:FinancePayloads["budget"], month:string):Record<string,BudgetTerms> {
  const history={...p.history};
  const {history:_,...terms}=p;
  let cursor=p.month;
  for(let i=0;i<1200&&cursor<month;i++){
    if(!history[cursor]&&budgetMode(terms,cursor)!=="off")history[cursor]={...terms,month:cursor};
    const [y,m]=cursor.split("-").map(Number);cursor=m===12?String(y+1)+"-01":String(y)+"-"+String(m+1).padStart(2,"0");
  }
  return history;
}
export type FinancePayloads = {
  account: Common & { type: keyof typeof accountKinds; currency: string; opening: string; color: string; archived: boolean; opened?: string; walletIcon?: string; excludedFromNet?: boolean;
    limit: string; statementDay: number; paymentDay: number; due: string };
  transaction: Common & { type: keyof typeof transactionKinds; date: string; amount: string; account: string; target: string;
    targetAmount: string; interest?: string; category: string; attachment: string; source: string; cashOverride?: boolean; settlement?: { advance?: boolean; originalExpense?: string; person: string; allocations: { date: string; amount: string }[] } } & Partial<TaskLink>;
  estimate: Common & { date: string; amount: string; currency: string; category: string };
  preferences: { currency: string; rates: Record<string, string>; rateHistory?:{date:string;base:string;currency:string;rate:string}[]; categories: string[]; categorySettings?: FinanceCategory[]; categoryFolders?: FinanceFolder[]; overview?: { id: OverviewSection; hidden: boolean }[]; hiddenSections?: OptionalFinanceSection[]; showCalendarTransactions?: boolean; showQuickTransactionConfirmation?: boolean };
  budget: Common & BudgetTerms & { history?: Record<string, BudgetTerms> };
  shared_event: { plan: string; sequence: number; event: StoredSharedEvent };
  subscription: RecurringPlan & { legacySettlement?: RecurringPlan; legacyAccrualThrough?: string };
  asset: Common & { type: "asset" | "liability"; currency: string; amount: string; date: string; due: string; series: string };
  goal: Common & { currency: string; amount: string; due: string; color: string; account: string; state?: "active" | "paused" | "completed" | "archived"; progress?: "manual" | "balance" };
  contribution: Common & { goal: string; amount: string; date: string };
  instrument: Common & { excludedFromNet?: boolean; type: "stock" | "etf" | "fund" | "other"; currency: string; price: string; prices?: Record<string,string>; quoteSymbol?: string; quoteName?: string; quoteMarket?: "TWSE" | "TPEx" };
  trade: Common & { instrument: string; type: "buy" | "sell" | "dividend"; date: string; quantity: string; amount?: string; price?: string; fee?: string; account?: string };
};
/** Exact net settlement in minor units; legacy records retain their original calculation. */
export function tradeAmount(trade: FinancePayloads["trade"]): bigint {
  if (trade.amount !== undefined) return BigInt(trade.amount);
  const price = BigInt(trade.price!), fee = BigInt(trade.fee!);
  const gross = trade.type === "dividend" ? price : roundRatio(price * BigInt(trade.quantity), BigInt(1000000));
  return trade.type === "buy" ? gross + fee : gross - fee;
}
export type FinanceKind = keyof FinancePayloads;
export type FinanceRecord<K extends FinanceKind = FinanceKind> = K extends FinanceKind
  ? LifeSyncBase & { kind: K; payload: FinancePayloads[K] } : never;
export function settlementPlan(row: FinanceRecord<"subscription">): FinanceRecord<"subscription"> {
  return row.payload.legacySettlement ? {...row,payload:{...row.payload.legacySettlement,legacyAccrualThrough:row.payload.legacyAccrualThrough}} : row;
}
export const financeKinds: FinanceKind[] = ["account", "transaction", "estimate", "preferences", "budget", "subscription", "asset", "goal", "contribution", "instrument", "trade", "shared_event"];
export const preferencesId = (owner: string | null) => "finance-preferences:" + JSON.stringify(owner);
// Initial template only: saved user preferences retain their own hierarchy and colors.
const categoryFolderTemplate: FinanceFolder[] = [
  {
    "id": "default-folder-food",
    "name": "餐飲",
    "type": "expense",
    "color": categoryColor
  },
  {
    "id": "default-folder-essential",
    "name": "必需品",
    "type": "expense",
    "color": categoryColor
  },
  {
    "id": "default-folder-study",
    "name": "學習",
    "type": "expense",
    "color": categoryColor
  },
  {
    "id": "default-folder-medical",
    "name": "醫療",
    "type": "expense",
    "color": categoryColor
  },
  {
    "id": "default-folder-leisure",
    "name": "休閒娛樂",
    "type": "expense",
    "color": categoryColor
  },
  {
    "id": "default-folder-social",
    "name": "人際交際",
    "type": "expense",
    "color": categoryColor
  },
  {
    "id": "default-folder-gift",
    "name": "饋贈",
    "type": "income",
    "color": categoryColor
  },
  {
    "id": "default-folder-salary",
    "name": "薪資",
    "type": "income",
    "color": categoryColor
  }
];
const categorySettingsTemplate: FinanceCategory[] = [
  { id: "調整", name: "調整", type: "expense", color: categoryColor, archived: false },
  { id: "income-adjustment", name: "調整", type: "income", color: categoryColor, archived: false },
  {
    "id": "正餐",
    "name": "正餐",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-food"
  },
  {
    "id": "點心",
    "name": "點心",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-food"
  },
  {
    "id": "飲品",
    "name": "飲品",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-food"
  },
  {
    "id": "交通",
    "name": "交通",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-essential"
  },
  {
    "id": "居住",
    "name": "居住",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-essential"
  },
  {
    "id": "日用品",
    "name": "日用品",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-essential"
  },
  {
    "id": "通訊",
    "name": "通訊",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-essential"
  },
  {
    "id": "書籍",
    "name": "書籍",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-study"
  },
  {
    "id": "課程",
    "name": "課程",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-study"
  },
  {
    "id": "文具",
    "name": "文具",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-study"
  },
  {
    "id": "就醫",
    "name": "就醫",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-medical"
  },
  {
    "id": "藥品",
    "name": "藥品",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-medical"
  },
  {
    "id": "課金",
    "name": "課金",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-leisure"
  },
  {
    "id": "訂閱",
    "name": "訂閱",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-leisure"
  },
  {
    "id": "娛樂",
    "name": "娛樂",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-leisure"
  },
  {
    "id": "購物",
    "name": "購物",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-leisure"
  },
  {
    "id": "運動",
    "name": "運動",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-leisure"
  },
  {
    "id": "旅遊",
    "name": "旅遊",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-leisure"
  },
  {
    "id": "送禮",
    "name": "送禮",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-social"
  },
  {
    "id": "請客",
    "name": "請客",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-social"
  },
  {
    "id": "禮金",
    "name": "禮金",
    "type": "expense",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-social"
  },
  {
    "id": "彩票",
    "name": "彩票",
    "type": "income",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-gift"
  },
  {
    "id": "生活費",
    "name": "生活費",
    "type": "income",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-gift"
  },
  {
    "id": "利息",
    "name": "利息",
    "type": "income",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-gift"
  },
  {
    "id": "正職",
    "name": "正職",
    "type": "income",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-salary"
  },
  {
    "id": "兼職",
    "name": "兼職",
    "type": "income",
    "color": categoryColor,
    "archived": false,
    "folder": "default-folder-salary"
  },
  {
    "id": "投資",
    "name": "投資",
    "type": "expense",
    "color": categoryColor,
    "archived": false
  },
  {
    "id": "其他",
    "name": "其他",
    "type": "expense",
    "color": categoryColor,
    "archived": false
  },
  {
    "id": "income-other",
    "name": "其他",
    "type": "income",
    "color": categoryColor,
    "archived": false
  }
];
const expenseDefaults = recolorFinanceCategories(categorySettingsTemplate, categoryFolderTemplate, "expense");
const coloredDefaults = recolorFinanceCategories(expenseDefaults.categories, expenseDefaults.folders, "income");
export const defaultCategorySettings = coloredDefaults.categories;
export const defaultCategoryFolders = coloredDefaults.folders;
export const defaultCategories = defaultCategorySettings.map(category => category.id);
export const defaultPreferences: FinancePayloads["preferences"] = { currency: "TWD", rates: {}, categories: defaultCategories, categorySettings: defaultCategorySettings, categoryFolders: defaultCategoryFolders };

export function financeRows<K extends FinanceKind>(records: FinanceRecord[], kind: K): FinanceRecord<K>[] {
  return records.filter(row => row.kind === kind) as FinanceRecord<K>[];
}
export function financeRow<K extends FinanceKind>(owner: string | null, kind: K, payload: FinancePayloads[K], id: string = crypto.randomUUID()): FinanceRecord<K> {
  const now = Date.now();
  return { id, kind, payload, workspace_owner_id: owner, revision: 0, created_at: now, updated_at: now, deleted_at: null } as FinanceRecord<K>;
}

export function financeDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const units = (value: string, negative = false) => isUnits(value) && (negative || BigInt(value) >= BigInt(0));
const allowedDay = (day: number) => Number.isInteger(day) && day >= 1 && day <= 31;
export function validateFinance(row: FinanceRecord) {
  if (!financeKinds.includes(row.kind) || !row.payload || typeof row.payload !== "object") throw Error("財務資料格式無效");
  if ("title" in row.payload && (!row.payload.title.trim() || row.payload.title.length > 160 || row.payload.notes.length > 4000)) throw Error("請確認名稱及備註長度");
  if ("currency" in row.payload && !currencies.includes(row.payload.currency)) throw Error("請選擇支援的幣別");
  let valid: boolean;
  switch (row.kind) {
    case "account": {
      const p = row.payload;
      valid = Object.hasOwn(accountKinds, p.type) && units(p.opening, true) && units(p.limit)
        && (!p.opened||financeDate(p.opened)) && /^#[0-9a-fA-F]{6}$/.test(p.color)
        && (p.walletIcon === undefined || Object.hasOwn(walletIconLabels, p.walletIcon))
        && (p.excludedFromNet === undefined || typeof p.excludedFromNet === "boolean")
        && allowedDay(p.statementDay) && allowedDay(p.paymentDay) && (!p.due || financeDate(p.due));
      break;
    }
    case "transaction": {
      const p = row.payload;
      valid = Object.hasOwn(transactionKinds, p.type) && financeDate(p.date) && !!p.account
        && (p.interest === undefined || p.type === "repayment" && units(p.interest))
        && units(p.amount, p.type === "adjustment") && BigInt(p.amount) !== BigInt(0)
        && (!p.settlement || (p.type === "income" || p.type === "expense")
          && typeof p.settlement.person === "string" && !!p.settlement.person.trim()
          && Array.isArray(p.settlement.allocations) && p.settlement.allocations.length > 0
          && p.settlement.allocations.every(item => financeDate(item.date) && (item.date <= p.date || p.settlement?.advance === true) && units(item.amount) && BigInt(item.amount) > BigInt(0))
          && new Set(p.settlement.allocations.map(item => item.date)).size === p.settlement.allocations.length
          && p.settlement.allocations.reduce((total, item) => total + BigInt(item.amount), BigInt(0)) === BigInt(p.amount))
        && (isTransfer(p.type) ? !!p.target && p.account !== p.target && units(p.targetAmount) && BigInt(p.targetAmount) > BigInt(0) : !p.target);
      break;
    }
    case "estimate": valid=financeDate(row.payload.date)&&units(row.payload.amount)&&BigInt(row.payload.amount)>BigInt(0); break;
    case "preferences":
      valid = row.id === preferencesId(row.workspace_owner_id) && Array.isArray(row.payload.categories)
        && (row.payload.categorySettings === undefined || Array.isArray(row.payload.categorySettings)
          && new Set(row.payload.categorySettings.map(category => category?.id)).size === row.payload.categorySettings.length
          && row.payload.categorySettings.every(category => category && typeof category.id === "string" && !!category.id
            && typeof category.name === "string" && !!category.name.trim() && category.name.length <= 160
            && (category.type === "income" || category.type === "expense") && typeof category.archived === "boolean"
            && /^#[0-9a-f]{6}$/i.test(category.color)))
        && (row.payload.categoryFolders === undefined || Array.isArray(row.payload.categoryFolders)
          && new Set(row.payload.categoryFolders.map(f=>f?.id)).size === row.payload.categoryFolders.length
          && row.payload.categoryFolders.every(f=>f && typeof f.id==="string" && !!f.id && typeof f.name==="string" && !!f.name.trim() && f.name.length<=160
            && (f.type==="income"||f.type==="expense") && /^#[0-9a-f]{6}$/i.test(f.color)
            && (!f.parent || row.payload.categoryFolders!.some(p=>p.id===f.parent && p.type===f.type && !p.parent && p.id!==f.id))
            && !row.payload.categorySettings?.some(c=>c.id===f.id)))
        && (row.payload.categorySettings??[]).every(c=>!c.folder || (row.payload.categoryFolders??[]).some(f=>f.id===c.folder&&f.type===c.type))
        && (row.payload.overview === undefined || Array.isArray(row.payload.overview)
          && new Set(row.payload.overview.map(section => section?.id)).size === row.payload.overview.length
          && row.payload.overview.every(section => section && Object.hasOwn(overviewSections, section.id) && typeof section.hidden === "boolean"))
        && (row.payload.hiddenSections===undefined||Array.isArray(row.payload.hiddenSections)&&row.payload.hiddenSections.every(key=>Object.hasOwn(optionalFinanceSections,key)))
        && (row.payload.rateHistory===undefined||Array.isArray(row.payload.rateHistory)&&row.payload.rateHistory.length<=1000
          &&new Set(row.payload.rateHistory.map(rate=>rate&&JSON.stringify([rate.base,rate.currency,rate.date]))).size===row.payload.rateHistory.length
          &&row.payload.rateHistory.every(rate=>rate&&currencies.includes(rate.base)&&currencies.includes(rate.currency)&&rate.base!==rate.currency
            &&typeof rate.date==="string"&&financeDate(rate.date)&&typeof rate.rate==="string"&&decimalUnits(rate.rate,8)>BigInt(0)))
        && Object.entries(row.payload.rates).every(([currency, rate]) => currencies.includes(currency) && decimalUnits(rate, 8) > BigInt(0));
      break;
    case "budget": valid = financeDate(row.payload.month + "-01") && units(row.payload.amount) && (row.payload.mode===undefined||["repeat","once","off"].includes(row.payload.mode)); break;
    case "shared_event": {
      const p=row.payload, e=p.event;
      valid=!!p.plan && Number.isSafeInteger(p.sequence) && p.sequence>0 && !!e && !!e.id && row.id===e.id && financeDate(e.date);
      if(!valid) break;
      switch(e.kind) {
        case "charge": valid=financeDate(e.occurrence) && (e.snapshot===undefined||units(e.snapshot.total)&&units(e.snapshot.selfShare)&&BigInt(e.snapshot.selfShare)<=BigInt(e.snapshot.total)) && Array.isArray(e.shares) && e.shares.length<=30 && new Set(e.shares.map(s=>s.id)).size===e.shares.length && e.shares.every(s=>!!s.id&&units(s.amount)) && (e.cash===null||!!e.cash.account&&units(e.cash.delta,true)&&BigInt(e.cash.delta)<BigInt(0))
          && (e.payable===undefined||e.cash===null&&!!e.payable.id&&units(e.payable.amount)&&!!e.snapshot&&(e.snapshot.payerShare===undefined?(!e.shares.length&&e.payable.amount===e.snapshot.selfShare):(units(e.snapshot.payerShare)&&!e.shares.some(s=>s.id===e.payable!.id)&&BigInt(e.payable.amount)===BigInt(e.snapshot.selfShare)+e.shares.reduce((sum,s)=>sum+BigInt(s.amount),BigInt(0))&&BigInt(e.snapshot.total)===BigInt(e.payable.amount)+BigInt(e.snapshot.payerShare))))
          && (!e.snapshot||!e.cash||BigInt(e.snapshot.total)===BigInt(e.snapshot.selfShare)+e.shares.reduce((sum, share)=>sum+BigInt(share.amount),BigInt(0)))
          && (!e.snapshot||!e.cash||BigInt(e.snapshot.total)===-BigInt(e.cash.delta)); break;
        case "receipt": case "payment": valid=!!e.member&&!!e.account&&units(e.amount)&&BigInt(e.amount)>BigInt(0)&&(e.notes===undefined||typeof e.notes==="string"&&e.notes.length<=4000); break;
        case "adjustment": valid=!!e.member&&units(e.delta,true)&&BigInt(e.delta)!==BigInt(0)&&(e.payable===undefined||typeof e.payable==="boolean"); break;
        case "reverse": valid=!!e.target; break;
        default: valid=false;
      }
      break;
    }
    case "subscription": {
      const p = row.payload;
      if (p.legacySettlement) {
        if (p.participants?.length || !p.legacySettlement.participants?.length || p.currency !== p.legacySettlement.currency ||
            !financeDate(p.legacyAccrualThrough ?? "") || "legacySettlement" in p.legacySettlement) throw Error("舊分攤條件無效");
        validateFinance({...row,payload:p.legacySettlement});
      }
      if(p.sharedBalance) {
        const s=p.sharedBalance;
        if(typeof s.payTotal!=="boolean" || !units(s.total)||!units(s.selfShare)||!Array.isArray(s.members)||!s.members.length||s.members.length>30||!s.members.some(member=>!member.archived)||
          s.members.some(member=>!member.id||!member.name.trim()||member.name.length>80||!units(member.amount)||member.archived!==undefined&&typeof member.archived!=="boolean") ||
          new Set(s.members.map(member=>member.id)).size!==s.members.length ||
          new Set(s.members.filter(member=>!member.archived).map(member=>member.name.trim())).size!==s.members.filter(member=>!member.archived).length ||
          !Number.isSafeInteger(p.sharedSequence)||p.sharedSequence!<0 || !["shared","subscription","expense"].includes(p.scenario??"")) throw Error("共同分攤設定無效");
        validateSharedSettings(decodeSharedSettings(s));
        if (!isSharedBilling(p) && p.type !== "expense") throw Error("個人負擔須為支出");
      }
      const validShares = (terms: RecurringTerms) => {
        const names = terms.participants ?? p.participants;
        if (names && (!Array.isArray(names) || !names.length || names.length > 30 ||
          names.some(name => typeof name !== "string" || !name.trim() || name.length > 80) ||
          new Set(names.map(name => name.trim())).size !== names.length)) return false;
        const amounts = terms.memberAmounts;
        if (amounts !== undefined && (!names || !amounts || Array.isArray(amounts) ||
          Object.keys(amounts).length !== names.length || names.some(name => !Object.hasOwn(amounts,name) || !units(amounts[name])))) return false;
        if (!terms.split) return true;
        const {method,total,inputs} = terms.split;
        if (!names || !amounts || !["equal","fixed","ratio","custom"].includes(method) || !units(total) ||
          !Array.isArray(inputs) || inputs.length !== names.length+1 || !inputs.every(value => units(value))) return false;
        const shares = sharedAmounts(BigInt(total),method,inputs.map(BigInt));
        const payer = terms.split.payer;
        if (payer && (!names.includes(payer) || terms.type !== "expense") || !payer && terms.type !== "income") return false;
        return names.every((name,index) => amounts[name] === (payer ? (payer === name ? shares[0] : BigInt(0)) : shares[index+1]).toString());
      };
      valid = (p.billingMode===undefined||p.billingMode==="manual"||p.billingMode==="automatic") && (!p.expenseByPeriod || Object.entries(p.expenseByPeriod).every(([day,id]) => financeDate(day) && typeof id === "string" && id.length <= 200)) && validShares(p) && ([...Object.entries(p.overrides ?? {}), ...Object.entries(p.versions ?? {})].every(([date, terms]) =>
        financeDate(date) && validShares(terms) && !!terms.title.trim() && terms.title.length <= 160 && terms.notes.length <= 4000
        && currencies.includes(terms.currency) && units(terms.amount)
        && (terms.type === undefined || ["expense", "income", "transfer"].includes(terms.type))
        && (terms.type !== "transfer" || !!terms.account && !!terms.target && terms.account !== terms.target
          && units(terms.targetAmount ?? "") && BigInt(terms.targetAmount!) > BigInt(0))))
        && (!p.participants || (p.type === "income" || p.type === "expense") && !!p.account
          && Array.isArray(p.participants) && p.participants.length > 0 && p.participants.length <= 30
          && p.participants.every(name => typeof name === "string" && !!name.trim() && name.length <= 80)
          && new Set(p.participants.map(name => name.trim())).size === p.participants.length)
        && (p.deleted === undefined || typeof p.deleted === "boolean") && (!p.accrualPausedAt || financeDate(p.accrualPausedAt)) && (!p.billingPausedOn || financeDate(p.billingPausedOn))
        && units(p.amount) && financeDate(p.next) && (!p.until || financeDate(p.until))
        && (p.type === undefined || ["expense", "income", "transfer"].includes(p.type))
        && (p.type !== "transfer" || !!p.account && !!p.target && p.account !== p.target && units(p.targetAmount ?? "") && BigInt(p.targetAmount!) > BigInt(0))
        && (p.skipped === undefined || Array.isArray(p.skipped) && p.skipped.every(financeDate) && new Set(p.skipped).size === p.skipped.length) && (!p.trial || financeDate(p.trial))
        && ["week", "month", "quarter", "year", "custom"].includes(p.cycle)
        && ["active", "paused", "cancelled"].includes(p.state) && Number.isInteger(p.interval) && p.interval > 0 && p.interval <= 3650
        && allowedDay(p.anchorDay) && (!p.url || /^https?:\/\//i.test(p.url));
      break;
    }
    case "asset": valid = ["asset", "liability"].includes(row.payload.type) && units(row.payload.amount)
      && financeDate(row.payload.date) && (!row.payload.due || financeDate(row.payload.due)); break;
    case "goal": valid = (row.payload.state === undefined || ["active", "paused", "completed", "archived"].includes(row.payload.state))
      && (row.payload.progress === undefined || row.payload.progress === "manual" || row.payload.progress === "balance" && !!row.payload.account)
      && /^#[0-9a-fA-F]{6}$/.test(row.payload.color) && units(row.payload.amount) && BigInt(row.payload.amount) > BigInt(0) && (!row.payload.due || financeDate(row.payload.due)); break;
    case "contribution": valid = !!row.payload.goal && units(row.payload.amount, true) && financeDate(row.payload.date); break;
    case "instrument": valid = ["stock", "etf", "fund", "other"].includes(row.payload.type)
      && (row.payload.price === "" || units(row.payload.price))
      && (!row.payload.prices||Object.entries(row.payload.prices).every(([date,value])=>financeDate(date)&&units(value)))
      && (row.payload.quoteSymbol===undefined&&row.payload.quoteMarket===undefined||row.payload.currency==="TWD"&&typeof row.payload.quoteSymbol==="string"&&/^[0-9A-Z]{1,12}$/.test(row.payload.quoteSymbol)&&["TWSE","TPEx"].includes(row.payload.quoteMarket??"")); break;
    case "trade": valid = !!row.payload.instrument && ["buy", "sell", "dividend"].includes(row.payload.type)
      && financeDate(row.payload.date) && units(row.payload.quantity)
      && (row.payload.amount !== undefined ? units(row.payload.amount) : units(row.payload.price ?? "") && units(row.payload.fee ?? ""))
      && (row.payload.type === "dividend" || BigInt(row.payload.quantity) > BigInt(0)); break;
  }
  if (!valid) throw Error("財務欄位格式或金額不符");
}
export const isTransfer = (type: FinancePayloads["transaction"]["type"]) => ["transfer", "cardPayment", "repayment"].includes(type);
export const isDebt = (type: FinancePayloads["account"]["type"]) => type === "card" || type === "loan";
