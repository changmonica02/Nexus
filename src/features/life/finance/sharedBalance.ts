/** Signed member balances, independent of future billing periods.
 * All amounts are integer minor units. Immutable events are replayable.
 * This module is deliberately independent of legacy settlement allocations.
 */
export type SharedPlanSettings = {
  mode: "manual" | "automatic";
  payTotal: boolean;
  debitAccount: string;
  payer?: string;
  category?: string;
  total: bigint;
  selfShare: bigint;
  members: readonly { id: string; amount: bigint; name?: string }[];
};
export type SharedEvent =
  | { id: string; date: string; kind: "charge"; occurrence: string; snapshot?: { total: bigint; selfShare: bigint; payerShare?: bigint; category?: string }; payable?: { id: string; amount: bigint; name?: string }; shares: readonly { id: string; amount: bigint; name?: string }[]; cash: { account: string; delta: bigint } | null }
  | { id: string; date: string; kind: "receipt" | "payment"; member: string; amount: bigint; account: string; name?: string }
  | { id: string; date: string; kind: "adjustment"; member: string; delta: bigint; payable?: boolean; name?: string }
  | { id: string; date: string; kind: "reverse"; target: string };

export function validateSharedSettings(settings: SharedPlanSettings) {
  if (settings.mode !== "manual" && settings.mode !== "automatic") throw Error("扣款方式無效");
  if (settings.total < BigInt(0) || settings.selfShare < BigInt(0) ||
      settings.members.some(m => !m.id || m.amount < BigInt(0)) ||
      new Set(settings.members.map(m => m.id)).size !== settings.members.length) throw Error("分攤設定無效");
  if (settings.payTotal && (!settings.debitAccount || settings.total <= BigInt(0))) throw Error("請設定扣款帳戶及金額");
  if (settings.payer && (settings.payTotal || !settings.members.some(m => m.id === settings.payer))) throw Error("請選擇代墊成員");
  if ((settings.payTotal || settings.payer) && settings.selfShare + settings.members.reduce((sum,m)=>sum+m.amount,BigInt(0)) !== settings.total)
    throw Error("分攤合計須等於扣款金額");
}

export function chargeEvent(settings: SharedPlanSettings, id: string, occurrence: string, date: string): SharedEvent {
  validateSharedSettings(settings);
  if (!id || !occurrence) throw Error("缺少扣款識別碼");
  const payer=settings.members.find(m=>m.id===settings.payer);
  return { id, date, kind:"charge", occurrence, snapshot:{total:settings.total,selfShare:settings.selfShare,category:settings.category,...(payer?{payerShare:payer.amount}:{})},
    ...(settings.payer ? { payable: { id: settings.payer, amount: settings.total-(payer?.amount??BigInt(0)), name: payer?.name } } : {}),
    shares:settings.members.filter(m=>m.id!==settings.payer).map(m=>({...m})),
    cash:settings.payTotal ? { account:settings.debitAccount, delta:-settings.total } : null };
}

export function receiptEvent(id: string, date: string, member: string, amount: bigint, account: string, payable = false, name?: string): SharedEvent {
  if (!id || !member || !account || amount <= BigInt(0)) throw Error("請確認收款金額與帳戶");
  return { id, date, kind:payable ? "payment" : "receipt", member, amount, account, name };
}

/** Events are in append order, not payment-date order. A reversal cancels
 * exactly one earlier event. Duplicate active occurrences are rejected.
 */
export function sharedBalances(events: readonly SharedEvent[]) {
  const seen = new Map<string, SharedEvent>();
  const reversed = new Set<string>();
  const activeOccurrences = new Set<string>();
  for (const event of events) {
    if (!event.id || seen.has(event.id)) throw Error("重複異動識別碼");
    if (event.kind === "reverse") {
      const target = seen.get(event.target);
      if (!target || target.kind === "reverse" || reversed.has(target.id)) throw Error("無法撤銷此筆異動");
      reversed.add(target.id);
      if (target.kind === "charge") activeOccurrences.delete(target.occurrence);
    } else if (event.kind === "charge") {
      if (activeOccurrences.has(event.occurrence)) throw Error("本期已扣款");
      activeOccurrences.add(event.occurrence);
    }
    seen.set(event.id,event);
  }
  const members = new Map<string,bigint>();
  const payables = new Map<string,bigint>();
  const accounts = new Map<string,bigint>();
  const add = (map:Map<string,bigint>, id:string, delta:bigint) => map.set(id,(map.get(id)??BigInt(0))+delta);
  for (const event of seen.values()) {
    if (reversed.has(event.id)) continue;
    switch(event.kind) {
      case "charge":
        for (const member of event.shares) add(members,member.id,-member.amount);
        if (event.payable) add(payables,event.payable.id,-event.payable.amount);
        if (event.cash) add(accounts,event.cash.account,event.cash.delta);
        break;
      case "receipt":
        add(members,event.member,event.amount);
        add(accounts,event.account,event.amount);
        break;
      case "payment":
        add(payables,event.member,event.amount);
        add(accounts,event.account,-event.amount);
        break;
      case "adjustment": add(event.payable ? payables : members,event.member,event.delta); break;
    }
  }
  const outstanding = [...members.values()].reduce((sum,balance)=>sum+(balance<BigInt(0)?-balance:BigInt(0)),BigInt(0));
  const prepaid = [...members.values()].reduce((sum,balance)=>sum+(balance>BigInt(0)?balance:BigInt(0)),BigInt(0));
  const payable = [...payables.values()].reduce((sum, balance) => sum + (balance < BigInt(0) ? -balance : BigInt(0)), BigInt(0));
  const advanced = [...payables.values()].reduce((sum, balance) => sum + (balance > BigInt(0) ? balance : BigInt(0)), BigInt(0));
  return { members, payables, accounts, outstanding, prepaid, payable, advanced, reversed };
}

export type StoredSharedSettings = {
  mode: SharedPlanSettings["mode"]; payTotal: boolean; debitAccount: string;
  payer?: string;
  category?: string;
  total: string; selfShare: string; members: { id: string; name: string; amount: string; archived?: boolean }[];
};
export type StoredSharedEvent =
  | { id: string; date: string; kind: "charge"; occurrence: string; snapshot?: {total:string;selfShare:string;payerShare?:string;category?:string}; payable?: {id:string;amount:string;name?:string}; shares: {id:string;amount:string;name?:string}[]; cash: {account:string;delta:string} | null }
  | { id: string; date: string; kind: "receipt" | "payment"; member: string; amount: string; account: string; notes?: string; name?: string }
  | { id: string; date: string; kind: "adjustment"; member: string; delta: string; payable?: boolean; name?: string }
  | { id: string; date: string; kind: "reverse"; target: string };

export function isSharedBilling(plan: { sharedBalance?: StoredSharedSettings; scenario?: string }) {
  return !!plan.sharedBalance && plan.scenario === "shared";
}

export function sharedEventCash(event: SharedEvent) {
  if (event.kind === "charge") return event.cash;
  if (event.kind === "receipt" || event.kind === "payment") {
    return { account: event.account, delta: event.kind === "payment" ? -event.amount : event.amount };
  }
  return null;
}

export function decodeSharedSettings(settings: StoredSharedSettings): SharedPlanSettings {
  return {...settings,total:BigInt(settings.total),selfShare:BigInt(settings.selfShare),
    members:settings.members.filter(m=>!m.archived).map(m=>({id:m.id,name:m.name,amount:BigInt(m.amount)}))};
}
export function storeSharedEvent(event: SharedEvent): StoredSharedEvent {
  switch(event.kind) {
    case "charge": return {...event,...(event.snapshot?{snapshot:{...event.snapshot,total:event.snapshot.total.toString(),selfShare:event.snapshot.selfShare.toString(),payerShare:event.snapshot.payerShare?.toString()}}:{snapshot:undefined}),shares:event.shares.map(m=>({...m,amount:m.amount.toString()})), payable:event.payable?{...event.payable,amount:event.payable.amount.toString()}:undefined,
      cash:event.cash?{...event.cash,delta:event.cash.delta.toString()}:null};
    case "receipt": case "payment": return {...event,amount:event.amount.toString()};
    case "adjustment": return {...event,delta:event.delta.toString()};
    case "reverse": return event;
  }
}
export function decodeSharedEvent(event: StoredSharedEvent): SharedEvent {
  switch(event.kind) {
    case "charge": return {...event,snapshot:event.snapshot?{...event.snapshot,total:BigInt(event.snapshot.total),selfShare:BigInt(event.snapshot.selfShare),payerShare:event.snapshot.payerShare===undefined?undefined:BigInt(event.snapshot.payerShare)}:undefined,shares:event.shares.map(m=>({...m,amount:BigInt(m.amount)})), payable:event.payable?{...event.payable,amount:BigInt(event.payable.amount)}:undefined,
      cash:event.cash?{...event.cash,delta:BigInt(event.cash.delta)}:null};
    case "receipt": case "payment": return {...event,amount:BigInt(event.amount)};
    case "adjustment": return {...event,delta:BigInt(event.delta)};
    case "reverse": return event;
  }
}
