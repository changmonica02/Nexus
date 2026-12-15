import {OutlinedField} from "../../../components/OutlinedField";
import {control} from "../dashboard/styles";
import {scheduledDates} from "./recurringWorkspace";
import type {FinancePayloads} from "./model";
type Cycle=FinancePayloads["subscription"]["cycle"];
export function PlanSelectors({shared,type,onPlan,onType,canSwitch=true}:{shared:boolean;type:string;onPlan:(value:string)=>void;onType:(value:string)=>void;canSwitch?:boolean}){
 return <div className="grid min-w-0 grid-cols-2 gap-3">
  <OutlinedField label="方案"><select aria-label="方案" className={control} value={shared?"shared":"fixed"} disabled={!canSwitch} onChange={e=>onPlan(e.target.value)}><option value="fixed">固定收支</option><option value="shared">共同分攤</option></select></OutlinedField>
  <OutlinedField label="類型"><select aria-label="類型" className={control} value={type} onChange={e=>onType(e.target.value)}>{shared?<><option value="self">本人代墊</option><option value="other">他人代墊</option></>:<><option value="expense">支出</option><option value="income">收入</option><option value="transfer">轉帳</option></>}</select></OutlinedField>
 </div>;
}
export function RecurringCycleFields({cycle,interval,mode,onCycle,onMode,modeEnabled=true}:{cycle:Cycle;interval:string;mode:string;onCycle:(cycle:Cycle,interval:string)=>void;onMode:(mode:string)=>void;modeEnabled?:boolean}){
 const legacy=cycle!=="custom"&&interval!=="1";
 const custom=cycle==="custom"||legacy;
 return <>
  <div className="grid min-w-0 grid-cols-2 gap-3">
   <OutlinedField label="週期"><select aria-label="週期" className={control} value={custom?"custom":cycle} onChange={e=>onCycle(e.target.value as Cycle,e.target.value==="custom"?interval||"1":"1")}><option value="week">每週</option><option value="month">每月</option><option value="quarter">每季</option><option value="year">每年</option><option value="custom">自訂</option></select></OutlinedField>
   <OutlinedField label="計費方式"><select aria-label="計費方式" className={control} value={modeEnabled?mode:"manual"} disabled={!modeEnabled} onChange={e=>onMode(e.target.value)}><option value="manual">手動</option><option value="automatic">自動</option></select></OutlinedField>
  </div>
  {custom&&<OutlinedField label={legacy?"間隔（既有週期）":"間隔天數"}><div className="flex min-w-0 items-center gap-2"><input aria-label={legacy?"間隔":"間隔天數"} className={control+" min-w-0 flex-1"} type="number" min="1" max="3650" step="1" required value={interval} onChange={e=>onCycle(cycle,e.target.value)}/><span className="shrink-0">{({custom:"天",week:"週",month:"個月",quarter:"季",year:"年"})[cycle]}</span>{legacy&&<button type="button" className={control} onClick={()=>onCycle("custom","1")}>改用天數</button>}</div></OutlinedField>}
 </>;
}
export function CustomDatePreview({cycle,interval,next,until,anchorDay}:{cycle:Cycle;interval:string;next:string;until?:string;anchorDay:number}){
 if(cycle!=="custom"&&interval==="1")return null;
 const dates=scheduledDates({cycle,interval:Number(interval),next,until,anchorDay},3);
 return dates.length?<p aria-live="polite" className="text-xs opacity-75">未來三期預定日期：{dates.join("、")}</p>:null;
}
