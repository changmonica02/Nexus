import { recurringTerms, subscriptionNext } from "./ledger";
import { financeDate, financeRows, type FinanceRecord } from "./model";

export function memberPeriods(
  row: FinanceRecord<"subscription">, records: FinanceRecord[], through: string, person: string,
) {
  const series = row.payload;
  if (!series.participants?.includes(person)) return [];
  const paid = new Map<string, bigint>();
  for (const { payload } of financeRows(records, "transaction")) {
    if (!payload.source.startsWith(row.id + "|settlement|") || payload.settlement?.person !== person) continue;
    for (const { date, amount } of payload.settlement.allocations) {
      paid.set(date, (paid.get(date) ?? BigInt(0)) + BigInt(amount));
    }
  }
  const cutoff = series.accrualPausedAt && series.accrualPausedAt < through ? series.accrualPausedAt : through;
  const skipped = new Set(series.skipped);
  const periods = [];
  for (let date = series.next; financeDate(date) && date <= cutoff && (!series.until || date <= series.until); date = subscriptionNext({ ...series, next: date })) {
    if (skipped.has(date)) continue;
    const amount = BigInt(recurringTerms(series, date).amount);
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
  return [...new Set(row.payload.participants?.flatMap(person =>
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
