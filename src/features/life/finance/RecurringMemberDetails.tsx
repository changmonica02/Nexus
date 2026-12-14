import { useState } from "react";
import { UserRound } from "lucide-react";
import type { FinanceRecord } from "./model";
import { money } from "./money";
import { planPeople, memberSettlementSummary } from "./settlement";
import { moneyValue, expenseColor } from "./FinancePresentation";

import { control } from "../dashboard/styles";

export default function RecurringMemberDetails({ row, records, today, hide, onSettle }: {
  row: FinanceRecord<"subscription">; records: FinanceRecord[]; today: string; hide: boolean; onSettle:(person:string)=>void;
}) {
  const [expanded,setExpanded]=useState<string>();
  const display=(value:bigint)=>hide?"••••":money(value,row.payload.currency);
  const action=row.payload.type==="income"?"收款":"付款";
  const people=planPeople(row.payload).map(person=>({person,...memberSettlementSummary(row,records,today,person)}))
    .sort((a,b)=>a.outstanding===b.outstanding?0:a.outstanding>b.outstanding?-1:1);
  return <section aria-label="成員收付款" className="space-y-2">
    <h4 className="font-semibold">成員</h4>
    <ul className="divide-y divide-[var(--color-border)]">{people.map(({person,due,outstanding,prepaid})=><li key={person} className="py-2">
      <div className="flex min-h-11 items-center gap-2">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-expanded={expanded===person} onClick={()=>setExpanded(expanded===person?undefined:person)}>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-500/10"><UserRound size={16}/></span>
          <span className="min-w-0 flex-1"><strong className="block break-words">{person}</strong>{prepaid>BigInt(0)&&<span className="block text-xs opacity-70">已預繳 {display(prepaid)}</span>}</span>
          <strong className={moneyValue+" "+(outstanding>BigInt(0)?expenseColor:"opacity-70")}>{display(outstanding)}</strong>
        </button>
        <button type="button" className={control} onClick={()=>onSettle(person)}>{action}</button>
      </div>
      {!!due.length&&<>
      {expanded===person&&<ul className="ml-12 space-y-1 py-2 text-xs">{due.map(period=><li key={period.date} className="flex justify-between gap-2"><span>{period.date}</span><span>{display(period.remaining)}</span></li>)}</ul>}</>}
    </li>)}</ul>
  </section>;
}
