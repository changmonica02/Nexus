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

/** A legacy plan may link many periods to one expense. Only an explicitly
 * bounded, single-period plan identifies all shares of that specific expense.
 */
export function linkedAdvanceSummary(row: FinanceRecord<"subscription">, records: FinanceRecord[], through: string) {
  const {payload} = row;
  if (payload.type !== "income" || !payload.originalExpense || !payload.participants?.length
    || payload.until !== payload.next || payload.next > through || payload.skipped?.includes(payload.next)
    || payload.accrualPausedAt && payload.accrualPausedAt < payload.next) return null;
  const transactions = financeRows(records, "transaction");
  const original = transactions.find(item => item.id === payload.originalExpense && item.payload.type === "expense"
    && !item.payload.settlement && item.payload.date <= through);
  if (!original || financeRows(records, "subscription").some(item => item.id !== row.id && item.payload.originalExpense === original.id)) return null;
  const account = financeRows(records, "account").find(item => item.id === original.payload.account);
  if (account?.payload.currency !== payload.currency) return null;

  const total = BigInt(original.payload.amount);
  const expected = BigInt(recurringTerms(payload, payload.next).amount) * BigInt(payload.participants.length);
  let received = BigInt(0);
  for (const {payload: transaction} of transactions) {
    if (transaction.settlement?.originalExpense !== original.id || transaction.date > through) continue;
    if (transaction.type !== "income" || !transaction.source.startsWith(row.id + "|settlement|")
      || transaction.settlement.allocations.some(part => part.date !== payload.next)) return null;
    received += BigInt(transaction.amount);
  }
  if (expected > total || received > expected) return null;
  return { paid: total, netOutflow: total - received, personal: total - expected, received, outstanding: expected - received };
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
