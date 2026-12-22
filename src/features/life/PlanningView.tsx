import { CalendarHeart, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { PlanningDragHandle } from './PlanningDrag';
import { useState, useRef, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import type { Page } from '../../lib/types';
import { addDays, localDateKey, localDateInput } from '../../lib/todoCalendar';
import { calendarEventKey, sortCalendarEvents, type LifeCalendarEvent } from './calendarSources';
import { planningParent, planningTree, movablePlanningTask as findMovablePlanningTask, type PlanningParent } from './planningRelations';
import { PlanningItem } from './PlanningItem';
import AddMenu from './AddMenu';
import { civilDay, milestoneTarget } from './milestoneDates';
import type { ScheduleEvent } from './syncRecords';

type Props={
 compact?:boolean;milestones?:ScheduleEvent[];
 todos:Page[];dates:Map<string,LifeCalendarEvent[]>;gridDays:Date[];selected:Date;today:Date;language:string;
 tasksHidden:boolean;scheduleHidden:boolean;milestonesHidden:boolean;hasRepository:boolean;
 planningBusy:boolean;setPlanningBusy:Dispatch<SetStateAction<boolean>>;planningDrag?:string;setPlanningDrag:Dispatch<SetStateAction<string|undefined>>;
 setDate:(day:Date)=>void;createTask:(day:Date)=>void;createSchedule:(day:Date)=>void;createMilestone:(day:Date)=>void;
 openEvent:(item:LifeCalendarEvent)=>void;completeCalendarItem:(item:LifeCalendarEvent)=>void;adjustAmount:(item:LifeCalendarEvent,delta:number)=>void;achievementButton:(id:string)=>ReactNode;renderHabit:(id:string,day:Date)=>ReactNode;
 onCreate:(title:string,due:number)=>unknown;onUpdate:(id:string,patch:Partial<Page>)=>unknown;openTaskEditor:(id:string)=>void;setEventError:(error:string)=>void;
 changePlanningParent:(id:string,parent:PlanningParent|undefined,day:Date)=>unknown;movePlanningTask:(id:string,day:Date,target?:string)=>unknown;
};
export default function PlanningView({compact=false,milestones=[],todos,dates,gridDays,selected,today,language,tasksHidden,scheduleHidden,milestonesHidden,hasRepository,planningBusy,setPlanningBusy,planningDrag,setPlanningDrag,setDate,createTask,createSchedule,createMilestone,openEvent,completeCalendarItem,adjustAmount,achievementButton,renderHabit,onCreate,onUpdate,openTaskEditor,setEventError,changePlanningParent,movePlanningTask}:Props){
 const [planningCollapsed,setPlanningCollapsed]=useState<Record<string,boolean>>({});
 const [planningDraft,setPlanningDraft]=useState<Record<string,string>>({});
 const movablePlanningTask=(id:string)=>findMovablePlanningTask(todos,id);
 const button='min-h-11 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm hover:bg-zinc-500/10';
 const weekTouch=useRef<number|null>(null);
 const daily=dates.get(localDateKey(today))??[];
 const tasks=daily.filter(item=>item.source==="tasks");
 const completed=tasks.filter(item=>item.completed).length;
 const next=milestones.map(event=>({event,days:(milestoneTarget({...event,milestone:{...event.milestone!,mode:"remaining"}},today)-civilDay(today))/86400000})).filter(row=>row.days>=0).sort((a,b)=>a.days-b.days)[0];
 return <section aria-label={compact?"今日規劃":"規劃"} className={compact?"space-y-2":"space-y-4"}>
 {compact&&<div className="space-y-4 pb-3">
 <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-semibold">{selected.toLocaleDateString(language,{year:"numeric",month:"long"})}</h2><div className="flex items-center gap-1"><button aria-label="上一週" className="p-2" onClick={()=>setDate(addDays(selected,-7))}><ChevronLeft size={19}/></button><button aria-label="回到今天" className="p-2" onClick={()=>setDate(today)}><CalendarDays size={19}/></button><button aria-label="下一週" className="p-2" onClick={()=>setDate(addDays(selected,7))}><ChevronRight size={19}/></button></div></div>
 <div className="grid grid-cols-7 gap-1" onTouchStart={event=>{weekTouch.current=event.touches[0].clientX;}} onTouchEnd={event=>{if(weekTouch.current===null)return;const dx=event.changedTouches[0].clientX-weekTouch.current;weekTouch.current=null;if(Math.abs(dx)>65)setDate(addDays(selected,dx<0?7:-7));}}>
 {Array.from({length:7},(_,i)=>addDays(selected,i-(selected.getDay()+6)%7)).map(day=>{const active=localDateKey(day)===localDateKey(selected);return <button key={localDateKey(day)} aria-pressed={active} className={'flex min-w-0 flex-col items-center gap-2 rounded-xl py-3 '+(active?'bg-[#285de0] text-white':'hover:bg-zinc-500/10')} onClick={()=>setDate(day)}><span className="text-xs opacity-75">{day.toLocaleDateString(language,{weekday:"short"})}</span><span className="text-lg font-semibold">{day.getDate()}</span><span className={'size-1 rounded-full '+((dates.get(localDateKey(day))??[]).length?(active?'bg-white':'bg-[#9baec9]'):'bg-transparent')}/></button>})}
 </div>
 <div className="grid grid-cols-2 gap-3">
 <div className="min-w-0 rounded-2xl bg-[#edf2fa] p-3 text-[#324d75] sm:p-4"><p className="text-sm text-[#59708f]">今日進度</p><div className="mt-2 flex items-center justify-between gap-1"><div className="min-w-0"><p className="text-2xl font-semibold tabular-nums">{completed}/{tasks.length}</p><p className="text-xs text-[#59708f]">已完成任務</p></div><svg className="size-12 shrink-0 sm:size-16" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="31" fill="none" stroke="#d6e0ef" strokeWidth="7"/><circle cx="40" cy="40" r="31" fill="none" stroke="#7292c4" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${tasks.length?completed/tasks.length*194.78:0} 194.78`} transform="rotate(-90 40 40)"/></svg></div></div>
 <button type="button" disabled={!next} className="min-w-0 rounded-2xl bg-[#f4efe7] p-3 text-left text-[#69543b] sm:p-4" onClick={()=>{if(next)openEvent({source:"milestones",sourceId:next.event.id,date:today.getTime(),title:next.event.title,completed:false,allDay:true});}}><div className="flex items-center justify-between gap-1 text-sm text-[#8c7962]">重要日期<CalendarHeart size={17}/></div><p className="mt-2 text-2xl font-semibold tabular-nums">{next?next.days:"—"} <span className="text-xs font-normal">天</span></p><p className="break-words text-sm">{next?next.event.title:"尚無重要日期"}</p></button>
 </div></div>}
      <div className="flex flex-wrap items-center gap-2">
       <h2 className="mr-auto text-base font-semibold">{compact?(localDateKey(selected)===localDateKey(today)?"今日規劃":selected.toLocaleDateString(language,{month:"long",day:"numeric"})+"規劃"):"規劃"}</h2>
       {!compact&&<><button className={button} onClick={()=>setPlanningCollapsed({})}>全部展開</button>
       <button className={button} onClick={()=>setPlanningCollapsed(Object.fromEntries([...todos.map(task=>task.id),...Array.from(dates.values()).flat().map(item=>item.sourceId)].map(id=>[id,true])))}>全部收合</button>
       <button className={button} onClick={()=>setDate(today)}>今天</button>
       <button className={button} aria-label="上一期間" onClick={()=>setDate(addDays(selected,-31))}>←</button>
       <input type="date" aria-label="規劃起始日期" className={button} value={localDateInput(selected)} onChange={event=>{if(event.target.value)setDate(new Date(event.target.value+'T00:00:00'));}}/>
       <button className={button} aria-label="下一期間" onClick={()=>setDate(addDays(selected,31))}>→</button></>}
      </div>
      {(compact?[selected]:gridDays).map(day=>{
       const dayEvents=sortCalendarEvents(dates.get(localDateKey(day))??[]);
       const labels=dayEvents.filter(item=>item.source==='milestones');
       const items=dayEvents.filter(item=>item.source!=='milestones');
       const movable=items.filter(item=>item.source==='tasks'&&movablePlanningTask(item.sourceId)).sort((a,b)=>(movablePlanningTask(a.sourceId)?.sort_order??0)-(movablePlanningTask(b.sourceId)?.sort_order??0));
       let cursor=0;
       const ordered=items.map(item=>item.source==='tasks'&&movablePlanningTask(item.sourceId)?movable[cursor++]:item);
       const {roots,childrenOf}=planningTree(ordered,todos);
       const renderItem=(item:LifeCalendarEvent,depth=0):import('react').ReactNode=>{
         const isTask=item.source==='tasks'||item.source==='taskStart';
         const task=isTask?todos.find(row=>row.id===item.sourceId):undefined;
         const habit=item.source==='habits';
         const steps=task?.task_steps??[];
         const children=depth<2?childrenOf(item):[];
         const canMove=item.source==='tasks'&&!!movablePlanningTask(item.sourceId);
         const timeBlock=item.source==='schedule'&&item.startsAt!=null&&item.endsAt!=null&&item.endsAt>item.startsAt;
         const hasChildren=steps.length+children.length>0;
         return <PlanningItem key={calendarEventKey(item)} item={item} depth={depth} dragged={planningDrag} tasks={todos} events={ordered} canMove={canMove} onDrop={(id,parent)=>void changePlanningParent(id,parent,day)} onReorder={(id,target)=>void movePlanningTask(id,day,target)}>
          <div className="flex min-h-11 items-center gap-2">
          {canMove&&<PlanningDragHandle id={item.sourceId} disabled={planningBusy} onStart={setPlanningDrag} onEnd={()=>setPlanningDrag(undefined)} onPlace={(id,drop)=>{const date=new Date(drop.day+'T00:00:00');if(drop.parent)void changePlanningParent(id,drop.parent as PlanningParent,date);else void movePlanningTask(id,date,drop.target);}}/>}
          {hasChildren&&<button type="button" aria-expanded={!planningCollapsed[item.sourceId]} onClick={()=>setPlanningCollapsed(old=>({...old,[item.sourceId]:!old[item.sourceId]}))}>{planningCollapsed[item.sourceId]?'▸':'▾'}</button>}
          {isTask?<input type="checkbox" aria-label={'完成 '+item.title} checked={item.completed} onChange={()=>completeCalendarItem(item)}/>:<span aria-hidden="true">{habit?'↻':'◷'}</span>}
          {item.startsAt!=null&&<time className="text-sm opacity-65">{new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(item.startsAt)}{timeBlock&&item.endsAt!=null?' – '+new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(item.endsAt):''}</time>}
          <button type="button" className={"min-w-0 flex-1 break-words text-left "+(compact&&item.completed?"line-through opacity-60":"")} onClick={()=>openEvent(item)}>{item.title}</button>
          {isTask&&achievementButton(item.sourceId)}
          {item.recurring&&<span aria-label="重複" className="opacity-60">↻</span>}
          {item.taskSlot&&item.taskSlot.settings.goal.kind!=="check"&&<div className="flex shrink-0 items-center gap-1 text-sm">{!item.taskSlot.settings.action&&<button type="button" className="min-h-9 min-w-8" aria-label="減少完成量" onClick={()=>adjustAmount(item,-1)}>−</button>}<span className="tabular-nums">{item.taskSlot.amount}/{item.taskSlot.settings.goal.target}</span>{!item.taskSlot.settings.action&&<button type="button" className="min-h-9 min-w-8" aria-label="增加完成量" onClick={()=>adjustAmount(item,1)}>＋</button>}</div>}
          {habit&&renderHabit(item.sourceId,day)}
          {hasChildren&&<span className="text-xs opacity-70">{steps.filter(step=>step.done).length+children.filter(child=>child.completed).length}/{steps.length+children.length}</span>}

          </div>
          {!planningCollapsed[item.sourceId]&&<div className="ml-5">{children.map(child=>renderItem(child,depth+1))}{task&&steps.map(step=><label key={step.id} className="ml-5 flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={step.done} onChange={event=>void onUpdate(task.id,{task_steps:steps.map(row=>row.id===step.id?{...row,done:event.target.checked}:row)})}/>{step.title}</label>)}</div>}
         </PlanningItem>;
       };
       return <section data-planning-day={localDateInput(day)} data-planning-drop="" onDragOver={event=>{if(planningDrag)event.preventDefault();}} onDrop={event=>{event.preventDefault();if(planningDrag)void movePlanningTask(planningDrag,day);}} key={localDateKey(day)} className={compact?"pb-3":"border-b border-[var(--color-border)] pb-3"}>
        <div className="flex items-center justify-between gap-2">
         <h3 className="font-semibold">{compact?"":day.toLocaleDateString(language,{month:'long',day:'numeric',weekday:'long'})}</h3>
         <AddMenu items={[
          ...(!tasksHidden?[{label:'新增任務',action:()=>createTask(day)}]:[]),
          ...(!scheduleHidden&&hasRepository?[{label:'新增行程',action:()=>createSchedule(day)}]:[]),
          ...(!milestonesHidden&&hasRepository?[{label:'新增重要日期',action:()=>createMilestone(day)}]:[]),
         ]}/>
        </div>
        {!!labels.length&&<div className="flex flex-wrap gap-2 py-2">{labels.map(item=><button key={calendarEventKey(item)} type="button" onClick={()=>openEvent(item)} className="rounded-md bg-violet-500/10 px-2 py-1 text-sm text-violet-600 dark:text-violet-300">{item.title}</button>)}</div>}
        {!compact&&!tasksHidden&&<form className="flex gap-2 py-1" onSubmit={async event=>{event.preventDefault();const key=localDateKey(day),title=planningDraft[key]?.trim();if(!title||planningBusy)return;setPlanningBusy(true);try{await onCreate(title,day.getTime());setPlanningDraft(old=>({...old,[key]:''}));}catch(error){setEventError(String(error));}finally{setPlanningBusy(false);}}}><input className="min-w-0 flex-1 bg-transparent px-2 py-2" enterKeyHint="done" aria-label="快速新增任務" placeholder="+ 新增任務" value={planningDraft[localDateKey(day)]??''} onChange={event=>setPlanningDraft(old=>({...old,[localDateKey(day)]:event.target.value}))}/></form>}
        {roots.map(item=>renderItem(item))}{compact&&!roots.length&&<p className="py-2 text-sm opacity-60">尚無安排事項</p>}
        {compact&&!tasksHidden&&<form className="flex gap-2 py-1" onSubmit={async event=>{event.preventDefault();const key=localDateKey(day),title=planningDraft[key]?.trim();if(!title||planningBusy)return;setPlanningBusy(true);try{await onCreate(title,day.getTime());setPlanningDraft(old=>({...old,[key]:''}));}catch(error){setEventError(String(error));}finally{setPlanningBusy(false);}}}><input className="min-w-0 flex-1 bg-transparent px-2 py-2" enterKeyHint="done" aria-label="快速新增任務" placeholder="+ 新增任務" value={planningDraft[localDateKey(day)]??''} onChange={event=>setPlanningDraft(old=>({...old,[localDateKey(day)]:event.target.value}))}/></form>}
       </section>;
      })}
      {!compact&&!tasksHidden&&<section className="space-y-2"><h3 className="font-semibold">未安排</h3>
       {todos.filter(task=>!task.task_plan&&task.due_date==null&&task.task_start_at==null&&!task.completed).map(task=><div key={task.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" aria-label={'完成 '+task.title} checked={!!task.completed} onChange={()=>void onUpdate(task.id,{completed:true})}/><button className="flex-1 text-left" onClick={()=>openTaskEditor(task.id)}>{task.title}</button></div>)}
      </section>}
</section>;
}
