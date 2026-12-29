import {decodeSharedEvent,isSharedBilling,sharedBalances,sharedEventCash} from "./sharedBalance";
import { civilAdvance } from "../civilPeriods";
import { defaultPreferences, financeRows, settlementPlan, isTransfer, tradeAmount, type FinanceRecord, type FinancePayloads, type RecurringTerms } from "./model";
import { exchange, roundRatio } from "./money";

export function reversedSharedSources(records: FinanceRecord[]) {
  return new Set(financeRows(records, "shared_event").flatMap(({ payload }) =>
    payload.event.kind === "reverse" ? [payload.plan + "|shared|" + payload.event.target] : []));
}

export function accountBalances(records: FinanceRecord[], through = "9999-12-31") {
  const balances = new Map(financeRows(records, "account").filter(account=>!account.payload.opened||account.payload.opened<=through).map(account => [account.id, BigInt(account.payload.opening)]));
  const add = (id: string, value: bigint) => {
    if (balances.has(id)) balances.set(id, balances.get(id)! + value);
  };
  const reversed = reversedSharedSources(records);
  for (const { payload: tx } of financeRows(records, "transaction")) {
    if (tx.date > through || reversed.has(tx.source)) continue;
    const amount = BigInt(tx.amount);
    if (isTransfer(tx.type)) {
      add(tx.account, -amount - BigInt(tx.interest ?? "0"));
      add(tx.target, BigInt(tx.targetAmount));
    } else add(tx.account, tx.type === "expense" ? -amount : amount);
  }
  for(const {payload:trade} of financeRows(records,"trade")){
    if(!trade.account||trade.date>through)continue;
    const value=tradeAmount(trade);
    add(trade.account,trade.type==="buy"?-value:value);
  }
  return balances;
}

export function financeConverter(prefs: FinancePayloads["preferences"]) {
  const history=new Map<string,NonNullable<FinancePayloads["preferences"]["rateHistory"]>>();
  for(const rate of prefs.rateHistory??[]){
    if(rate.base!==prefs.currency)continue;
    const rows=history.get(rate.currency)??[];
    rows.push(rate);
    history.set(rate.currency,rows);
  }
  for(const rows of history.values())rows.sort((a,b)=>a.date.localeCompare(b.date));
  return (amount:bigint,currency:string,date?:string)=>{
    if(currency===prefs.currency)return amount;
    const rows=date?history.get(currency):undefined;
    let rate=prefs.rates[currency];
    if(rows&&date){
      let start=0,end=rows.length;
      while(start<end){
        const mid=(start+end)>>>1;
        if(rows[mid].date<=date)start=mid+1;
        else end=mid;
      }
      if(start===0)return null;
      rate=rows[start-1].rate;
    }
    return rate?exchange(amount,currency,prefs.currency,rate):null;
  };
}

export function convertFinance(amount: bigint, currency: string, prefs: FinancePayloads["preferences"], date?:string) {
  return financeConverter(prefs)(amount,currency,date);
}

export function latestAssetValues(records: FinanceRecord[], through: string) {
  const latest = new Map<string, FinanceRecord<"asset">>();
  for (const row of financeRows(records, "asset")) {
    if (row.payload.type !== "liability") continue;
    const key = row.payload.series || row.id;
    const prior=latest.get(key);
    if (row.payload.date <= through && (!prior || prior.payload.date < row.payload.date
      || prior.payload.date === row.payload.date && prior.updated_at < row.updated_at)) latest.set(key, row);
  }
  return [...latest.values()];
}

export function goalProgress(records: FinanceRecord[], goal: FinanceRecord<"goal">, through: string, balances = accountBalances(records, through)) {
  const manual = financeRows(records, "contribution").filter(row => row.payload.goal === goal.id && row.payload.date <= through)
    .reduce((sum, row) => sum + BigInt(row.payload.amount), BigInt(0));
  if (goal.payload.progress !== "balance") return manual;
  const balance = balances.get(goal.payload.account) ?? BigInt(0);
  return manual + (balance > BigInt(0) ? balance : BigInt(0));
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
  const expected = recurringTotal(payload,payload.next);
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

export function financeTotals(records: FinanceRecord[], start: string, end: string, recurringOnly = false) {
  const prefs = financeRows(records, "preferences")[0]?.payload ?? defaultPreferences;
  const accounts = financeRows(records, "account");
  const accountById = new Map(accounts.map(row => [row.id, row.payload]));
  const balances = accountBalances(records, end);
  const missing = new Set<string>();
  const converter=financeConverter(prefs);
  const convert = (amount: bigint, currency: string, date=end) => {
    if (amount === BigInt(0)) return BigInt(0);
    const converted = converter(amount,currency,date);
    if (converted === null) missing.add(currency);
    return converted ?? BigInt(0);
  };
  let income = BigInt(0), expense = BigInt(0), assets = BigInt(0), debts = BigInt(0);
  let cashIn = BigInt(0), cashOut = BigInt(0);
  let advanceOutflow = BigInt(0), reimbursements = BigInt(0);
  const categories = new Map<string, bigint>();
  const incomeCategories = new Map<string, bigint>();
  const addIncomeCategory=(category:string,value:bigint)=>incomeCategories.set(category||"未分類",(incomeCategories.get(category||"未分類")??BigInt(0))+value);
  const addValue = (value: bigint) => { if (value < BigInt(0)) debts -= value; else assets += value; };
  for (const account of accounts) {
    if (!account.payload.excludedFromNet) addValue(convert(balances.get(account.id) ?? BigInt(0), account.payload.currency));
  }
  for (const { payload } of latestAssetValues(records, end)) {
    addValue(convert(-BigInt(payload.amount), payload.currency));
  }
  const portfolios = holdings(records, end);
  for (const item of portfolios) {
    if(item.instrument.payload.excludedFromNet) continue;
    if (item.market !== null) addValue(convert(item.market, item.instrument.payload.currency));
  }
  const netMissing = [...missing];
  const transactions = financeRows(records, "transaction");
  const expensesById = new Map(transactions.filter(row => row.payload.type === "expense" && !row.payload.settlement).map(row => [row.id, row.payload]));
  const knownShares = new Map<string, bigint>();
  const references = new Map<string,number>();
  for (const {payload} of financeRows(records,"subscription").map(settlementPlan)) {
    for (const id of [payload.originalExpense,...Object.values(payload.expenseByPeriod ?? {})]) {
      if (id) references.set(id,(references.get(id) ?? 0)+1);
    }
  }
  for (const plan of financeRows(records, "subscription").map(settlementPlan)) {
    const advance = linkedAdvanceSummary(plan, records, end);
    for (const [day,id] of Object.entries(plan.payload.expenseByPeriod ?? {})) {
      const original = expensesById.get(id);
      const terms = recurringTerms(plan.payload,day);
      if (!original || day > end || original.date > end || references.get(id) !== 1 || terms.type !== "income" ||
        !terms.split || terms.split.payer || BigInt(terms.split.total) !== BigInt(original.amount) ||
        accountById.get(original.account)?.currency !== terms.currency) continue;
      knownShares.set(id,BigInt(original.amount)-recurringTotal(plan.payload,day));
    }
    if (advance && plan.payload.originalExpense && references.get(plan.payload.originalExpense) === 1) knownShares.set(plan.payload.originalExpense, advance.personal);
  }
  const plans = new Map(financeRows(records,"subscription").map(settlementPlan).map(row => [row.id,row.payload]));
  const reversed = reversedSharedSources(records);
  const sharedEvents = new Map(financeRows(records,"shared_event").map(({payload}) =>
    [payload.plan + "|shared|" + payload.event.id, payload] as const));
  // Shared accruals without a cash transaction affect member balances only.
  for (const { id, payload } of transactions) {
    if (reversed.has(payload.source) || recurringOnly && !payload.source || payload.date < start || payload.date > end || payload.type !== "income" && payload.type !== "expense" && !(payload.type === "repayment" && payload.interest)) continue;
    const account = accountById.get(payload.account);
    if (!account) continue;
    const value = convert(BigInt(payload.type === "repayment" ? payload.interest ?? "0" : payload.amount), account.currency,payload.date);
    if (payload.type === "income") cashIn += value;
    else cashOut += value;
    const shared = sharedEvents.get(payload.source)?.event;
    if (shared) {
      if (shared.kind === "receipt") reimbursements += value;
      if (shared.kind === "charge") advanceOutflow += value;
      if (payload.type === "income") {
        income += value;
        addIncomeCategory(payload.category,value);
      } else {
        expense += value;
        const category = payload.category || "未分類";
        categories.set(category,(categories.get(category) ?? BigInt(0))+value);
      }
      continue;
    }
    const originalId = payload.settlement?.originalExpense;
    const originalExpense = originalId ? expensesById.get(originalId) : undefined;
    const personal = knownShares.get(id);
    if (personal !== undefined) {
      advanceOutflow += value;
      const cost = convert(personal, account.currency, payload.date);
      expense += cost;
      const category = payload.category || "未分類";
      categories.set(category, (categories.get(category) ?? BigInt(0)) + cost);
    } else if (originalExpense) {
      if (payload.type === "income") {
        reimbursements += value;
        if (originalId && knownShares.has(originalId)) continue;
        expense -= value;
        const category = originalExpense.category || "未分類";
        categories.set(category, (categories.get(category) ?? BigInt(0)) - value);
      }
    } else if (payload.type === "income") {
      const plan = plans.get(payload.source.split("|")[0]);
      if (payload.settlement && plan) {
        const shared = payload.settlement.allocations.reduce((sum,part) => recurringTerms(plan,part.date).split
          ? sum + BigInt(part.amount) : sum,BigInt(0));
        const returned = convert(shared,account.currency,payload.date);
        reimbursements += returned;
        income += value - returned;
        addIncomeCategory(payload.category,value-returned);
      } else {income += value;addIncomeCategory(payload.category,value);}
    }
    else {
      expense += value;
      const category = payload.category || (payload.type === "repayment" ? "貸款利息" : "未分類");
      categories.set(category, (categories.get(category) ?? BigInt(0)) + value);
    }
  }
  return { prefs, balances, income, expense, cashIn, cashOut, advanceOutflow, reimbursements, assets, debts, net: assets - debts, categories, incomeCategories, missing: [...missing], netMissing, portfolios };
}

export function hasHistoricalNet(records: FinanceRecord[], through: string, totals = financeTotals(records, through, through)) {
  const accounts = financeRows(records, "account").filter(row => !row.payload.excludedFromNet);
  const assets = latestAssetValues(records, through);
  const datedAccount = accounts.some(row => row.payload.opened && row.payload.opened <= through);
  const includedIds = new Set(accounts.map(row => row.id));
  const datedActivity = financeRows(records, "trade").some(row => row.payload.date <= through)
    || financeRows(records, "transaction").some(row => row.payload.date <= through
      && (includedIds.has(row.payload.account) || includedIds.has(row.payload.target)));
  if (!datedAccount && !datedActivity && !assets.length) return false;
  if (totals.netMissing.length || accounts.some(row => !row.payload.opened && BigInt(row.payload.opening) !== BigInt(0))) return false;
  if (totals.portfolios.some(item => !item.instrument.payload.excludedFromNet && item.quantity > BigInt(0) && (!item.instrument.payload.prices || item.market === null))) return false;
  const foreignCurrencies = [
    ...accounts.filter(row => totals.balances.get(row.id)).map(row => row.payload.currency),
    ...assets.filter(row => BigInt(row.payload.amount) > BigInt(0)).map(row => row.payload.currency),
    ...totals.portfolios.filter(item => !item.instrument.payload.excludedFromNet && item.market).map(item => item.instrument.payload.currency),
  ];
  return foreignCurrencies.every(code => code === totals.prefs.currency || totals.prefs.rateHistory?.some(rate =>
    rate.base === totals.prefs.currency && rate.currency === code && rate.date <= through));
}

export function recurringTerms(series: FinancePayloads["subscription"], date: string): RecurringTerms {
  const effective = Object.keys(series.versions ?? {}).filter(start => start <= date).sort().at(-1);
  return series.overrides?.[date] ?? (effective ? series.versions?.[effective] : undefined) ?? series;
}

export function subscriptionNext(subscription: FinancePayloads["subscription"]) {
  const { cycle, next, interval, anchorDay } = subscription;
  if (cycle === "week" || cycle === "custom") return civilAdvance(next, cycle === "custom" ? "day" : "week", interval);
  return civilAdvance(next, "month", interval * (cycle === "quarter" ? 3 : cycle === "year" ? 12 : 1), anchorDay);
}

export function currentPlanPeriod(series: FinancePayloads["subscription"], today: string) {
  let day = series.next;
  const cutoff = [today,series.until,series.accrualPausedAt].filter((value): value is string => !!value).sort()[0];
  while (day < cutoff) {
    const next = subscriptionNext({...series,next:day});
    if (next > cutoff || next <= day) break;
    day = next;
  }
  return day;
}

export function recurringTotal(series: FinancePayloads["subscription"], date: string) {
  const terms = recurringTerms(series,date);
  return terms.memberAmounts ? Object.values(terms.memberAmounts).reduce((sum, value) => sum + BigInt(value), BigInt(0))
    : BigInt(terms.amount) * BigInt((terms.participants ?? series.participants)?.length ?? 1);
}

export function subscriptionMonthly(subscription: FinancePayloads["subscription"]) {
  const months = { week: 0, custom: 0, month: 1, quarter: 3, year: 12 }[subscription.cycle];
  return months ? roundRatio(recurringTotal(subscription,subscription.next), BigInt(months * subscription.interval))
    : roundRatio(recurringTotal(subscription,subscription.next) * BigInt(365), BigInt((subscription.cycle === "week" ? 7 : 1) * subscription.interval * 12));
}

/** Moving weighted-average cost. A partial sale allocates rounded cost, the final sale releases the remainder. */
export function holdings(records: FinanceRecord[], through = "9999-12-31") {
  const trades = financeRows(records, "trade").filter(row => row.payload.date <= through)
    .sort((a, b) => a.payload.date.localeCompare(b.payload.date) || a.created_at - b.created_at || a.id.localeCompare(b.id));
  return financeRows(records, "instrument").map(instrument => {
    let quantity = BigInt(0), cost = BigInt(0), realized = BigInt(0), dividends = BigInt(0), invested = BigInt(0);
    for (const { payload: trade } of trades) {
      if (trade.instrument !== instrument.id) continue;
      const units = BigInt(trade.quantity), amount = tradeAmount(trade);
      if (trade.type === "dividend") { dividends += amount; continue; }
      if (trade.type === "buy") {
        quantity += units;
        cost += amount;
        invested += amount;
      } else {
        if (units > quantity) throw Error("賣出數量超過該日期可用持倉");
        const released = roundRatio(cost * units, quantity);
        realized += amount - released;
        cost -= released;
        quantity -= units;
      }
    }
    const history=instrument.payload.prices;
    const price=history?history[Object.keys(history).filter(date=>date<=through).sort().at(-1)??""]:instrument.payload.price;
    const market = !price && quantity > BigInt(0) ? null
      : roundRatio(BigInt(price || "0") * quantity, BigInt(1000000));
    return { instrument, quantity, cost, realized, dividends, invested, market, unrealized: market === null ? null : market - cost };
  });
}

/** Only live wallet dependencies block deletion; immutable snapshots remain viewable. */
export function walletReferences(records: FinanceRecord[], wallet: FinanceRecord<"account">) {
  const blocking: FinanceRecord[] = [], history: FinanceRecord[] = [];
  const id = wallet.id;
  for (const row of records) {
    if (row.workspace_owner_id !== wallet.workspace_owner_id || row.deleted_at != null || row.id === id) continue;
    if (row.kind === "subscription") {
      const p = row.payload;
      const terms = [p, ...Object.values(p.versions ?? {}), ...Object.values(p.overrides ?? {}),
        ...(p.legacySettlement ? [p.legacySettlement, ...Object.values(p.legacySettlement.versions ?? {}), ...Object.values(p.legacySettlement.overrides ?? {})] : [])];
      const match = terms.some(t => t.account === id || t.type === "transfer" && t.target === id)
        || isSharedBilling(p) && p.sharedBalance?.payTotal && p.sharedBalance.debitAccount === id;
      if (match) (p.deleted ? history : blocking).push(row);
    } else if (row.kind === "shared_event") {
      // Its cash posting, not the immutable source event, controls the live wallet.
      if (sharedEventCash(decodeSharedEvent(row.payload.event))?.account === id) history.push(row);
    } else if ((row.kind === "transaction" && (row.payload.account === id || row.payload.target === id))
      || ((row.kind === "goal" || row.kind === "trade") && row.payload.account === id)) blocking.push(row);
  }
  return {blocking, history};
}

/** Explicit full audits remain strict. During a write, check debit-wallet
 * integrity for the changed plan or wallet, without blocking unrelated writes
 * because of pre-existing stale references. All other checks remain strict.
 */
export function validateFinanceRelations(records: FinanceRecord[], includingDeleted = records, changedIds?: ReadonlySet<string>) {
  const accounts = new Map(financeRows(records, "account").map(row => [row.id, row.payload]));
  const goals = new Set(financeRows(records, "goal").map(row => row.id));
  const instruments = new Map(financeRows(records, "instrument").map(row => [row.id,row.payload]));
  const subscriptionRows = financeRows(records, "subscription");
  const subscriptions = new Set(subscriptionRows.map(row => row.id));
  const seriesById = new Map(subscriptionRows.map(row => [row.id,row.payload]));
  const allocated = new Map<string,bigint>();
  const transactions = financeRows(records, "transaction");
  const expenses = new Map(transactions.filter(row => row.payload.type === "expense" && !row.payload.settlement).map(row => [row.id, row]));
  const recovered = new Map<string, bigint>();
  const sources = new Set<string>();
  for (const { payload } of transactions) {
    const account = accounts.get(payload.account), target = accounts.get(payload.target);
    if (!account || ((isTransfer(payload.type) || payload.target) && !target)) throw Error("交易引用不存在的帳戶");
    if (account.opened&&payload.date<account.opened||target?.opened&&payload.date<target.opened) throw Error("交易日期早於帳戶期初日期");
    if (target && account.currency === target.currency && BigInt(payload.amount) !== BigInt(payload.targetAmount)) throw Error("同幣別轉帳兩端金額須一致");
    if (payload.type === "cardPayment" && (target?.type !== "card" || account.type === "card")) throw Error("請選擇付款帳戶及信用卡");
    if (payload.type === "repayment" && target?.type !== "loan") throw Error("請選擇貸款帳戶");
    if (payload.settlement) {
      const id = payload.source.split("|")[0];
      const current = seriesById.get(id);
      const series = current?.legacySettlement ?? current;
      if (!series || !payload.source.startsWith(id+"|settlement|") || series.type !== payload.type ||
        series.currency !== account.currency) throw Error("結算交易與週期方案不符");
      const {person,allocations} = payload.settlement;
      for (const part of allocations) {
        const terms = recurringTerms(series,part.date);
        if (!(terms.participants ?? series.participants)?.includes(person)) throw Error("結算對象不屬於指定期別");
        if ((part.date > payload.date && !payload.settlement.advance) || part.date < series.next ||
          currentPlanPeriod(series,part.date) !== part.date || series.skipped?.includes(part.date)) throw Error("結算期別無效");
        const key = JSON.stringify([id,person,part.date]);
        const sum = (allocated.get(key) ?? BigInt(0)) + BigInt(part.amount);
        if (sum > BigInt(terms.memberAmounts?.[person] ?? terms.amount)) throw Error("金額超過未結算金額");
        allocated.set(key,sum);
      }
    }
    if (payload.settlement?.originalExpense) {
      const original = expenses.get(payload.settlement.originalExpense);
      if (!original || accounts.get(original.payload.account)?.currency !== account.currency || original.payload.date > payload.date) {
        throw Error("原始支出須先入帳，且與結算帳戶幣別相符");
      }
      if (payload.type === "income") {
        const total = (recovered.get(original.id) ?? BigInt(0)) + BigInt(payload.amount);
        if (total > BigInt(original.payload.amount)) throw Error("收回金額超過原始支出");
        recovered.set(original.id, total);
      }
    }
    if (payload.source) {
      if (!["expense", "income", "transfer"].includes(payload.type) || sources.has(payload.source) || !subscriptions.has(payload.source.split("|")[0])) throw Error("此期訂閱已記帳或來源無效");
      sources.add(payload.source);
    }
  }
  for (const { payload: series } of [...subscriptionRows,...subscriptionRows.filter(row=>row.payload.legacySettlement).map(row=>{ const legacy=settlementPlan(row); return {...legacy,payload:{...legacy.payload,deleted:row.payload.deleted}}; })]) {
    for (const id of Object.values(series.expenseByPeriod ?? {})) {
      if (!id) continue;
      const original = expenses.get(id);
      if (!original || accounts.get(original.payload.account)?.currency !== series.currency) throw Error("請確認該期原始支出與幣別");
    }
    if (series.originalExpense) {
      const original = expenses.get(series.originalExpense);
      if (!original || accounts.get(original.payload.account)?.currency !== series.currency) throw Error("請確認關聯的原始支出");
    }
    if (series.deleted) continue;
    for (const payload of [series, ...Object.values(series.overrides ?? {}), ...Object.values(series.versions ?? {})]) {
      if (payload.account && accounts.get(payload.account)?.currency !== payload.currency) throw Error("週期交易與帳戶幣別須一致");
      if (payload.type === "transfer") {
        const target = accounts.get(payload.target ?? "");
        if (!target || target.currency === payload.currency && BigInt(payload.amount) !== BigInt(payload.targetAmount!)) {
          throw Error("請確認週期轉帳的目的帳戶與金額");
        }
      }
    }
  }
  const sharedEvents=financeRows(records,"shared_event");
  const cashPostings=new Map(includingDeleted.filter(row=>row.kind==="transaction").map(row=>[row.id,row]));
  for(const event of sharedEvents)if(!seriesById.get(event.payload.plan)?.sharedBalance)throw Error("共同分攤方案不存在");
  for(const row of subscriptionRows){
    const settings=row.payload.sharedBalance;
    if(!settings)continue;
    if(!row.payload.deleted&&isSharedBilling(row.payload)&&settings.payTotal&&accounts.get(settings.debitAccount)?.currency!==row.payload.currency
      && (!changedIds || changedIds.has(row.id) || changedIds.has(settings.debitAccount))) {
      throw Error(`共同分攤扣款帳戶無效：${row.payload.title}，請重新選擇同幣別帳戶`);
    }
    const events=sharedEvents.filter(e=>e.payload.plan===row.id).sort((a,b)=>a.payload.sequence-b.payload.sequence);
    if(events.length!==row.payload.sharedSequence||events.some((e,i)=>e.payload.sequence!==i+1))throw Error("共同分攤異動序號不連續");
    const decoded=events.map(e=>decodeSharedEvent(e.payload.event));
    const reversed=sharedBalances(decoded).reversed;
    const memberIds=new Set(settings.members.map(member=>member.id));
    for(const e of decoded){
      if (e.kind==="charge" && (e.shares.some(share=>!memberIds.has(share.id)) || e.payable&&!memberIds.has(e.payable.id)) ||
          "member" in e && !memberIds.has(e.member)) throw Error("找不到共同分攤異動的成員");
      const cash=sharedEventCash(e);
      const tx=transactions.find(t=>t.payload.source===row.id+"|shared|"+e.id);
      if(!cash){if(tx)throw Error("此異動沒有帳戶金流");continue;}
      const source=row.id+"|shared|"+e.id;
      const posting=cashPostings.get("subscription:"+source);
      if(cash && posting?.kind==="transaction" && posting.payload.source===source &&
          (posting.deleted_at!=null || posting.payload.cashOverride===true)) continue;
      if(!tx && reversed.has(e.id)) continue;
      if(!tx||tx.payload.account!==cash.account||tx.payload.date!==e.date||tx.payload.type!==(cash.delta< BigInt(0)?"expense":"income")||BigInt(tx.payload.amount)!==(cash.delta<BigInt(0)?-cash.delta:cash.delta)||accounts.get(cash.account)?.currency!==row.payload.currency)throw Error("共同分攤帳務紀錄不符");
    }
  }
  const sharedSources = new Set(sharedEvents.map(e => e.payload.plan + "|shared|" + e.id));
  if (transactions.some(t => t.payload.source.includes("|shared|") && !sharedSources.has(t.payload.source))) {
    throw Error("找不到共同分攤交易來源");
  }
  const allocatedAccounts = new Set<string>();
  for (const { payload } of financeRows(records, "goal")) {
    if (payload.account && accounts.get(payload.account)?.currency !== payload.currency) throw Error("目標與關聯帳戶幣別須一致");
    if (payload.progress === "balance" && payload.state !== "archived" && payload.state !== "completed") {
      if (allocatedAccounts.has(payload.account)) throw Error("此帳戶已用於另一個進行中或暫停目標");
      allocatedAccounts.add(payload.account);
    }
  }
  for (const { payload } of financeRows(records, "contribution")) {
    if (!goals.has(payload.goal)) throw Error("仍有資金異動紀錄");
  }
  for (const { payload } of financeRows(records, "trade")) {
    const instrument=instruments.get(payload.instrument);
    if (!instrument) throw Error("仍有投資交易紀錄");
    if (payload.account && accounts.get(payload.account)?.currency !== instrument.currency) throw Error("交割帳戶與投資標的幣別須一致");
  }
  const budgets=new Set<string>();
  for(const {payload} of financeRows(records,"budget")){
    const key=payload.month+"|"+(payload.folder?"folder:"+payload.folder:payload.category);
    if(budgets.has(key))throw Error("同一月份與分類已有預算");
    budgets.add(key);
  }
  holdings(records);
}
