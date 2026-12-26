"use client";
import { defaultHolidayFilters } from "../features/life/calendarHolidays";
import { CalendarSourceIcon } from "../features/life/CalendarPeriod";
import { Ellipsis, SlidersHorizontal } from "lucide-react";
import PlanningView from '../features/life/PlanningView';
import { relationPatches, reorderPatches, planningChildren, planningParent, movablePlanningTask, type PlanningParent, type PlanningPatch } from '../features/life/planningRelations';
import TaskAchievements from "../features/life/TaskAchievements";
import { DateNavigationHeader, dateNavigationMonth, dateNavigationWeek, dateNavigationMonthDays } from "../features/life/CalendarToolbar";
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
import FinanceEditor from '../features/life/finance/FinanceEditor';
import {defaultPreferences,financeRows} from '../features/life/finance/model';
import {financeCategories} from '../features/life/finance/categories';
import FinanceWorkspace,{type FinanceHeaderSlots,type FinanceTab} from '../features/life/finance/FinanceWorkspace';
import {isDebt} from '../features/life/finance/model';
import { automaticBilling } from '../features/life/finance/recurringWorkspace';
import { isSharedBilling } from '../features/life/finance/sharedBalance';
import { settlementPlan } from '../features/life/finance/model';
import {financeCalendarEvents} from '../features/life/finance/financeCalendar';
import type {FinanceRecord} from '../features/life/finance/model';
import CalendarMonth from "../features/life/CalendarMonth";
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
import {calendarEventKey, calendarEventClass,sortCalendarEvents,eventsByLocalDay,habitCalendarEvents,scheduleCalendarEvents,taskCalendarEvents,plannedTaskEvents} from '../features/life/calendarSources';
import LifeNavigation from '../features/life/LifeNavigation';
import {newScheduleEvent,ScheduleForm,SchedulePanel} from '../features/life/SchedulePanel';
import {MilestoneForm,MilestonesPanel,newMilestone} from '../features/life/Milestones';
import LifeItemEditor from "../features/life/LifeItemEditor";
import {NewCalendarTask} from "../features/life/CalendarTaskEditor";
import TaskLinkRunner from "../features/life/TaskLinkRunner";
import { projectTaskLink } from "../features/life/taskLink";
import TaskOccurrenceEditor from "../features/life/TaskOccurrenceEditor";
import { executionHistory, taskStatistics, statusLabels, taskSlots, editTaskPlan, type TaskExecution, type TaskSlot } from "../features/life/taskPlan";
import AddMenu from "../features/life/AddMenu";
import HabitCheckIn from "../features/life/HabitCheckIn";
import {HabitForm,HabitTrackingDialog} from '../features/life/HabitsPanel';
import type {Habit,ScheduleEvent} from '../features/life/syncRecords';
import {addDays,localDateKey,localDateInput} from '../lib/todoCalendar';

import {initialLifeView,type LifeViewState} from "../features/life/navigation";
export {initialLifeView,type LifeViewState} from "../features/life/navigation";
/** Calendar/tasks share todo Pages; custom lists use their own workspace records. */
export default function TodoView({pages,onCreate,onUpdate,onDelete,onSelectPage,onRenamePage,onDuplicatePage,onAdoptTask,state:controlled,onStateChange,storage,headerIntegrated=false,homeEmbedded=false,homeDateHeader,financeHeader}:PageActions&{
 pages:Page[];onCreate:(title:string,dueDate?:number|null,fields?:TaskSchedulingFields & {sort_order?:number})=>void|Promise<unknown>;onUpdate:(id:string,patch:Partial<Page>)=>void|Promise<unknown>;onDelete:(id:string)=>void;onSelectPage:(id:string)=>void;
 onAdoptTask?:(page:Page)=>void;headerIntegrated?:boolean;homeEmbedded?:boolean;homeDateHeader?:HTMLElement|null;financeHeader?:FinanceHeaderSlots;calendarHeader?:HTMLElement|null;storage?:StorageAdapter;state?:LifeViewState;onStateChange?:(state:LifeViewState)=>void;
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
 const [quickFinance,setQuickFinance]=useState(false);
 const [quickFinanceSaved,setQuickFinanceSaved]=useState(false);
 useEffect(()=>{if(!homeEmbedded)return;const open=()=>{setQuickFinanceSaved(false);setQuickFinance(true);};window.addEventListener('nexus-home-quick-finance',open);return()=>window.removeEventListener('nexus-home-quick-finance',open);},[homeEmbedded]);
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
 const [instanceEditor,setInstanceEditor]=useLifeViewPreference<{id:string; slot?:TaskSlot;recordOnly?:boolean;resumeRecord?:boolean}|undefined>(owner,"calendar.instanceEditor",undefined);
 const [habits,setHabits]=useState<Habit[]>([]);
 const [eventEditor,setEventEditor]=useLifeViewPreference<ScheduleEvent|undefined>(owner,"calendar.eventEditor",undefined);
 const [eventError,setEventError]=useState('');
 const [planningBrowseMonth,setPlanningBrowseMonth]=useState<Date>();
 const [planningPeriod,setPlanningPeriod]=useLifeViewPreference<"day"|"week">(owner,"planning.period","day");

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
 const [holidayFilters,setHolidayFilters]=useLifeViewPreference(owner,'calendar.holidays',defaultHolidayFilters);
 const [sources,setSources]=useLifeViewPreference(owner,'calendar.sources',{tasks:true,schedule:true,milestones:true,finance:true,health:true});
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
 const enabled=lifeModuleIds.filter(module=>module!=='habits'&&!dashboard.config.hiddenModules.includes(module)&&(!['lists','schedule','milestones','habits','finance','health'].includes(module)||storage));
 const [newTask,setNewTask]=useLifeViewPreference<'regular'|'tracked'|undefined>(owner,"calendar.newTask",undefined);
 const [taskEditor,setTaskEditor]=useLifeViewPreference<string|undefined>(owner,"calendar.taskEditor",undefined);
 const [planningDrag,setPlanningDrag]=useState<string>();
 const [planningBusy,setPlanningBusy]=useState(false);
 const [achievementTask,setAchievementTask]=useState<string>();
 const [showArchivedAchievements,setShowArchivedAchievements]=useState(false);
 const [trackedTask,setTrackedTask]=useState<{id:string;date:Date}>();
 const [habitEditor,setHabitEditor]=useState<Habit>();
 const original=controlled??local;
 const stored=original.tab==='habits'?{...original,tab:'tasks' as const}:original.tab==='timer'?{...original,tab:'overview' as const}:original;
 const state=(!homeEmbedded&&!controlled&&stored.tab==='overview')?{...stored,tab:'calendar' as const}:stored.tab==='overview'||stored.tab==='records'||stored.tab==='planning'||stored.tab==='achievements'||enabled.includes(stored.tab)?stored:{...stored,tab:homeEmbedded?'overview' as const:'calendar' as const},change=(patch:Partial<LifeViewState>)=>{const next={...state,...patch};if(patch.tab&&patch.tab!==state.tab){next.scrollByTab={...state.scrollByTab,[state.tab]:scroller.current?.scrollTop??state.scroll};next.scroll=state.scrollByTab?.[patch.tab]??0;}if(!controlled)setLocal(next);if(onStateChange)onStateChange(next);};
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
 const todos=useMemo(()=>pages.filter(p=>p.kind==='todo'&&p.life_mode!=='schedule'&&!p.deleted_at).sort((a,b)=>(a.due_date??Infinity)-(b.due_date??Infinity)||a.id.localeCompare(b.id)),[pages]);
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
   if(tab==='habits'&&quick&&repository)setNewTask('tracked');
   if(tab!=='timer')change({tab:tab==='habits'?'tasks':tab,scroll:0});
  });
 };
 const tasksHidden=dashboard.config.hiddenModules.includes('tasks');
 const scheduleHidden=dashboard.config.hiddenModules.includes('schedule');
 const milestonesHidden=dashboard.config.hiddenModules.includes('milestones');
 const appointments=useMemo(()=>events.filter(event=>!event.milestone),[events]);
 const milestones=useMemo(()=>events.filter(event=>!!event.milestone),[events]);
 const healthHidden=dashboard.config.hiddenModules.includes('health');
 const health=healthRows.filter(row=>row.workspace_owner_id===owner);
 const healthSettings=health.find(row=>row.kind==='privacy')?.data;
 const visibleHealth=healthHidden?[]:shared(health,healthSettings??{});
 const financeHidden=dashboard.config.hiddenModules.includes('finance');
 const homeWeek=dateNavigationWeek(selected);
 useEffect(()=>{if(state.tab!=='planning'&&!homeEmbedded)setPlanningBrowseMonth(undefined);},[state.tab,homeEmbedded]);
 const gridDays=homeEmbedded||state.tab==='planning'?homeWeek:dateNavigationMonthDays(month);
 const formalPlanning=!homeEmbedded&&state.tab==="planning";
 const planningTodos=useMemo(()=>formalPlanning?todos.map(task=>!task.task_plan&&!task.task_repeat&&task.due_date==null&&task.task_start_at==null?{...task,due_date:new Date(localDateInput(new Date(task.created_at))+"T00:00:00").getTime()}:task):todos,[formalPlanning,todos]);
 const calendarTodos=tasksHidden?[]:homeEmbedded||state.tab==='planning'?planningTodos:!sources.tasks?[]:todos.filter(task=>task.life_calendar_visible!==false);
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
 const slotsForDays=(days:Date[])=>calendarTodos.flatMap(task=>task.task_plan&&!task.task_plan.retired
  ?taskSlots(task.task_plan,executionByTask.get(task.id)??[],localDateInput(addDays(days[0],-1)),localDateInput(addDays(days.at(-1)!,1)),Date.now(),slot=>projectHealth(task.id,slot)).map(slot=>({task,slot})):[]);
 const calendarActive=homeEmbedded||state.tab==='calendar'||state.tab==='planning';
 const slots=calendarActive?slotsForDays(gridDays):[];
 const selectedOutsideGrid=state.tab==='calendar'&&!gridDays.some(day=>localDateKey(day)===localDateKey(selected));
 const selectedSlots=selectedOutsideGrid?slotsForDays([selected]):slots;
 const passedFilter=(item:LifeCalendarEvent)=>calendarFilter==='all'||(calendarFilter==='once'?!item.recurring:
  calendarFilter==='recurring'?!!item.recurring:item.source==='habits'||!!item.tracking);
 const flexibleTasks=selectedSlots.filter(({slot})=>slot.settings.recurrence.mode==='flexible'&&slot.day<=localDateInput(selected)
  &&slot.through>=localDateInput(selected)&&calendarFilter!=='once'&&(calendarFilter!=='tracked'||slot.settings.tracking));
 const activeTask=instanceEditor?todos.find(task=>task.id===instanceEditor.id):undefined;
 const activeSlot=instanceEditor?.slot && ([...slots,...(selectedOutsideGrid?selectedSlots:[])].find(({task,slot})=>task.id===activeTask?.id&&slot.key===instanceEditor.slot?.key)?.slot??instanceEditor.slot);
 const openTaskEditor=(id:string)=>{
  const task=todos.find(row=>row.id===id);
  if(task?.task_plan)setInstanceEditor({id});
  else setTaskEditor(id);
 };
 const datesForDays=(days:Date[],daySlots:typeof slots)=>eventsByLocalDay(calendarActive?[
  ...taskCalendarEvents(calendarTodos),
  ...plannedTaskEvents(daySlots),
  ...(!scheduleHidden&&(sources.schedule||state.tab==='planning'||homeEmbedded)?scheduleCalendarEvents(appointments,days):[]),
  ...(!milestonesHidden&&(sources.milestones||state.tab==='planning'||homeEmbedded)?scheduleCalendarEvents(milestones,days):[]),
  ...(!tasksHidden&&(sources.tasks||state.tab==='planning'||homeEmbedded)?habitCalendarEvents(legacyHabits,days,new Date()):[]),
  ...(!healthHidden&&(sources.health||homeEmbedded||state.tab==='planning')?healthEvents(health,days,healthSettings??{}):[]),
  ...(!financeHidden&&(sources.finance||homeEmbedded||state.tab==='planning')?financeCalendarEvents(finances,days):[]),
 ].filter(item=>homeEmbedded||state.tab==='planning'?true:passedFilter(item)):[],days);
 const dates=datesForDays(gridDays,slots);
 if(homeEmbedded&&!gridDays.some(day=>localDateKey(day)===localDateKey(today))){
  const todayDates=datesForDays([today],slotsForDays([today]));
  for(const [key,items] of todayDates)dates.set(key,items);
 }
 const navigationDays=planningBrowseMonth?dateNavigationMonthDays(planningBrowseMonth):undefined;
 const navigationDates=navigationDays&&(homeEmbedded||state.tab==='planning')?datesForDays(navigationDays,slotsForDays(navigationDays)):dates;
 const todayKey=localDateKey(today),dayKey=localDateKey(selected);
 const selectedDates=selectedOutsideGrid?datesForDays([selected],selectedSlots):dates;
 const dailyItems=sortCalendarEvents(selectedDates.get(dayKey)??[]);
 const sectionLabel=(tab:LifeModule|'overview'|'records'|'planning'|'achievements')=>tab==='achievements'?(language==='en'?'Achievements':'成就'):tab==='planning'?(language==='en'?'Planning':'規劃'):tab==='overview'?(language==='en'?'Today':'今日'):tab==='records'?(language==='en'?'Life records':'生活紀錄'):tab==='calendar'?(language==='en'?'Calendar':'行事曆'):tab==='finance'&&language==='en'?'Finance':tab==='health'&&language==='en'?'Health':tab==='schedule'||tab==='timer'||tab==='milestones'||tab==='habits'||tab==='finance'||tab==='health'?lifeModules[tab].label:t('life.'+tab);
 const taskQuery=state.query.toLocaleLowerCase().trim();
 const matchingLegacyHabits=legacyHabits.filter(habit=>habit.title.toLocaleLowerCase().includes(taskQuery));
 const legacyTrackedHabit=trackedTask&&legacyHabits.find(habit=>habit.id===trackedTask.id);
 const filtered=state.tab==='tasks'?todos.filter(p=>{
  if(p.task_plan) {
   if(!(p.title+" "+p.task_plan.segments.at(-1)?.settings.notes).toLocaleLowerCase().includes(taskQuery))return false;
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
  return match&&(p.title+' '+p.content_text).toLocaleLowerCase().includes(taskQuery);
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
  ...(!tasksHidden?habitCalendarEvents(legacyHabits,[today],today):[]),
  ...(!tasksHidden?plannedTaskEvents(todos.flatMap(task=>task.task_plan&&!task.task_plan.retired
   ?taskSlots(task.task_plan,executionByTask.get(task.id)??[],todayInput,localDateInput(addDays(today,30)))
    .filter(slot=>slot.status==="pending"||slot.status==="partial").map(slot=>({task,slot})):[])):[]),
  ...(!financeHidden?financeCalendarEvents(finances,reminderDays):[]),
  ...(!healthHidden?healthEvents(health,reminderDays,healthSettings??{}):[]),
 ].filter(event=>!event.completed):[];
 const reminderSource={schedule:"行程",milestones:"重要日期",habits:"任務",finance:"財務",health:"健康",tasks:"待辦",taskStart:"待辦"};
 const reminderId=(event:LifeCalendarEvent)=>JSON.stringify([event.source,event.sourceId,event.date,event.occurrence??""]);
 const listReminders=state.tab==="overview"&&!dashboard.config.hiddenModules.includes("lists")?
   listDateReminders(reminderLists,localDateInput(today),localDateInput(addDays(today,30))):[];
 const calendarListReminders=state.tab==="calendar"&&!dashboard.config.hiddenModules.includes("lists")
  ?listDateReminders(reminderLists,localDateInput(selected),localDateInput(selected)):[];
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
 const selectCalendarDate=setDate;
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
  return <div className="flex flex-wrap gap-1">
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
 const browseCalendarMonth=(target:Date)=>{change({month:dateNavigationMonth(target).getTime(),calendarListStart:undefined,scroll:0});};
 const movePeriod=(direction:-1|1)=>{
  browseCalendarMonth(dateNavigationMonth(month,direction));
 };
 const completeCalendarItem=(item:LifeCalendarEvent)=>{
  if(item.taskSlot&&repository){
   const task=todos.find(row=>row.id===item.sourceId);
   if(task&&(item.taskSlot.settings.action||!item.taskSlot.record&&item.taskSlot.amount>0)){setInstanceEditor({id:task.id,slot:item.taskSlot,recordOnly:true});return;}
   if(task)void repository.saveTaskExecution(task,item.taskSlot,item.completed?'pending':'complete',item.taskSlot.amount)
    .catch(error=>setEventError(String(error)));
  } else void onUpdate(item.sourceId,{completed:!item.completed});
 };
 const amountBusy=useRef(new Set<string>());
 const adjustAmount=async(item:LifeCalendarEvent,delta:number)=>{const slot=item.taskSlot,task=todos.find(row=>row.id===item.sourceId);if(!slot||!task||!repository||slot.settings.action||amountBusy.current.has(task.id))return;amountBusy.current.add(task.id);try{const amount=Math.max(0,slot.amount+delta);await repository.saveTaskExecution(task,slot,amount>=slot.settings.goal.target?"complete":amount>0?"partial":"pending",amount);}catch(error){setEventError(String(error));}finally{amountBusy.current.delete(task.id);}};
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
 const canScheduleTask=(item:LifeCalendarEvent)=>{
  const task=todos.find(row=>row.id===item.sourceId);
  return (item.source==='tasks'||item.source==='taskStart')&&!!task&&!item.completed&&!planningParent(task)&&
   (item.taskSlot?!!task.task_plan&&!item.taskSlot.record&&item.taskSlot.status==='pending'&&item.taskSlot.settings.recurrence.mode!=='flexible':
    !task.task_plan&&!task.task_repeat&&!planningChildren(todos,task.id).length);
 };
 const schedulePlanningTask=async(item:LifeCalendarEvent,start:number,end:number)=>{
  if(!canScheduleTask(item)||planningBusy)return;
  const task=todos.find(row=>row.id===item.sourceId)!;
  const slot=item.taskSlot;
  const format=new Intl.DateTimeFormat(language,{dateStyle:'short',timeStyle:'short'});
  setPlanningBusy(true);
  try{
   if(!await confirmDialog({title:'安排任務時間',message:task.title+' · '+format.format(start)+' – '+format.format(end)+(slot?'（僅本次，保留截止時間）':'（更新開始及截止時間）'),confirmLabel:'儲存時間'}))return;
   if(slot&&task.task_plan){
    await onUpdate(task.id,{task_plan:editTaskPlan(task.task_plan,slot,'one',{...slot.settings,anchor:new Intl.DateTimeFormat("sv-SE",{timeZone:slot.settings.zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(start),startsAt:start,endsAt:end,dueAt:slot.dueAt})});
   }else await onUpdate(task.id,{task_start_at:start,due_date:end});
  }catch(error){setEventError(String(error));}finally{setPlanningBusy(false);setPlanningDrag(undefined);}
 };
 const adjustPlanningEvent=(item:LifeCalendarEvent,start:number,end:number)=>{
  if(item.source==='schedule')void adjustSchedule(item,start,end);
  else void schedulePlanningTask(item,start,end);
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
  return <button type="button" className="shrink-0 text-sm font-medium text-amber-600" aria-label={task.title+' 成就紀錄'} onClick={()=>setAchievementTask(id)}>成就 · {streak} 次</button>;
 };
 const applyPlanningPatches=async(patches:PlanningPatch[])=>{
  if(planningBusy||!patches.length)return;
  setPlanningBusy(true);
  try{for(const {id,patch} of patches)await onUpdate(id,patch);}
  catch(error){setEventError(String(error));}finally{setPlanningBusy(false);setPlanningDrag(undefined);}
 };
 const changePlanningParent=(id:string,parent:PlanningParent|undefined,day:Date)=>applyPlanningPatches(relationPatches(todos,id,parent,day,dates.get(localDateKey(day))??[]));
 const movePlanningTask=(id:string,day:Date,target?:string)=>{
  if(!formalPlanning)return applyPlanningPatches(reorderPatches(todos,id,day,target));
  if(id===target)return;
  const task=planningTodos.find(row=>row.id===id);
  if(!task)return;
  const legacy=!!movablePlanningTask(planningTodos,id);
  const dayItems=dates.get(localDateKey(day))??[];
  const orderedIds=Array.from(new Set(dayItems.filter(item=>item.source==="tasks"&&(item.allDay||item.startsAt==null)&&!planningParent(planningTodos.find(row=>row.id===item.sourceId))).map(item=>item.sourceId)));
  if(!legacy&&!dayItems.some(item=>item.sourceId===id&&item.source==="tasks"&&item.taskSlot?.settings.recurrence.mode==="once"&&item.allDay))return;
  const peers=planningTodos.filter(row=>row.id!==id&&orderedIds.includes(row.id)).sort((a,b)=>(a.sort_order??0)-(b.sort_order??0)||a.created_at-b.created_at);
  const index=target?peers.findIndex(row=>row.id===target):-1;
  peers.splice(index<0?peers.length:index,0,task);
  const patches=new Map((legacy?reorderPatches(planningTodos,id,day,target):[]).map(row=>[row.id,row.patch]));
  peers.forEach((row,i)=>patches.set(row.id,{...patches.get(row.id),sort_order:(i+1)*1024}));
  return applyPlanningPatches(Array.from(patches,([id,patch])=>({id,patch})));
 };
 const createPlanningTask=(title:string,due?:number|null,fields?:TaskSchedulingFields)=>{
  if(!formalPlanning)return onCreate(title,due,fields);
  const day=due??selected.getTime();
  const sort_order=Math.max(0,...planningTodos.map(task=>task.sort_order??0))+1024;
  return onCreate(title,day,{...fields,sort_order});
 };
 const achievementPage=todos.find(row=>row.id===achievementTask);
 const button='min-h-11 rounded-lg border border-[var(--color-border)] px-3 py-2 text-sm hover:bg-zinc-500/10';
 const Root=homeEmbedded?"div":"main";
 return <Root data-home-life={homeEmbedded?"":undefined} data-life-workspace data-finance-workspace={state.tab==="finance"? "":undefined} className="flex min-h-0 min-w-0 flex-1 flex-col nexus-surface-content text-[var(--color-text)]">
  {!headerIntegrated&&<header className="shrink-0 border-b border-[var(--color-border)] px-4 py-2"><h1 className="text-2xl font-semibold">{t(state.tab==="finance"?"ui.feature.finance":state.tab==="health"?"ui.feature.health":"life.title")}</h1></header>}
  <div className={homeEmbedded||state.tab==="health"?"flex min-h-0 flex-1 overflow-hidden":"life-layout"}>
   {!homeEmbedded&&state.tab!=="finance"&&state.tab!=="health"&&<LifeNavigation enabled={enabled} active={state.tab} title={t('life.title')} navigationLabel={t('life.sections')} mobileLabel={language==='en'?'Calendar navigation':'行事曆主要導覽'} label={sectionLabel} open={tab=>
    tab==='overview'||tab==='records'||tab==='planning'||tab==='achievements'?navigateDictionary(()=>change({tab,scroll:0})):openModule(tab)}/>}
   <div ref={scroller} id="life-content" data-planning-layout={formalPlanning?"true":undefined} role="tabpanel" aria-label={sectionLabel(state.tab)} className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
    <div className={formalPlanning?'mx-auto flex min-h-0 min-w-0 flex-1 w-full max-w-7xl flex-col':state.tab==='calendar'?'min-w-0 space-y-2':'mx-auto max-w-7xl space-y-4'}>
     {achievementPage?.task_plan&&<TaskAchievements title={achievementPage.title} history={executionHistory(achievementPage.task_plan,executionByTask.get(achievementPage.id)??[],todayInput,slot=>projectHealth(achievementPage.id,slot))} close={()=>setAchievementTask(undefined)}/>}
     {eventError&&<p role="alert">{eventError}</p>}
     {homeEmbedded&&quickFinance&&repository&&!financeHidden&&financeRead?.owner===owner&&financeRead?.ready===true&&(()=>{const records=finances.filter(row=>row.workspace_owner_id===owner);const prefs=financeRows(records,"preferences")[0]?.payload??defaultPreferences;return <FinanceEditor editor={{kind:"transaction",quick:true,preset:{type:"expense",date:todayInput}}} records={records} base={prefs.currency} categories={prefs.categories} categorySettings={financeCategories(prefs,records)} categoryFolders={prefs.categoryFolders} date={today} repository={repository} owner={owner} hideAmounts={financeHide} close={()=>setQuickFinance(false)} onSaved={()=>setQuickFinanceSaved(true)} upload={uploadFinanceFile} download={downloadFinanceFile}/>;})()}
     {homeEmbedded&&quickFinance&&(!repository||financeHidden||financeRead?.owner!==owner||financeRead?.ready!==true)&&<div role="status" className="rounded-xl border border-[var(--color-border)] p-3 text-sm">{financeHidden?"財務功能已停用":financeRead?.error||"財務資料尚未就緒"} <button type="button" onClick={()=>setQuickFinance(false)} aria-label="關閉" style={{border:0,background:"transparent",boxShadow:"none",width:44,height:44,display:"inline-grid",placeItems:"center",padding:0,flexShrink:0}}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>}
     {homeEmbedded&&quickFinanceSaved&&<div role="status" className="rounded-xl border border-[var(--color-border)] p-2 text-sm">已儲存財務紀錄 <button type="button" onClick={()=>setQuickFinanceSaved(false)} aria-label="關閉" style={{border:0,background:"transparent",boxShadow:"none",width:44,height:44,display:"inline-grid",placeItems:"center",padding:0,flexShrink:0}}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>}
     {recurringPayment&&repository&&recurringPayment.workspace_owner_id===owner&&<RecurringPaymentDialog key={recurringPayment.id+recurringPayment.payload.next} row={recurringPayment} records={finances.filter(row=>row.workspace_owner_id===owner)} repository={repository} hidden={financeHide} close={()=>setRecurringPayment(undefined)}/>}
     {taskLink&&repository&&<TaskLinkRunner {...taskLink} owner={owner} sources={linkSources}
      hideAmounts={financeHide} repository={repository} close={()=>setTaskLink(undefined)}/>}
     {!taskLink&&activeTask?.task_plan&&repository&&<TaskOccurrenceEditor key={activeTask.id+":"+(activeSlot?.key??"")}
      page={activeTask} recordOnly={instanceEditor?.recordOnly} initialRecord={instanceEditor?.resumeRecord} slot={activeSlot} executions={executionByTask.get(activeTask.id)??[]} repository={repository}
      update={onUpdate} remove={onDelete} sources={linkSources} runLink={slot=>{setInstanceEditor({...instanceEditor!,resumeRecord:true});setTaskLink({slot,task:activeTask});}} project={slot=>projectHealth(activeTask.id,slot)} recordHealth={!healthHidden?recordTaskHealth:undefined} close={()=>setInstanceEditor(undefined)}/>}
     {repository&&taskEditor&&todos.find(task=>task.id===taskEditor)&&<LifeItemEditor key={taskEditor} page={todos.find(task=>task.id===taskEditor)!} repository={repository} update={onUpdate} remove={onDelete} close={()=>setTaskEditor(undefined)} advanced={()=>{setTaskEditor(undefined);open(taskEditor);}}/>}
     {repository&&eventEditor&&(eventEditor.milestone
      ?<MilestoneForm key={eventEditor.id+":"+(occurrence??"")} occurrence={occurrence} initial={eventEditor} repository={repository} close={()=>setEventEditor(undefined)}/>
      :eventEditor.revision&&pages.some(page=>page.id===eventEditor.id&&page.life_mode==="schedule")?<LifeItemEditor key={eventEditor.id+":"+(occurrence??"")} event={eventEditor} occurrence={occurrence} repository={repository} update={onUpdate} remove={onDelete} close={()=>setEventEditor(undefined)}/>:<ScheduleForm key={eventEditor.id+":"+(occurrence??"")} occurrence={occurrence} initial={eventEditor} repository={repository} close={()=>setEventEditor(undefined)}/>)}
     {state.tab==='health'&&repository?<HealthWorkspace key={JSON.stringify([owner,healthFocus,healthOccurrence,healthTask])} rows={health} owner={owner} day={healthOccurrence?.day??(healthFocus||healthTask?localDateInput(selected):todayInput)} plannedTime={healthOccurrence?.time} taskFocus={healthTask} planExercise={tasksHidden?undefined:day=>{
      const date=new Date(day+'T00:00:00');setNewTask('tracked');
      change({tab:'calendar',date:date.getTime(),month:new Date(date.getFullYear(),date.getMonth(),1).getTime(),scroll:0});
     }} tasks={tasksHidden?[]:todos} habits={tasksHidden?[]:trackedReferences} repository={repository} taskOpen={open} focused={healthFocus}/>:state.tab==='finance'&&repository?<FinanceWorkspace header={financeHeader} key={(financeFocus??'finance')+':'+(financeDate??'')} requested={financeTab} focusId={financeFocus} focusDate={financeDate}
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
     {newTask&&<NewCalendarTask createSchedule={repository&&!scheduleHidden?event=>repository.saveSchedule(event):undefined} owner={owner} date={selected} sources={linkSources}
       create={createPlanningTask} close={()=>setNewTask(undefined)} startTracking={newTask==='tracked'}/>}
     {trackedTask&&repository&&legacyTrackedHabit&&<HabitTrackingDialog
       habit={legacyTrackedHabit} selected={trackedTask.date} today={today} repository={repository}
       close={()=>setTrackedTask(undefined)} edit={()=>{setHabitEditor(legacyTrackedHabit);setTrackedTask(undefined);}}
       adopt={onAdoptTask?async()=>{
        const page=await repository.adoptHabit(legacyTrackedHabit);
        onAdoptTask(page);setTrackedTask(undefined);setInstanceEditor({id:page.id});
       }:undefined}/>}
      {habitEditor&&repository&&<HabitForm modal key={habitEditor.id} habit={habitEditor} repository={repository} close={()=>setHabitEditor(undefined)}/>}
     {state.tab==='schedule'&&repository&&<section aria-label={sectionLabel('schedule')}>
       <SchedulePanel events={appointments} locale={language} create={()=>createSchedule()} edit={event=>{setOccurrence(undefined);setEventEditor(event);}}/>
     </section>}
     {state.tab==='achievements'&&<section className="space-y-4" aria-label={sectionLabel('achievements')}>
      <header className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{sectionLabel('achievements')}</h2><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showArchivedAchievements} onChange={e=>setShowArchivedAchievements(e.target.checked)}/>顯示封存</label></header>
      {todos.filter(task=>task.task_plan?.segments.at(-1)?.settings.tracking&&(showArchivedAchievements||!task.task_plan.retired)).map(task=>{
       const history=executionHistory(task.task_plan!,executionByTask.get(task.id)??[],todayInput,slot=>projectHealth(task.id,slot)).filter(slot=>slot.day<=todayInput);
       const stats=taskStatistics(history,todayInput,"daily"),completed=history.filter(slot=>slot.status==="complete").length;
       const days=Array.from({length:182},(_,i)=>localDateInput(addDays(today,i-181)));
       const byDay=new Map<string,number>();for(const slot of history)byDay.set(slot.day,Math.max(byDay.get(slot.day)??0,slot.status==="complete"?3:slot.amount>0?2:1));
       return <button key={task.id} type="button" onClick={()=>setAchievementTask(task.id)} className="block w-full rounded-xl border border-[var(--color-border)] p-4 text-left hover:bg-zinc-500/5"><div className="flex items-center justify-between"><span className="font-semibold">{task.title}{task.task_plan?.retired&&<small className="ml-2 opacity-60">已封存</small>}</span><span aria-hidden="true">›</span></div><div className="my-3 grid grid-cols-3 gap-2">{[["目前連續",stats.current],["最長連續",stats.longest],["累計達標",completed]].map(([label,value])=><div key={label}><div className="text-xs opacity-70">{label}</div><div className="text-lg font-semibold">{value} 次</div></div>)}</div><div className="overflow-x-auto"><div className="grid w-max grid-flow-col grid-rows-7 gap-1">{days.map(day=><span key={day} title={day} className="h-2.5 w-2.5 rounded-sm" style={{backgroundColor:(byDay.get(day)??0)>=2?"#38845d":"currentColor",opacity:[.08,.2,.45,1][byDay.get(day)??0]}}/>)}</div></div></button>;
      })}
      {!todos.some(task=>task.task_plan?.segments.at(-1)?.settings.tracking&&(showArchivedAchievements||!task.task_plan.retired))&&<p className="text-sm opacity-70">尚無成就。請在週期性任務的設定中啟用成就追蹤。</p>}
     </section>}
     {state.tab==='milestones'&&repository&&<section aria-label={sectionLabel('milestones')}>
       <MilestonesPanel events={milestones} anchor={today} open={event=>{setOccurrence(undefined);setEventEditor(event);}} create={createMilestone}/>
     </section>}
     {state.tab==='tasks'&&<section className="space-y-3" aria-label={sectionLabel('tasks')}>
       <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{sectionLabel('tasks')}</h2>
        <button type="button" className={button} onClick={()=>setNewTask('regular')}>新增任務</button>
       </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('life.taskViews')}>{(['all','today','upcoming','undated','overdue','completed'] as const).map(filter=><button type="button" className={button} aria-pressed={filter===state.filter} key={filter} onClick={()=>change({filter,scroll:0})}>{filter==='undated'?'無期限':filter==='overdue'?'已逾期':t('life.filter.'+filter)}</button>)}</div>
        <OutlinedField label={t('life.search')}><input type="search" aria-label={t('life.search')} value={state.query} onChange={event=>change({query:event.target.value,scroll:0})} className={button+' w-full bg-transparent'}/></OutlinedField>
        {collection(filtered,'nexus-life-tasks-view')}
       {repository&&matchingLegacyHabits.length>0&&<section className="space-y-2">
        <h3 className="font-semibold">既有追蹤紀錄</h3>
        {matchingLegacyHabits.map(habit=>
         <button key={habit.id} type="button" className={button+' block w-full text-left'} onClick={()=>setTrackedTask({id:habit.id,date:selected})}>{habit.title}</button>)}
       </section>}
        {healthSettings?.habits===true&&<GoalList rows={visibleHealth} day={localDateInput(selected)} linked={trackedReferences} addWater={()=>{setHealthOccurrence(undefined);setHealthTask(undefined);setHealthFocus('new-water');change({tab:'health',scroll:0});}} open={row=>{setHealthOccurrence(undefined);setHealthTask(undefined);setHealthFocus(row.id);change({tab:'health',scroll:0});}}/>}
     </section>}
     {state.tab==='records'&&<section aria-label="生活紀錄" className="space-y-4">
       <header><h2 className="text-xl font-semibold">生活紀錄</h2><p className="text-sm opacity-75">選擇要查看或管理的既有生活資料。</p></header>
       <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{enabled.filter(module=>module==="lists").map(module=>
         <button key={module} type="button" className="min-h-14 rounded-xl border border-[var(--color-border)] p-4 text-left hover:bg-zinc-500/10"
           onClick={()=>openModule(module)}>{lifeModules[module].label}<span className="mt-1 block text-sm opacity-70">{lifeModules[module].group}</span></button>)}</div>
     </section>}
     {state.tab==='overview'&&!homeEmbedded&&<LifeOverview achievementButton={achievementButton} owner={owner} dashboard={dashboard} todos={todos} anchor={today} today={today}
       selectedId={state.boardId} onSelectBoard={boardId=>change({boardId})}
       plannedExecutions={executionByTask} projectTaskSlot={projectHealth} openPlanned={(page,slot)=>setInstanceEditor({id:page.id,slot})}
       completePlanned={completeCalendarItem} health={visibleHealth} healthShared={Object.entries(healthSettings??{}).some(([key,on])=>key.startsWith('share_')&&on===true&&healthSettings?.['off_'+key.slice(6)]!==true)} finances={financeHidden?[]:finances} financeHide={financeHide} events={scheduleHidden?[]:appointments} milestones={milestonesHidden?[]:milestones} habits={tasksHidden?[]:legacyHabits} openSchedule={(event,occurrence)=>{setOccurrence(occurrence);setEventEditor(event);}}
       openModule={openModule} openRecurring={()=>{setFinanceDate(undefined);setFinanceFocus(undefined);setFinanceTab('subscription');change({tab:'finance',scroll:0});}} openTask={setTaskEditor} toggleTask={(id,completed)=>onUpdate(id,{completed})}/>}
     {state.tab==="overview"&&!homeEmbedded&&<LifeReminders key={JSON.stringify(owner)} owner={owner} day={localDateInput(today)} items={reminderItems}
      tasks={tasksHidden?[]:todos.map(task=>({id:task.id,title:task.title,completed:task.completed,due:task.due_date==null?undefined:localDateInput(new Date(task.due_date)),day:localDateInput(new Date(task.updated_at??task.created_at))}))}
      readRuns={readAutomationRuns} ruleBudgets={budgets} ruleTargets={milestonesHidden?[]:milestones}
      ruleExercises={exerciseAutomationSources(visibleHealth)} ruleHabits={tasksHidden||dashboard.config.hiddenModules.includes('habits')?[]:[...legacyHabits,...nativeRuleHabits]}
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
     {state.tab==='overview'&&!homeEmbedded&&<section aria-label="快速新增" className="space-y-2">
       <h2 className="text-lg font-semibold">快速新增</h2>
       <div className="flex flex-wrap gap-2">
         {!tasksHidden&&<button type="button" className={button} onClick={()=>openModule("tasks",true)}>新增待辦</button>}
         {!scheduleHidden&&<button type="button" className={button} onClick={()=>openModule("schedule",true)}>新增行程</button>}
         {!financeHidden&&repository&&<button type="button" className={button} onClick={()=>openModule("finance",true)}>記一筆</button>}
         {!dashboard.config.hiddenModules.includes("lists")&&storage&&<button type="button" className={button} onClick={()=>openModule("lists",true)}>新增生活紀錄</button>}
         {!dashboard.config.hiddenModules.includes("health")&&repository&&<button type="button" className={button} onClick={()=>openModule("health",true)}>記錄飲水</button>}
       </div>
     </section>}
     {(state.tab==='planning'||homeEmbedded)&&<>
      <PlanningView holidayFilters={holidayFilters} showMilestoneLabels={sources.milestones} financeActions={financeItemActions} compact={homeEmbedded} dateHeader={homeEmbedded?homeDateHeader:undefined} milestones={milestonesHidden?[]:milestones} todos={planningTodos} dates={dates} navigationDates={navigationDates} browseMonth={planningBrowseMonth} onBrowse={setPlanningBrowseMonth} gridDays={homeWeek} selected={selected} today={today} language={language} tasksHidden={!!tasksHidden} scheduleHidden={!!scheduleHidden} milestonesHidden={!!milestonesHidden} hasRepository={!!repository} planningBusy={planningBusy} setPlanningBusy={setPlanningBusy} planningDrag={planningDrag} setPlanningDrag={setPlanningDrag} setDate={setDate} createTask={day=>{setDate(day);setNewTask('regular');}} createSchedule={createSchedule} createMilestone={day=>{setOccurrence(undefined);setEventEditor(newMilestone(owner,day));}} openEvent={item=>{if(item.taskSlot)setInstanceEditor({id:item.sourceId,slot:item.taskSlot});else openEvent(item);}} completeCalendarItem={completeCalendarItem} adjustAmount={adjustAmount} achievementButton={achievementButton} renderHabit={(id,day)=>{const habit=habits.find(row=>row.id===id);return habit&&repository?<HabitCheckIn habit={habit} date={day} repository={repository}/>:null;}} onCreate={createPlanningTask} onUpdate={onUpdate} openTaskEditor={openTaskEditor} setEventError={setEventError} changePlanningParent={changePlanningParent} movePlanningTask={movePlanningTask} period={planningPeriod} setPeriod={setPlanningPeriod} canScheduleTask={canScheduleTask} scheduleTask={schedulePlanningTask} adjustTimeline={adjustPlanningEvent}/>
      {homeEmbedded&&newTask&&<NewCalendarTask createSchedule={repository&&!scheduleHidden?event=>repository.saveSchedule(event):undefined} owner={owner} date={selected} sources={linkSources} create={createPlanningTask} close={()=>setNewTask(undefined)} startTracking={newTask==='tracked'}/>}
      {trackedTask&&repository&&habits.find(habit=>habit.id===trackedTask.id)&&<HabitTrackingDialog habit={habits.find(habit=>habit.id===trackedTask.id)!} selected={trackedTask.date} today={today} repository={repository} close={()=>setTrackedTask(undefined)} edit={()=>{setHabitEditor(habits.find(habit=>habit.id===trackedTask.id));setTrackedTask(undefined);}}/>}
      {habitEditor&&repository&&<HabitForm modal key={habitEditor.id} habit={habitEditor} repository={repository} close={()=>setHabitEditor(undefined)}/>}
     </>}
      {calendarSettlement&&settlementSeries?.kind==='subscription'&&repository&&<SettlementDialog
       row={settlementPlan(settlementSeries)} records={finances} repository={repository} hide={financeHide}
       initialPerson={calendarSettlement.person} initialPeriod={calendarSettlement.day} close={()=>setCalendarSettlement(undefined)}/>}
     {state.tab==='calendar'&&<>
      <div className="life-calendar-toolbar">
       <DateNavigationHeader date={month} level="month" locale={language} onToday={()=>selectCalendarDate(today)} onMove={movePeriod}/>
       <details ref={filterPopover} className="life-calendar-filter"><summary><SlidersHorizontal size={17} aria-hidden="true"/><span>篩選</span></summary><div className="life-calendar-filter-panel" aria-label="事件來源">
        <label className="life-calendar-repeat-filter"><span>重複類型</span><select aria-label="重複類型" value={calendarFilter} onChange={event=>setCalendarFilter(event.target.value)}>
         <option value="all">全部</option><option value="once">單次</option><option value="recurring">週期性</option><option value="tracked">追蹤任務</option>
        </select></label>
        {([
         ['tasks','任務',!tasksHidden],['schedule','行程',!scheduleHidden&&repository],['milestones','重要日期',!milestonesHidden&&repository],
         ['health','健康事項',!healthHidden&&repository&&(healthSettings?.calendar||healthSettings?.calendarCycle||healthSettings?.calendarMedication||healthSettings?.calendar_body||healthSettings?.calendar_diet||healthSettings?.calendar_sleep)],
         ['finance','財務日期',!financeHidden&&repository],
        ] as const).map(([key,label,visible])=>visible?<label key={key} className="flex items-center gap-2">
         <input type="checkbox" checked={sources[key]} onChange={event=>setSources({...sources,[key]:event.target.checked})}/>{label}
        </label>:null)}
        <hr className="my-1 border-[var(--color-border)]"/>
        {([["general","一般節日"],["lunar","傳統農曆節日"],["national","台灣國定假日"]] as const).map(([key,label])=><label key={key} className="flex items-center gap-2"><input type="checkbox" checked={holidayFilters[key]} onChange={event=>setHolidayFilters({...holidayFilters,[key]:event.target.checked})}/>{label}</label>)}
       </div></details>
      </div>
      {calendarListReminders.length>0&&<section className="space-y-1" aria-label="清單日期提醒">
       <h3 className="font-semibold">清單日期提醒</h3>
       {calendarListReminders.map(item=><button key={item.id} type="button" className={button+' block text-left'} onClick={()=>{
        setListFocus(item.listId);change({tab:'lists',scroll:0});
       }}>{item.day} · {item.title}</button>)}
      </section>}

      <div className="life-calendar-layout" data-details-open="true">
       <div className="min-w-0"><CalendarMonth holidayFilters={holidayFilters} days={gridDays} events={dates} selected={selected} today={today} month={month} locale={language} select={selectCalendarDate}/></div>
       <aside id="life-calendar-details" className="life-day-details space-y-3" aria-label="日期詳情">
        <div className="flex items-center justify-between gap-2">
         <div className="min-w-0" aria-live="polite"><h3 className="font-semibold">{selected.toLocaleDateString(language,{month:"long",day:"numeric"})}</h3><p className="text-xs opacity-65">{selected.toLocaleDateString(language,{weekday:"long"})} · {t('life.dayItems')}</p></div>
         <AddMenu iconOnly items={[
          ...(!scheduleHidden&&repository?[{label:'新增行程',action:()=>createSchedule()}]:[]),
          ...(!milestonesHidden&&repository?[{label:'新增重要日期',action:createMilestone}]:[]),
          ...(!tasksHidden?[{label:'新增任務',action:()=>setNewTask('regular')}]:[]),
         ]}/>
        </div>
        {(['全天','上午','下午'] as const).map(label=>{
         const allDay=label==='全天';
         const items=dailyItems.filter(item=>allDay?!!item.allDay||item.startsAt==null:!item.allDay&&item.startsAt!=null&&(new Date(item.startsAt).getHours()<12)===(label==='上午'));
         const flexible=allDay&&!tasksHidden&&sources.tasks&&repository&&selected<=today&&calendarFilter!=='once'
          ?legacyHabits.filter(habit=>habit.cadence!=='daily'&&habit.started_on<=localDateInput(selected)
           &&!dailyItems.some(item=>item.source==='habits'&&item.sourceId===habit.id)):[];
         const hasFlexible=allDay&&!tasksHidden&&sources.tasks&&flexibleTasks.length>0;
         if(!items.length&&!flexible.length&&!hasFlexible)return allDay&&!dailyItems.length?<p key={label} className="life-calendar-empty">當日沒有安排事項</p>:null;
         const tracked=(habit:Habit)=><div key={habit.id} className="grid gap-1">
          <button type="button" className="text-left text-sm" onClick={()=>setTrackedTask({id:habit.id,date:selected})}>↻ {habit.title}</button>
          {repository&&<HabitCheckIn habit={habit} date={selected} repository={repository}/>}
         </div>;
         return <section key={label} className="grid gap-1"><h4 className="text-sm font-semibold">{label}</h4>
          {items.map(item=>{
           const habit=item.source==='habits'?habits.find(row=>row.id===item.sourceId):undefined;
           if(habit)return tracked(habit);
           const financeLabel=item.source==='finance'? /^(預計扣款|預計收入|預計轉帳|待確認|待結算|已跳過|已入帳|貸款到期|信用卡繳款|負債到期|目標日期) · (.+)$/.exec(item.title):null;
           const fromModule=item.source==='finance'||item.source==='health';
           const schedule=item.source==='schedule'||item.source==='milestones'?events.find(row=>row.id===item.sourceId):undefined;
           const notes=schedule&&(item.occurrence?scheduleOccurrence(schedule,item.occurrence)?.event.notes:schedule.notes);
           const isTask=item.source==='tasks'||item.source==='taskStart';
           const sourceLabel=({schedule:"行程",milestones:"重要日期",tasks:"任務",taskStart:"任務",habits:"追蹤任務",health:"健康",finance:"財務"} as const)[item.source];
           const timeFormat=new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
           const timeLabel=!item.allDay&&item.startsAt!=null?timeFormat.format(item.startsAt)+(item.endsAt!=null&&item.endsAt>item.startsAt?" – "+timeFormat.format(item.endsAt):""):"";
           return <details key={calendarEventKey(item)} className={"life-day-event "+calendarEventClass(item)}>
            <summary className="life-day-event-summary">
             <span className="life-day-event-icon"><CalendarSourceIcon item={item}/></span>
             <span className="min-w-0 flex-1"><span className="block break-words font-medium">{financeLabel?financeLabel[2]:item.title}</span><span className="block text-xs opacity-65">{[timeLabel,sourceLabel,financeLabel?.[1],item.taskSlot?statusLabels[item.taskSlot.status]:null].filter(Boolean).join(" · ")}</span></span>
             <Ellipsis size={18} className="shrink-0 opacity-60" aria-hidden="true"/>
            </summary>
            <div className="life-day-event-expanded">
             {notes&&<p className="whitespace-pre-wrap break-words">{notes}</p>}
             <div className="life-day-event-actions">
              <button type="button" className={button} onClick={()=>openEvent(item)}>{fromModule?'開啟來源':'編輯'}</button>
              {isTask&&<button type="button" className={button} onClick={()=>completeCalendarItem(item)}>{item.taskSlot?.settings.action?'執行任務':item.completed?'恢復':'完成'}</button>}
              {financeItemActions(item)}
             </div>
            </div>
           </details>;

          })}
          {allDay&&!tasksHidden&&sources.tasks&&flexibleTasks.map(({task,slot})=><button type="button" key={slot.key} className={button+' text-left'}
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
 </Root>;
}
