import type { ReactNode } from 'react';
import { calendarEventKey, type LifeCalendarEvent } from './calendarSources';
import { canChangePlanningParent, planningParentKey, type PlanningParent } from './planningRelations';
import type { Page } from '../../lib/types';

export function PlanningItem({item,depth=0,children,onDrop,onReorder,dragged,tasks,events,canMove}:{item:LifeCalendarEvent;depth?:number;children:ReactNode;onDrop:(id:string,parent:PlanningParent)=>void;onReorder:(id:string,target:string)=>void;dragged?:string;tasks:Page[];events:LifeCalendarEvent[];canMove:boolean}){
 const block=item.source==='schedule'&&item.startsAt!=null&&item.endsAt!=null&&item.endsAt>item.startsAt;
 const parent=planningParentKey(item);
 const accepts=!!dragged&&(item.source==='schedule'||item.source==='tasks')&&canChangePlanningParent(tasks,dragged,parent,events);
 return <div data-planning-root={depth===0?item.sourceId:undefined} data-planning-movable={depth===0?String(canMove):undefined} className={block?'my-1 rounded-lg border-l-4 border-blue-500/60 bg-blue-500/10 px-3 py-1':undefined}>
 {canMove&&dragged&&dragged!==item.sourceId&&<div data-planning-drop="" data-planning-before={item.sourceId} aria-label="放置於此事項之前" className="h-2 rounded hover:bg-blue-500" onDragOver={e=>{e.preventDefault();e.stopPropagation();}} onDrop={e=>{e.preventDefault();e.stopPropagation();onReorder(dragged,item.sourceId);}}/>}
 <div data-planning-row={item.sourceId} data-planning-drop={accepts?"":undefined} data-planning-parent={accepts?parent:undefined} onDragOver={e=>{if(accepts){e.preventDefault();e.stopPropagation();}}} onDrop={e=>{if(accepts&&dragged){e.preventDefault();e.stopPropagation();onDrop(dragged,parent);}}}>{children}</div>
 </div>;
}

export function PlanningParentSelect({id,value,tasks,events,onChange}:{id:string;value?:PlanningParent;tasks:Page[];events:LifeCalendarEvent[];onChange:(parent:PlanningParent|undefined)=>void}){
 const options=events.filter(item=>(item.source==='tasks'||item.source==='schedule')&&canChangePlanningParent(tasks,id,planningParentKey(item),events));
 return <select aria-label="調整父事項" className="max-w-28 rounded border border-[var(--color-border)] bg-transparent text-xs" value={value??''} onChange={e=>onChange(e.target.value?e.target.value as PlanningParent:undefined)}>
 <option value="">獨立任務</option>
 {value&&!options.some(item=>planningParentKey(item)===value)&&<option value={value}>原父事項</option>}
 {options.map(item=><option key={calendarEventKey(item)} value={planningParentKey(item)}>{item.title}</option>)}
 </select>;
}
