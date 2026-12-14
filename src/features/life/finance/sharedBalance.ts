/** Signed member balances, independent of future billing periods.
 * All amounts are integer minor units. Immutable events are replayable.
 * This module is deliberately independent of legacy settlement allocations.
 */
export type SharedPlanSettings = {
  mode: "manual" | "automatic";
  payTotal: boolean;
  debitAccount: string;
  total: bigint;
  selfShare: bigint;
  members: readonly { id: string; amount: bigint }[];
};
export type SharedEvent =
  | { id: string; date: string; kind: "charge"; occurrence: string; shares: readonly { id: string; amount: bigint }[]; cash: { account: string; delta: bigint } | null }
  | { id: string; date: string; kind: "receipt"; member: string; amount: bigint; account: string }
  | { id: string; date: string; kind: "adjustment"; member: string; delta: bigint }
  | { id: string; date: string; kind: "reverse"; target: string };

export function validateSharedSettings(settings: SharedPlanSettings) {
  if (settings.mode !== "manual" && settings.mode !== "automatic") throw Error("扣款方式無效");
  if (settings.total < 0n || settings.selfShare < 0n ||
      settings.members.some(m => !m.id || m.amount < 0n) ||
      new Set(settings.members.map(m => m.id)).size !== settings.members.length) throw Error("分攤設定無效");
  if (settings.payTotal && (!settings.debitAccount || settings.total <= 0n)) throw Error("請設定扣款帳戶及金額");
  if (settings.payTotal && settings.selfShare + settings.members.reduce((sum,m)=>sum+m.amount,0n) !== settings.total)
    throw Error("分攤合計須等於扣款金額");
}

export function chargeEvent(settings: SharedPlanSettings, id: string, occurrence: string, date: string): SharedEvent {
  validateSharedSettings(settings);
  if (!id || !occurrence) throw Error("缺少扣款識別碼");
  return { id, date, kind:"charge", occurrence, shares:settings.members.map(m=>({...m})),
    cash:settings.payTotal ? { account:settings.debitAccount, delta:-settings.total } : null };
}

export function receiptEvent(id: string, date: string, member: string, amount: bigint, account: string): SharedEvent {
  if (!id || !member || !account || amount <= 0n) throw Error("請確認收款金額與帳戶");
  return { id, date, kind:"receipt", member, amount, account };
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
  const accounts = new Map<string,bigint>();
  const add = (map:Map<string,bigint>, id:string, delta:bigint) => map.set(id,(map.get(id)??0n)+delta);
  for (const event of seen.values()) {
    if (reversed.has(event.id)) continue;
    switch(event.kind) {
      case "charge":
        for (const member of event.shares) add(members,member.id,-member.amount);
        if (event.cash) add(accounts,event.cash.account,event.cash.delta);
        break;
      case "receipt":
        add(members,event.member,event.amount);
        add(accounts,event.account,event.amount);
        break;
      case "adjustment": add(members,event.member,event.delta); break;
    }
  }
  const outstanding = [...members.values()].reduce((sum,balance)=>sum+(balance<0n?-balance:0n),0n);
  const prepaid = [...members.values()].reduce((sum,balance)=>sum+(balance>0n?balance:0n),0n);
  return { members, accounts, outstanding, prepaid };
}
