import type { Page } from '../../lib/types';
import { localDateKey } from '../../lib/todoCalendar';
import { calendarEventKey, type LifeCalendarEvent } from './calendarSources';

export type PlanningParent = `task:${string}` | `schedule:${string}`;
export type PlanningPatch = { id: string; patch: Partial<Page> };

export function planningParent(task?: Page): PlanningParent | undefined {
 const value=task?.planning_parent!==undefined?task.planning_parent:(task?.content_json as {planningParent?:unknown}|undefined)?.planningParent;
 return typeof value==='string'&&(value.startsWith('task:')||value.startsWith('schedule:'))?value as PlanningParent:undefined;
}
// Until the server migration is applied, older rows continue to use the legacy field.
export function planningParentPatch(task:Page,parent:PlanningParent|undefined):Partial<Page>{
 if(task.planning_parent!==undefined)return {planning_parent:parent??null};
 return {content_json:{...task.content_json,planningParent:parent??null}};
}
export function movablePlanningTask(tasks: Page[],id:string) {
 return tasks.find(task=>task.id===id&&!task.task_plan&&!task.task_repeat&&task.task_start_at==null);
}
export function planningParentKey(item:LifeCalendarEvent):PlanningParent {
 return item.source==='schedule'?'schedule:'+calendarEventKey(item) as PlanningParent:'task:'+item.sourceId as PlanningParent;
}
export function planningChildren(tasks:Page[],id:string) {
 return tasks.filter(row=>planningParent(row)==='task:'+id);
}
export function canChangePlanningParent(tasks:Page[],id:string,parent:PlanningParent|undefined,events:LifeCalendarEvent[]) {
 const task=movablePlanningTask(tasks,id);
 if(!task)return false;
 if(!parent)return true;
 if(parent.startsWith('schedule:'))return events.some(item=>item.source==='schedule'&&planningParentKey(item)===parent);
 const target=movablePlanningTask(tasks,parent.slice(5));
 return !!target&&target.id!==id&&!planningChildren(tasks,id).length&&!task.task_steps?.length&&!planningParent(target)?.startsWith('task:');
}
export function relationPatches(tasks:Page[],id:string,parent:PlanningParent|undefined,day:Date,events:LifeCalendarEvent[]):PlanningPatch[] {
 const task=movablePlanningTask(tasks,id);
 if(!task||!canChangePlanningParent(tasks,id,parent,events))return [];
 return [{id,patch:{due_date:day.getTime(),...planningParentPatch(task,parent)}},...planningChildren(tasks,id).map(child=>({id:child.id,patch:{due_date:day.getTime()}}))];
}
export function reorderPatches(tasks:Page[],id:string,day:Date,target?:string):PlanningPatch[] {
 const task=movablePlanningTask(tasks,id);
 if(!task||id===target)return [];
 const peers=tasks.filter(row=>row.id!==id&&movablePlanningTask(tasks,row.id)&&!planningParent(row)&&row.due_date!=null&&localDateKey(new Date(row.due_date))===localDateKey(day)).sort((a,b)=>(a.sort_order??0)-(b.sort_order??0)||a.id.localeCompare(b.id));
 const index=target?peers.findIndex(row=>row.id===target):-1;
 peers.splice(index<0?peers.length:index,0,task);
 return [...peers.map((row,i)=>({id:row.id,patch:row.id===id?{sort_order:(i+1)*1024,due_date:day.getTime(),...planningParentPatch(row,undefined)}:{sort_order:(i+1)*1024}})),...planningChildren(tasks,id).map(child=>({id:child.id,patch:{due_date:day.getTime()}}))];
}
export function planningTree(items:LifeCalendarEvent[],tasks:Page[]) {
 const byId=new Map(tasks.map(task=>[task.id,task]));
 const parents=new Map(items.filter(item=>item.source==='schedule'||item.source==='tasks').map(item=>[planningParentKey(item),item]));
 const parentOf=(item:LifeCalendarEvent)=>{
  if(item.source!=='tasks')return undefined;
  const parent=planningParent(byId.get(item.sourceId));
  if(!parent)return undefined;
  const target=parents.get(parent);
  if(!target||target===item)return undefined;
  if(target.source==='tasks'&&(planningParent(byId.get(target.sourceId))?.startsWith('task:')||planningChildren(tasks,item.sourceId).length||byId.get(item.sourceId)?.task_steps?.length))return undefined;
  return target;
 };
 return {roots:items.filter(item=>!parentOf(item)),childrenOf:(item:LifeCalendarEvent)=>items.filter(child=>parentOf(child)===item)};
}
