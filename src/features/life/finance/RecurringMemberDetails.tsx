import { useState } from "react";
import { ChevronRight, UserRound } from "lucide-react";
import type { FinanceRecord } from "./model";
import { money } from "./money";
import { planPeople, memberSettlementSummary } from "./settlement";
import { moneyValue, expenseColor } from "./FinancePresentation";

export default function RecurringMemberDetails({ row, records, today, hide, onSettle }: {
  row: FinanceRecord<"subscription">; records: FinanceRecord[]; today: string; hide: boolean; onSettle:(person:string)=>void;
}) {
  const [expanded,setExpanded]=useState<string>();
  const display=(value:bigint)=>hide?"••••":money(value,row.payload.currency);
  const people=planPeople(row.payload).map(person=>({person,...memberSettlementSummary(row,records,today,person)}))
    .sort((a,b)=>a.outstanding===b.outstanding?0:a.outstanding>b.outstanding?-1:1);
  return <section aria-label="成員結算" className="space-y-2">
    <h4 className="font-semibold">成員</h4>
    <ul className="divide-y divide-[var(--color-border)]">{people.map(({person,due,outstanding,prepaid})=><li key={person} className="py-2">
      <button type="button" className="flex min-h-14 w-full items-center gap-3 text-left" onClick={()=>onSettle(person)}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-zinc-500/10"><UserRound size={18}/></span>
        <span className="min-w-0 flex-1"><strong className="block break-words">{person}</strong><span className={"block text-xs "+(outstanding>BigInt(0)?expenseColor:"opacity-70")}>{outstanding>BigInt(0)?due.length+" 期待結算":"無到期欠款"}{prepaid>BigInt(0)&&" · 已預繳 "+display(prepaid)}</span></span>
        <strong className={moneyValue+" text-lg"}>{display(outstanding)}</strong><ChevronRight size={16} className="shrink-0 opacity-50"/>
      </button>
      {!!due.length&&<><button type="button" className="ml-12 text-xs opacity-70" aria-expanded={expanded===person} onClick={()=>setExpanded(expanded===person?undefined:person)}>期別明細</button>
      {expanded===person&&<ul className="ml-12 space-y-1 py-2 text-xs">{due.map(period=><li key={period.date} className="flex justify-between gap-2"><span>{period.date}</span><span>{display(period.remaining)}</span></li>)}</ul>}</>}
    </li>)}</ul>
  </section>;
}
