import type { HolidayFilters } from "./calendarHolidays";
import { MilestoneHomeCard } from "./Milestones";
import { CalendarHeart, Ellipsis } from 'lucide-react';
import { CalendarPeriod, CalendarSourceIcon } from './CalendarPeriod';
import { PlanningDragHandle, type PlanningDrop } from './PlanningDrag';
import { useState, useRef, useEffect, useId, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import type { Page } from '../../lib/types';
import { localDateKey, localDateInput } from '../../lib/todoCalendar';
import { calendarEventKey, sortCalendarEvents, type LifeCalendarEvent } from './calendarSources';
import { planningTree, movablePlanningTask as findMovablePlanningTask, type PlanningParent } from './planningRelations';
import { PlanningItem } from './PlanningItem';
import AddMenu from './AddMenu';
import { PlanningDateNavigation } from './CalendarToolbar';
import { civilDay, milestoneTarget } from './milestoneDates';
import type { ScheduleEvent } from './syncRecords';

type Props={
 financeActions?:(item:LifeCalendarEvent)=>ReactNode;
 compact?:boolean;dateHeader?:HTMLElement|null;milestones?:ScheduleEvent[];
 period:"day"|"week";setPeriod:(period:"day"|"week")=>void;
 canScheduleTask:(item:LifeCalendarEvent)=>boolean;scheduleTask:(item:LifeCalendarEvent,start:number,end:number)=>unknown;
 adjustTimeline:(item:LifeCalendarEvent,start:number,end:number)=>void;
 todos:Page[];dates:Map<string,LifeCalendarEvent[]>;navigationDates:Map<string,LifeCalendarEvent[]>;browseMonth?:Date;onBrowse:(month:Date|undefined)=>void;gridDays:Date[];selected:Date;today:Date;language:string;
 holidayFilters?:HolidayFilters;showMilestoneLabels?:boolean;tasksHidden:boolean;scheduleHidden:boolean;milestonesHidden:boolean;hasRepository:boolean;
 planningBusy:boolean;setPlanningBusy:Dispatch<SetStateAction<boolean>>;planningDrag?:string;setPlanningDrag:Dispatch<SetStateAction<string|undefined>>;
 setDate:(day:Date)=>void;createTask:(day:Date)=>void;createSchedule:(day:Date)=>void;createMilestone:(day:Date)=>void;
 openEvent:(item:LifeCalendarEvent)=>void;completeCalendarItem:(item:LifeCalendarEvent)=>void;adjustAmount:(item:LifeCalendarEvent,delta:number)=>void;achievementButton:(id:string)=>ReactNode;renderHabit:(id:string,day:Date)=>ReactNode;
 onCreate:(title:string,due:number)=>unknown;onUpdate:(id:string,patch:Partial<Page>)=>unknown;openTaskEditor:(id:string)=>void;setEventError:(error:string)=>void;
 changePlanningParent:(id:string,parent:PlanningParent|undefined,day:Date)=>unknown;movePlanningTask:(id:string,day:Date,target?:string)=>unknown;
};
export default function PlanningView({holidayFilters,showMilestoneLabels,financeActions,compact=false,dateHeader,milestones=[],todos,dates,navigationDates,browseMonth,onBrowse,gridDays,selected,today,language,tasksHidden,scheduleHidden,milestonesHidden,hasRepository,planningBusy,setPlanningBusy,planningDrag,setPlanningDrag,setDate,createTask,createSchedule,createMilestone,openEvent,completeCalendarItem,adjustAmount,achievementButton,renderHabit,onCreate,onUpdate,openTaskEditor,setEventError,changePlanningParent,movePlanningTask,period,setPeriod,canScheduleTask,scheduleTask,adjustTimeline}:Props){
 const [planningCollapsed,setPlanningCollapsed]=useState<Record<string,boolean>>({});
 const [planningDraft,setPlanningDraft]=useState<Record<string,string>>({});
 const movablePlanningTask=(id:string)=>findMovablePlanningTask(todos,id);
 const taskFor=(item:LifeCalendarEvent)=>todos.find(task=>task.id===item.sourceId);
 const compareTaskOrder=(a:LifeCalendarEvent,b:LifeCalendarEvent)=>(taskFor(a)?.sort_order??0)-(taskFor(b)?.sort_order??0)||(compact?0:(taskFor(a)?.created_at??0)-(taskFor(b)?.created_at??0));
 const orderAllDay=(items:LifeCalendarEvent[])=>{
  const ordered=items.filter(item=>item.source==="tasks").sort(compareTaskOrder);let i=0;
  return items.map(item=>item.source==="tasks"?ordered[i++]:item);
 };
 const [menu,setMenu]=useState(false);
 const [display,setDisplay]=useState<"items"|"timeline">("items");
 const timelineScroll=useRef(new Map<string,number>());
 const itemsScroll=useRef<HTMLDivElement>(null);
 const itemsScrollTop=useRef(0);
 useEffect(()=>{if(display==="items"&&itemsScroll.current)itemsScroll.current.scrollTop=itemsScrollTop.current;},[display]);
 useEffect(()=>{itemsScrollTop.current=0;if(itemsScroll.current)itemsScroll.current.scrollTop=0;},[selected.getTime()]);
 const placeTime=(item:LifeCalendarEvent,drop:PlanningDrop)=>{
  if(drop.minute===undefined)return;
  const date=new Date(drop.day+'T00:00:00');date.setMinutes(drop.minute);
  const start=date.getTime(),end=start+Math.min(60,1440-drop.minute)*60_000;
  void scheduleTask(item,start,end);
 };
 const daily=dates.get(localDateKey(today))??[];
 const tasks=daily.filter(item=>item.source==="tasks");
 const completed=tasks.filter(item=>item.completed).length;

 const previousCompleted=useRef(completed);
 const [pulse,setPulse]=useState(0);
 useEffect(()=>{if(completed>previousCompleted.current)setPulse(value=>value+1);previousCompleted.current=completed;},[completed]);
 const next=milestones.map(event=>({event,days:(milestoneTarget({...event,milestone:{...event.milestone!,mode:"remaining"}},today)-civilDay(today))/86400000})).filter(row=>row.days>=0).sort((a,b)=>a.days-b.days)[0];
 return <section aria-label={compact?"今日規劃":"規劃"} className={compact?"space-y-2":"life-planning-view"}>
 {<div className={compact?"space-y-4 pb-3":"life-planning-dates"}>
 <PlanningDateNavigation holidayFilters={holidayFilters} showMilestoneLabels={showMilestoneLabels} compact={compact} headerTarget={dateHeader} selected={selected} today={today} locale={language} dates={dates} navigationDates={navigationDates} browseMonth={browseMonth} onBrowse={onBrowse} onSelect={setDate}/>
 {compact&&<div data-home-ticket className="grid grid-cols-2 gap-3">
 <HomeProgressCards completed={completed} total={tasks.length} today={today} pulse={pulse}/>
 {next?<MilestoneHomeCard event={next.event} days={next.days} open={()=>openEvent({source:"milestones",sourceId:next.event.id,date:today.getTime(),title:next.event.title,completed:false,allDay:true})}/>:<button type="button" disabled className="nexus-date-card min-w-0 rounded-2xl bg-[var(--theme-gold-bg)] p-3 text-left text-[var(--theme-gold-fg)] sm:p-4"><div className="flex items-center justify-between gap-1 text-sm text-[var(--theme-gold-muted)]">重要日期<CalendarHeart size={17}/></div><p className="mt-2 text-2xl font-semibold tabular-nums">— <span className="text-xs font-normal">天</span></p><p className="break-words text-sm">尚無重要日期</p></button>}
 </div>}</div>}
      {!compact&&<div className="life-planning-toolbar">
        <div className="min-w-0 flex-1 text-sm font-semibold tabular-nums"><span className="block truncate">{display==="timeline"&&period==="week"?`${gridDays[0].toLocaleDateString(language,{month:"numeric",day:"numeric"})}–${gridDays.at(-1)!.toLocaleDateString(language,{month:"numeric",day:"numeric"})}`:selected.toLocaleDateString(language,{month:"numeric",day:"numeric"})}</span><span className="block text-xs font-normal opacity-60">{display==="timeline"&&period==="week"?(gridDays.some(day=>localDateKey(day)===localDateKey(today))?"本週":"週檢視"):selected.toLocaleDateString(language,{weekday:"long"})}</span></div>
        {display==="timeline"&&<div className="life-planning-segments" role="group" aria-label="規劃期間">
          {(["day","week"] as const).map(value=><button key={value} type="button" aria-pressed={period===value} onClick={()=>setPeriod(value)}>{value==="day"?"日":"週"}</button>)}
        </div>}
        <div className="life-planning-segments" role="group" aria-label="規劃檢視">
          {(["items","timeline"] as const).map(value=><button key={value} type="button" aria-pressed={display===value} onClick={()=>{setDisplay(value);setMenu(false);}}>{value==="items"?"事項":"時間軸"}</button>)}
        </div>
        <AddMenu iconOnly items={[
          ...(!tasksHidden?[{label:'新增任務',action:()=>createTask(selected)}]:[]),
          ...(!scheduleHidden&&hasRepository?[{label:'新增行程',action:()=>createSchedule(selected)}]:[]),
          ...(!milestonesHidden&&hasRepository?[{label:'新增重要日期',action:()=>createMilestone(selected)}]:[]),
        ]}/>
      </div>}
      {!compact&&display==="timeline"&&<div className="life-planning-timeline">
        <CalendarPeriod days={period==="week"?gridDays:[selected]} events={dates} selected={selected} locale={language} select={setDate} activate={openEvent}
          create={!scheduleHidden&&hasRepository?createSchedule:undefined} adjust={adjustTimeline} canAdjust={item=>item.source==="schedule"?hasRepository:canScheduleTask(item)} taskDrop={!tasksHidden} scrollMemory={timelineScroll.current} orderAllDay={orderAllDay}
          renderAllDay={(item)=>canScheduleTask(item)&&!item.completed?<PlanningDragHandle label="拖曳安排時間" id={calendarEventKey(item)} disabled={planningBusy} onStart={()=>{}} onEnd={()=>{}} onPlace={(_,drop)=>placeTime(item,drop)}/>:null}/>
      </div>}
      {(compact||display==="items")&&<div ref={compact?undefined:itemsScroll} className={compact?undefined:"life-planning-items"} onScroll={compact?undefined:event=>{itemsScrollTop.current=event.currentTarget.scrollTop;}}>
      {[selected].map(day=>{
       const dayEvents=sortCalendarEvents(dates.get(localDateKey(day))??[]);
       const taskItems=dayEvents.filter(item=>item.source==="tasks"||item.source==="taskStart");
       const uniqueTasks=Array.from(new Map(taskItems.map(item=>[item.sourceId+":"+(item.occurrence??""),item])).values());
       const completedTasks=uniqueTasks.filter(item=>item.completed).length;
       const labels=dayEvents.filter(item=>item.source==='milestones');
       const items=dayEvents.filter(item=>item.source!=='milestones');
       const orderedTask=(item:LifeCalendarEvent)=>item.source==='tasks'&&(compact?!!movablePlanningTask(item.sourceId):item.allDay||item.startsAt==null);
       const movable=items.filter(orderedTask).sort(compareTaskOrder);
       let cursor=0;
       const ordered=items.map(item=>orderedTask(item)?movable[cursor++]:item);
       const {roots,childrenOf}=planningTree(ordered,todos);
       const renderItem=(item:LifeCalendarEvent,depth=0):import('react').ReactNode=>{
         if(item.source==="finance"||item.source==="health"){
          const match=item.source==="finance"?/^(預計扣款|預計收入|預計轉帳|待確認|待結算|已跳過|已入帳|貸款到期|信用卡繳款|負債到期|目標日期) · (.+)$/.exec(item.title):null;
          const time=!item.allDay&&item.startsAt!=null?new Intl.DateTimeFormat(language,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(item.startsAt):null;
          return <details key={calendarEventKey(item)} className={"life-day-event "+(item.source==="finance"?"life-calendar-finance":"life-calendar-health")}>
           <summary className="life-day-event-summary"><span className="life-day-event-icon"><CalendarSourceIcon item={item}/></span><span className="min-w-0 flex-1"><span className="block break-words font-medium">{match?.[2]??item.title}</span><span className="block text-xs opacity-65">{[time,item.source==="finance"?"財務":"健康",match?.[1]].filter(Boolean).join(" · ")}</span></span><Ellipsis size={18} className="shrink-0 opacity-60"/></summary>
           <div className="life-day-event-expanded"><div className="life-day-event-actions"><button type="button" onClick={()=>openEvent(item)}>開啟來源</button>{financeActions?.(item)}</div></div>
          </details>;
         }
         const isTask=item.source==='tasks'||item.source==='taskStart';
         const task=isTask?todos.find(row=>row.id===item.sourceId):undefined;
         const habit=item.source==='habits';
         const steps=task?.task_steps??[];
         const children=depth<2?childrenOf(item):[];
         const canMove=item.source==='tasks'&&(!!movablePlanningTask(item.sourceId)||(!compact&&!!item.allDay&&item.taskSlot?.settings.recurrence.mode==='once'));
         const timeBlock=item.source==='schedule'&&item.startsAt!=null&&item.endsAt!=null&&item.endsAt>item.startsAt;
         const hasChildren=steps.length+children.length>0;
         return <PlanningItem key={calendarEventKey(item)} item={item} depth={depth} dragged={planningDrag} tasks={todos} events={ordered} canMove={canMove} onDrop={(id,parent)=>void changePlanningParent(id,parent,day)} onReorder={(id,target)=>void movePlanningTask(id,day,target)}>
          <div className={compact?"flex min-h-11 items-center gap-2":"life-planning-item-row flex min-h-11 items-center gap-2"}>
          {canMove&&<PlanningDragHandle id={item.sourceId} disabled={planningBusy} onStart={setPlanningDrag} onEnd={()=>setPlanningDrag(undefined)} onPlace={(id,drop)=>{const date=new Date(drop.day+'T00:00:00');if(drop.minute!==undefined){if(!compact)placeTime(item,drop);}else if(drop.parent)void changePlanningParent(id,drop.parent as PlanningParent,date);else void movePlanningTask(id,date,drop.target);}}/>}
          
          {hasChildren&&<button type="button" aria-expanded={!planningCollapsed[item.sourceId]} onClick={()=>setPlanningCollapsed(old=>({...old,[item.sourceId]:!old[item.sourceId]}))}>{planningCollapsed[item.sourceId]?'▸':'▾'}</button>}
          {isTask?<input type="checkbox" aria-label={'完成 '+item.title} checked={item.completed} onChange={()=>completeCalendarItem(item)}/>:<span aria-hidden="true">{habit?'↻':'◷'}</span>}
          {item.startsAt!=null&&<time className="text-sm opacity-65">{new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(item.startsAt)}{timeBlock&&item.endsAt!=null?' – '+new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(item.endsAt):''}</time>}
          <button type="button" className={"min-w-0 flex-1 break-words text-left "+(item.completed?"line-through opacity-60":"")} onClick={()=>openEvent(item)}>{item.title}</button>
          {isTask&&achievementButton(item.sourceId)}
          {item.recurring&&<span aria-label="重複" className="opacity-60">↻</span>}
          {item.taskSlot&&item.taskSlot.settings.goal.kind!=="check"&&<div className="flex shrink-0 items-center gap-1 text-sm">{!item.taskSlot.settings.action&&<button type="button" className="min-h-9 min-w-8" aria-label="減少完成量" onClick={()=>adjustAmount(item,-1)}>−</button>}<span className="tabular-nums">{item.taskSlot.amount}/{item.taskSlot.settings.goal.target}</span>{!item.taskSlot.settings.action&&<button type="button" className="min-h-9 min-w-8" aria-label="增加完成量" onClick={()=>adjustAmount(item,1)}>＋</button>}</div>}
          {habit&&renderHabit(item.sourceId,day)}
          {hasChildren&&<span className="text-xs opacity-70">{steps.filter(step=>step.done).length+children.filter(child=>child.completed).length}/{steps.length+children.length}</span>}

          </div>
          {!planningCollapsed[item.sourceId]&&<div className="ml-5">{children.map(child=>renderItem(child,depth+1))}{task&&steps.map(step=><label key={step.id} className="ml-5 flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={step.done} onChange={event=>void onUpdate(task.id,{task_steps:steps.map(row=>row.id===step.id?{...row,done:event.target.checked}:row)})}/>{step.title}</label>)}</div>}
         </PlanningItem>;
       };
       return <section data-planning-day={localDateInput(day)} data-planning-drop="" onDragOver={event=>{if(planningDrag)event.preventDefault();}} onDrop={event=>{event.preventDefault();if(planningDrag)void movePlanningTask(planningDrag,day);}} key={localDateKey(day)} className={compact?"pb-3":"life-planning-list"}>
        {compact?<div className="flex items-center justify-between gap-2">
         <h3 className={compact?"min-w-0 text-base font-semibold":"flex items-baseline gap-2 font-medium"}>{compact?(localDateKey(day)===localDateKey(today)?"今日規劃":day.toLocaleDateString(language,{month:"long",day:"numeric"})+"規劃"):<><span className="text-xl font-semibold tabular-nums">{day.getDate()}</span><span className="text-sm">{day.toLocaleDateString(language,{weekday:"long"})}</span>{localDateKey(day)===localDateKey(today)&&<span className="text-xs opacity-60">今天</span>}</>}</h3>{!compact&&items.some(item=>item.source==="tasks")&&<span className="ml-auto text-xs opacity-60">{items.filter(item=>item.source==="tasks"&&item.completed).length}/{items.filter(item=>item.source==="tasks").length}</span>}
         <AddMenu iconOnly items={[
          ...(!tasksHidden?[{label:'新增任務',action:()=>createTask(day)}]:[]),
          ...(!scheduleHidden&&hasRepository?[{label:'新增行程',action:()=>createSchedule(day)}]:[]),
          ...(!milestonesHidden&&hasRepository?[{label:'新增重要日期',action:()=>createMilestone(day)}]:[]),
         ]}/>
        </div>:<div className="flex items-center justify-between gap-2">
          {uniqueTasks.length>0?<div className="life-planning-progress flex-1">
            <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{localDateKey(day)===localDateKey(today)?"今日進度":"當日進度"}</span><span className="text-xs tabular-nums opacity-75">{completedTasks}/{uniqueTasks.length} 已完成</span></div>
            <progress className="life-planning-progress-bar" aria-label="任務完成進度" value={completedTasks} max={uniqueTasks.length}/>
          </div>:<span className="flex-1"/>}
          {display==="items"&&<div className="relative"><button type="button" aria-label="清單操作" aria-expanded={menu} className="p-2" onClick={()=>setMenu(!menu)}><Ellipsis size={19}/></button>{menu&&<div className="absolute right-0 z-30 w-36 nexus-surface-overlay border p-1"><button className="block w-full rounded-lg p-3 text-left text-sm" onClick={()=>{setPlanningCollapsed({});setMenu(false);}}>全部展開</button><button className="block w-full rounded-lg p-3 text-left text-sm" onClick={()=>{setPlanningCollapsed(Object.fromEntries([...todos.map(task=>task.id),...Array.from(dates.values()).flat().map(item=>item.sourceId)].map(id=>[id,true])));setMenu(false);}}>全部收合</button></div>}</div>}
        </div>}
        {!!labels.length&&<div className="flex flex-wrap gap-2 py-2">{labels.map(item=><button key={calendarEventKey(item)} type="button" onClick={()=>openEvent(item)} className="rounded-md bg-violet-500/10 px-2 py-1 text-sm text-violet-600 dark:text-violet-300">{item.title}</button>)}</div>}
        {compact?roots.map(item=>renderItem(item)):["當日事項","時間安排"].map((label,index)=>{const group=roots.filter(item=>(!!item.allDay||item.startsAt==null)===(index===0));return group.length>0?<section key={label} className="life-planning-group"><h4 className="text-sm font-medium opacity-75">{label}</h4>{group.map(item=>renderItem(item))}</section>:null;})}{!roots.length&&!labels.length&&<p className={compact?"py-2 text-sm opacity-60":"life-calendar-empty"}>尚無安排事項</p>}
        {!tasksHidden&&<form className={compact?"flex gap-2 py-0.5":"life-planning-quick-add flex gap-2"} onSubmit={async event=>{event.preventDefault();const key=localDateKey(day),title=planningDraft[key]?.trim();if(!title||planningBusy)return;setPlanningBusy(true);try{await onCreate(title,day.getTime());setPlanningDraft(old=>({...old,[key]:''}));}catch(error){setEventError(String(error));}finally{setPlanningBusy(false);}}}><input className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm" enterKeyHint="done" aria-label="快速新增任務" placeholder="+ 新增任務" value={planningDraft[localDateKey(day)]??''} onChange={event=>setPlanningDraft(old=>({...old,[localDateKey(day)]:event.target.value}))}/></form>}
       </section>;
      })}</div>}
</section>;
}

export function HomeProgressCards({completed,total,today,pulse=0}:{completed:number;total:number;today:Date;pulse?:number}){const ringId=useId();return <> <div className="nexus-progress-card min-w-0 rounded-2xl bg-[var(--theme-progress-bg)] p-3 text-[var(--theme-progress-fg)] sm:p-4"><p className="text-sm text-[var(--theme-progress-muted)]" data-progress-heading>今日進度<span data-acid-label aria-hidden="true">TASK / 01</span></p><div className="mt-2 flex items-center justify-between gap-1"><div className="min-w-0"><p className="text-2xl font-semibold tabular-nums">{completed}<span data-progress-total>/{total}</span></p><p className="text-xs text-[var(--theme-progress-muted)]">{total>0&&completed===total?"今日任務全數完成":"已完成任務"}</p></div><svg data-home-progress-ring className="size-12 shrink-0 sm:size-16" viewBox="0 0 80 80" aria-hidden="true"><defs><linearGradient id={ringId}><stop stopColor="#ff398e"/><stop offset="1" stopColor="#ffc0dd"/></linearGradient></defs><g data-reverb-waves>{[37,49,61,73,85].map((radius,index)=><circle key={radius} cx="40" cy="40" r={radius} fill="none" stroke="#ff92c1" strokeOpacity={.19-index*.03} strokeWidth="1.2"/>)}{pulse>0&&<circle key={pulse} data-reverb-pulse cx="40" cy="40" r="32" fill="none" stroke="#ffc0dd" strokeWidth="2"/>}</g><circle cx="40" cy="40" r="31" fill="none" stroke="var(--theme-progress-track)" strokeWidth="7"/><circle cx="40" cy="40" r="31" fill="none" data-home-progress-arc style={{"--reverb-ring":`url(#${ringId})`} as React.CSSProperties} stroke="var(--theme-progress-accent)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${total?completed/total*194.78:0} 194.78`} transform="rotate(-90 40 40)"/>{total>0&&completed===total&&<path data-home-progress-check d="M27 40 L36 49 L53 31" fill="none" stroke="var(--theme-progress-accent)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>}</svg></div><div data-acid-segments aria-hidden="true">{Array.from({length:8},(_,i)=><span key={i} data-filled={total>0&&i<Math.floor(completed/total*8)}/>)}</div><div data-acid-industrial><div data-acid-track role="progressbar" aria-label="今日任務完成率" aria-valuenow={total?Math.round(completed/total*100):0}><span style={{width:`${total?completed/total*100:0}%`}}/></div><div data-acid-completion><span>COMPLETION</span><strong>{total?Math.round(completed/total*100):0}%</strong></div></div><div data-showa-punches aria-hidden="true">{Array.from({length:Math.min(total||8,8)},(_,i)=>{const count=Math.min(total||8,8);const filled=total>0&&i<Math.floor(completed/total*count);return <span key={i} data-filled={filled}>{filled?"✓":""}</span>;})}</div><div data-showa-record aria-hidden="true"><span>日々の記録</span><span>{today.getMonth()+1}.{today.getDate()}</span></div></div>
 <div data-eclipse-dial aria-hidden="true" className="hidden"><svg viewBox="0 0 110 110"><circle cx="55" cy="55" r="51" fill="#171510" stroke="#806a43"/><circle cx="55" cy="55" r="46" fill="none" stroke="#a78a51" strokeDasharray="1 6"/><circle cx="55" cy="55" r="37" fill="none" stroke="#51452e" strokeWidth="4"/><circle cx="55" cy="55" r="37" fill="none" stroke="#d9b975" strokeWidth="4" strokeDasharray={`${total?completed/total*232.48:0} 232.48`} transform="rotate(-90 55 55)" strokeLinecap="round"/><text x="55" y="55" dominantBaseline="central" textAnchor="middle" fill="#eddbad" fontSize="23" fontFamily="Georgia,serif">{total?Math.round(completed/total*100):0}%</text></svg></div></>;}
