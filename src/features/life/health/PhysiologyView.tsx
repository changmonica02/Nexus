import { OutlinedField } from "../../../components/OutlinedField";
import { useState } from "react";
import { civilAdvance } from "../civilPeriods";
import { control, surface } from "../dashboard/styles";
import { catalog, physiologyEnd, physiologyId, physiologyPresets } from "./catalog";
import { str, type Fields, type HealthRecord } from "./model";
import { cycleSummary, dayDistance } from "./sensitive";
import { value } from "./summary";

export default function PhysiologyView({rows,settings,day,today,open,finish,manage,busy}:{rows:HealthRecord[];settings:Fields;day:string;today:string;open:(row:HealthRecord)=>void;finish:(row:HealthRecord)=>void;manage:()=>void;busy:boolean}){
 const [month,setMonth]=useState(day.slice(0,7)+"-01");
 const [selected,select]=useState(day);
 const [filter,setFilter]=useState("");
 const [limit,setLimit]=useState(30);
 const records=rows.filter(row=>row.kind==="cycle").sort((a,b)=>str(b,"date").localeCompare(str(a,"date"))||b.created_at-a.created_at);
 const options=[...catalog(settings,"physiology")];
 if(records.some(row=>physiologyId(row)==="period")&&!options.some(item=>item.id==="period"))options.push(physiologyPresets[0]);
 const category=(row:HealthRecord)=>options.find(item=>item.id===physiologyId(row));
 const name=(row:HealthRecord)=>category(row)?.name||str(row,"categoryName")||"生理紀錄";
 const matching=records.filter(row=>!filter||physiologyId(row)===filter);
 const selectedRows=matching.filter(row=>str(row,"date")<=selected&&selected<=physiologyEnd(row,today));
 const ongoing=records.filter(row=>row.data.recordMode==="ongoing");
 const cycle=cycleSummary(records);
 const days=dayDistance(month,civilAdvance(month,"month",1));
 const offset=new Date(month+"T00:00:00Z").getUTCDay();
 const render=(row:HealthRecord)=><button type="button" className={control+" text-left"} onClick={()=>open(row)}>
  <span style={{color:category(row)?.color}} aria-hidden>●</span> {name(row)} · {str(row,"date")}
  {row.data.until?" 至 "+str(row,"until"):row.data.recordMode==="ongoing"?" 起，持續中":""}
 </button>;
 const completed=matching.filter(row=>row.data.recordMode==="single"||row.data.until);
 return <div className="space-y-3">
  <section className={surface+" space-y-2"}><div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="font-semibold">目前持續中的紀錄</h3><button type="button" className={control} onClick={manage}>管理分類</button>
  </div>
   {!ongoing.length&&<p>目前無持續中的紀錄。</p>}
   {ongoing.map(row=><div key={row.id} className="flex flex-wrap items-center gap-2">{render(row)}
    <span>{Math.max(0,dayDistance(str(row,"date"),today)+1)} 天</span>
    <button className={control} disabled={busy} type="button" onClick={()=>finish(row)}>結束紀錄</button></div>)}
  </section>
  <section className={surface+" space-y-2"}>
   <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">生理月曆</h3>
    <button type="button" aria-label="上個月" className={control} onClick={()=>setMonth(civilAdvance(month,"month",-1))}>‹</button>
    <span>{month.slice(0,7)}</span><button type="button" aria-label="下個月" className={control} onClick={()=>setMonth(civilAdvance(month,"month",1))}>›</button>
    <OutlinedField label="篩選生理分類"><select aria-label="篩選生理分類" className={control} value={filter} onChange={event=>{setFilter(event.target.value);setLimit(30);}}>
     <option value="">全部分類</option>{options.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></OutlinedField>
   </div>
   <div className="grid grid-cols-7 gap-1">{[..."日一二三四五六"].map(label=><span key={label} className="text-center text-sm">{label}</span>)}
    {Array.from({length:offset},(_,i)=><span key={"blank"+i}/>)}
    {Array.from({length:days},(_,i)=>{
     const date=civilAdvance(month,"day",i);
     const found=matching.filter(row=>str(row,"date")<=date&&date<=physiologyEnd(row,today));
     const distinct=[...new Map(found.map(row=>[physiologyId(row),row])).values()];
     const estimate=(!filter||filter==="period")&&date===cycle.next;
     return <button key={date} type="button" aria-pressed={date===selected} aria-label={[date,...distinct.map(name),...(estimate?["經期估算"]:[])].join(" ")}
      className="min-h-11 min-w-0 rounded border border-[var(--color-border)] px-0.5 text-start text-xs aria-pressed:ring-2" onClick={()=>select(date)}>
      {i+1}{distinct.map(row=><span key={physiologyId(row)} style={{borderColor:category(row)?.color}} className="block truncate border-l-4 pl-0.5">{name(row)}</span>)}
      {estimate&&<span className="block">估算</span>}
     </button>;
    })}
   </div>
   <h4>{selected}</h4><div className="flex flex-wrap gap-1">{selectedRows.length?selectedRows.map(row=><div key={row.id}>{render(row)}</div>):"當日無紀錄"}</div>
  </section>
  <section className={surface+" space-y-2"}><h3 className="font-semibold">歷史紀錄</h3>
   <p>{matching.length} 次 · 平均持續 {value(completed.length?completed.reduce((sum,row)=>sum+dayDistance(str(row,"date"),physiologyEnd(row,today))+1,0)/completed.length:null,"天")}</p>
   {cycle.records.length>0&&<p>經期平均週期 {value(cycle.cycle,"天")} · 下次經期估算 {cycle.next??"至少需要三次不同的開始日期"}。估算僅供個人紀錄參考。</p>}
   <ul className="space-y-1">{matching.slice(0,limit).map(row=><li key={row.id}>{render(row)}{row.data.notes&&<p className="text-sm">{str(row,"notes")}</p>}</li>)}</ul>
   {matching.length>limit&&<button type="button" className={control} onClick={()=>setLimit(limit+30)}>顯示更多</button>}
  </section>
 </div>;
}
