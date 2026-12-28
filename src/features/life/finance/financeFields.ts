import { sharedAmounts, type SplitMethod } from "./sharedAmounts";
import { localDateInput } from "../../../lib/todoCalendar";
import { accountKinds, financeRows, isTransfer, tradeAmount, transactionKinds, type FinanceKind, type FinanceRecord } from "./model";
import { currencies, currencyDigits, decimalText, decimalUnits, minorUnits, roundRatio } from "./money";

export type EditableKind = Exclude<FinanceKind, "preferences" | "shared_event">;
type Field = { key: string; label: string; type?: "date" | "month" | "check" | "money" | "quantity" | "number" | "textarea" | "url" | "color";
  options?: [string, string][]; required?: boolean; currency?: string; lock?: boolean };
export type Draft = Record<string, string>;
export function draftPeople(value: string): string[] {
  if (value.startsWith("[")) {
    try {
      const names: unknown = JSON.parse(value);
      if (Array.isArray(names) && names.every(name=>typeof name==="string")) return names;
    } catch { /* Accept drafts from earlier versions. */ }
  }
  return value.split(/[,，、]/).map(name=>name.trim()).filter(Boolean);
}
const people = (value:string) => draftPeople(value).map(name=>name.trim()).filter(Boolean);
const field = (key: string, label: string, type?: Field["type"], required = false): Field => ({ key, label, type, required });
const select = (key: string, label: string, options: [string, string][], required = false): Field => ({ key, label, options, required });
const currencyField = (lock = false): Field => ({ ...select("currency", "幣別", currencies.map(code => [code, code]), true), lock });
const moneyField = (key: string, label: string, currency: string, required = true): Field => ({ ...field(key, label, "money", required), currency });
const none: [string, string] = ["", "未指定"];
const named = <K extends FinanceKind,>(records: FinanceRecord[], kind: K) => financeRows(records, kind)
  .map(row => [row.id, "title" in row.payload ? row.payload.title : row.id] as [string, string]);

export const kindLabels: Record<EditableKind, string> = {
  account: "帳戶", transaction: "交易", estimate: "預估支出", budget: "預算", subscription: "週期交易", asset: "其他負債",
  goal: "財務目標", contribution: "資金異動", instrument: "投資商品", trade: "投資交易",
};

export function initialDraft(kind: EditableKind, base: string, anchor: Date): Draft {
  const date = localDateInput(anchor);
  return { title: "", notes: "", currency: base, date, month: date.slice(0, 7), mode: "repeat", folder: "", due: "", amount: "", color: "#668377",
    opening: "0", walletIcon: "", excludedFromNet: "", limit: "0", statementDay: "1", paymentDay: "1", archived: "",
    type: { account: "cash", transaction: "expense", subscription: "expense", asset: "liability", instrument: "stock", trade: "buy" }[kind as "account"] ?? "",
    account: "", target: "", targetAmount: "", interest: "0", category: "", attachment: "", source: "",
    billingMode: "manual", cycle: "month", interval: "1", anchorDay: date.slice(8, 10), next: date, state: "active", trial: "", url: "", until: "",
    participants: "", allocation: "", originalExpense: "", series: "", progress: "manual", opened: date, priceDate: date, goal: "", instrument: "", quantity: "", price: "", fee: "0",
  };
}

export function fieldsFor(kind: EditableKind, draft: Draft, records: FinanceRecord[], categories: string[], existing = false): Field[] {
  const accounts = financeRows(records, "account");
  const account = accounts.find(row => row.id === draft.account)?.payload;
  const target = accounts.find(row => row.id === draft.target)?.payload;
  const unit = draft.currency;
  const accountOptions: [string, string][] = [none, ...accounts.filter(row => !row.payload.archived || row.id === draft.account || row.id === draft.target)
    .map(row => [row.id, row.payload.title + " (" + row.payload.currency + ")"] as [string, string])];
  const classification = select("category", "分類", [none, ...categories.map(item => [item, item] as [string, string])]);
  const title = field("title", "名稱", undefined, true);
  switch (kind) {
    case "account":
      return [title, moneyField("opening", "期初餘額（負債請填負數）", unit), field("color", "顏色", "color"),
        field("walletIcon", "圖示"), currencyField(existing), field("excludedFromNet", "排除", "check"),
        select("type", "帳戶類型", Object.entries(accountKinds)), field("opened","期初日期","date",true),
        ...(draft.type === "card" ? [moneyField("limit", "信用額度", unit), field("statementDay", "結帳日", "number", true), field("paymentDay", "繳款日", "number", true)]
          : draft.type === "loan" ? [field("due", "貸款到期日", "date")] : []), field("archived", "封存帳戶", "check")];
    case "transaction": {
      const transfer = isTransfer(draft.type as Parameters<typeof isTransfer>[0]);
      return [title, select("type", "交易類型", Object.entries(transactionKinds), true), field("date", "交易日期", "date", true),
        select("account", transfer ? "轉出帳戶" : "帳戶", accountOptions, true), moneyField("amount", draft.type === "repayment" ? "本金" : "金額", account?.currency ?? unit),
        ...(transfer ? [select("target", "轉入帳戶", accountOptions, true), ...(account?.currency === target?.currency ? [] : [moneyField("targetAmount", "轉入金額", target?.currency ?? unit)])] : [classification]),
        ...(draft.type === "repayment" ? [moneyField("interest", "利息", account?.currency ?? unit), classification] : [])];
    }
    case "estimate": return [title,field("date","預估日期","date",true),currencyField(),moneyField("amount","預估金額",unit),classification];
    case "budget": return [title, select("category","預算範圍",[["","整體支出"],...categories.map(item=>[item,item] as [string,string])]), currencyField(), moneyField("amount", "預算金額", unit), select("mode","預算週期",[["repeat","重複"],["once","僅本月"],["off","關閉"]],true)];
    case "subscription": return [title, select("type", "交易類型", Object.entries(transactionKinds).filter(([key]) => ["expense", "income", "transfer"].includes(key)), true),
      currencyField(), ...(draft.allocation && draft.participants.trim() && draft.type !== "transfer" ? [] : [moneyField("amount", "每期金額", unit)]),
      ...(draft.type !== "transfer" ? [field("participants", "成員"),
        ...(draft.scenario === "shared" ? [
          moneyField("selfShare","本人負擔",unit),
          ...(draft.type === "expense" ? [select("payer","付款方式",[["","本人代墊"],...people(draft.participants).map((name):[string,string] => [name,"他人代墊："+name])])] : []),
          ...[...new Set(people(draft.participants))].map(name=>moneyField("member:"+name,name+" 每期金額",unit)),
        ] : [
          ...(draft.participants.trim() ? [select("allocation","分攤方式",[["","各人相同金額"],["individual","各人獨立金額"],["equal","共同款項・平均"],["ratio","共同款項・比例"],["fixed","共同款項・固定金額"],["custom","共同款項・自訂金額"]])] : []),
          ...(draft.participants.trim() && draft.allocation && draft.allocation !== "individual" ? [moneyField("sharedTotal","每期方案總額",unit),
            ...(draft.type === "expense" ? [select("payer","代墊成員",[["","請選擇"],...people(draft.participants).map((name):[string,string] => [name,name])],true)] : []),
            ...(draft.allocation === "equal" ? [] : [draft.allocation === "ratio" ? field("selfShare","本人比例",undefined,true) : moneyField("selfShare","本人負擔",unit)])] : []),
          ...(draft.allocation && draft.allocation !== "equal" ? [...new Set(people(draft.participants))]
            .map(name => draft.allocation === "ratio" ? field("member:" + name,name + " 比例",undefined,true) : moneyField("member:" + name,name + " 每期金額",unit)) : []),
        ])] : []), select("account", "入帳帳戶", accountOptions.filter(([id])=>!id || accounts.some(row=>row.id===id && row.payload.currency===unit)), draft.type === "transfer"),
      ...(draft.type === "transfer" ? [select("target", "轉入帳戶", accountOptions, true),
        ...(unit === target?.currency ? [] : [moneyField("targetAmount", "轉入金額", target?.currency ?? unit)])] : []),
      ...(draft.participants.trim() && draft.type !== "transfer" ? [select("originalExpense", "關聯原始支出（選填）", [none,
        ...financeRows(records, "transaction").filter(row => row.payload.type === "expense" && !row.payload.settlement &&
          accounts.some(account => account.id === row.payload.account && account.payload.currency === unit))
          .map((row): [string, string] => [row.id, row.payload.date + " · " + row.payload.title])])] : []),
      classification, ...(!draft.participants.trim()&&draft.type==="expense"?[select("billingMode","計費方式",[["manual","手動計費"],["automatic","自動續費"]],true)]:[]), select("cycle", "費用發生週期", [["week","每週"],["month","每月"],["quarter","每季"],["year","每年"],["custom","自訂天數"]], true),
      field("interval", "週期間隔", "number", true), field("next", "下次預定日期", "date", true), field("until", "結束日期", "date"),
      ...(draft.type === "expense" ? [field("trial", "試用截止", "date"), field("url", "取消訂閱連結", "url")] : []),
      select("state", "狀態", [["active","使用中"],["paused","暫停"],["cancelled","已取消"]], true)];
    case "asset": return [title, currencyField(), moneyField("amount", "估值", unit),
      field("date", "估值日期", "date", true), field("due", "到期日", "date")];
    case "goal": return [title, currencyField(existing), moneyField("amount", "目標金額", unit), field("due", "目標日期", "date"), field("color", "顏色", "color"),
      select("account", "關聯帳戶（選填）", accountOptions, draft.progress === "balance"),
      select("progress", "進度來源", [["manual","資金異動紀錄"],["balance","關聯帳戶餘額"]]),
      select("state", "目標狀態", [["active","進行中"],["paused","暫停"],["completed","已完成"],["archived","封存"]])];
    case "contribution": {
      const goal = financeRows(records, "goal").find(item => item.id === draft.goal);
      return [title, select("goal", "財務目標", [none, ...named(records, "goal")], true),
        moneyField("amount", "增加或減少金額", goal?.payload.currency ?? unit), field("date", "日期", "date", true)];
    }
    case "instrument": return [title, select("type", "類型", [["stock","股票"],["etf","ETF"],["fund","基金"],["other","其他"]], true),
      currencyField(existing), moneyField("price", "目前單價（手動估值）", unit, false), field("priceDate","估值日期","date",true)];
    case "trade": {
      const instrument = financeRows(records, "instrument").find(item => item.id === draft.instrument);
      const currency = instrument?.payload.currency ?? unit;
      return [title, select("instrument", "投資商品", [none, ...named(records, "instrument")], true),
        select("type", "交易類型", [["buy","買入"],["sell","賣出"],["dividend","股息或其他收益"]], true),
        field("date", "交易日期", "date", true),
        ...(draft.type === "dividend" ? [] : [field("quantity", "交易數量", "quantity", true)]),
        ...(draft.type==="dividend"?[]:[moneyField("price","成交單價",currency,false),moneyField("fee","手續費及其他費用",currency,false)]),
        ...(!draft.price||draft.type==="dividend"?[moneyField("amount", "實際交割金額（含費用）", currency)]:[]), select("account","交割帳戶（選填）",accountOptions),field("notes","備註","textarea")];
    }
  }
}

export function populateDraft(row: FinanceRecord, base: string, anchor: Date, records: FinanceRecord[], categories: string[]) {
  if (row.kind === "preferences" || row.kind === "shared_event") throw Error("請由財務設定編輯偏好");
  const draft = initialDraft(row.kind, base, anchor);
  for (const [key, value] of Object.entries(row.payload)) draft[key] = typeof value === "boolean" ? value ? "1" : "" : String(value);
  if (row.kind === "subscription") {
    draft.participants = row.payload.participants ? JSON.stringify(row.payload.participants) : "";
    draft.scenario = row.payload.scenario ?? (row.payload.participants?.length ? "shared" : row.payload.trial || row.payload.url ? "subscription" : row.payload.type ?? "expense");
    draft.participantIds = JSON.stringify(Object.fromEntries((row.payload.participants??[]).map(name=>[name,row.payload.participantIds?.[name]??crypto.randomUUID()])));
  }
  if (row.kind === "subscription" && row.payload.memberAmounts) {
    const split = row.payload.split;
    const shared=row.payload.scenario==="shared" || !!row.payload.participants?.length;
    const amounts=split ? sharedAmounts(BigInt(split.total),split.method,split.inputs.map(BigInt)) : undefined;
    draft.allocation = shared ? "fixed" : split?.method ?? "individual";
    if (split) {draft.sharedTotal = split.total; draft.payer = split.payer ?? ""; draft.selfShare = (amounts?.[0]??BigInt(split.inputs[0])).toString();}
    row.payload.participants?.forEach((name,index) => {
      draft["member:"+name] = (amounts?.[index+1]??BigInt(row.payload.memberAmounts![name])).toString();
    });
  }
  if (row.kind === "trade") draft.amount = tradeAmount(row.payload).toString();
  if (row.kind==="instrument"&&row.payload.prices) draft.priceDate=Object.keys(row.payload.prices).sort().at(-1)??draft.priceDate;
  for (const item of fieldsFor(row.kind, draft, records, categories, true)) {
    if (item.type === "money" && draft[item.key]) draft[item.key] = decimalText(BigInt(draft[item.key]), currencyDigits(item.currency ?? base));
    if (item.type === "quantity" && draft[item.key]) draft[item.key] = decimalText(BigInt(draft[item.key]), 6).replace(/\.?0+$/, "");
  }
  return draft;
}

export function encodeDraft(kind: EditableKind, draft: Draft, fields: Field[], offsets: { previousNext?: string } = {}) {
  const out: Record<string, string | number | boolean> = { notes: draft.notes ?? "" };
  for (const field of fields) {
    const value = draft[field.key] ?? "";
    out[field.key] = field.type === "money" ? value || field.required ? minorUnits(value, field.currency!).toString() : ""
      : field.type === "quantity" ? decimalUnits(value, 6).toString()
      : field.type === "number" ? Number(value)
      : field.type === "check" ? !!value : value.trim();
  }
  if (kind === "account") {
    Object.assign(out, { limit: out.limit ?? "0", statementDay: out.statementDay ?? 1, paymentDay: out.paymentDay ?? 1, due: out.due ?? "" });
    if (!out.walletIcon) delete out.walletIcon;
    if (!out.excludedFromNet) delete out.excludedFromNet;
  }
  if (kind === "transaction") Object.assign(out, {
    target: out.target ?? "", targetAmount: out.target ? out.targetAmount ?? out.amount : "0",
    category: out.category ?? "", attachment: draft.attachment, source: draft.source,
  });
  if (kind === "subscription") Object.assign(out, {
    interval: draft.cycle==="custom"?Number(draft.interval):1,
    anchorDay: offsets.previousNext === draft.next ? Number(draft.anchorDay) : Number(draft.next.slice(8, 10)),
    targetAmount: out.targetAmount ?? out.amount, trial: out.trial ?? "", url: out.url ?? "",
  });
  if (kind === "subscription") {
    delete out.participants;
    const participants = people(draft.type === "transfer" ? "" : draft.participants);
    delete out.allocation;
    if (draft.scenario) out.scenario=draft.scenario;
    if (draft.scenario && !participants.length && BigInt(out.amount)<=BigInt(0)) throw Error("金額須大於零");
    if (draft.scenario === "shared") {
      draft.allocation = "fixed";
      const amounts=[String(out.selfShare ?? "0"),...participants.map(name=>String(out["member:"+name] ?? "0"))];
      if (!amounts.every(value=>/^\d{1,24}$/.test(value))) throw Error("請確認每位成員的金額");
      out.sharedTotal=amounts.reduce((sum,value)=>sum+BigInt(value),BigInt(0)).toString();
    }
    if (draft.scenario==="shared" && (!participants.length || draftPeople(draft.participants).some(name=>!name.trim()))) throw Error("請填寫每位成員的名稱");
    if (draft.scenario==="shared" && !draft.account) throw Error("請在其他設定選擇入帳帳戶");
    if (new Set(participants).size!==participants.length) throw Error("成員名稱不可重複");
    if (draft.until && draft.until<draft.next && offsets.previousNext!==draft.next) throw Error("結束日期須在預定日期當日或之後");
    if (participants.length && draft.allocation) {
      let shares = participants.map(name => String(out["member:" + name]));
      if (draft.allocation !== "individual") {
        const method = draft.allocation as SplitMethod;
        const inputs = method === "equal" ? participants.map(() => "1").concat("1") : [String(out.selfShare), ...shares];
        if (!inputs.every(value => /^[0-9]{1,24}$/.test(value))) throw Error("請確認整數比例及金額");
        const total = String(out.sharedTotal);
        const amounts = sharedAmounts(BigInt(total),method,inputs.map(BigInt));
        const payer = draft.type === "expense" ? draft.payer : "";
        if (draft.type === "expense" && payer && !participants.includes(payer)) throw Error("付款成員不存在");
        shares = draft.scenario === "shared"
          ? participants.map((name,index)=>String(amounts[index+1]))
          : participants.map((name,index) => String(payer ? (payer === name ? amounts[0] : BigInt(0)) : amounts[index+1]));
        Object.assign(out,{split:{method,total,inputs,...(payer ? {payer} : {})}});

      }
      Object.assign(out,{memberAmounts:Object.fromEntries(participants.map((name,i) => [name,shares[i]])),amount:"0"});
      if (draft.scenario === "shared") {
        let ids:Record<string,string>={};
        try { ids=JSON.parse(draft.participantIds||"{}") as Record<string,string>; } catch {}
        Object.assign(out,{participantIds:Object.fromEntries(participants.map(name=>[name,ids[name]??crypto.randomUUID()]))});
      }
      for (const name of participants) delete out["member:" + name];
    }
    delete out.payer;
    delete out.selfShare;
    delete out.sharedTotal;
    if (participants.length) Object.assign(out, { participants, ...(out.state !== "active" ? { accrualPausedAt: localDateInput(new Date()) } : {}) });
  }
  if (kind === "budget") Object.assign(out,{month:draft.month,folder:draft.folder??""});
  if (kind === "asset") Object.assign(out, { type: "liability", series: draft.series });
  if (kind === "trade") {
    out.quantity = out.quantity ?? "0";
    if(draft.type!=="dividend" && out.price) {
      const price=BigInt(out.price), fee=BigInt(out.fee||"0"), quantity=BigInt(out.quantity);
      if(price<=BigInt(0)||quantity<=BigInt(0)||fee<BigInt(0)) throw Error("請確認成交單價、數量及費用");
      const gross=roundRatio(price*quantity,BigInt(1000000));
      const net=draft.type==="buy"?gross+fee:gross-fee;
      if(net<=BigInt(0)) throw Error("實際交割金額須大於零");
      out.amount=net.toString(); out.fee=fee.toString();
    } else {delete out.price;delete out.fee;}
  }
  return out;
}
