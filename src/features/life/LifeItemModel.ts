import type { Page } from "../../lib/types";
import type { ScheduleEvent } from "./syncRecords";
import type { TaskPlan } from "./taskPlan";

export type LifeScheduleFields = Pick<ScheduleEvent,"starts_at"|"ends_at"|"all_day"|"category"|"notes"|"repeat_rule">;
export type LifeItemMode = "task" | "schedule";
export interface LifePlanningItem {
 id: string;
 mode: LifeItemMode;
 title: string;
 owner: string | null;
 date: number | null;
 startsAt: number | null;
 endsAt: number | null;
 notes: string;
 parent: string | null;
 order: number;
 calendarVisible: boolean;
 completed: boolean;
 taskPlan?: TaskPlan | null;
}
export function taskPlanningItem(page:Page):LifePlanningItem {
 const settings=page.task_plan?.segments.at(-1)?.settings;
 const schedule=page.life_mode==="schedule"?page.life_schedule:undefined;
 return {id:page.id,mode:page.life_mode??"task",title:page.title,owner:page.workspace_owner_id??null,date:page.due_date??settings?.dueAt??null,
 startsAt:schedule?.starts_at??settings?.startsAt??page.task_start_at??null,endsAt:schedule?(schedule.ends_at===schedule.starts_at?null:schedule.ends_at):settings?.endsAt??null,notes:schedule?.notes??settings?.notes??"",
 parent:page.planning_parent??null,order:page.sort_order??0,calendarVisible:page.life_calendar_visible!==false,completed:!!page.completed,taskPlan:page.task_plan};
}
export function schedulePlanningItem(event:ScheduleEvent):LifePlanningItem {
 if(event.milestone)throw Error("重要日期不屬於規劃事項模型");
 return {id:event.id,mode:"schedule",title:event.title,owner:event.workspace_owner_id,date:event.starts_at,
 startsAt:event.starts_at,endsAt:event.ends_at===event.starts_at?null:event.ends_at,notes:event.notes,parent:null,order:0,calendarVisible:true,completed:false};
}
export function changeLifeItemMode(item:LifePlanningItem,mode:LifeItemMode):LifePlanningItem {
 if(mode==="schedule"&&item.parent)throw Error("所屬子任務須先移出，才能轉為行程");
 if(mode==="schedule"&&item.startsAt===null)throw Error("請先設定開始時間");
 return {...item,mode};
}

export function schedulePageFields(event:ScheduleEvent):Partial<Page> {
 if(event.milestone)throw Error("重要日期維持獨立儲存");
 const {starts_at,ends_at,all_day,category,notes,repeat_rule}=event;
 return {life_mode:"schedule",title:event.title,due_date:starts_at,life_schedule:{starts_at,ends_at,all_day,category,notes,repeat_rule}};
}
export function pageSchedule(page:Page):ScheduleEvent|undefined {
 if(page.life_mode!=="schedule"||!page.life_schedule)return undefined;
 return {...page.life_schedule,id:page.id,title:page.title,workspace_owner_id:page.workspace_owner_id??null,revision:page.revision,created_at:page.created_at,updated_at:page.updated_at,deleted_at:page.deleted_at??null};
}
