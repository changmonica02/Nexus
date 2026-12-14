import { sharedAmounts } from "./sharedAmounts";
import { recurringTerms, subscriptionNext } from "./ledger";
import { financeDate, financeRows, settlementPlan, type FinanceRecord } from "./model";

export function planPeople(series: FinanceRecord<"subscription">["payload"]) {
  return [...new Set([...(series.participants ?? []), ...Object.values(series.versions ?? {}).flatMap(terms => terms.participants ?? []),
    ...Object.values(series.overrides ?? {}).flatMap(terms => terms.participants ?? [])])];
}

export function memberPeriods(
  row: FinanceRecord<"subscription">, records: FinanceRecord[], through: string, person: string,
) {
  const series = settlementPlan(row).payload;

  const paid = new Map<string, bigint>();
  for (const { payload } of financeRows(records, "transaction")) {
    if (!payload.source.startsWith(row.id + "|settlement|") || payload.settlement?.person !== person) continue;
    for (const { date, amount } of payload.settlement.allocations) {
      paid.set(date, (paid.get(date) ?? BigInt(0)) + BigInt(amount));
    }
  }
  const cutoff = [through, series.accrualPausedAt, series.legacyAccrualThrough].filter((date): date is string => !!date).sort()[0];
  const skipped = new Set(series.skipped);
  const periods = [];
  for (let date = series.next; financeDate(date) && date <= cutoff && (!series.until || date <= series.until); date = subscriptionNext({ ...series, next: date })) {
    if (skipped.has(date)) continue;
    const terms = recurringTerms(series,date);
    if (!(terms.participants ?? series.participants)?.includes(person)) continue;
    const amount = BigInt(terms.memberAmounts?.[person] ?? terms.amount);
    const settled = paid.get(date) ?? BigInt(0);
    periods.push({ date, amount, settled, remaining: amount > settled ? amount - settled : BigInt(0) });
  }
  return periods;
}

export function settlementPeriods(row: FinanceRecord<"subscription">, records: FinanceRecord[], through: string, person: string) {
  return memberPeriods(row, records, through, person).flatMap(({date,remaining}) =>
    remaining > BigInt(0) ? [{date,remaining}] : []);
}

export function pendingSettlementDates(row: FinanceRecord<"subscription">, records: FinanceRecord[], through: string) {
  return [...new Set(planPeople(settlementPlan(row).payload).flatMap(person =>
    settlementPeriods(row, records, through, person).map(period => period.date)) ?? [])].sort();
}

export function allocateSettlement(periods: ReturnType<typeof settlementPeriods>, selected: string[], amount: bigint) {
  const dates = new Set(selected);
  let remaining = amount;
  const allocations = [];
  for (const period of periods) {
    if (!dates.has(period.date) || remaining <= BigInt(0)) continue;
    const payment = remaining < period.remaining ? remaining : period.remaining;
    allocations.push({ date: period.date, amount: payment.toString() });
    remaining -= payment;
  }
  if (!allocations.length || remaining !== BigInt(0)) throw Error("結算金額須大於零，且不得超過所選期數的未結算金額");
  return allocations;
}

// All totals are in the plan currency. Cash follows the payment date and debt follows the due date.
export function planSettlementSummary(row: FinanceRecord<"subscription">, records: FinanceRecord[], asOf: string) {
  const series = settlementPlan(row).payload;
  const receipts = financeRows(records,"transaction").filter(item => item.payload.settlement &&
    item.payload.date <= asOf && item.payload.source.startsWith(row.id + "|settlement|"));
  let cash = BigInt(0), prepaid = BigInt(0), outstanding = BigInt(0), ownCost = BigInt(0);
  for (const {payload} of receipts) {
    cash += BigInt(payload.amount);
    for (const part of payload.settlement!.allocations) if (part.date > asOf) prepaid += BigInt(part.amount);
  }
  const dates = new Set<string>();
  for (const person of planPeople(series)) for (const period of memberPeriods(row,receipts,asOf,person)) {
    outstanding += period.remaining;
    dates.add(period.date);
  }
  let shared = false;
  for (const date of dates) {
    const {split} = recurringTerms(series,date);
    if (!split) continue;
    shared = true;
    ownCost += sharedAmounts(BigInt(split.total),split.method,split.inputs.map(BigInt))[0];
  }
  return {cash,prepaid,outstanding,ownCost:shared ? ownCost : undefined};
}

/** Amounts are allocated to real periods, never treated as a free-floating credit. */
export function memberSettlementSummary(row: FinanceRecord<"subscription">, records: FinanceRecord[], asOf: string, person: string) {
  const receipts=financeRows(records,"transaction").filter(item=>item.payload.date<=asOf&&item.payload.source.startsWith(row.id+"|settlement|")&&item.payload.settlement?.person===person);
  const due=memberPeriods(row,receipts,asOf,person).filter(period=>period.remaining>BigInt(0));
  const future=receipts.flatMap(item=>item.payload.settlement?.allocations??[]).filter(part=>part.date>asOf);
  return {due, outstanding:due.reduce((sum,period)=>sum+period.remaining,BigInt(0)),prepaid:future.reduce((sum,part)=>sum+BigInt(part.amount),BigInt(0))};
}
