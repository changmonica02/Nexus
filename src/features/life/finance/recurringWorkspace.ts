import { isSharedBilling } from "./sharedBalance";
import { civilAdvance } from "../civilPeriods";
import { recurringTerms, recurringTotal, subscriptionNext } from "./ledger";
import { financeDate, financeRows, type FinanceRecord } from "./model";
import { roundRatio } from "./money";
import { sharedAmounts } from "./sharedAmounts";

type Plan = FinanceRecord<"subscription">;
type Series = Plan["payload"];
type Receipt = FinanceRecord<"transaction">;
const zero = BigInt(0);

export function automaticBilling(series: Series) {
  return isSharedBilling(series) ? series.sharedBalance?.mode === "automatic"
    : !series.participants?.length && (series.type ?? "expense") === "expense" && series.billingMode === "automatic";
}

export function billingDue(series: Series, today: string) {
  return automaticBilling(series) && series.state === "active" && !series.deleted && series.next <= today
    && (!series.until || series.next <= series.until);
}

/** Both offline devices must send the same operation ID for an identical renewal. */
export async function automaticFinanceId(row: Plan, entity: string) {
  const key = JSON.stringify(["finance-renewal",row.workspace_owner_id,row.id,row.revision,row.payload.next,entity]);
  const hash = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key));
  const hex = Array.from(new Uint8Array(hash), value=>value.toString(16).padStart(2,"0")).join("");
  return [hex.slice(0,8),hex.slice(8,12),"8"+hex.slice(13,16),"8"+hex.slice(17,20),hex.slice(20,32)].join("-");
}

export const dueStatus = (date: string, today: string) => date < today ? "已逾期" :
  date === today ? "今日到期" : date <= civilAdvance(today,"day",7) ? "即將到期" : "其他待處理";

export function scheduledDates(series: Pick<Series,"cycle"|"interval"|"anchorDay"|"next"|"until"|"skipped">, count: number, from = series.next) {
  const dates: string[] = [];
  if (!Number.isInteger(series.interval) || series.interval<1 || series.interval>3650) return dates;
  const skipped = new Set(series.skipped);
  for (let date=series.next; dates.length<count && financeDate(date) && (!series.until || date<=series.until);) {
    if (date>=from && !skipped.has(date)) dates.push(date);
    const next=subscriptionNext({...series,next:date} as Series);
    if (next<=date) break;
    date=next;
  }
  return dates;
}

export function planAmount(series: Series, date: string) {
  if(isSharedBilling(series))return BigInt(series.sharedBalance!.total);
  const terms=recurringTerms(series,date);
  return terms.split ? BigInt(terms.split.total) : recurringTotal(series,date);
}

export function personalShare(series: Series, date: string) {
  if(isSharedBilling(series))return BigInt(series.sharedBalance!.selfShare);
  const {split}=recurringTerms(series,date);
  return split ? sharedAmounts(BigInt(split.total),split.method,split.inputs.map(BigInt))[0] : undefined;
}

export function estimateRecurring(series: Series, date: string, direction: "expense" | "income", annual = false) {
  const terms = recurringTerms(series,date);
  const personal = personalShare(series,date);
  const value = personal!==undefined ? direction==="expense" ? personal : zero :
    (terms.type??"expense")===direction ? (terms.memberAmounts ? recurringTotal(series,date) : BigInt(terms.amount)) : zero;
  const months={week:0,custom:0,month:1,quarter:3,year:12}[series.cycle];
  return months ? roundRatio(value*BigInt(annual?12:1),BigInt(months*series.interval)) :
    roundRatio(value*BigInt(365),BigInt((series.cycle==="week"?7:1)*series.interval*(annual?1:12)));
}

export function recurringPeriods(row: Plan, records: FinanceRecord[]) {
  const {payload}=row;
  const receipts=financeRows(records,"transaction").filter(item=>item.payload.source.startsWith(row.id+"|"));
  const periods=new Map<string,{date:string; amount:bigint; paid:bigint; skipped:boolean; receipts:Receipt[]}>();
  function period(date:string) {
    const entry=periods.get(date)??{date,amount:zero,paid:zero,skipped:false,receipts:[]};
    periods.set(date,entry);
    return entry;
  }
  for (const receipt of receipts) for (const date of receipt.payload.settlement?.allocations.map(part=>part.date)??[receipt.payload.source.slice(row.id.length+1)]) {
    if (!financeDate(date)) continue;
    const target=period(date);
    target.receipts.push(receipt);
    const amount = receipt.payload.settlement?.allocations.find(part => part.date === date)?.amount ?? receipt.payload.amount;
    target.amount = target.paid += BigInt(amount);
  }
  for (const date of payload.skipped??[]) period(date).skipped=true;
  const actionable=!isSharedBilling(payload) && !payload.participants?.length && payload.state==="active" && (!payload.until || payload.next<=payload.until);
  if (actionable) {
    const next=period(payload.next);
    if (!next.skipped && !next.receipts.length) next.amount=BigInt(recurringTerms(payload,payload.next).amount);
  }
  return [...periods.values()].map(entry=>({...entry,row,terms:recurringTerms(payload,entry.date),
    remaining:entry.amount>entry.paid ? entry.amount-entry.paid : zero,
    pending:!entry.skipped && actionable && entry.date===payload.next && !entry.receipts.length}));
}

/** Exactly one overview section per plan; shared plans retain a dedicated group. */
export function recurringOverviewGroup(series: Series, today: string) {
  if(series.deleted||series.state==="cancelled"||(series.until&&series.next>series.until))return "已結束";
  if(series.state==="paused")return "已暫停";
  if(isSharedBilling(series)||series.participants?.length||series.scenario==="shared")return "共同分攤";
  const due=dueStatus(series.next,today);
  return due==="其他待處理"?"尚未到期":due;
}
