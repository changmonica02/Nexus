import TaskAchievements from "../features/life/TaskAchievements";
"use client";
import { OutlinedField } from "./OutlinedField";
import { useLifeViewPreference } from "../features/life/useLifeViewPreference";
import { confirmDialog } from "../lib/confirmDialog";
import { budgetAlerts } from "../features/life/finance/budgetAlerts";
import { emptyLife } from "../features/life/lists";
import { listDateReminders } from "../features/life/reminderModel";
import LifeReminders from "../features/life/LifeReminders";
import HealthWorkspace,{GoalList} from "../features/life/health/HealthWorkspace";
import {exerciseAutomationSources,shared,type HealthRecord} from "../features/life/health/model";
import {taskHealthProgress,type TaskHealthKind} from "../features/life/health/taskProgress";
import {healthEvents} from "../features/life/health/summary";
import SettlementDialog from "../features/life/finance/SettlementDialog";
import RecurringPaymentDialog from "../features/life/finance/RecurringPaymentDialog";
import { planPeople, settlementPeriods } from "../features/life/finance/settlement";
import { money } from "../features/life/finance/money";
import { recurringTerms } from "../features/life/finance/ledger";
import { FINANCE_SYNC_EVENT, financeSyncStatus, type FinanceSyncStatus } from "../features/life/finance/financeSyncStatus";
import FinanceWorkspace,{type FinanceTab} from '../features/life/finance/FinanceWorkspace';
import {isDebt} from '../features/life/finance/model';
import { automaticBilling } from '../features/life/finance/recurringWorkspace';
import { isSharedBilling } from '../features/life/finance/sharedBalance';
import { settlementPlan } from '../features/life/finance/model';
import {financeCalendarEvents} from '../features/life/finance/financeCalendar';
import type {FinanceRecord} from '../features/life/finance/model';
import CalendarMonth,{CalendarYear} from "../features/life/CalendarMonth";
import {CalendarList,CalendarPeriod,calendarWeek,type CalendarView} from '../features/life/CalendarPeriod';
import {downloadBlobFile,safeFileName} from '../lib/fileDownload';
import type {LifeCalendarEvent} from '../features/life/calendarSources';
import {scheduleOccurrence} from '../features/life/scheduleRecurrence';
import LifeOverview from '../features/life/dashboard/LifeOverview';
import {useLifeDashboard} from '../features/life/dashboard/useLifeDashboard';
import {lifeModuleIds,lifeModules,type LifeModule} from '../features/life/dashboard/model';
import LifeLists from '../features/life/LifeLists';
import type {StorageAdapter} from '../infrastructure/storage/StorageAdapter';
import {useMemo,useRef,useState,useEffect,useCallback} from 'react';
import PageCollection,{type PageActions} from './PageCollection';
import type {Page,TaskSchedulingFields} from '../lib/types';
import {navigateDictionary} from '../features/dictionary/useUnsavedDraft';
import {useLanguage} from '../lib/LanguageContext';
import {calendarEventKey,sortCalendarEvents,eventsByLocalDay,habitCalendarEvents,scheduleCalendarEvents,taskCalendarEvents,plannedTaskEvents} from '../features/life/calendarSources';
import LifeNavigation from '../features/life/LifeNavigation';
import {newScheduleEvent,ScheduleForm,SchedulePanel} from '../features/life/SchedulePanel';
import {MilestoneForm,MilestonesPanel,newMilestone} from '../features/life/Milestones';
import CalendarTaskEditor,{NewCalendarTask} from "../features/life/CalendarTaskEditor";
import TaskLinkRunner from "../features/life/TaskLinkRunner";
import { projectTaskLink } from "../features/life/taskLink";
import TaskOccurrenceEditor from "../features/life/TaskOccurrenceEditor";
import { executionHistory, statusLabels, taskSlots, type TaskExecution, type TaskSlot } from "../features/life/taskPlan";
import AddMenu from "../features/life/AddMenu";
import HabitCheckIn from "../features/life/HabitCheckIn";
import HabitsPanel,{HabitForm,HabitTrackingDialog} from '../features/life/HabitsPanel';
import type {Habit,ScheduleEvent} from '../features/life/syncRecords';
import {addDays,calendarDaysForMonth,localDateKey,localDateInput} from '../lib/todoCalendar';

import {initialLifeView,type LifeViewState} from "../features/life/navigation";
export {initialLifeView,type LifeViewState} from "../features/life/navigation";
/** Calendar/tasks share todo Pages; custom lists use their own workspace records. */
export default function TodoView({pages,onCreate,onUpdate,onDelete,onSelectPage,onRenamePage,onDuplicatePage,onAdoptTask,state:controlled,onStateChange,storage,headerIntegrated=false}:PageActions&{
 pages:Page[];onCreate:(title:string,dueDate?:number|null,fields?:TaskSchedulingFields)=>void|Promise<unknown>;onUpdate:(id:string,patch:Partial<Page>)=>void|Promise<unknown>;onDelete:(id:string)=>void;onSelectPage:(id:string)=>void;
 onAdoptTask?:(page:Page)=>void;headerIntegrated?:boolean;storage?:StorageAdapter;state?:LifeViewState;onStateChange?:(state:LifeViewState)=>void;
}){
 const {t,language}=useLanguage();const [local,setLocal]=useState(initialLifeView);
 const owner=storage?.getWorkspaceOwner?.()??null;
 const dashboard=useLifeDashboard(storage);
 const {repository}=dashboard;
 const [taskLink,setTaskLink]=useState<{slot:TaskSlot;task:{id:string;title:string}}>();
 const [healthRows,setHealth]=useState<HealthRecord[]>([]);
 const [healthFocus,setHealthFocus]=useState<string>();
 const [healthOccurrence,setHealthOccurrence]=useState<{day:string;time?:string}>();
 const [healthTask,setHealthTask]=useState<{id:string;kind:TaskHealthKind}>();
 const [finances,setFinances]=useState<FinanceRecord[]>([]);
 const [recurringPayment,setRecurringPayment]=useState<FinanceRecord<"subscription">>();
 const [financeRead,setFinanceRead]=useState<{owner:string|null;ready:boolean;error:string}>();
 const [financeCloud,setFinanceCloud]=useState<{owner:string|null;status:FinanceSyncStatus|undefined}>();
 const [financeTab,setFinanceTab]=useState<FinanceTab>();
 const [financeFocus,setFinanceFocus]=useState<string>();
 const [financeDate,setFinanceDate]=useState<string>();
 const [calendarSettlement,setCalendarSettlement]=useState<{id:string;person:string;day:string}>();
 const [occurrence,setOccurrence]=useLifeViewPreference<string|undefined>(owner,"calendar.occurrence",undefined);
 const [events,setEvents]=useState<ScheduleEvent[]>([]);
 const [executions,setExecutions]=useState<TaskExecution[]>([]);
 const [instanceEditor,setInstanceEditor]=useLifeViewPreference<{id:string; slot?:TaskSlot}|undefined>(owner,"calendar.instanceEditor",undefined);
 const [habits,setHabits]=useState<Habit[]>([]);
 const [eventEditor,setEventEditor]=useLifeViewPreference<ScheduleEvent|undefined>(owner,"calendar.eventEditor",undefined);
 const [eventError,setEventError]=useState('');
 const preferenceKey='nexus-life-calendar';
 const [calendarPreferences,setCalendarPreferences]=useState<{view?:CalendarView}>({});
 useEffect(()=>{
  const frame=requestAnimationFrame(()=>{
   try {
    const raw=localStorage.getItem(preferenceKey);
    if(raw) {
     const stored=JSON.parse(raw);
     if(stored&&['year','month','week','day','list',undefined].includes(stored.view))setCalendarPreferences({view:stored.view});
    }
   } catch { /* Storage may be unavailable in private browsing. */ }
  });
  return ()=>cancelAnimationFrame(frame);
 },[]);
 const rememberCalendar=(preferences:typeof calendarPreferences)=>{
  setCalendarPreferences(preferences);
  try { localStorage.setItem(preferenceKey,JSON.stringify(preferences)); }
  catch { /* Keep the preference for this visit. */ }
 };

 const filterPopover=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const outside=(event:PointerEvent)=>{
   const panel=filterPopover.current;
   if(panel?.open&&!panel.contains(event.target as Node))panel.open=false;
  };
  const escape=(event:KeyboardEvent)=>{
   const panel=filterPopover.current;
   if(event.key==='Escape'&&panel?.open){panel.open=false;panel.querySelector('summary')?.focus();}
  };
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[]);
 const [calendarFilter,setCalendarFilter]=useLifeViewPreference(owner,'calendar.filter','all');
 const [sources,setSources]=useLifeViewPreference(owner,'calendar.sources',{tasks:true,schedule:true,milestones:true,habits:true,finance:true,health:true});
 const settlementSeries=finances.find(row=>row.kind==='subscription'&&row.id===calendarSettlement?.id&&row.workspace_owner_id===owner);
 const financePrivacyKey='nexus-life-finance-hide:'+JSON.stringify(owner);
 const [financeHide,setFinanceHide]=useState(()=>{
  try{return localStorage.getItem(financePrivacyKey)==='true';}catch{return false;}
 });
 const rememberFinanceHide=(hide:boolean)=>{
  setFinanceHide(hide);
  try{localStorage.setItem(financePrivacyKey,String(hide));}catch{/* Keep the setting for this visit. */}
 };
 const [reminderLists,setReminderLists]=useState(emptyLife);
 const [automationSourcesOwner,setAutomationSourcesOwner]=useState<string|null|undefined>(undefined);
 const [listFocus,setListFocus]=useState<string>();
 useEffect(()=>{
  if(!repository)return;
  let active=true,sequence=0;
  const load=()=>{
   const request=++sequence;
   const finance=repository.readFinance();
   void finance.then(rows=>{if(active&&request===sequence){setFinances(rows);setFinanceRead({owner,ready:true,error:""});setFinanceCloud({owner,status:financeSyncStatus(owner)});}}).catch(error=>{if(active&&request===sequence)setFinanceRead({owner,ready:false,error:error instanceof Error?error.message:String(error)});});
   void Promise.all([repository.readSchedule(),repository.readHabits(),finance,repository.readHealth(),repository.read(),repository.readTaskExecutions()]).then(([rows,habits,,health,lists,executions])=>{
    if(active&&request===sequence){setAutomationSourcesOwner(owner);setReminderLists(lists);setExecutions(executions);setHealth(health);setEvents(rows);setHabits(habits);setEventError('');}
   }).catch(error=>{if(active&&request===sequence)setEventError(String(error.message));});
  };
  load();
  window.addEventListener('nexus-workspace-changed',load);
  window.addEventListener('nexus-workspace-refreshed',load);
   window.addEventListener('nexus-workspace-refresh-request',load);
  const cloudChanged=()=>{const status=financeSyncStatus(owner);if(status?.state!=='ready'||status.writeError)setFinanceCloud({owner,status});else load();};
  window.addEventListener(FINANCE_SYNC_EVENT,cloudChanged);
  return()=>{active=false;window.removeEventListener('nexus-workspace-changed',load);window.removeEventListener('nexus-workspace-refreshed',load);window.removeEventListener('nexus-workspace-refresh-request',load);window.removeEventListener(FINANCE_SYNC_EVENT,cloudChanged);};
 },[owner,repository]);
 const [quickList,setQuickList]=useState(false);
 const enabled=lifeModuleIds.filter(module=>!dashboard.config.hiddenModules.includes(module)&&(!['lists','schedule','milestones','habits','finance','health'].includes(module)||storage));
 const [newTask,setNewTask]=useLifeViewPreference<'regular'|'tracked'|undefined>(owner,"calendar.newTask",undefined);
 const [taskEditor,setTaskEditor]=useLifeViewPreference<string|undefined>(owner,"calendar.taskEditor",undefined);
 const [planningCollapsed,setPlanningCollapsed]=useState<Record<string,boolean>>({});
 const [planningDraft,setPlanningDraft]=useState<Record<string,string>>({});
 const [planningDrag,setPlanningDrag]=useState<string>();
 const [planningBusy,setPlanningBusy]=useState(false);
 const [achievementTask,setAchievementTask]=useState<string>();
 const [trackedTask,setTrackedTask]=useState<{id:string;date:Date}>();
 const [habitEditor,setHabitEditor]=useState<Habit>();
 const original=controlled??local;
 const legacy=['schedule','milestones','tasks','habits'].includes(original.tab)?original.tab as 'schedule'|'milestones'|'tasks'|'habits':undefined;
 const stored=legacy?{...original,tab:'calendar' as const,calendarView:'list' as const,calendarManager:legacy}:original.tab==='timer'?{...original,tab:'overview' as const}:original;
 const state=stored.tab==='overview'||stored.tab==='records'||stored.tab==='planning'||enabled.includes(stored.tab)||stored.tab==='calendar'&&enabled.some(id=>['schedule','milestones','tasks','habits'].includes(id))?stored:{...stored,tab:'overview' as const},change=(patch:Partial<LifeViewState>)=>{const next={...state,...patch};if(patch.tab&&patch.tab!==state.tab){next.scrollByTab={...state.scrollByTab,[state.tab]:scroller.current?.scrollTop??state.scroll};next.scroll=state.scrollByTab?.[patch.tab]??0;}if(onStateChange)onStateChange(next);else setLocal(next);};
 const manager=state.calendarManager??(!dashboard.config.hiddenModules.includes('tasks')?'tasks':!dashboard.config.hiddenModules.includes('schedule')?'schedule':'milestones');
 const setManager=(calendarManager:LifeViewState['calendarManager'])=>change({calendarManager});
 const scroller=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(scroller.current)scroller.current.scrollTop=state.scroll;},[state.tab,state.scroll]);
 const [,refreshCivilDay]=useState(0);
 useEffect(()=>{
  let timer: number;
  let lastDay=localDateInput(new Date());
  const refresh=()=>{
   window.clearTimeout(timer);
   const now=new Date();
   const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
   const day=localDateInput(now);
   if(day!==lastDay){lastDay=day;refreshCivilDay(value=>value+1);}
   timer=window.setTimeout(refresh,Math.min(midnight.getTime()-now.getTime()+50,60_000));
  };
  const resume=()=>{if(document.visibilityState==="visible")refresh();};
  refresh();
  document.addEventListener("visibilitychange",resume);
  window.addEventListener("focus",resume);
  return ()=>{
   window.clearTimeout(timer);
   document.removeEventListener("visibilitychange",resume);
   window.removeEventListener("focus",resume);
  };
 },[]);
 const selected=new Date(state.date);selected.setHours(0,0,0,0);
 const month=new Date(state.month),today=new Date();today.setHours(0,0,0,0);
 const todos=useMemo(()=>pages.filter(p=>p.kind==='todo'&&!p.deleted_at).sort((a,b)=>(a.due_date??Infinity)-(b.due_date??Infinity)||a.id.localeCompare(b.id)),[pages]);
 const adoptedHabits=new Set(todos.flatMap(task=>task.task_plan?.legacyHabitId?[task.task_plan.legacyHabitId]:[]));
 const legacyHabits=habits.filter(habit=>!adoptedHabits.has(habit.id));
 const trackedPages=todos.filter(task=>!task.task_plan?.retired&&task.task_plan?.segments.some(segment=>segment.settings.tracking));
 const trackedReferences=[...legacyHabits,...trackedPages,
  ...todos.filter(task=>task.task_plan?.retired&&task.task_plan.legacyHabitId)];
 const createSchedule=(slot?:Date)=>{setOccurrence(undefined);setEventEditor(newScheduleEvent(owner,slot??selected,!!slot));};
 const createMilestone=()=>{setOccurrence(undefined);setEventEditor(newMilestone(owner,selected));};
 const openModule=(tab:LifeModule,quick=false)=>{

  navigateDictionary(()=>{
   setQuickList(tab==='lists'&&quick);
   if(tab==='tasks'&&quick)setNewTask('regular');
   if(tab==='health'){setHealthOccurrence(undefined);setHealthTask(undefined);setHealthFocus(quick?'new-water':undefined);}
   if(tab==='finance'){setFinanceDate(undefined);setFinanceTab(quick?'transaction':undefined);setFinanceFocus(quick?'new-transaction':undefined);}
   if(tab==='schedule'&&quick){setOccurrence(undefined);setEventEditor(newScheduleEvent(owner,state.tab==='overview'?today:selected));}
   if(tab==='milestones'&&quick){setOccurrence(undefined);setEventEditor(newMilestone(owner,state.tab==='overview'?today:selected));}
   if(['schedule','milestones','tasks','habits'].includes(tab)) {
     if(tab==='habits'&&quick&&repository)setNewTask('tracked');
    change({tab:'calendar',...(!quick?{calendarView:'list' as const,calendarManager:tab as LifeViewState['calendarManager']}:{ }),scroll:0});
   } else if(tab!=='timer')change({tab,scroll:0});
  });
 };
 const tasksHidden=dashboard.config.hiddenModules.includes('tasks');
 const scheduleHidden=dashboard.config.hiddenModules.includes('schedule');
 const milestonesHidden=dashboard.config.hiddenModules.includes('milestones');
 const habitsHidden=dashboard.config.hiddenModules.includes('habits');
 const appointments=useMemo(()=>events.filter(event=>!event.milestone),[events]);
 const milestones=useMemo(()=>events.filter(event=>!!event.milestone),[events]);
 const healthHidden=dashboard.config.hiddenModules.includes('health');
 const health=healthRows.filter(row=>row.workspace_owner_id===owner);
 const healthSettings=health.find(row=>row.kind==='privacy')?.data;
 const visibleHealth=healthHidden?[]:shared(health,healthSettings??{});
 const financeHidden=dashboard.config.hiddenModules.includes('finance');
 const view=state.calendarView??calendarPreferences.view??'month';
 const dateValue=selected.getTime();
 const gridAnchor=new Date(dateValue);
 const calendarMonths=view==='year'?Array.from({length:12},(_,index)=>new Date(month.getFullYear(),index,1)):[];
 const gridDays=state.tab==='planning'?Array.from({length:31},(_,index)=>addDays(selected,index)):view==='year'?calendarMonths.flatMap(first=>calendarDaysForMonth(first).filter(date=>date.getMonth()===first.getMonth()))
  :view==="list"?Array.from({length:31},(_,index)=>addDays(new Date(state.calendarListStart??dateValue),index))
  :view==="month"?calendarDaysForMonth(month):view==="week"?calendarWeek(gridAnchor):[gridAnchor];
 const calendarTodos=useMemo(()=>tasksHidden||(!sources.tasks&&state.tab!=='planning')?[]:todos,[tasksHidden,sources.tasks,todos,state.tab]);
 const executionByTask=new Map<string,TaskExecution[]>();
 for(const row of executions) {
  const entries=executionByTask.get(row.task_id)??[];
  entries.push(row);executionByTask.set(row.task_id,entries);
 }
 const todayInput=localDateInput(today);
 const linkSources={health:healthHidden?[]:health,finance:financeHidden?[]:finances};
 const projectHealth=(taskId:string,slot:TaskSlot)=>slot.settings.action?projectTaskLink(linkSources,taskId,slot,todayInput):
  healthHidden?slot:taskHealthProgress(health,healthSettings??{},taskId,slot,todayInput);
 const recordTaskHealth=(id:string,kind:TaskHealthKind,day:string)=>{
  setInstanceEditor(undefined);setHealthFocus(undefined);setHealthOccurrence({day});setHealthTask({id,kind});
  change({tab:'health',scroll:0});
 };
 const gridFirst=localDateInput(addDays(gridDays[0],-1)),gridLast=localDateInput(addDays(gridDays.at(-1)!,1));
 const slots=state.tab==='calendar'||state.tab==='planning'?calendarTodos.flatMap(task=>task.task_plan&&!task.task_plan.retired
  ?taskSlots(task.task_plan,executionByTask.get(task.id)??[],gridFirst,gridLast,Date.now(),slot=>projectHealth(task.id,slot)).map(slot=>({task,slot})):[]):[];
 const plannedEvents=plannedTaskEvents(slots);
 const passedFilter=(item:LifeCalendarEvent)=>calendarFilter==='all'||(calendarFilter==='once'?!item.recurring:
  calendarFilter==='recurring'?!!item.recurring:item.source==='habits'||!!item.tracking);
 const flexibleTasks=slots.filter(({slot})=>slot.settings.recurrence.mode==='flexible'&&slot.day<=localDateInput(selected)
  &&slot.through>=localDateInput(selected)&&calendarFilter!=='once'&&(calendarFilter!=='tracked'||slot.settings.tracking));
 const activeTask=instanceEditor?todos.find(task=>task.id===instanceEditor.id):undefined;
 const activeSlot=instanceEditor?.slot && (slots.find(({task,slot})=>task.id===activeTask?.id&&slot.key===instanceEditor.slot?.key)?.slot??instanceEditor.slot);
 const openTaskEditor=(id:string)=>{
  const task=todos.find(row=>row.id===id);
  if(task?.task_plan)setInstanceEditor({id});
  else setTaskEditor(id);
 };
 const dates=eventsByLocalDay(state.tab==='calendar'||state.tab==='planning'?[
  ...taskCalendarEvents(calendarTodos),
  ...plannedEvents,
  ...(!scheduleHidden&&(sources.schedule||state.tab==='planning')?scheduleCalendarEvents(appointments,gridDays):[]),
  ...(!milestonesHidden&&(sources.milestones||state.tab==='planning')?scheduleCalendarEvents(milestones,gridDays):[]),
  ...(!tasksHidden&&(sources.tasks||state.tab==='planning')&&!habitsHidden&&(sources.habits||state.tab==='planning')?habitCalendarEvents(legacyHabits,gridDays,new Date()):[]),
  ...(!healthHidden&&sources.health?healthEvents(health,gridDays,healthSettings??{}):[]),
  ...(!financeHidden&&sources.finance?financeCalendarEvents(finances,gridDays):[]),
 ].filter(item=>state.tab==='planning'?['tasks','taskStart','schedule','milestones','habits'].includes(item.source):passedFilter(item)):[],gridDays);
 const todayKey=localDateKey(today),dayKey=localDateKey(selected);
 const dailyItems=sortCalendarEvents(dates.get(dayKey)??[]);
 const sectionLabel=(tab:LifeModule|'overview'|'records'|'planning')=>tab==='planning'?(language==='en'?'Planning':'規劃'):tab==='overview'?(language==='en'?'Today':'今日'):tab==='records'?(language==='en'?'Life records':'生活紀錄'):tab==='calendar'?(language==='en'?'Calendar':'行事曆'):tab==='finance'&&language==='en'?'Finance':tab==='health'&&language==='en'?'Health':tab==='schedule'||tab==='timer'||tab==='milestones'||tab==='habits'||tab==='finance'||tab==='health'?lifeModules[tab].label:t('life.'+tab);
 const filtered=state.tab==='calendar'&&view==='list'&&(manager==='tasks'||manager==='habits')?todos.filter(p=>{
  if(p.task_plan) {
   if(!(p.title+" "+p.task_plan.segments.at(-1)?.settings.notes).toLocaleLowerCase().includes(state.query.toLocaleLowerCase().trim()))return false;
   if(state.filter==='all')return true;
   if(p.task_plan.retired)return false;
   const history=executionHistory(p.task_plan,executionByTask.get(p.id)??[],todayInput,slot=>projectHealth(p.id,slot));
   if(state.filter==='overdue')return history.some(slot=>!slot.settings.tracking
    &&(slot.status==='pending'||slot.status==='partial')&&(slot.dueAt==null?slot.through<todayInput:slot.dueAt<Date.now()));
   if(state.filter==='completed')return history.some(slot=>slot.status==='complete');
   if(state.filter==='today')return history.some(slot=>slot.day<=todayInput&&slot.through>=todayInput);
   if(state.filter==='undated')return p.task_plan.segments.some(segment=>segment.settings.dueAt==null);
   return taskSlots(p.task_plan,executionByTask.get(p.id)??[],todayInput,localDateInput(addDays(today,366)))
    .some(slot=>slot.day>todayInput);
  }
  const date=p.due_date==null?null:new Date(p.due_date);
  const match=state.filter==='all'||(state.filter==='undated'?p.due_date==null:state.filter==='overdue'?!p.completed&&p.due_date!=null&&p.due_date<today.getTime():state.filter==='completed'?!!p.completed:state.filter==='today'?!!date&&localDateKey(date)===todayKey:!p.completed&&p.due_date!=null&&p.due_date>=new Date(today.getFullYear(),today.getMonth(),today.getDate()+1).getTime());
  return match&&(p.title+' '+p.content_text).toLocaleLowerCase().includes(state.query.toLocaleLowerCase().trim());
 }):[];
 const open=(id:string)=>navigateDictionary(()=>{change({scroll:scroller.current?.scrollTop??0});onSelectPage(id);});
 const readAutomationRuns=useCallback(()=>repository?.readAutomationRuns()??Promise.resolve([]),[repository]);
 const executeAutomation=useCallback((occurrence:import("../features/life/reminderModel").Reminder,rule:import("../features/life/reminderModel").ReminderRule)=>repository!.executeRule(occurrence,rule),[repository]);
 const reminderDays=state.tab==="overview"?Array.from({length:31},(_,offset)=>addDays(today,offset)):[];
 const nativeRuleHabits:Habit[]=state.tab!=="overview"?[]:trackedPages.flatMap(task=>{
  const settings=task.task_plan?.segments.at(-1)?.settings;
  if(!settings)return [];
  const quantities=Object.fromEntries((executionByTask.get(task.id)??[]).filter(row=>row.status==="complete")
   .map(row=>[row.day,settings.goal.target]));
  return [{id:task.id,title:task.title,workspace_owner_id:owner,revision:task.revision,created_at:task.created_at,
   updated_at:task.updated_at,deleted_at:null,started_on:settings.anchor,goal:settings.goal.target,quantities,
   cadence:settings.recurrence.mode==="flexible"?settings.recurrence.period:"daily"}];
 });
 const reminderEvents=state.tab==="overview"?[
  ...(!scheduleHidden?scheduleCalendarEvents(appointments,reminderDays):[]),
  ...(!milestonesHidden?scheduleCalendarEvents(milestones,reminderDays):[]),
  ...(!habitsHidden?habitCalendarEvents(legacyHabits,[today],today):[]),
  ...(!tasksHidden?plannedTaskEvents(todos.flatMap(task=>task.task_plan&&!task.task_plan.retired
   ?taskSlots(task.task_plan,executionByTask.get(task.id)??[],todayInput,localDateInput(addDays(today,30)))
    .filter(slot=>slot.status==="pending"||slot.status==="partial").map(slot=>({task,slot})):[])):[]),
  ...(!financeHidden?financeCalendarEvents(finances,reminderDays):[]),
  ...(!healthHidden?healthEvents(health,reminderDays,healthSettings??{}):[]),
 ].filter(event=>!event.completed):[];
 const reminderSource={schedule:"行程",milestones:"重要日期",habits:"習慣",finance:"財務",health:"健康",tasks:"待辦",taskStart:"待辦"};
 const reminderId=(event:LifeCalendarEvent)=>JSON.stringify([event.source,event.sourceId,event.date,event.occurrence??""]);
 const listReminders=state.tab==="overview"&&!dashboard.config.hiddenModules.includes("lists")?
   listDateReminders(reminderLists,localDateInput(today),localDateInput(addDays(today,30))):[];
 const calendarListReminders=state.tab==="calendar"&&view==="list"&&!dashboard.config.hiddenModules.includes("lists")
  ?listDateReminders(reminderLists,localDateInput(gridDays[0]),localDateInput(gridDays.at(-1)!)):[];
 const currentLists=new Set(reminderLists.life_lists.filter(list=>list.deleted_at==null).map(list=>list.id));
 const dayKeyForBudget=localDateInput(today);
 const budgets=state.tab==="overview"&&!financeHidden?budgetAlerts(finances,dayKeyForBudget):[];
 const reminderItems=[
  ...budgets.filter(row=>row.percent>=100).map(row=>({id:"budget:"+row.id,title:row.title+" · 已達預算",day:dayKeyForBudget,source:"財務",priority:2})),
  ...listReminders,
  ...reminderEvents.map(event=>({id:reminderId(event),title:event.title,day:localDateInput(new Date(event.date)),source:reminderSource[event.source],priority:1})),
  ...(!tasksHidden?todos.flatMap(task=>!task.task_plan&&!task.completed&&task.due_date!=null?[{id:"task:"+task.id,title:task.title,day:localDateInput(new Date(task.due_date)),source:"待辦",priority:task.due_date<today.getTime()?2:1}]:[]):[]),
 ];
 const collection=(items:Page[],key:string)=><PageCollection pages={items} initialView="list" initialSort="due_date" initialAscending viewStorageKey={key} sortOptions={['due_date','updated_at','title','created_at']} onSelectPage={openTaskEditor} onRenamePage={onRenamePage} onDuplicatePage={onDuplicatePage} onDeletePage={id=>todos.find(task=>task.id===id)?.task_plan?openTaskEditor(id):onDelete(id)} leadingControl={item=>!item.task_plan&&<input aria-label={t('ui.completeTask',{name:item.title})} type="checkbox" checked={!!item.completed} onChange={event=>onUpdate(item.id,{completed:event.target.checked})}/>}/>;
 const setDate=(date:Date)=>change({date:date.getTime(),month:new Date(date.getFullYear(),date.getMonth(),1).getTime(),calendarListStart:undefined,scroll:0});
 const selectCalendarDate=(date:Date)=>change({date:date.getTime(),calendarListStart:view==='list'?state.calendarListStart??dateValue:undefined});
 const openEvent=(event:LifeCalendarEvent)=>{
  if(event.source==='health'){
   setHealthFocus(event.sourceId);setHealthTask(undefined);
   setHealthOccurrence({day:localDateInput(new Date(event.date)),time:event.occurrence});
   change({tab:'health',scroll:0});return;
  }
  if(event.source==='finance'){
   const row=finances.find(item=>item.id===event.sourceId);
   if(!row)return;
   setFinanceTab(row.kind==='subscription'?'subscription':row.kind==='transaction'?'transaction':row.kind==='goal'?'goal':row.kind==='account'?(isDebt(row.payload.type)?'debt':'account'):row.kind==='asset'&&row.payload.type==='liability'?'debt':'account');
   setFinanceFocus(row.id);
   setFinanceDate(row.kind==='subscription'&&!event.completed?localDateInput(new Date(event.date)):undefined);
   change({tab:'finance',scroll:0});
   return;
  }
  if(event.source==='habits'){setTrackedTask({id:event.sourceId,date:new Date(event.date)});return;}
  if(event.source==='tasks'||event.source==='taskStart'){
   if(event.taskSlot)setInstanceEditor({id:event.sourceId,slot:event.taskSlot});
   else openTaskEditor(event.sourceId);
   return;
  }
  const row=events.find(item=>item.id===event.sourceId);
  if(row){setOccurrence(event.occurrence);setEventEditor(row);}
 };
 const financeItemActions=(item:LifeCalendarEvent)=>{
  if(item.source!=='finance'||item.completed||!repository)return null;
  const series=finances.find(row=>row.kind==='subscription'&&row.id===item.sourceId);
  const day=localDateInput(new Date(item.date));
  if(series?.kind!=='subscription')return null;
  const legacy=settlementPlan(series);
  if(legacy.payload.participants?.length){
   const participants=planPeople(legacy.payload).flatMap(person=>{
    const period=settlementPeriods(legacy,finances,todayInput,person).find(period=>period.date===day);
    return period?[{person,remaining:period.remaining}]:[];
   });
   if(participants.length)return <ul className="mt-2 space-y-1">
    {participants.map(({person,remaining})=><li key={person}>
     <button type="button" className={button} onClick={()=>setCalendarSettlement({id:series.id,person,day})}>
      {legacy.payload.type==='income'?'收款':'付款'} · {person} · {financeHide?'••••':money(remaining,series.payload.currency)}
     </button>
    </li>)}
   </ul>;
  }
  if(series.payload.participants?.length||series.payload.state!=='active'||day<series.payload.next)return null;
  const terms=recurringTerms(series.payload,day);
  const due=day===series.payload.next&&day<=todayInput&&!automaticBilling(series.payload);
  const label=(terms.type??'expense')==='expense'||isSharedBilling(series.payload)?'確認扣款':'確認入帳';
  return <div className="flex flex-wrap gap-1 pl-2">
   {(due?[label,'跳過本期'] as const:['跳過本期'] as const).map(action=><button key={action} type="button" className={button}
    onClick={async()=>{
     if(action===label&&(!isSharedBilling(series.payload)||series.payload.sharedBalance?.payTotal)){
      setRecurringPayment(series);return;
     }
     if(!await confirmDialog({title:action,message:day+' · '+terms.title}))return;
     try{
      if(action===label){
       if(isSharedBilling(series.payload))await repository.chargeSharedBalance(series,todayInput);
       else setRecurringPayment(series);
      }
      else await repository.skipRecurringFinance(series,day);
     }catch(error){setEventError(error instanceof Error?error.message:String(error));}
    }}>{action}</button>)}
  </div>;
 };
 const movePeriod=(direction:number)=>{
  if(view==='year'||view==='month'){
   const target=new Date(month.getFullYear(),(view==='year'?selected.getMonth():month.getMonth())+direction*(view==='year'?12:1),1);
   const last=new Date(target.getFullYear(),target.getMonth()+1,0).getDate();
   change({month:target.getTime(),date:new Date(target.getFullYear(),target.getMonth(),Math.min(selected.getDate(),last)).getTime(),scroll:0});
  }
  else setDate(addDays(view==='list'?new Date(state.calendarListStart??dateValue):selected,direction*(view==='week'?7:view==='list'?31:1)));
 };
 const completeCalendarItem=(item:LifeCalendarEvent)=>{
  if(item.taskSlot&&repository){
   const task=todos.find(row=>row.id===item.sourceId);
   if(task&&(item.taskSlot.settings.action||!item.taskSlot.record&&item.taskSlot.amount>0)){setInstanceEditor({id:task.id,slot:item.taskSlot});return;}
   if(task)void repository.saveTaskExecution(task,item.taskSlot,item.completed?'pending':'complete',item.taskSlot.amount)
    .catch(error=>setEventError(String(error)));
  } else void onUpdate(item.sourceId,{completed:!item.completed});
 };
 const adjustSchedule=async(item:LifeCalendarEvent,starts_at:number,ends_at:number)=>{
  const row=appointments.find(event=>event.id===item.sourceId);
  if(!row||!repository)return;
  const format=new Intl.DateTimeFormat(language,{dateStyle:'short',timeStyle:'short'});
  if(!await confirmDialog({title:'調整行程時間',message:row.title+' · '+format.format(starts_at)+' – '+format.format(ends_at),confirmLabel:'儲存時間'}))return;
  try {
   if(row.repeat_rule&&item.occurrence){
    const original=scheduleOccurrence(row,item.occurrence)?.event;
    if(!original)return;
    const {title,all_day,category,notes}=original;
    const overrides={...row.repeat_rule.overrides,[item.occurrence]:{title,all_day,category,notes,starts_at,ends_at}};
    await repository.saveSchedule({...row,repeat_rule:{...row.repeat_rule,overrides}});
   } else await repository.saveSchedule({...row,starts_at,ends_at});
  } catch(error){setEventError(String(error));}
 };
 const uploadFinanceFile=storage?.createAttachment?async(file:File)=>{
  if(file.size>10*1024*1024)throw Error('交易附件最多 10 MiB');
  const saved=await storage.createAttachment!({kind:'file',name:file.name,mime_type:file.type||'application/octet-stream',size_bytes:file.size});
  await storage.attachBinary(saved.id,file);
  return saved.id;
 }:undefined;
 const downloadFinanceFile=storage?async(id:string)=>{
  const file=await storage.getAttachment(id),blob=await storage.readBinary(id);
  if(!file||!blob)throw Error('附件尚未同步到此裝置');
  downloadBlobFile(safeFileName(file.name),blob);
 }:undefined;
 const achievementButton=(id:string)=>{
  const task=todos.find(row=>row.id===id);
  if(!task?.task_plan?.segments.at(-1)?.settings.tracking)return null;
  const history=executionHistory(task.task_plan,executionByTask.get(id)??[],todayInput,slot=>projectHealth(id,slot));
  let streak=0;
  for(const slot of history){if(slot.day>todayInput||slot.status==='skipped'||slot.through>=todayInput&&slot.status!=='complete'&&slot.status!=='missed')continue;streak=slot.status==='complete'?streak+1:0;}
  return <button type="button" className="shrink-0 text-sm font-medium text-amber-600" aria-label={task.title+' 成就紀錄'} onClick={()=>setAchievementTask(id)}>♨ {streak} 次</button>;
 };
 const movablePlanningTask=(id:string)=>todos.find(task=>task.id===id&&!task.task_plan&&!task.task_repeat&&task.task_start_at==null);
 const planningParent=(task:Page|undefined):string|undefined=>{
  const value=(task?.content_json as {planningParent?:unknown}|undefined)?.planningParent;
  return typeof value==='string'?value:undefined;
 };
 const changePlanningParent=async(id:string,parent:string|undefined,day:Date)=>{
  const task=movablePlanningTask(id);if(!task||planningBusy)return;
  const children=todos.filter(row=>planningParent(row)==='task:'+id);
  if(parent?.startsWith('task:')){
   const target=movablePlanningTask(parent.slice(5));
   if(!target||target.id===id||children.length||task.task_steps?.length||planningParent(target)?.startsWith('task:'))return;
  }
  setPlanningBusy(true);
  try{await onUpdate(id,{due_date:day.getTime(),content_json:{...task.content_json,planningParent:parent??null}});
   for(const child of children)await onUpdate(child.id,{due_date:day.getTime()});
  }catch(error){setEventError(String(error));}finally{setPlanningBusy(false);setPlanningDrag(undefined);}
 };
 const movePlanningTask=async(id:string,day:Date,target?:string)=>{
  const task=movablePlanningTask(id);if(!task||id===target||planningBusy)return;
  const peers=todos.filter(row=>row.id!==id&&movablePlanningTask(row.id)&&!planningParent(row)&&row.due_date!=null&&localDateKey(new Date(row.due_date))===localDateKey(day)).sort((a,b)=>(a.sort_order??0)-(b.sort_order??0)||a.id.localeCompare(b.id));
  const index=target?peers.findIndex(row=>row.id===target):-1;
  peers.splice(index<0?peers.length:index,0,task);
  setPlanningBusy(true);
  try{for(let i=0;i<peers.length;i++){const row=peers[i];const patch:Partial<Page>={sort_order:(i+1)*1024};if(row.id===id){patch.due_date=day.getTime();patch.content_json={...row.content_json,planningParent:null};}await onUpdate(row.id,patch);}
   for(const child of todos.filter(row=>planningParent(row)==='task:'+id))await onUpdate(child.id,{due_date:day.getTime()});
  }catch(error){setEventError(String(error));}finally{setPlanningBusy(false);setPlanningDrag(undefined);}
 };
 const achievementPage=todos.find(row=>row.id===achievementTask);
 const button='min-h-11 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm hover:bg-zinc-500/10';
 return <main data-life-workspace data-finance-workspace={state.tab==="finance"? "":undefined} className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--color-editor-bg)] text-[var(--color-text)]">
  {!headerIntegrated&&<header className="shrink-0 border-b border-[var(--color-border)] px-4 py-2"><h1 className="text-2xl font-semibold">{t(state.tab==="finance"?"ui.feature.finance":"life.title")}</h1></header>}
  <div className="life-layout">
   {state.tab!=="finance"&&<LifeNavigation enabled={enabled} active={state.tab} title={t('life.title')} navigationLabel={t('life.sections')} mobileLabel={language==='en'?'Life navigation':'生活主要導覽'} label={sectionLabel} open={tab=>
    tab==='overview'||tab==='records'||tab==='planning'?navigateDictionary(()=>change({tab,calendarManager:undefined,scroll:0})):openModule(tab)}/>}
   <div ref={scroller} id="life-content" role="tabpanel" aria-label={sectionLabel(state.tab)} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
    <div className={state.tab==='calendar'?'min-w-0 space-y-2':'mx-auto max-w-7xl space-y-4'}>
     {achievementPage?.task_plan&&<TaskAchievements title={achievementPage.title} history={executionHistory(achievementPage.task_plan,executionByTask.get(achievementPage.id)??[],todayInput,slot=>projectHealth(achievementPage.id,slot))} close={()=>setAchievementTask(undefined)}/>}
     {eventError&&<p role="alert">{eventError}</p>}
     {recurringPayment&&repository&&recurringPayment.workspace_owner_id===owner&&<RecurringPaymentDialog key={recurringPayment.id+recurringPayment.payload.next} row={recurringPayment} records={finances.filter(row=>row.workspace_owner_id===owner)} repository={repository} close={()=>setRecurringPayment(undefined)}/>}
     {taskLink&&repository&&<TaskLinkRunner {...taskLink} owner={owner} sources={linkSources}
      hideAmounts={financeHide} repository={repository} close={()=>setTaskLink(undefined)}/>}
     {!taskLink&&activeTask?.task_plan&&repository&&<TaskOccurrenceEditor key={activeTask.id+":"+(activeSlot?.key??"")}
      page={activeTask} slot={activeSlot} executions={executionByTask.get(activeTask.id)??[]} repository={repository}
      update={onUpdate} sources={linkSources} runLink={slot=>setTaskLink({slot,task:activeTask})} project={slot=>projectHealth(activeTask.id,slot)} recordHealth={!healthHidden?recordTaskHealth:undefined} close={()=>setInstanceEditor(undefined)}/>}
     {taskEditor&&todos.find(task=>task.id===taskEditor)&&<CalendarTaskEditor key={taskEditor} page={todos.find(task=>task.id===taskEditor)!} update={onUpdate} remove={onDelete} close={()=>setTaskEditor(undefined)} open={()=>open(taskEditor)}/>}
     {repository&&eventEditor&&(eventEditor.milestone
      ?<MilestoneForm key={eventEditor.id+":"+(occurrence??"")} occurrence={occurrence} initial={eventEditor} repository={repository} close={()=>setEventEditor(undefined)}/>
      :<ScheduleForm key={eventEditor.id+":"+(occurrence??"")} occurrence={occurrence} initial={eventEditor} repository={repository} close={()=>setEventEditor(undefined)}/>)}
     {state.tab==='health'&&repository?<HealthWorkspace key={JSON.stringify([owner,healthFocus,healthOccurrence,healthTask])} rows={health} owner={owner} day={healthOccurrence?.day??(healthFocus||healthTask?localDateInput(selected):todayInput)} plannedTime={healthOccurrence?.time} taskFocus={healthTask} planExercise={tasksHidden?undefined:day=>{
      const date=new Date(day+'T00:00:00');setNewTask('tracked');
      change({tab:'calendar',calendarManager:undefined,date:date.getTime(),month:new Date(date.getFullYear(),date.getMonth(),1).getTime(),scroll:0});
     }} tasks={tasksHidden?[]:todos} habits={habitsHidden?[]:trackedReferences} repository={repository} taskOpen={open} focused={healthFocus}/>:state.tab==='finance'&&repository?<FinanceWorkspace key={(financeFocus??'finance')+':'+(financeDate??'')} requested={financeTab} focusId={financeFocus} focusDate={financeDate}
      records={finances.filter(row=>row.workspace_owner_id===owner)} localReady={financeRead?.owner===owner&&financeRead?.ready===true} localError={financeRead?.owner===owner?financeRead?.error??"":""} cloudStatus={financeCloud?.owner===owner?financeCloud?.status:financeSyncStatus(owner)} onRetry={()=>window.dispatchEvent(new Event("nexus-workspace-refresh-request"))} repository={repository} owner={owner} selectedMonth={state.financeMonth} onMonthChange={financeMonth=>change({financeMonth})} hideAmounts={financeHide} onHideChange={rememberFinanceHide} anchor={today} upload={uploadFinanceFile} download={downloadFinanceFile}/>:state.tab==='lists'&&storage?<LifeLists key={listFocus??""} storage={storage} initialListId={listFocus} startCreating={quickList}
       relations={[
        ...(!tasksHidden?todos.map(task=>({kind:"task" as const,id:task.id,title:task.title})):[]),
        ...(!scheduleHidden?appointments.map(event=>({kind:"schedule" as const,id:event.id,title:event.title})):[]),
        ...(!milestonesHidden?milestones.map(event=>({kind:"milestone" as const,id:event.id,title:event.title})):[]),
       ]}
       openRelation={target=>{
        if(target.kind==="task"){open(target.id);return;}
        const event=events.find(row=>row.id===target.id);
        if(event){setOccurrence(undefined);setEventEditor(event);}
       }}/>:<>
     {state.tab==='records'&&<section aria-label="生活紀錄" className="space-y-4">
       <header><h2 className="text-xl font-semibold">生活紀錄</h2><p className="text-sm opacity-75">選擇要查看或管理的既有生活資料。</p></header>
       <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{enabled.filter(module=>module!=="finance"&&module!=="calendar"&&module!=="health").map(module=>
         <button key={module} type="button" className="min-h-14 rounded-xl border border-[var(--color-border)] p-4 text-left hover:bg-zinc-500/10"
           onClick={()=>openModule(module)}>{lifeModules[module].label}<span className="mt-1 block text-sm opacity-70">{lifeModules[module].group}</span></button>)}</div>
     </section>}
     {state.tab==='overview'&&<LifeOverview owner={owner} dashboard={dashboard} todos={todos} anchor={today} today={today}
       selectedId={state.boardId} onSelectBoard={boardId=>change({boardId})}
       plannedExecutions={executionByTask} projectTaskSlot={projectHealth} openPlanned={(page,slot)=>setInstanceEditor({id:page.id,slot})}
       completePlanned={completeCalendarItem} health={visibleHealth} healthShared={Object.entries(healthSettings??{}).some(([key,on])=>key.startsWith('share_')&&on===true&&healthSettings?.['off_'+key.slice(6)]!==true)} finances={financeHidden?[]:finances} financeHide={financeHide} events={scheduleHidden?[]:appointments} milestones={milestonesHidden?[]:milestones} habits={habitsHidden?[]:legacyHabits} openSchedule={(event,occurrence)=>{setOccurrence(occurrence);setEventEditor(event);}}
       openModule={openModule} openRecurring={()=>{setFinanceDate(undefined);setFinanceFocus(undefined);setFinanceTab('subscription');change({tab:'finance',scroll:0});}} openTask={setTaskEditor} toggleTask={(id,completed)=>onUpdate(id,{completed})}/>}
     {state.tab==="overview"&&<LifeReminders key={JSON.stringify(owner)} owner={owner} day={localDateInput(today)} items={reminderItems}
      tasks={tasksHidden?[]:todos.map(task=>({id:task.id,title:task.title,completed:task.completed,due:task.due_date==null?undefined:localDateInput(new Date(task.due_date)),day:localDateInput(new Date(task.updated_at??task.created_at))}))}
      readRuns={readAutomationRuns} ruleBudgets={budgets} ruleTargets={milestonesHidden?[]:milestones}
      ruleExercises={exerciseAutomationSources(visibleHealth)} ruleHabits={habitsHidden?[]:[...legacyHabits,...nativeRuleHabits]}
      ruleLists={dashboard.config.hiddenModules.includes("lists")?[]:reminderLists.life_lists.filter(list=>list.deleted_at==null).map(list=>({id:list.id,title:list.title, numericFields:list.fields.filter(field=>field.type==="number"&&!field.archived).map(field=>({id:field.id,name:field.name})), relationFields:list.fields.flatMap(field=>!field.archived&&field.relation?[{id:field.id,name:field.name,relation:field.relation}]:[])}))}
      ruleRecords={dashboard.config.hiddenModules.includes("lists")?[]:reminderLists.life_items.filter(item=>item.deleted_at==null&&currentLists.has(item.list_id)).map(item=>({id:item.id,listId:item.list_id,revision:item.revision,values:item.values,day:localDateInput(new Date(item.updated_at))}))}
      execute={repository&&dashboard.ready&&automationSourcesOwner===owner?executeAutomation:undefined} allowTasks={!tasksHidden} allowSchedule={!scheduleHidden} allowFinance={!financeHidden}
      relationSources={[
        ...(!tasksHidden?todos.map(task=>({kind:"task" as const,id:task.id,title:task.title})):[]),
        ...(!scheduleHidden?appointments.map(row=>({kind:"schedule" as const,id:row.id,title:row.title})):[]),
        ...(!milestonesHidden?milestones.map(row=>({kind:"milestone" as const,id:row.id,title:row.title})):[]),
      ]}
      existingSchedules={scheduleHidden?[]:appointments.filter(row=>row.id.startsWith("automation:")).map(row=>({id:row.id,title:row.title,day:new Date(row.starts_at).toISOString().slice(0,10)}))}
      synced={dashboard.config.reminders} saveSynced={repository&&dashboard.ready?reminders=>dashboard.save({...dashboard.config,reminders},dashboard.config):undefined} open={id=>{
       const list=listReminders.find(row=>row.id===id);
       if(list){setListFocus(list.listId);change({tab:"lists",scroll:0});}
       else if(id.startsWith("budget:")){setFinanceTab("budget");setFinanceFocus(id.slice(7));change({tab:"finance",scroll:0});}
       else if(id.startsWith("task:"))setTaskEditor(id.slice(5));
       else {const event=reminderEvents.find(row=>reminderId(row)===id);if(event)openEvent(event);}
     }}/>}
     {state.tab==='overview'&&<section aria-label="快速新增" className="space-y-2">
       <h2 className="text-lg font-semibold">快速新增</h2>
       <div className="flex flex-wrap gap-2">
         {!tasksHidden&&<button type="button" className={button} onClick={()=>openModule("tasks",true)}>新增待辦</button>}
         {!scheduleHidden&&<button type="button" className={button} onClick={()=>openModule("schedule",true)}>新增行程</button>}
         {!financeHidden&&repository&&<button type="button" className={button} onClick={()=>openModule("finance",true)}>記一筆</button>}
         {!dashboard.config.hiddenModules.includes("lists")&&storage&&<button type="button" className={button} onClick={()=>openModule("lists",true)}>新增生活紀錄</button>}
         {!dashboard.config.hiddenModules.includes("health")&&repository&&<button type="button" className={button} onClick={()=>openModule("health",true)}>記錄飲水</button>}
       </div>
     </section>}
     {state.tab==='planning'&&<section aria-label="規劃" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
       <h2 className="mr-auto text-lg font-semibold">規劃</h2>
       <button className={button} onClick={()=>setPlanningCollapsed({})}>全部展開</button>
       <button className={button} onClick={()=>setPlanningCollapsed(Object.fromEntries([...todos.map(task=>task.id),...appointments.map(item=>item.id)].map(id=>[id,true])))}>全部收合</button>
       <button className={button} onClick={()=>setDate(today)}>今天</button>
       <button className={button} aria-label="上一期間" onClick={()=>setDate(addDays(selected,-31))}>←</button>
       <input type="date" aria-label="規劃起始日期" className={button} value={localDateInput(selected)} onChange={event=>{if(event.target.value)setDate(new Date(event.target.value+'T00:00:00'));}}/>
       <button className={button} aria-label="下一期間" onClick={()=>setDate(addDays(selected,31))}>→</button>
      </div>
      {gridDays.map(day=>{
       const dayEvents=sortCalendarEvents(dates.get(localDateKey(day))??[]);
       const labels=dayEvents.filter(item=>item.source==='milestones');
       const items=dayEvents.filter(item=>item.source!=='milestones');
       const movable=items.filter(item=>item.source==='tasks'&&movablePlanningTask(item.sourceId)).sort((a,b)=>(movablePlanningTask(a.sourceId)?.sort_order??0)-(movablePlanningTask(b.sourceId)?.sort_order??0));
       let cursor=0;
       const ordered=items.map(item=>item.source==='tasks'&&movablePlanningTask(item.sourceId)?movable[cursor++]:item);
       const parentKey=(item:LifeCalendarEvent)=>item.source==='schedule'?'schedule:'+calendarEventKey(item):'task:'+item.sourceId;
       const childrenOf=(item:LifeCalendarEvent)=>ordered.filter(child=>child.source==='tasks'&&planningParent(todos.find(row=>row.id===child.sourceId))===parentKey(item)&&child.sourceId!==item.sourceId);
       const roots=ordered.filter(item=>item.source!=='tasks'||!ordered.some(parent=>parent!==item&&(parent.source==='schedule'||parent.source==='tasks')&&parentKey(parent)===planningParent(todos.find(row=>row.id===item.sourceId))));
       const renderItem=(item:LifeCalendarEvent,depth=0):import('react').ReactNode=>{
         const isTask=item.source==='tasks'||item.source==='taskStart';
         const task=isTask?todos.find(row=>row.id===item.sourceId):undefined;
         const habit=item.source==='habits'?habits.find(row=>row.id===item.sourceId):undefined;
         const steps=task?.task_steps??[];
         const children=depth<2?childrenOf(item):[];
         const canMove=item.source==='tasks'&&!!movablePlanningTask(item.sourceId);
         const timeBlock=item.source==='schedule'&&item.startsAt!=null&&item.endsAt!=null&&item.endsAt>item.startsAt;
         const canParent=item.source==='schedule'||canMove&&depth<2&&!planningParent(task)?.startsWith('task:');
         const hasChildren=steps.length+children.length>0;
         return <div key={calendarEventKey(item)} className={timeBlock?'my-1 rounded-lg border-l-4 border-blue-500/60 bg-blue-500/10 px-3 py-1':undefined} onDragOver={event=>{if(planningDrag&&(canMove||canParent))event.preventDefault();}} onDrop={event=>{if(!planningDrag||(!canMove&&!canParent))return;event.preventDefault();event.stopPropagation();if(canParent&&(item.source==='schedule'||event.clientX>event.currentTarget.getBoundingClientRect().left+64))void changePlanningParent(planningDrag,parentKey(item),day);else if(canMove)void movePlanningTask(planningDrag,day,item.sourceId);}}>
          <div className="flex min-h-11 items-center gap-2">
          {canMove&&<span draggable={!planningBusy} onDragStart={event=>{event.dataTransfer.setData('text/plain',item.sourceId);setPlanningDrag(item.sourceId);}} onDragEnd={()=>setPlanningDrag(undefined)} className="cursor-grab select-none px-1" aria-label="拖曳排序">⠿</span>}
          {hasChildren&&<button type="button" aria-expanded={!planningCollapsed[item.sourceId]} onClick={()=>setPlanningCollapsed(old=>({...old,[item.sourceId]:!old[item.sourceId]}))}>{planningCollapsed[item.sourceId]?'▸':'▾'}</button>}
          {isTask?<input type="checkbox" aria-label={'完成 '+item.title} checked={item.completed} onChange={()=>completeCalendarItem(item)}/>:<span aria-hidden="true">{habit?'↻':'◷'}</span>}
          {item.startsAt!=null&&<time className="text-sm opacity-65">{new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(item.startsAt)}{timeBlock&&item.endsAt!=null?' – '+new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(item.endsAt):''}</time>}
          <button type="button" className="min-w-0 flex-1 break-words text-left" onClick={()=>openEvent(item)}>{item.title}</button>
          {isTask&&achievementButton(item.sourceId)}
          {item.recurring&&<span aria-label="重複" className="opacity-60">↻</span>}
          {item.taskSlot&&<span className="text-sm opacity-70">{item.taskSlot.amount}/{item.taskSlot.settings.goal.target}</span>}
          {habit&&repository&&<HabitCheckIn habit={habit} date={day} repository={repository}/>}
          {hasChildren&&<span className="text-xs opacity-70">{steps.filter(step=>step.done).length+children.filter(child=>child.completed).length}/{steps.length+children.length}</span>}
          {canMove&&planningParent(task)&&<button type="button" className="px-2" aria-label="解除父子關係" onClick={()=>void changePlanningParent(item.sourceId,undefined,day)}>↤</button>}
          </div>
          {!planningCollapsed[item.sourceId]&&<div className="ml-5">{children.map(child=>renderItem(child,depth+1))}{task&&steps.map(step=><label key={step.id} className="ml-5 flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={step.done} onChange={event=>void onUpdate(task.id,{task_steps:steps.map(row=>row.id===step.id?{...row,done:event.target.checked}:row)})}/>{step.title}</label>)}</div>}
         </div>;
       };
       return <section onDragOver={event=>{if(planningDrag)event.preventDefault();}} onDrop={event=>{event.preventDefault();if(planningDrag)void movePlanningTask(planningDrag,day);}} key={localDateKey(day)} className="border-b border-[var(--color-border)] pb-3">
        <div className="flex items-center justify-between gap-2">
         <h3 className="font-semibold">{day.toLocaleDateString(language,{month:'long',day:'numeric',weekday:'long'})}</h3>
         <AddMenu items={[
          ...(!tasksHidden?[{label:'新增任務',action:()=>{setDate(day);setNewTask('regular');}}]:[]),
          ...(!scheduleHidden&&repository?[{label:'新增行程',action:()=>createSchedule(day)}]:[]),
          ...(!milestonesHidden&&repository?[{label:'新增重要日期',action:()=>{setOccurrence(undefined);setEventEditor(newMilestone(owner,day));}}]:[]),
         ]}/>
        </div>
        {!!labels.length&&<div className="flex flex-wrap gap-2 py-2">{labels.map(item=><button key={calendarEventKey(item)} type="button" onClick={()=>openEvent(item)} className="rounded-md bg-violet-500/10 px-2 py-1 text-sm text-violet-600 dark:text-violet-300">{item.title}</button>)}</div>}
        {!tasksHidden&&<form className="flex gap-2 py-1" onSubmit={async event=>{event.preventDefault();const key=localDateKey(day),title=planningDraft[key]?.trim();if(!title||planningBusy)return;setPlanningBusy(true);try{await onCreate(title,day.getTime());setPlanningDraft(old=>({...old,[key]:''}));}catch(error){setEventError(String(error));}finally{setPlanningBusy(false);}}}><input className="min-w-0 flex-1 bg-transparent px-2 py-2" aria-label="快速新增任務" placeholder="+ 新增任務" value={planningDraft[localDateKey(day)]??''} onChange={event=>setPlanningDraft(old=>({...old,[localDateKey(day)]:event.target.value}))}/><button type="submit" disabled={planningBusy||!planningDraft[localDateKey(day)]?.trim()} className={button}>新增</button></form>}
        {roots.map(item=>renderItem(item))}
       </section>;
      })}
      {!tasksHidden&&<section className="space-y-2"><h3 className="font-semibold">未安排</h3>
       {todos.filter(task=>!task.task_plan&&task.due_date==null&&task.task_start_at==null&&!task.completed).map(task=><div key={task.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" aria-label={'完成 '+task.title} checked={!!task.completed} onChange={()=>void onUpdate(task.id,{completed:true})}/><button className="flex-1 text-left" onClick={()=>openTaskEditor(task.id)}>{task.title}</button></div>)}
      </section>}
      {newTask&&<NewCalendarTask owner={owner} date={selected} sources={linkSources} create={onCreate} close={()=>setNewTask(undefined)} startTracking={newTask==='tracked'}/>}
      {trackedTask&&repository&&habits.find(habit=>habit.id===trackedTask.id)&&<HabitTrackingDialog habit={habits.find(habit=>habit.id===trackedTask.id)!} selected={trackedTask.date} today={today} repository={repository} close={()=>setTrackedTask(undefined)} edit={()=>{setHabitEditor(habits.find(habit=>habit.id===trackedTask.id));setTrackedTask(undefined);}}/>}
      {habitEditor&&repository&&<HabitForm modal key={habitEditor.id} habit={habitEditor} repository={repository} close={()=>setHabitEditor(undefined)}/>}
     </section>}
     {state.tab==='calendar'&&<>
      {calendarSettlement&&settlementSeries?.kind==='subscription'&&repository&&<SettlementDialog
       row={settlementPlan(settlementSeries)} records={finances} repository={repository} hide={financeHide}
       initialPerson={calendarSettlement.person} initialPeriod={calendarSettlement.day} close={()=>setCalendarSettlement(undefined)}/>}
      <div className="life-calendar-toolbar">
       <button type="button" className={button} onClick={()=>setDate(today)}>今天</button>
       <div className="flex gap-1"><button type="button" aria-label="上一期間" className={button} onClick={()=>movePeriod(-1)}>←</button><button type="button" aria-label="下一期間" className={button} onClick={()=>movePeriod(1)}>→</button></div>
       <h2 className="text-base font-semibold">{view==='year'?month.toLocaleDateString(language,{year:'numeric'}):view==='month'?month.toLocaleDateString(language,{year:'numeric',month:'long'}):
        view==='week'||view==='list'?gridDays[0].toLocaleDateString(language)+' – '+gridDays.at(-1)!.toLocaleDateString(language):selected.toLocaleDateString(language)}</h2>
       <OutlinedField label="日曆日期"><input aria-label="日曆日期" type="date" className={button+' w-32 bg-transparent'} value={localDateInput(selected)} onChange={event=>{if(event.target.value)setDate(new Date(event.target.value+'T00:00:00'));}}/></OutlinedField>
       <div className="life-calendar-segments" role="group" aria-label="行事曆檢視">
        {(['year','month','week','day','list'] as const).map(item=><button key={item} type="button" aria-pressed={view===item}
         onClick={()=>{rememberCalendar({...calendarPreferences,view:item});change({calendarView:item,calendarListStart:undefined,month:new Date(selected.getFullYear(),selected.getMonth(),1).getTime(),scroll:0});}}>
         {{year:'年檢視',month:'月檢視',week:'週檢視',day:'日檢視',list:'清單檢視'}[item]}</button>)}
       </div>
       <details ref={filterPopover} className="life-calendar-filter"><summary>篩選</summary><div className="life-calendar-filter-panel" aria-label="事件來源">
        <OutlinedField className="flex items-center gap-2" label={"重複類型"}><select value={calendarFilter} onChange={event=>setCalendarFilter(event.target.value)}>
         <option value="all">全部</option><option value="once">單次</option><option value="recurring">週期性</option><option value="tracked">習慣追蹤</option>
        </select></OutlinedField>
        {([
         ['tasks','任務',!tasksHidden],['schedule','行程',!scheduleHidden&&repository],['milestones','重要日期',!milestonesHidden&&repository],
         ['health','健康事項',!healthHidden&&repository&&(healthSettings?.calendar||healthSettings?.calendarCycle||healthSettings?.calendarMedication||healthSettings?.calendar_body||healthSettings?.calendar_diet||healthSettings?.calendar_sleep)],
         ['finance','財務日期',!financeHidden&&repository],
        ] as const).map(([key,label,visible])=>visible?<label key={key} className="flex items-center gap-2">
         <input type="checkbox" checked={sources[key]} onChange={event=>setSources({...sources,[key]:event.target.checked})}/>{label}
        </label>:null)}
       </div></details>
      </div>
      {newTask&&<NewCalendarTask owner={owner} date={selected} sources={linkSources}
       create={onCreate} close={()=>setNewTask(undefined)} startTracking={newTask==='tracked'}/>}
      {trackedTask&&repository&&habits.find(habit=>habit.id===trackedTask.id)&&<HabitTrackingDialog
       habit={habits.find(habit=>habit.id===trackedTask.id)!} selected={trackedTask.date} today={today} repository={repository}
       close={()=>setTrackedTask(undefined)} edit={()=>{setHabitEditor(habits.find(habit=>habit.id===trackedTask.id));setTrackedTask(undefined);}}
       adopt={onAdoptTask?async()=>{
        const page=await repository.adoptHabit(habits.find(habit=>habit.id===trackedTask.id)!);
        onAdoptTask(page);setTrackedTask(undefined);setInstanceEditor({id:page.id});
       }:undefined}/>}
      {habitEditor&&repository&&<HabitForm modal key={habitEditor.id} habit={habitEditor} repository={repository} close={()=>setHabitEditor(undefined)}/>}
      {view==='list'&&<section className="life-manager space-y-3" aria-label="跨日期事項">
       <h3 className="font-semibold">跨日期事項</h3>
       <div className="flex flex-wrap gap-2" role="group" aria-label="事項類型">
        {(['schedule','milestones','tasks'] as const).filter(item=>!dashboard.config.hiddenModules.includes(item)).map(item=><button type="button" key={item} className={button} aria-pressed={manager===item} onClick={()=>setManager(item)}>{sectionLabel(item)}</button>)}
       </div>
       {manager==='schedule'&&!scheduleHidden&&<SchedulePanel events={appointments} locale={language} create={()=>createSchedule()} edit={event=>{setOccurrence(undefined);setEventEditor(event);}}/>}
       {manager==='milestones'&&!milestonesHidden&&<MilestonesPanel events={milestones} anchor={selected} open={event=>{setOccurrence(undefined);setEventEditor(event);}} create={createMilestone}/>}
       {(manager==='tasks'||manager==='habits')&&!tasksHidden&&<>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('life.taskViews')}>{(['all','today','upcoming','undated','overdue','completed'] as const).map(filter=><button type="button" className={button} aria-pressed={filter===state.filter} key={filter} onClick={()=>change({filter,scroll:0})}>{filter==='undated'?'無期限':filter==='overdue'?'已逾期':t('life.filter.'+filter)}</button>)}</div>
        <OutlinedField label={t('life.search')}><input type="search" aria-label={t('life.search')} value={state.query} onChange={event=>change({query:event.target.value,scroll:0})} className={button+' w-full bg-transparent'}/></OutlinedField>
        {collection(filtered,'nexus-life-tasks-view')}
       </>}
       {(manager==='tasks'||manager==='habits')&&!tasksHidden&&!habitsHidden&&repository&&<><HabitsPanel habits={legacyHabits} date={selected} today={today} selectDate={setDate} repository={repository}/>
        {healthSettings?.habits===true&&<GoalList rows={visibleHealth} day={localDateInput(selected)} linked={trackedReferences} addWater={()=>{setHealthOccurrence(undefined);setHealthTask(undefined);setHealthFocus('new-water');change({tab:'health',scroll:0});}} open={row=>{setHealthOccurrence(undefined);setHealthTask(undefined);setHealthFocus(row.id);change({tab:'health',scroll:0});}}/>}
       </>}
      </section>}

      {calendarListReminders.length>0&&<section className="space-y-1" aria-label="清單日期提醒">
       <h3 className="font-semibold">清單日期提醒</h3>
       {calendarListReminders.map(item=><button key={item.id} type="button" className={button+' block text-left'} onClick={()=>{
        setListFocus(item.listId);change({tab:'lists',scroll:0});
       }}>{item.day} · {item.title}</button>)}
      </section>}

      <div className="life-calendar-layout" data-details-open="true">
       <div className="min-w-0">{view==='year'
        ?<CalendarYear months={calendarMonths} events={dates} selected={selected} today={today} locale={language} select={selectCalendarDate}/>
        :view==='month'
        ?<CalendarMonth days={gridDays} events={dates} selected={selected} today={today} month={month} locale={language} select={selectCalendarDate}/>
        :view==='list'?<CalendarList days={gridDays} events={dates} locale={language} select={selectCalendarDate}/>
        :<CalendarPeriod days={gridDays} events={dates} selected={selected} locale={language} select={selectCalendarDate}
          create={!scheduleHidden&&repository?createSchedule:undefined} adjust={repository?(item,start,end)=>void adjustSchedule(item,start,end):undefined}/>}</div>
       <aside id="life-calendar-details" className="life-day-details space-y-3" aria-label="日期詳情">
        <h3 className="font-semibold" aria-live="polite">{selected.toLocaleDateString(language)} · {t('life.dayItems')}</h3>
        <AddMenu items={[
         ...(!scheduleHidden&&repository?[{label:'新增行程',action:()=>createSchedule()}]:[]),
         ...(!milestonesHidden&&repository?[{label:'新增重要日期',action:createMilestone}]:[]),
         ...(!tasksHidden?[{label:'新增任務',action:()=>setNewTask('regular')}]:[]),
        ]}/>
        {([
         ['行程',['schedule'],!scheduleHidden&&sources.schedule],
         ['重要日期',['milestones'],!milestonesHidden&&sources.milestones],
         ['任務',['tasks','taskStart','habits'],!tasksHidden&&sources.tasks],
         ['健康管理',['health'],dailyItems.some(item=>item.source==='health')],
         ['財務',['finance'],dailyItems.some(item=>item.source==='finance')],
        ] as const).map(([label,kinds,visible])=>{
         if(!visible)return null;
         const items=dailyItems.filter(item=>(kinds as readonly string[]).includes(item.source));
         const flexible=label==='任務'&&!habitsHidden&&repository&&selected<=today&&calendarFilter!=='once'
          ?legacyHabits.filter(habit=>habit.cadence!=='daily'&&habit.started_on<=localDateInput(selected)
           &&!items.some(item=>item.source==='habits'&&item.sourceId===habit.id)):[];
         const tracked=(habit:Habit)=><div key={habit.id} className="grid gap-1">
          <button type="button" className="text-left text-sm" onClick={()=>setTrackedTask({id:habit.id,date:selected})}>↻ {habit.title}</button>
          {repository&&<HabitCheckIn habit={habit} date={selected} repository={repository}/>}
         </div>;
         return <section key={label} className="grid gap-1"><h4 className="text-sm font-semibold">{label}</h4>
          {!items.length&&!flexible.length&&(label!=='任務'||!flexibleTasks.length)&&<p className="text-xs opacity-65">沒有事項</p>}
          {items.map(item=>{
           const habit=item.source==='habits'?habits.find(row=>row.id===item.sourceId):undefined;
           if(habit)return tracked(habit);
           const fromModule=item.source==='finance'||item.source==='health';
           const schedule=item.source==='schedule'||item.source==='milestones'?events.find(row=>row.id===item.sourceId):undefined;
           const notes=schedule&&(item.occurrence?scheduleOccurrence(schedule,item.occurrence)?.event.notes:schedule.notes);
           const isTask=item.source==='tasks'||item.source==='taskStart';
           return <details key={calendarEventKey(item)} className="rounded border border-[var(--color-border)] p-2 text-sm">
            <summary className="cursor-pointer break-words">
             {!item.allDay&&item.startsAt!=null&&<time>{new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(item.startsAt)} · </time>}
             {item.title}{item.taskSlot&&<span> · {statusLabels[item.taskSlot.status]}</span>}
            </summary>
            {notes&&<p className="my-2 whitespace-pre-wrap break-words">{notes}</p>}
            <div className="mt-2 flex flex-wrap gap-1">
             <button type="button" className={button} onClick={()=>openEvent(item)}>{fromModule?'開啟來源':'編輯'}</button>
             {isTask&&<button type="button" className={button} onClick={()=>completeCalendarItem(item)}>
              {item.taskSlot?.settings.action?'執行任務':item.completed?'恢復':'完成'}
             </button>}
            </div>
            {financeItemActions(item)}
           </details>;

          })}
          {label==='任務'&&flexibleTasks.map(({task,slot})=><button type="button" key={slot.key} className={button+' text-left'}
           onClick={()=>setInstanceEditor({id:task.id,slot})}>↻ {task.title} · {statusLabels[slot.status]} · {slot.amount}/{slot.settings.goal.target}</button>)}
          {flexible.map(tracked)}
         </section>;
        })}
       </aside>
      </div>
     </>}

     </>}
    </div>
   </div>
  </div>
 </main>;
}
