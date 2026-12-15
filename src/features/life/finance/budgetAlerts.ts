import { convertFinance, financeTotals } from "./ledger";
import { budgetAt, budgetSpent, financeRows, type FinanceRecord } from "./model";

import { financeCategories } from "./categories";

export function budgetAlerts(records:FinanceRecord[],day:string) {
  const month=day.slice(0,7);
  const budgets=financeRows(records,"budget").flatMap(row=>{const terms=budgetAt(row.payload,month);return terms?[{...row,payload:{...row.payload,...terms}}]:[];});
  if(!budgets.length||financeRows(records,"preferences")[0]?.payload.hiddenSections?.includes("budget"))return [];
  const totals=financeTotals(records,month+"-01",day);
  return budgets.flatMap(row=>{
    const limit=convertFinance(BigInt(row.payload.amount),row.payload.currency,totals.prefs,day);
    const spent=budgetSpent(row.payload,totals,financeCategories(totals.prefs,records),totals.prefs.categoryFolders??[]);
    if(limit===null||limit<=BigInt(0)||totals.missing.length)return [];
    const percent=spent*BigInt(100)/limit;
    return [{id:row.id,title:row.payload.title,percent:Number(percent>BigInt(100000)?BigInt(100000):percent)}];
  });
}
