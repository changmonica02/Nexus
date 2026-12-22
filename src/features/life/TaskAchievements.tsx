import { useState } from 'react';
import ModalDialog from "../../components/ModalDialog";
import { localDateInput } from "../../lib/todoCalendar";
import { taskStatistics, statusLabels, type TaskSlot } from "./taskPlan";
import { control } from "./dashboard/styles";

export default function TaskAchievements({title,history,close}:{title:string;history:TaskSlot[];close:()=>void}) {
 const [range,setRange]=useState(30);
 const today=localDateInput(new Date());
 const rows=history.filter(row=>row.day<=today);
 const stats=taskStatistics(rows,today,"daily");
 const completed=rows.filter(row=>row.status==="complete").length;
 const totals=new Map<string,number>();
 for(const row of rows){
  const goal=row.record?.goal??row.settings.goal;
  if(goal.kind==="check"||row.status==="skipped")continue;
  const unit=goal.unit||"次";
  totals.set(unit,(totals.get(unit)??0)+row.amount);
 }
 const milestones=[{name:"連續完成",value:stats.longest,unit:"次",targets:[3,7,14,30,60,100,365]},
 {name:"累積完成",value:completed,unit:"次",targets:[10,30,50,100,200,365]},
 ...Array.from(totals,([unit,value])=>({name:"累積數量",value,unit,targets:[100,500,1000,5000,10000]}))];
 const byDay=new Map<string,TaskSlot[]>();
 for(const row of rows){const group=byDay.get(row.day)??[];group.push(row);byDay.set(row.day,group);}
 const end=new Date(today+"T00:00:00");
 const days=Array.from({length:364},(_,i)=>{const day=new Date(end);day.setDate(day.getDate()-363+i);return localDateInput(day);});
 return <ModalDialog dismissOnBackdrop aria-label="成就紀錄" onDismiss={close} className="m-auto max-h-[90dvh] w-[min(94vw,44rem)] space-y-4 overflow-auto rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-4 text-[var(--color-text)] backdrop:bg-black/40">
 <header className="flex items-center justify-between gap-2"><div><h2 className="text-lg font-semibold">成就紀錄</h2><p className="break-words">{title}</p></div><button className={control} onClick={close}>關閉</button></header>
 <div className="grid grid-cols-2 gap-3">
 {[[ "目前連續",stats.current+" 次"],["最長連續",stats.longest+" 次"],["累積完成",completed+" 次"],["完成率",stats.rate+"%"],...Array.from(totals,([unit,value])=>["累積數量",value.toLocaleString()+" "+unit])].map(([label,value],i)=><div key={i} className="rounded-lg border border-[var(--color-border)] p-3"><p className="text-sm opacity-70">{label}</p><p className="text-xl font-semibold">{value}</p></div>)}
 </div>
 <section><h3 className="font-semibold">過去 52 週</h3><div className="overflow-x-auto py-2"><div className="grid w-max grid-flow-col grid-rows-7 gap-1">{days.map(day=>{const entries=byDay.get(day)??[];const done=entries.filter(row=>row.status==="complete").length;const partial=entries.some(row=>row.amount>0);return <span key={day} title={day+" · "+done+"/"+entries.length+" 完成"} aria-label={day+" · "+done+"/"+entries.length+" 完成"} className="h-3 w-3 rounded-sm" style={{backgroundColor:done?"#38845d":partial?"#91bba2":"currentColor",opacity:done||partial?1:entries.length ? .22 : .08}}/>;})}</div></div><p className="text-xs opacity-70">深綠：完成；淺綠：有進度；灰色：未完成或未安排。</p></section>
 <section className="space-y-3"><div className="flex items-center justify-between"><h3 className="font-semibold">每日數量趨勢</h3><select className={control} value={range} onChange={e=>setRange(Number(e.target.value))}><option value={30}>近30天</option><option value={90}>近90天</option></select></div>
 {Array.from(totals.keys()).map(unit=>{const values=days.slice(-range).map(day=>(byDay.get(day)??[]).filter(row=>{const goal=row.record?.goal??row.settings.goal;return goal.kind!=="check"&&(goal.unit||"次")===unit&&row.status!=="skipped";}).reduce((sum,row)=>sum+row.amount,0));const max=Math.max(1,...values);return <div key={unit}><p className="text-sm">{unit} · 最高 {max}</p><div className="flex h-24 items-end gap-px border-b border-[var(--color-border)]">{values.map((amount,i)=><div key={i} className="flex-1 rounded-t bg-green-600/70" style={{height:amount/max*100+"%"}} title={days.slice(-range)[i]+" · "+amount+" "+unit}/>)}</div></div>;})}
 {!totals.size&&<p className="text-sm opacity-70">尚無數量型任務紀錄。</p>}</section>
 <section className="space-y-3"><h3 className="font-semibold">里程碑</h3>{milestones.map((item,i)=>{const next=item.targets.find(target=>target>item.value);return <div key={i} className="space-y-1"><p>{item.name} · {item.unit}</p><div className="flex flex-wrap gap-2">{item.targets.map(target=><span key={target} className={"rounded border border-[var(--color-border)] px-2 py-1 text-sm "+(item.value>=target?"font-semibold text-green-600":"opacity-50")}>{item.value>=target?"✓ ":""}{target}</span>)}</div>{next&&<><progress className="w-full" max={next} value={Math.min(item.value,next)}/><p className="text-xs opacity-70">距離下一個里程碑還有 {next-item.value} {item.unit}</p></>}</div>;})}</section>
 <section><h3 className="font-semibold">歷史紀錄</h3><ul className="max-h-48 overflow-auto text-sm">{rows.slice().reverse().map(row=><li key={row.key} className="border-b border-[var(--color-border)] py-2">{row.day} · {statusLabels[row.status]} · {row.amount}/{(row.record?.goal??row.settings.goal).target}</li>)}</ul></section>
 </ModalDialog>;
}
