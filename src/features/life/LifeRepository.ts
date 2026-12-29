import { pageSchedule, schedulePageFields } from "./LifeItemModel";
import { automaticBilling, automaticFinanceId, billingDue, scheduledDates } from "./finance/recurringWorkspace";
import { chargeEvent, receiptEvent, sharedEventCash, isSharedBilling, sharedBalances, storeSharedEvent, decodeSharedEvent, decodeSharedSettings, type SharedEvent } from "./finance/sharedBalance";
import { withoutCustomIcons } from "./withoutCustomIcons";
import { categoryReferences, moveCategoryReference } from "./finance/categories";
import {prepareListMove} from "./listMove";
import { purchasedCount, validateReplenishment, type Replenishment, type PurchaseReceipt } from "./replenishment";
import { emptyStock, stockId, type StockData, type StockEvent, type StockPosition } from "./inventory";
import type { TaskLink } from "./taskLink";
import { civilAdvance } from "./civilPeriods";
import { convertHabit, defaultTaskSettings, editTaskPlan, makeExecution, sameTaskData, type TaskExecution, type TaskSlot, type TaskStatus } from "./taskPlan";
import { automationRunId, automationScheduleId, validAutomationAction, type Reminder, type ReminderRule, type AutomationRun, type AutomationRunStatus } from "./reminderModel";
import { previewFieldConversion } from "./listConfiguration";
import type { HealthRecord } from "./health/model";
import { financeDate, financeRow, financeRows, settlementPlan, type FinanceRecord } from "./finance/model";
import { minorUnits } from "./finance/money";
import { planPeople, allocateSettlement, settlementPeriods } from "./finance/settlement";
import { localDateInput } from "../../lib/todoCalendar";
import { currentPlanPeriod, recurringTerms, subscriptionNext } from "./finance/ledger";
import type { IDBPDatabase } from "idb";
import { WorkspacePersistence, type WorkspaceChange } from "../../infrastructure/sync/workspacePersistence";
import { LIFE_STORES, emptyLife, lifeBase, type LifeData, type LifeItem, type LifeList, type LifeRecord, type LifeStore } from "./lists";
import { dashboardSettingsKey, isDashboardConfig, sameConfig, type LifeDashboardConfig } from "./dashboard/model";

import type { Page } from "../../lib/types";
import { dashboardId, validateLifeSyncRecord, type DashboardRecord, type ScheduleEvent, type Habit, type TimerResult, type AutomationRunRecord } from "./syncRecords";

/** Uses the workspace transaction/outbox, not a separate sync queue. */
export class LifeRepository {
  constructor(
    private db: IDBPDatabase,
    private owner: () => string | null,
  ) {}
  async readDashboard(): Promise<LifeDashboardConfig | undefined> {
    const owner = this.owner();
    const synced = owner ? await this.db.get("life_dashboard_configs", dashboardId(owner)) as DashboardRecord | undefined : undefined;
    const legacy = synced ? undefined : await this.db.get("settings", dashboardSettingsKey(owner));
    if (this.owner() !== owner) throw Error("帳號已切換");
    const config = synced?.config ?? legacy?.value;
    if (config === undefined) return;
    if (!isDashboardConfig(config)) throw Error("儀表板設定格式無效");
    return config;
  }

  async saveDashboard(config: LifeDashboardConfig, baseline?: LifeDashboardConfig) {
    const owner = this.owner();
    if (!isDashboardConfig(config)) throw Error("儀表板設定格式無效");
    const id = dashboardSettingsKey(owner);
    const current = owner ? await this.db.get("life_dashboard_configs", id) as DashboardRecord | undefined : undefined;
    if (this.owner() !== owner) throw Error("帳號已切換");
    const checkBaseline = (saved: unknown) => {
      if (baseline && isDashboardConfig(saved) && !sameConfig(saved, baseline)) {
        throw Error("配置已在其他裝置更新，請取消編輯後重新開啟自訂。");
      }
    };
    if (current) {
      checkBaseline(current.config);
      await new WorkspacePersistence(this.db).mutate(owner, [{
        type: "life_dashboard_configs", kind: "save", value: { ...current, config, updated_at: Date.now() },
      }]);
    } else {
      // Keep the pre-sync snapshot until a successful cloud pull determines its base revision.
      const tx = this.db.transaction(["settings", "life_dashboard_configs"], "readwrite");
      const importedDuringSave = owner && await tx.objectStore("life_dashboard_configs").get(id);
      if (importedDuringSave) {
        await tx.done;
        throw Error("配置已同步，請重新確認後再儲存");
      }
      const previous = await tx.objectStore("settings").get(id);
      checkBaseline(previous?.value);
      await tx.objectStore("settings").put({ key: id, value: config, owner_id: owner });
      await tx.done;
      if (owner && typeof window !== "undefined") window.dispatchEvent(new Event("nexus-workspace-refresh-request"));
    }
  }

  async dashboardConflict() {
    const owner = this.owner();
    return !!owner && await new WorkspacePersistence(this.db).hasDashboardConflict(owner);
  }

  async resolveDashboard(preferLocal: boolean) {
    const owner = this.owner();
    if (!owner || !await new WorkspacePersistence(this.db).resolveDashboard(owner, preferLocal)) {
      throw Error("請先重新同步以取得雲端版本，再處理衝突。");
    }
  }

  async convertPlanningItem(id:string,mode:"task"|"schedule",schedule?:ScheduleEvent,taskPatch?:Partial<Page>) {
    const owner=this.owner();
    const existing=await this.db.get("pages",id) as Page|undefined;
    const legacy=!existing&&mode==="task"?await this.db.get("life_schedule_events",id) as ScheduleEvent|undefined:undefined;
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(existing&&(existing.workspace_owner_id!==owner||existing.kind!=="todo"||existing.deleted_at!=null)||!existing&&(!legacy||legacy.workspace_owner_id!==owner||legacy.deleted_at!=null||legacy.milestone))throw Error("找不到事項");
    const page:Page=existing??{id,kind:"todo",title:legacy!.title,format:"flow",content_json:{type:"doc",content:[{type:"paragraph"}]},content_text:"",created_at:legacy!.created_at,updated_at:legacy!.updated_at,deleted_at:null,revision:1,device_id:"life",workspace_owner_id:owner,...schedulePageFields(legacy!)};
    if((page.life_mode??"task")===mode)return;
    if(mode==="schedule"){
      const pages=await this.db.getAll("pages") as Page[];
      if(this.owner()!==owner)throw Error("帳號已切換");
      if(page.planning_parent||pages.some(child=>child.workspace_owner_id===owner&&child.deleted_at==null&&child.planning_parent===id)||!schedule||schedule.id!==id||schedule.workspace_owner_id!==owner||schedule.milestone)throw Error("請先移出子事項並設定行程時間");
      validateLifeSyncRecord("life_schedule_events",schedule);
    }
    const previous=pageSchedule(page);
    const settings=previous?{...defaultTaskSettings(new Date(previous.starts_at)),anchor:previous.all_day?new Date(previous.starts_at).toISOString().slice(0,10):localDateInput(new Date(previous.starts_at)),notes:previous.notes}:undefined;
    const taskFields:Partial<Page>=taskPatch??(settings?{task_plan:page.task_plan??editTaskPlan({segments:[],excluded:[],overrides:{}},undefined,"all",settings),due_date:Date.parse(settings.anchor+"T00:00:00")}:{}); 
    const value:Page={...page,...(mode==="schedule"?schedulePageFields(schedule!):{...taskFields,life_mode:"task" as const}),updated_at:Date.now()};
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"pages",kind:"save",value}],[{type:"pages",id,revision:existing?.revision??null},...(legacy?[{type:"life_schedule_events" as const,id,revision:legacy.revision}]:[])]);
  }

  async readUnifiedSchedules(): Promise<ScheduleEvent[]> {
    const owner=this.owner();
    const pages=await this.db.getAll("pages") as Page[];
    if(this.owner()!==owner)throw Error("帳號已切換");
    return pages.filter(page=>page.kind==="todo"&&page.workspace_owner_id===owner&&page.deleted_at==null)
      .flatMap(page=>{const event=pageSchedule(page);return event?[event]:[];});
  }

  private async unifiedScheduleChange(event:ScheduleEvent,owner:string|null,remove=false) {
    if(event.workspace_owner_id!==owner||event.milestone)throw Error("事項類型或帳號不符");
    if(!remove)validateLifeSyncRecord("life_schedule_events",event);
    const existing=await this.db.get("pages",event.id) as Page|undefined;
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(existing&&(existing.workspace_owner_id!==owner||existing.kind!=="todo"||existing.life_mode!=="schedule"))throw Error("事項識別碼衝突");
    if(remove&&!existing)throw Error("找不到行程");
    if(existing&&existing.revision!==event.revision)throw Error("行程已更新，請重新載入");
    const value:Page={...(existing??{id:event.id,kind:"todo",title:event.title,format:"flow",content_json:{type:"doc",content:[{type:"paragraph"}]},content_text:"",created_at:event.created_at,updated_at:event.updated_at,deleted_at:null,revision:1,device_id:"life",workspace_owner_id:owner}),...schedulePageFields(event),updated_at:Date.now()};
    const change:WorkspaceChange={type:"pages",kind:remove?"soft_delete":"save",value};
    return {change,guard:{type:"pages" as const,id:event.id,revision:existing?.revision??null}};
  }

  async saveUnifiedSchedule(event:ScheduleEvent,remove=false) {
    const owner=this.owner();
    const {change,guard}=await this.unifiedScheduleChange(event,owner,remove);
    await new WorkspacePersistence(this.db).mutate(owner,[change],[guard]);
  }

  async readSchedule(): Promise<ScheduleEvent[]> {
    const owner = this.owner();
    const [rows,pages] = await Promise.all([this.db.getAll("life_schedule_events") as Promise<ScheduleEvent[]>,this.db.getAll("pages") as Promise<Page[]>]);
    if (this.owner() !== owner) throw Error("帳號已切換");
    // Legacy schedules remain readable and editable without a destructive data migration.
    // A corresponding Page (including a tombstone or a converted task) takes precedence.
    const ownedPages=pages.filter(page=>page.workspace_owner_id===owner);
    const pageIds=new Set(ownedPages.map(page=>page.id));
    const unified=ownedPages.filter(page=>page.kind==="todo"&&page.deleted_at==null).flatMap(page=>{const event=pageSchedule(page);return event?[event]:[];});
    return [...rows.map(row => withoutCustomIcons("life_schedule_events", row)).filter(row => row.workspace_owner_id === owner && row.deleted_at == null && (row.milestone||!pageIds.has(row.id))), ...unified]
      .sort((a, b) => a.starts_at - b.starts_at || a.title.localeCompare(b.title));
  }

  async saveSchedule(event: ScheduleEvent, remove = false) {
    const owner = this.owner();
    if (owner !== event.workspace_owner_id) throw Error("帳號已切換");
    if(!event.milestone){
      const [legacy,page]=await Promise.all([this.db.get("life_schedule_events",event.id) as Promise<ScheduleEvent|undefined>,this.db.get("pages",event.id) as Promise<Page|undefined>]);
      if(this.owner()!==owner)throw Error("帳號已切換");
      if(page||!legacy)return this.saveUnifiedSchedule(event,remove);
      if(legacy.workspace_owner_id!==owner||legacy.deleted_at!=null||legacy.revision!==event.revision)throw Error("行程已更新，請重新載入");
      await new WorkspacePersistence(this.db).mutate(owner,[{type:"life_schedule_events",kind:remove?"soft_delete":"save",value:event}],[{type:"life_schedule_events",id:event.id,revision:event.revision},{type:"pages",id:event.id,revision:null}]);
      return;
    }
    await new WorkspacePersistence(this.db).mutate(owner, [{
      type: "life_schedule_events", kind: remove ? "soft_delete" : "save", value: event,
    }]);
  }

  async readAutomationRuns():Promise<AutomationRunStatus[]> {
    const owner=this.owner();
    const legacyKey="life-automation-runs:"+JSON.stringify(owner);
    const legacy=await this.db.get("settings",legacyKey);
    const previous:AutomationRun[]=legacy?.owner_id===owner&&Array.isArray(legacy.value)?legacy.value:[];
    if(owner&&previous.length){
      const changes=await Promise.all(previous.map(async run=>{
        const hash=(await automationScheduleId(JSON.stringify([owner,"automation-history",run]))).slice("automation:".length);
        const id=[hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join("-");
        return {...this.automationRunChange(owner,run,id),createOnce:true};
      }));
      if(this.owner()!==owner)throw Error("帳號已切換");
      await new WorkspacePersistence(this.db).mutate(owner,changes);
      await this.db.delete("settings",legacyKey);
    }
    const [records,queued]=await Promise.all([
      this.db.getAll("life_automation_runs") as Promise<AutomationRunRecord[]>,
      owner?new WorkspacePersistence(this.db).pending(owner):[],
    ]);
    if(this.owner()!==owner)throw Error("帳號已切換");
    const status=new Map(queued.flatMap(batch=>batch.operations.filter(op=>op.entity_type==="life_automation_runs")
      .map(op=>[op.entity_id,{pending:true,syncError:batch.error}] as const)));
    const attempts=[...(owner?[]:previous),...records.filter(row=>row.workspace_owner_id===owner&&row.deleted_at==null)
      .map(row=>({...row.run,...status.get(row.id)}))].sort((a,b)=>b.at-a.at);
    const byOccurrence=new Map<string,AutomationRunStatus>();
    for(const run of attempts){
      const prior=byOccurrence.get(run.id);
      const preferred=!prior||(prior.error&&!run.error)?run:prior;
      byOccurrence.set(run.id,{...preferred,attempts:(prior?.attempts??0)+1,previousError:prior?.previousError??run.error,
        history:[...(prior?.history??[]),run]});
    }
    return [...byOccurrence.values()].sort((a,b)=>b.at-a.at);
  }

  private automationRunChange(owner:string|null,run:AutomationRun,id=crypto.randomUUID()):WorkspaceChange {
    const value:AutomationRunRecord={id,workspace_owner_id:owner,revision:0,
      created_at:run.at,updated_at:run.at,deleted_at:null,run};
    return {type:"life_automation_runs",kind:"save",value};
  }

  executeScheduleRule(occurrence:Reminder) {
    return this.executeAutomation(occurrence,receipt=>this.runScheduleAutomation(occurrence,receipt));
  }

  executeTaskRule(occurrence:Reminder) {
    return this.executeAutomation({...occurrence,id:"task:"+occurrence.id},receipt=>this.runTaskAutomation(occurrence,receipt));
  }

  executeRule(occurrence:Reminder,rule:ReminderRule) {
    if(!validAutomationAction(rule))throw Error("自動化動作設定無效");
    return this.executeAutomation({...occurrence,id:automationRunId(rule.action,occurrence.id)},async receipt=>{
      switch(rule.action){
        case "schedule": return this.runScheduleAutomation(occurrence,receipt);
        case "task": return this.runTaskAutomation(occurrence,receipt);
        case "estimate": return this.runEstimateAutomation(occurrence,rule,receipt);
        case "relation": return this.runRelationAutomation(occurrence,rule,receipt);
        case "update-task": return this.runTaskUpdateAutomation(rule,receipt);
        default: throw Error("此規則不需要寫入工作區");
      }
    });
  }

  private async runEstimateAutomation(occurrence:Reminder,rule:ReminderRule,receipt:WorkspaceChange) {
    const owner=this.owner(), currency=rule.currency!;
    const hash=await automationScheduleId(JSON.stringify([owner,"estimate",occurrence.id]));
    if(this.owner()!==owner)throw Error("帳號已切換");
    const value=financeRow(owner,"estimate",{
      title:occurrence.title,date:occurrence.day,amount:minorUnits(rule.amount!,currency).toString(),
      currency,category:"",notes:"",
    },"automation_estimate_"+hash.slice("automation:".length));
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"life_finance_records",kind:"save",value,createOnce:true},receipt]);
  }

  private async runRelationAutomation(occurrence:Reminder,rule:ReminderRule,receipt:WorkspaceChange) {
    const owner=this.owner();
    const hash=await automationScheduleId(JSON.stringify([owner,"relation",occurrence.id]));
    const list=await this.db.get("life_lists",rule.destinationList!) as LifeList|undefined;
    const field=list?.fields.find(field=>field.id===rule.relationField&&!field.archived&&field.relation);
    if(!list||list.workspace_owner_id!==owner||list.deleted_at!=null||!field)throw Error("找不到清單或關聯欄位");
    const unified=field.relation==="schedule"?await this.db.get("pages",rule.relationId!) as Page|undefined:undefined;
    const from=field.relation==="task"||unified?.life_mode==="schedule"?"pages":"life_schedule_events";
    const source=await this.db.get(from,rule.relationId!) as Page|ScheduleEvent|undefined;
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(!source||source.workspace_owner_id!==owner||source.deleted_at!=null
      ||(from==="pages"? (source as Page).kind!=="todo"||((source as Page).life_mode==="schedule")!==(field.relation==="schedule"):!!(source as ScheduleEvent).milestone!==(field.relation==="milestone"))){
      throw Error("關聯來源不存在或已刪除");
    }
    const values=Object.fromEntries(list.fields.filter(item=>!item.archived&&!item.relation&&item.defaultValue!==undefined)
      .map(item=>[item.id,item.defaultValue]));
    values[field.id]=source.id;
    const value:LifeItem={...lifeBase(owner,occurrence.title),id:"automation_relation_"+hash.slice("automation:".length),
      list_id:list.id,category_id:null,values,attachment_ids:[],schema_version:list.schema_version};
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"life_items",kind:"save",value,createOnce:true},receipt],
      [{type:from,id:source.id,revision:source.revision}]);
  }

  private async runTaskUpdateAutomation(rule:ReminderRule,receipt:WorkspaceChange) {
    const owner=this.owner();
    const task=await this.db.get("pages",rule.updateTask!) as Page|undefined;
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(!task||task.workspace_owner_id!==owner||task.deleted_at!=null||task.kind!=="todo"||task.life_mode==="schedule")throw Error("待辦不存在或已刪除");
    const field=rule.updateField!;
    if(field==="completed"&&(task.task_repeat||task.task_plan))throw Error("週期待辦的完成狀態須手動更新");
    const desired=field==="completed"?rule.updateValue==="true":rule.updateValue!.trim();
    const persistence=new WorkspacePersistence(this.db);
    const value:Page={...task,[field]:desired,revision:task.revision+1,updated_at:Date.now()};
    await persistence.mutate(owner,[{type:"pages",kind:"save",value,automationField:field},receipt],
      [{type:"pages",id:task.id,revision:task.revision}]);
  }

  private async executeAutomation(occurrence:Reminder, action:(receipt:WorkspaceChange)=>Promise<void>) {
    const owner=this.owner();
    const previous=(await this.readAutomationRuns()).find(run=>run.id===occurrence.id);
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(previous&&!previous.error)return;
    const data={id:occurrence.id,title:occurrence.title.slice(0,100),day:occurrence.day,at:Date.now()};
    try{
      await action(this.automationRunChange(owner,data));
    }catch(error){
      if(this.owner()!==owner)throw Error("帳號已切換");
      await new WorkspacePersistence(this.db).mutate(owner,[this.automationRunChange(owner,{
        ...data,at:Date.now(),error:(error instanceof Error?error.message.slice(0,240):"")||"執行失敗",
      })]);
      throw error;
    }
  }

  private async runTaskAutomation(occurrence:Reminder,receipt:WorkspaceChange) {
    const owner=this.owner();
    const hash=await automationScheduleId(JSON.stringify([owner,"task",occurrence.id]));
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(!occurrence.title.trim()||occurrence.title.length>100)throw Error("請確認待辦名稱");
    const due=new Date(occurrence.day+"T00:00:00").getTime();
    if(!Number.isFinite(due))throw Error("請確認待辦日期");
    const now=Date.now();
    const id="automation_task_"+hash.slice("automation:".length);
    const value:Page={
      id,kind:"todo",title:occurrence.title,due_date:due,completed:false,format:"flow",
      content_json:{type:"doc",content:[{type:"paragraph",attrs:{id:"blk_"+id}}]},content_text:"",
      created_at:now,updated_at:now,deleted_at:null,revision:1,device_id:"automation",workspace_owner_id:owner,
    };
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"pages",kind:"save",value,createOnce:true},receipt]);
  }

  async runScheduleAutomation(occurrence:Reminder,receipt?:WorkspaceChange) {
    const owner=this.owner();
    // Keep existing occurrence identifiers so rules created before this change remain deduplicated.
    const id=await automationScheduleId(occurrence.id);
    if(this.owner()!==owner)throw Error("帳號已切換");
    const date=Date.parse(occurrence.day+"T00:00:00Z");
    if(!occurrence.title.trim()||occurrence.title.length>100||!Number.isFinite(date))throw Error("請確認行程名稱與日期");
    const value:ScheduleEvent={id,workspace_owner_id:owner,revision:0,created_at:date,updated_at:date,
      deleted_at:null,title:occurrence.title,starts_at:date,ends_at:date,all_day:true,category:"自動化",notes:""};
    const [existing,legacy]=await Promise.all([this.db.get("pages",id) as Promise<Page|undefined>,this.db.get("life_schedule_events",id) as Promise<ScheduleEvent|undefined>]);
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(legacy&&!existing){
      if(legacy.workspace_owner_id!==owner)throw Error("事項識別碼衝突");
      if(receipt)await new WorkspacePersistence(this.db).mutate(owner,[receipt]);
      return;
    }
    if(existing){
      if(existing.workspace_owner_id!==owner)throw Error("事項識別碼衝突");
      if(receipt)await new WorkspacePersistence(this.db).mutate(owner,[receipt]);
      return;
    }
    const {change}=await this.unifiedScheduleChange(value,owner);
    await new WorkspacePersistence(this.db).mutate(owner,[
      {...change,createOnce:true},
      ...(receipt?[receipt]:[]),
    ]);
  }

  async readTaskExecutions(): Promise<TaskExecution[]> {
    const owner = this.owner();
    const rows = await this.db.getAll("life_task_executions") as TaskExecution[];
    if (this.owner() !== owner) throw Error("帳號已切換");
    return rows.filter(row => row.workspace_owner_id === owner && row.deleted_at == null);
  }

  async saveTaskExecution(task: Page, slot: TaskSlot, status: TaskStatus, amount: number, completedAt?:number) {
    const owner = this.owner();
    if (!task.task_plan || (task.workspace_owner_id ?? null) !== owner) throw Error("找不到此任務");
    if(slot.settings.action&&(status==="complete"||status==="partial"))throw Error("請透過連動操作記錄實際結果");
    const value = makeExecution(task, slot, status, amount, Date.now(), completedAt);
    if (slot.record?.status === status && slot.record.amount === value.amount && (completedAt==null||slot.record.completed_at===value.completed_at)) return;
    const saved = await this.db.get("pages",task.id) as Page | undefined;
    if (!saved || (saved.workspace_owner_id??null)!==owner || this.owner()!==owner || saved.deleted_at!=null
      || !sameTaskData(saved.task_plan,task.task_plan)) throw Error("任務設定已變更，請重新開啟");
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"life_task_executions",kind:"save",value}],
      [{type:"pages",id:task.id,revision:saved.revision}]);
  }

  async readHabits(): Promise<Habit[]> {
    const owner = this.owner();
    const habits = await this.db.getAll("life_habits") as Habit[];
    if (this.owner() !== owner) throw Error("帳號已切換");
    return habits.filter(habit => habit.workspace_owner_id === owner && habit.deleted_at == null)
      .sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
  }

  async adoptHabit(habit: Habit): Promise<Page> {
    const owner=this.owner();
    if (habit.workspace_owner_id!==owner) throw Error("帳號已切換");
    const existing=await this.db.get("pages",habit.id) as Page|undefined;
    if (existing?.task_plan?.legacyHabitId===habit.id && (existing.workspace_owner_id??null)===owner) return existing;
    if (existing) throw Error("原有習慣的識別碼已被另一筆任務使用");
    const {plan,records}=convertHabit(habit);
    const value:Page={
      id:habit.id,kind:"todo",title:habit.title,format:"flow",content_json:{type:"doc",content:[{type:"paragraph"}]},content_text:"",
      created_at:habit.created_at,updated_at:Date.now(),deleted_at:null,revision:1,device_id:"life",
      workspace_owner_id:owner,completed:false,task_plan:plan,
    };
    const changes:WorkspaceChange[]=[{type:"pages",kind:"save",value,createOnce:true},
      ...records.map(row=>({type:"life_task_executions" as const,kind:"save" as const,value:row,createOnce:true}))];
    if (this.owner()!==owner) throw Error("帳號已切換");
    await new WorkspacePersistence(this.db).mutate(owner,changes,[{type:"life_habits",id:habit.id,revision:habit.revision}]);
    return await this.db.get("pages",habit.id) as Page;
  }

  async saveHabit(habit: Habit, remove = false) {
    const owner = this.owner();
    if (owner !== habit.workspace_owner_id) throw Error("帳號已切換");
    await new WorkspacePersistence(this.db).mutate(owner, [{
      type: "life_habits", kind: remove ? "soft_delete" : "save", value: { ...habit, updated_at: Date.now() },
    }]);
  }

  async saveScheduleSplit(previous: ScheduleEvent, next?: ScheduleEvent) {
    const owner = this.owner();
    if (previous.workspace_owner_id !== owner || next && next.workspace_owner_id !== owner) throw Error("帳號已切換");
    const [legacy,page]=await Promise.all([this.db.get("life_schedule_events",previous.id) as Promise<ScheduleEvent|undefined>,this.db.get("pages",previous.id) as Promise<Page|undefined>]);
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(!previous.milestone&&(!next||!next.milestone)&&(page||!legacy)){
      {
        const rows=await Promise.all([previous,...(next?[next]:[])].map(event=>this.unifiedScheduleChange(event,owner)));
        await new WorkspacePersistence(this.db).mutate(owner,rows.map(row=>row.change),rows.map(row=>row.guard));
        return;
      }
    }
    if(!legacy||legacy.workspace_owner_id!==owner||legacy.deleted_at!=null||legacy.revision!==previous.revision)throw Error("行程已更新，請重新載入");
    await new WorkspacePersistence(this.db).mutate(owner, [
      { type: "life_schedule_events", kind: "save", value: previous },
      ...(next ? [{ type: "life_schedule_events" as const, kind: "save" as const, value: next }] : []),
    ],[{type:"life_schedule_events",id:previous.id,revision:previous.revision},...(next?[{type:"life_schedule_events" as const,id:next.id,revision:null}]:[])]);
  }

  async readHealth() {
    const owner=this.owner();
    const records=await this.db.getAll("life_health_records") as HealthRecord[];
    if(this.owner()!==owner)throw Error("帳號已切換");
    return records.map(row => withoutCustomIcons("life_health_records", row)).filter(row=>row.workspace_owner_id===owner&&row.deleted_at==null);
  }

  async saveHealth(row:HealthRecord,remove=false) {
    const owner=this.owner();
    if(row.workspace_owner_id!==owner)throw Error("帳號已切換");
    const data=!remove&&row.kind==="dose"&&row.data.planned?{...row.data,managedSlot:true}:row.data;
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"life_health_records",kind:remove?"hard_delete":"save",
      value:{...row,data,updated_at:Date.now()}}]);
  }

  async replaceMedication(previous:HealthRecord,next:HealthRecord,today:string) {
    const owner=this.owner(),start=String(next.data.date??"");
    if(previous.kind!=="medication"||next.kind!=="medication"||previous.workspace_owner_id!==owner||next.workspace_owner_id!==owner
      ||start<=today||start<=String(previous.data.date)||previous.data.until&&start>String(previous.data.until)){
      throw Error("新計畫須在既有計畫期間內，並從未來日期開始");
    }
    const yesterday=civilAdvance(start,"day",-1);
    await new WorkspacePersistence(this.db).mutate(owner,[
      {type:"life_health_records",kind:"save",value:{...previous,updated_at:Date.now(),data:{...previous.data,until:yesterday}}},
      {type:"life_health_records",kind:"save",value:next},
    ]);
  }

  async readFinance() {
    const owner = this.owner();
    const rows = await this.db.getAll("life_finance_records") as FinanceRecord[];
    if (this.owner() !== owner) throw Error("帳號已切換");
    return rows.map(row => withoutCustomIcons("life_finance_records", row)).filter(row => row.workspace_owner_id === owner && row.deleted_at == null);
  }

  async saveFinanceCategories(preferences: FinanceRecord<"preferences">, previous: FinanceRecord<"preferences"> | undefined,
    operation?: { source: string; target?: string; affected: FinanceRecord[] }) {
    const owner = this.owner();
    if (preferences.workspace_owner_id !== owner) throw Error("帳號已切換");
    const records = await this.readFinance();
    const stored = records.find(row => row.kind === "preferences");
    if (stored?.revision !== previous?.revision) throw Error("分類已變更，請重新整理。");
    const affected = operation ? records.filter(row => categoryReferences(row).includes(operation.source)) : [];
    if (operation && (affected.length !== operation.affected.length || affected.some(row =>
      !operation.affected.some(expected => expected.id === row.id && expected.revision === row.revision)))) {
      throw Error("分類引用已變更，請重新確認。");
    }
    if (affected.length && !operation?.target) throw Error("仍有財務資料引用此分類。");
    const now = Date.now();
    await new WorkspacePersistence(this.db).mutate(owner, [
      { type: "life_finance_records", kind: "save", value: { ...preferences, updated_at: now } },
      ...affected.map(row => ({ type: "life_finance_records" as const, kind: "save" as const,
        value: { ...moveCategoryReference(row, operation!.source, operation!.target!), updated_at: now } })),
    ], [
      { type: "life_finance_records", id: preferences.id, revision: stored?.revision ?? null },
      ...affected.map(row => ({ type: "life_finance_records" as const, id: row.id, revision: row.revision })),
    ], operation && { source: operation.source, expectedIds: affected.map(row => row.id) });
  }

  async setTransactionCategories(rows: FinanceRecord<"transaction">[], category: string) {
    const owner = this.owner();
    const type = rows[0]?.payload.type;
    if (!rows.length || !["income", "expense"].includes(type) ||
      rows.some(row => row.workspace_owner_id !== owner || row.payload.type !== type)) {
      throw Error("請選擇同一類型的收入或支出。");
    }
    await new WorkspacePersistence(this.db).mutate(owner, rows.map(row => ({
      type: "life_finance_records", kind: "save", value: { ...row, payload: { ...row.payload, category }, updated_at: Date.now() },
    })), rows.map(row => ({ type: "life_finance_records", id: row.id, revision: row.revision })));
  }

  /** Apply only newer official quotes; use revision preconditions in a single local transaction. */
  async saveInvestmentQuotes(rows: FinanceRecord<"instrument">[], quotes: {symbol:string;market:string;price:string;date:string}[], isEditing:()=>boolean = ()=>false) {
    const owner=this.owner();
    if(rows.some(row=>row.workspace_owner_id!==owner))throw Error("帳號已切換");
    if(isEditing())return {updated:0,skipped:rows.length,failed:0};
    const current=new Map(financeRows(await this.readFinance(),"instrument").map(row=>[row.id,row]));
    const byKey=new Map(quotes.map(q=>[q.market+":"+q.symbol,q]));
    const pending:FinanceRecord<"instrument">[]=[];
    let skipped=0,failed=0;
    for(const expected of rows){
      const row=current.get(expected.id);
      if(!row||row.revision!==expected.revision||row.payload.quoteSymbol!==expected.payload.quoteSymbol||row.payload.quoteMarket!==expected.payload.quoteMarket){skipped++;continue;}
      const p=row.payload;
      const q=byKey.get(p.quoteMarket+":"+p.quoteSymbol);
      if(!q||!financeDate(q.date)||p.currency!=="TWD"){failed++;continue;}
      const latest=Object.keys(p.prices??{}).sort().at(-1);
      if(latest&&q.date<=latest||!latest&&p.price){skipped++;continue;}
      try{
        const price=minorUnits(q.price,p.currency).toString();
        if(BigInt(price)<=0)throw Error("無有效價格");
        pending.push({...row,payload:{...p,price,prices:{...p.prices,[q.date]:price}}});
      }catch{failed++;}
    }
    if(this.owner()!==owner)throw Error("帳號已切換");
    if(isEditing())return {updated:0,skipped:skipped+pending.length,failed};
    if(pending.length)await new WorkspacePersistence(this.db).mutate(owner,pending.map(row=>({
      type:"life_finance_records",kind:"save",value:{...row,updated_at:Date.now()},
    })),pending.map(row=>({type:"life_finance_records",id:row.id,revision:row.revision})));
    return {updated:pending.length,skipped,failed};
  }

  async adjustAccountBalance(account: FinanceRecord<"account">, current: bigint, target: bigint) {
    const owner = this.owner();
    const date = localDateInput(new Date());
    if (account.workspace_owner_id !== owner || account.deleted_at || account.payload.archived ||
        (account.payload.opened && account.payload.opened > date)) throw Error("無法調整此帳戶");
    if (target === current) return;
    const entry = financeRow(owner, "transaction", {
      type: "adjustment", title: "餘額調整", category: target > current ? "income-adjustment" : "調整", date, account: account.id,
      amount: (target - current).toString(), target: "", targetAmount: "0", attachment: "", source: "", notes: "",
    });
    await new WorkspacePersistence(this.db).mutate(owner,
      [{type:"life_finance_records", kind:"save", value:entry, createOnce:true}],
      [{type:"life_finance_records", id:account.id, revision:account.revision}],
      undefined, {account:account.id, date, target});
  }

  async saveFinance(row: FinanceRecord, remove = false) {
    const owner = this.owner();
    if (row.workspace_owner_id !== owner) throw Error("帳號已切換");
    if(row.kind==="shared_event")throw Error("請從共同分攤方案操作此筆紀錄");
    const stored = await this.db.get("life_finance_records", row.id) as FinanceRecord | undefined;
    if (this.owner() !== owner) throw Error("帳號已切換");
    if (stored && stored.kind !== row.kind) throw Error("財務資料類型不可變更");
    if (stored?.kind === "subscription" && stored.payload.deleted) throw Error("已刪除的方案不可編輯");
    if (row.kind==="transaction" && stored?.kind==="transaction" && stored.payload.source.includes("|shared|")) {
      const source=stored.payload.source;
      if (row.id!=="subscription:"+source || row.payload.source!==source) throw Error("共同分攤交易來源不可變更");
      if (!remove) row={...row,payload:{...row.payload,cashOverride:true}};
    }
    if (stored?.kind === "account" && row.kind === "account" && stored.payload.currency !== row.payload.currency) {
      throw Error("既有帳戶幣別不可變更，請建立新帳戶");
    }
    await new WorkspacePersistence(this.db).mutate(owner, [{
      type: "life_finance_records", kind: remove ? "soft_delete" : "save", value: { ...row, updated_at: Date.now() }, createOnce: !stored && !remove,
    }], stored ? [{ type: "life_finance_records", id: row.id, revision: row.revision }] : []);
  }

  async editRecurringFinance(series: FinanceRecord<"subscription">, payload: FinanceRecord<"subscription">["payload"],
    date: string, scope: "single" | "future" | "later" | "all") {
    const owner = this.owner();
    if (series.workspace_owner_id !== owner || series.payload.deleted || date < series.payload.next || series.payload.until && date > series.payload.until) {
      throw Error("此期週期交易已處理或超出系列");
    }
    const settlements = series.payload.participants?.length
      ? financeRows(await this.readFinance(), "transaction").filter(row => row.payload.source.startsWith(series.id + "|settlement|"))
      : [];
    if (scope === "single" && settlements.some(row => row.payload.settlement?.allocations.some(part => part.date === date))) {
      throw Error("已有結算的期數無法調整");
    }
    if (series.payload.participants?.length && scope !== "all") {
      const base = series.payload;
      if (!payload.participants?.length || base.currency !== payload.currency || base.type !== payload.type ||
        base.account !== payload.account || scope !== "single" && (base.originalExpense ?? "") !== (payload.originalExpense ?? "") ||
        base.cycle !== payload.cycle || base.interval !== payload.interval) throw Error("期別調整須保留幣別、帳戶、收付方向與週期");
      const start = scope === "later" ? subscriptionNext({...base,next:date}) : date;
      const {title,notes,amount,currency,category,type,account,participants,participantIds,memberAmounts,split} = payload;
      const terms = {title,notes,amount,currency,category,type,account,participants,participantIds,memberAmounts,split};
      const overrides = {...base.overrides};
      if (scope === "single") overrides[start] = terms;
      else {
        const versions = Object.fromEntries(Object.entries(base.versions ?? {}).filter(([key]) => key < start));
        for (const receipt of settlements) for (const part of receipt.payload.settlement?.allocations ?? []) {
          if (part.date >= start && !overrides[part.date]) {
            const prior = recurringTerms(base,part.date);
            overrides[part.date] = {title:prior.title,notes:prior.notes,amount:prior.amount,currency:prior.currency,category:prior.category,
              type:prior.type,account:prior.account,participants:prior.participants ?? base.participants,memberAmounts:prior.memberAmounts,split:prior.split};
          }
        }
        versions[start] = terms;
        await this.saveFinance({...series,payload:{...base,versions,overrides}});
        return;
      }
      const expenseByPeriod = {...base.expenseByPeriod};
      if ((payload.originalExpense ?? "") !== (base.originalExpense ?? "")) expenseByPeriod[start] = payload.originalExpense ?? "";
      else delete expenseByPeriod[start];
      await this.saveFinance({...series,payload:{...base,overrides,expenseByPeriod}});
      return;
    }
    if (series.payload.participants?.length && scope !== "single") {
      const current = series.payload;
      if (current.next < localDateInput(new Date()) && (current.amount !== payload.amount ||
        JSON.stringify(current.memberAmounts) !== JSON.stringify(payload.memberAmounts) ||
        JSON.stringify(current.split) !== JSON.stringify(payload.split))) throw Error("請選擇期別與修改範圍");
      if (current.next !== payload.next || current.currency !== payload.currency || current.type !== payload.type ||
        current.cycle !== payload.cycle || current.interval !== payload.interval ||
        JSON.stringify(current.participants) !== JSON.stringify(payload.participants)) {
        throw Error("累計結算的起始日、週期、幣別、收付類型與對象須保持一致");
      }
      if (settlements.length && (current.amount !== payload.amount || (current.originalExpense ?? "") !== (payload.originalExpense ?? ""))) {
        throw Error("已有結算紀錄，請逐期調整尚未結算的金額");
      }
      const until = payload.until;
      if (until && (!current.until || until < current.until) && until < localDateInput(new Date())) {
        const accrued = planPeople(current).some(person => settlementPeriods(series, [], localDateInput(new Date()), person)
          .some(period => period.date > until));
        if (accrued) throw Error("結束日期不得移除已發生的期別");
      }
      if (until && settlements.some(row => row.payload.settlement?.allocations.some(part => part.date > until))) {
        throw Error("結束日期不得早於已結算的期數");
      }
    }
    if (scope === "single") {
      const { title, notes, currency, amount, account, category, type, target, targetAmount } = payload;
      await this.saveFinance({ ...series, payload: {
        ...series.payload, overrides: { ...series.payload.overrides, [date]: { title, notes, currency, amount, account, category, type, target, targetAmount } },
      } });
      return;
    }
    if (scope === "all" || date === series.payload.next) {
      const accrualPausedAt = payload.participants?.length && payload.state !== "active"
        ? series.payload.accrualPausedAt ?? localDateInput(new Date())
        : undefined;
      await this.saveFinance({ ...series, payload: { ...payload, sharedBalance:series.payload.sharedBalance, sharedSequence:series.payload.sharedSequence, legacySettlement:series.payload.legacySettlement, legacyAccrualThrough:series.payload.legacyAccrualThrough, billingPausedOn:series.payload.billingPausedOn, expenseByPeriod: series.payload.expenseByPeriod, versions: series.payload.versions, accrualPausedAt, skipped: series.payload.skipped, overrides: series.payload.overrides } });
      return;
    }
    const earlier = Object.entries(series.payload.overrides ?? {}).filter(([key]) => key < date);
    const later = Object.entries(series.payload.overrides ?? {}).filter(([key]) => key >= date);
    const previous = { ...series, updated_at: Date.now(), payload: {
      ...series.payload, until: civilAdvance(date, "day", -1), skipped: series.payload.skipped?.filter(day => day < date), overrides: Object.fromEntries(earlier),
    } };
    const next = financeRow(owner, "subscription", {
      ...payload, sharedBalance:undefined, sharedSequence:undefined, legacySettlement:undefined, legacyAccrualThrough:undefined, skipped: series.payload.skipped?.filter(day => day >= date), overrides: Object.fromEntries(later),
    });
    await new WorkspacePersistence(this.db).mutate(owner, [
      { type: "life_finance_records", kind: "save", value: previous },
      { type: "life_finance_records", kind: "save", value: next, createOnce: true },
    ], [{ type: "life_finance_records", id: series.id, revision: series.revision }]);
  }

  async saveSharedPlan(row: FinanceRecord<"subscription">, proposed: FinanceRecord<"subscription">["payload"]) {
    const previous = row.payload;
    if (previous.currency !== proposed.currency || previous.deleted) throw Error("請保留既有方案的幣別");
    if (!financeDate(proposed.next) || !Number.isInteger(proposed.interval) || proposed.interval < 1 || proposed.interval > 3650) {
      throw Error("請確認下次計費日期及間隔");
    }
    let payload = {...proposed,sharedBalance:proposed.sharedBalance??previous.sharedBalance,sharedSequence:previous.sharedSequence??proposed.sharedSequence,
      legacySettlement:previous.legacySettlement,legacyAccrualThrough:previous.legacyAccrualThrough,skipped:previous.skipped};
    if (previous.participants?.length) {
      const records = await this.readFinance();
      const latestAllocation = financeRows(records,"transaction").filter(t=>t.payload.source.startsWith(row.id+"|settlement|"))
        .flatMap(t=>t.payload.settlement?.allocations.map(part=>part.date)??[]).sort().at(-1);
      const today = localDateInput(new Date());
      const cutoff = latestAllocation && latestAllocation>today ? latestAllocation : today;
      let next = payload.next;
      while (next <= cutoff) {
        const later=subscriptionNext({...payload,next});
        if (!financeDate(later) || later<=next) throw Error("請確認改用新計費方式的日期");
        next=later;
      }
      payload = {...payload,next,legacySettlement:previous,legacyAccrualThrough:cutoff,
        participants:undefined,participantIds:undefined,memberAmounts:undefined,split:undefined,
        originalExpense:undefined,expenseByPeriod:undefined,overrides:undefined,versions:undefined,accrualPausedAt:undefined};
    } else if (isSharedBilling(previous) && !isSharedBilling(payload)) {
      payload = {...payload,versions:undefined,overrides:undefined};
    }
    await this.saveFinance({...row,payload});
  }

  /** Dedicated signed-balance operations. The plan revision serializes every event. */
  async chargeSharedBalance(row: FinanceRecord<"subscription">, date: string, automatic = false,
    details?: Pick<FinanceRecord<"transaction">["payload"], "account" | "amount" | "category">) {
    const p=row.payload;
    if(!p.sharedBalance||!isSharedBilling(p)||p.state!=="active"||p.deleted||p.until&&p.next>p.until) throw Error("此方案目前無法扣款");
    if (automaticBilling(p) !== automatic) throw Error("請依方案的計費方式入帳");
    if (automatic && date !== p.next) throw Error("自動入帳須使用原計費日期");
    const records=await this.readFinance();
    if (p.skipped?.includes(p.next) || financeRows(records,"transaction").some(t=>t.payload.source===row.id+"|"+p.next)) {
      throw Error("本期已處理");
    }
    const settings=decodeSharedSettings(p.sharedBalance);
    if (details) {
      if (automatic || !settings.payTotal) throw Error("此扣款不接受本人付款資料");
      const amount=BigInt(details.amount);
      const memberTotal=settings.members.reduce((sum,m)=>sum+m.amount,BigInt(0));
      if (amount<=BigInt(0) || amount<memberTotal) throw Error("付款金額須大於零且不得低於其他成員分攤合計");
      if (!details.account) throw Error("請選擇付款帳戶");
      // One-off actual payment changes only this event, never the recurring settings.
      settings.total=amount;
      settings.selfShare=amount-memberTotal;
      settings.debitAccount=details.account;
      settings.category=details.category;
    }
    const event=chargeEvent(settings,automatic?await automaticFinanceId(row,"event"):crypto.randomUUID(),p.next,date);
    let next=subscriptionNext(p);
    while(p.skipped?.includes(next)) next=subscriptionNext({...p,next});
    return this.appendSharedBalance(row,event,{...p,next,state:p.until&&next>p.until?"cancelled":p.state},"",automatic);
  }

  /** Catch up due occurrences when the authenticated workspace is opened.
   * Each iteration rereads the revision; concurrent tabs are guarded by mutate.
   */
  private async automaticFinanceChanges(row: FinanceRecord<"subscription">, changes: WorkspaceChange[]) {
    const stamp=Date.parse(row.payload.next+"T00:00:00Z");
    return Promise.all(changes.map(async change=>{
      const plan=change.value.id===row.id;
      return {...change,operationId:await automaticFinanceId(row,change.value.id),
        value:{...change.value,created_at:plan?row.created_at:stamp,updated_at:plan?Math.max(stamp,row.created_at):stamp}};
    }));
  }

  private billingCatchUp?: Promise<void>;

  catchUpSharedBalance(today: string): Promise<void> {
    if (!this.billingCatchUp) {
      this.billingCatchUp = (async()=>{
        while (await this.postDueFinance(today)) { /* Continue through older due periods. */ }
      })().finally(() => { this.billingCatchUp = undefined; });
    }
    return this.billingCatchUp;
  }

  private async postDueFinance(today: string) {
    const owner = this.owner();
    if (!financeDate(today) || today > localDateInput(new Date())) throw Error("日期無效");
    const blocked = new Set<string>();
    const errors: string[] = [];
    for (let i = 0; i < 60; i++) {
      if (this.owner() !== owner) return;
      const due = financeRows(await this.readFinance(), "subscription")
        .filter(row => !blocked.has(row.id) && billingDue(row.payload, today))
        .sort((a, b) => a.payload.next.localeCompare(b.payload.next) || a.id.localeCompare(b.id))[0];
      if (!due) break;
      try {
        if (due.payload.skipped?.includes(due.payload.next)) {
          let next=subscriptionNext(due.payload);
          while (due.payload.skipped.includes(next)) next=subscriptionNext({...due.payload,next});
          const updated={...due,payload:{...due.payload,next,state:due.payload.until&&next>due.payload.until?"cancelled" as const:due.payload.state}};
          const changes=await this.automaticFinanceChanges(due,[{type:"life_finance_records",kind:"save",value:updated}]);
          await new WorkspacePersistence(this.db).mutate(owner,changes,[{type:"life_finance_records",id:due.id,revision:due.revision}]);
        }
        else if (isSharedBilling(due.payload)) await this.chargeSharedBalance(due, due.payload.next, true);
        else await this.resolveRecurringFinance(due, due.payload.next, undefined, undefined, true);
      } catch (error) {
        const current = financeRows(await this.readFinance(), "subscription").find(row => row.id === due.id);
        if (current?.revision !== due.revision) continue;
        blocked.add(due.id);
        errors.push(due.payload.title + "：" + (error instanceof Error ? error.message : "無法入帳"));
      }
    }
    if (errors.length) throw Error(errors.join("、"));
    return financeRows(await this.readFinance(),"subscription").some(row=>billingDue(row.payload,today));
  }

  async receiveSharedBalance(row: FinanceRecord<"subscription">, member: string, amount: bigint, account: string, date: string, notes="", payable=false) {
    const name=await this.checkSharedMember(row, member, payable);
    return this.appendSharedBalance(row,receiptEvent(crypto.randomUUID(),date,member,amount,account,payable,name),row.payload,notes);
  }

  async adjustSharedBalance(row: FinanceRecord<"subscription">, member: string, delta: bigint, date: string, payable=false) {
    const name=await this.checkSharedMember(row, member, payable);
    if (delta === BigInt(0)) throw Error("請輸入調整金額");
    return this.appendSharedBalance(row,{id:crypto.randomUUID(),date,kind:"adjustment",member,delta,name,...(payable?{payable}: {})},row.payload);
  }

  private async checkSharedMember(row: FinanceRecord<"subscription">, member: string, payable: boolean) {
    const settings = row.payload.sharedBalance;
    const person=settings?.members.find(item=>item.id===member);
    if (!settings || !person) throw Error("找不到成員");
    const activeDirection = isSharedBilling(row.payload) && !person.archived && (payable ? settings.payer === member : settings.payer !== member);
    if (activeDirection) return person.name;
    const events = financeRows(await this.readFinance(),"shared_event").filter(e => e.payload.plan === row.id)
      .sort((a,b) => a.payload.sequence-b.payload.sequence).map(e => decodeSharedEvent(e.payload.event));
    const balances = sharedBalances(events);
    if (!(payable ? balances.payables : balances.members).get(member)) throw Error("這個方向已結清");
    return person.name;
  }

  async reverseSharedBalance(row: FinanceRecord<"subscription">, target: string, date: string) {
    const records=await this.readFinance();
    const events=financeRows(records,"shared_event").filter(e=>e.payload.plan===row.id).sort((a,b)=>a.payload.sequence-b.payload.sequence).map(e=>decodeSharedEvent(e.payload.event));
    const original=events.find(e=>e.id===target);
    const reversed=new Set(events.flatMap(e=>e.kind==="reverse"?[e.target]:[]));
    const latest=events.filter(e=>e.kind==="charge"&&!reversed.has(e.id)).at(-1);
    // Reopen only the latest occurrence; never rewind past a still-active charge.
    const p=row.payload;
    const reopen=isSharedBilling(p)&&original?.kind==="charge"&&latest?.id===target&&subscriptionNext({...p,next:original.occurrence})===p.next;
    const payload=reopen?{...p,next:original.occurrence,state:p.sharedBalance?.mode==="automatic"?"paused" as const:"active" as const}:p;
    return this.appendSharedBalance(row,{id:crypto.randomUUID(),date,kind:"reverse",target},payload);
  }

  private async appendSharedBalance(row: FinanceRecord<"subscription">, event: SharedEvent, payload: FinanceRecord<"subscription">["payload"], notes="", automatic=false) {
    const owner=this.owner();
    if(row.workspace_owner_id!==owner||!row.payload.sharedBalance||row.payload.deleted&&event.kind==="charge"||!financeDate(event.date)||event.date>localDateInput(new Date())) throw Error("請確認方案及日期");
    const records=await this.readFinance();
    const prior=financeRows(records,"shared_event").filter(item=>item.payload.plan===row.id).sort((a,b)=>a.payload.sequence-b.payload.sequence);
    const events=prior.map(item=>decodeSharedEvent(item.payload.event));
    sharedBalances([...events,event]);
    const sequence=(row.payload.sharedSequence??0)+1;
    if(prior.length!==sequence-1||prior.some((item,index)=>item.payload.sequence!==index+1)) throw Error("異動紀錄不同步，請重新整理");
    const stored=storeSharedEvent(event);
    const record=financeRow(owner,"shared_event",{plan:row.id,sequence,event:(stored.kind==="receipt"||stored.kind==="payment")?{...stored,notes:notes.trim()}:stored},event.id);
    const changes:WorkspaceChange[]=[{type:"life_finance_records",kind:"save",value:record,createOnce:true}];
    const guards:{type:"life_finance_records";id:string;revision:number|null}[]=[{type:"life_finance_records",id:row.id,revision:row.revision},{type:"life_finance_records",id:record.id,revision:null}];
    const cash=sharedEventCash(event);
    if(cash) {
      const account=financeRows(records,"account").find(a=>a.id===cash.account&&!a.payload.archived&&a.payload.currency===row.payload.currency);
      if(!account) throw Error("請選擇有效且幣別相同的帳戶");
      const source=row.id+"|shared|"+event.id;
      const member=(event.kind==="receipt"||event.kind==="payment")?row.payload.sharedBalance.members.find(m=>m.id===event.member):undefined;
      const transaction=financeRow(owner,"transaction",{title:row.payload.title+(member?" · "+member.name:" · 扣款"),notes:notes.trim(),date:event.date,
        type:cash.delta<BigInt(0)?"expense":"income",amount:(cash.delta<BigInt(0)?-cash.delta:cash.delta).toString(),account:cash.account,
        target:"",targetAmount:"0",category:event.kind==="charge"?event.snapshot?.category??"":"",attachment:"",source},"subscription:"+source);
      changes.push({type:"life_finance_records",kind:"save",value:transaction,createOnce:true});
      guards.push({type:"life_finance_records",id:transaction.id,revision:null});
    }
    changes.push({type:"life_finance_records",kind:"save",value:{...row,updated_at:Date.now(),payload:{...payload,sharedSequence:sequence}}});
    if(this.owner()!==owner) throw Error("帳號已切換");
    await new WorkspacePersistence(this.db).mutate(owner,automatic?await this.automaticFinanceChanges(row,changes):changes,guards);
  }

  async settleRecurringFinance(row: FinanceRecord<"subscription">, person: string, dates: string[], paidDate: string, amount: bigint,
    { account = row.payload.account, notes = "", advance = false }: { account?: string; notes?: string; advance?: boolean } = {}) {
    return this.settleRecurringBatch(row, [{ person, dates, amount }], paidDate, account, notes, advance);
  }

  async settleRecurringBatch(row: FinanceRecord<"subscription">, payments: { person: string; dates: string[]; amount: bigint }[],
    paidDate: string, account = row.payload.account, notes = "", advance = false) {
    const owner = this.owner();
    const current = financeRows(await this.readFinance(),"subscription").find(plan=>plan.id===row.id);
    if (!current || current.revision!==row.revision) throw Error("方案已變更，請重新整理");
    const series = settlementPlan(current).payload;
    if (row.workspace_owner_id !== owner || !payments.length || new Set(payments.map(payment => payment.person)).size !== payments.length ||
      payments.some(payment => !planPeople(series).includes(payment.person)) || !account ||
      (series.type !== "income" && series.type !== "expense") || paidDate > localDateInput(new Date())) {
      throw Error("請確認結算對象、帳戶及日期");
    }
    const records = await this.readFinance();
    if (!financeRows(records, "account").some(candidate => candidate.id === account && !candidate.payload.archived && candidate.payload.currency === series.currency)) {
      throw Error("請選擇可使用且幣別相同的結算帳戶");
    }
    const transactions = payments.flatMap(({ person, dates, amount }) => {
      if (!financeDate(paidDate) || !dates.length || !dates.every(financeDate)) throw Error("請指定有效的日期");
      const through = advance ? dates.reduce((end, date) => date > end ? date : end, paidDate) : paidDate;
      const periods = settlementPeriods(current, records, through, person);
      if (dates.some(date => date > paidDate && !periods.some(period => period.date === date))) throw Error("請指定有效的提前結算期別");
      const allocations = allocateSettlement(periods, dates, amount);
      const byExpense = new Map<string,typeof allocations>();
      for (const part of allocations) {
        const id = series.expenseByPeriod?.[part.date] ?? series.originalExpense ?? "";
        const group = byExpense.get(id) ?? [];
        group.push(part);
        byExpense.set(id,group);
      }
      return [...byExpense].map(([originalExpense,parts]) => {
        const source = row.id + "|settlement|" + crypto.randomUUID();
        return financeRow(owner,"transaction",{
          title:series.title + " · " + person, notes:notes.trim(), category:series.category, type:series.type as "income" | "expense", account,
          date:paidDate,amount:parts.reduce((sum,part) => sum+BigInt(part.amount),BigInt(0)).toString(),target:"",targetAmount:"0",attachment:"",source,
          settlement:{person,allocations:parts,...(parts.some(part => part.date > paidDate) ? {advance:true} : {}),...(originalExpense ? {originalExpense} : {})},
        },"subscription:" + source);
      });
    });
    if (this.owner() !== owner) throw Error("帳號已切換");
    await new WorkspacePersistence(this.db).mutate(owner, [
      ...transactions.map(value => ({ type: "life_finance_records" as const, kind: "save" as const, value, createOnce: true })),
      { type: "life_finance_records", kind: "save", value: { ...current, updated_at: Date.now() } },
    ], [{ type: "life_finance_records", id: row.id, revision: row.revision }]);
  }

  async reverseRecurringSettlement(series: FinanceRecord<"subscription">, receipt: FinanceRecord<"transaction">) {
    const owner = this.owner();
    if (series.workspace_owner_id !== owner || receipt.workspace_owner_id !== owner || !receipt.payload.settlement ||
      !receipt.payload.source.startsWith(series.id + "|settlement|")) throw Error("找不到這筆週期結算");
    const current = financeRows(await this.readFinance(),"subscription").find(plan=>plan.id===series.id);
    if (!current || current.revision!==series.revision) throw Error("方案已變更，請重新整理");
    const now = Date.now();
    await new WorkspacePersistence(this.db).mutate(owner, [
      { type: "life_finance_records", kind: "soft_delete", value: { ...receipt, updated_at: now } },
      { type: "life_finance_records", kind: "save", value: { ...current, updated_at: now } },
    ], [
      { type: "life_finance_records", id: receipt.id, revision: receipt.revision },
      { type: "life_finance_records", id: series.id, revision: series.revision },
    ]);
  }

  async confirmSubscription(row: FinanceRecord<"subscription">, paidDate: string, details?: Pick<FinanceRecord<"transaction">["payload"], "account" | "amount" | "category">) {
    if (isSharedBilling(row.payload)) {
      if (!row.payload.sharedBalance?.payTotal || !details) throw Error("請從共同分攤方案扣款");
      return this.chargeSharedBalance(row,paidDate,false,details);
    }
    if (row.payload.participants?.length) throw Error("請從共同分攤方案扣款");
    return this.resolveRecurringFinance(row, paidDate, undefined, details);
  }

  async skipRecurringFinance(row: FinanceRecord<"subscription">, date: string) {
    if (date === row.payload.next && !row.payload.participants?.length) return isSharedBilling(row.payload) ? this.deleteRecurringPeriod(row, date, "period") : this.resolveRecurringFinance(row);
    return this.deleteRecurringPeriod(row, date, "period");
  }

  async deleteRecurringPeriod(row: FinanceRecord<"subscription">, date: string, scope: "period" | "through") {
    const owner = this.owner();
    const series = row.payload;
    if (row.workspace_owner_id !== owner || series.deleted || series.state !== "active" ||
      series.until && date > series.until || currentPlanPeriod(series, date) !== date || series.skipped?.includes(date)) {
      throw Error("這個週期目前無法刪除");
    }
    const records = await this.readFinance();
    const transactions = financeRows(records, "transaction").filter(item => {
      if (item.payload.source === row.id + "|" + date) return true;
      return item.payload.source.startsWith(row.id + "|settlement|") &&
        item.payload.settlement?.allocations.some(part => part.date === date);
    });
    const events=financeRows(records,"shared_event").filter(event=>event.payload.plan===row.id)
      .sort((a,b)=>a.payload.sequence-b.payload.sequence).map(event=>decodeSharedEvent(event.payload.event));
    const reversed=sharedBalances(events).reversed;
    if (transactions.length || events.some(event=>event.kind==="charge" && event.occurrence===date && !reversed.has(event.id))) {
      throw Error("本期已有實際入帳或結算，請先撤銷");
    }
    const skipped = [...new Set([...(series.skipped ?? []), date])];
    let payload = { ...series, skipped };
    if (scope === "through") {
      payload = { ...payload, until: date, state: "cancelled" as const };
    } else if (!series.participants?.length && date === series.next) {
      let next = subscriptionNext(series);
      while (skipped.includes(next)) next = subscriptionNext({ ...series, next });
      payload = { ...payload, next, state: series.until && next > series.until ? "cancelled" as const : series.state };
    }
    await this.saveFinance({ ...row, updated_at: Date.now(), payload });
  }

  async setRecurringBillingState(row: FinanceRecord<"subscription">, state: "active"|"paused"|"cancelled", catchUpPaused = false) {
    const current=row.payload;
    const today=localDateInput(new Date());
    let payload={...current,state};
    if(current.participants?.length) {
      payload.accrualPausedAt=state==="active"?undefined:current.accrualPausedAt??today;
    } else if (state==="paused") {
      payload.billingPausedOn=today;
    } else if (state==="active") {
      const skipped=new Set(current.skipped);
      if (current.billingPausedOn && !catchUpPaused) {
        for (const day of scheduledDates(current, 50000, current.billingPausedOn)) {
          if (day>=today) break;
          skipped.add(day);
        }
      }
      let next=current.next;
      while(skipped.has(next)) next=subscriptionNext({...current,next});
      payload={...payload,next,billingPausedOn:undefined,skipped:[...skipped],
        state:current.until&&next>current.until?"cancelled":state};
    }
    await this.saveFinance({...row,payload});
  }

  async deleteRecurringPlan(row: FinanceRecord<"subscription">) {
    if (row.workspace_owner_id !== this.owner() || row.payload.deleted) throw Error("這個週期方案已無法使用");
    await this.saveFinance({ ...row, updated_at: Date.now(), payload: { ...row.payload, deleted: true, state: "cancelled" } });
  }

  async resolveRecurringFinance(row: FinanceRecord<"subscription">, paidDate?: string, taskLink?:TaskLink, details?: Pick<FinanceRecord<"transaction">["payload"], "account" | "amount" | "category">, automatic = false) {
    const owner = this.owner();
    if (row.workspace_owner_id !== owner || row.payload.state !== "active" || row.payload.until && row.payload.next > row.payload.until) {
      throw Error("這筆週期交易目前無法處理");
    }
    const p = row.payload;
    if (paidDate && automaticBilling(p) !== automatic) throw Error("請依方案的計費方式入帳");
    if (isSharedBilling(p)||p.participants?.length) throw Error("請從共同分攤方案扣款");
    const source = row.id + "|" + p.next;
    const txId = "subscription:" + source;
    const existing = await this.db.get("life_finance_records", txId);
    const events = p.sharedBalance ? financeRows(await this.readFinance(),"shared_event")
      .filter(event=>event.payload.plan===row.id).sort((a,b)=>a.payload.sequence-b.payload.sequence)
      .map(event=>decodeSharedEvent(event.payload.event)) : [];
    const reversed = sharedBalances(events).reversed;
    if (existing || events.some(event=>event.kind==="charge" && event.occurrence===p.next && !reversed.has(event.id))) throw Error("本期已入帳");
    if (this.owner() !== owner) throw Error("帳號已切換");
    let next = subscriptionNext(p);
    const alreadySkipped = new Set(p.skipped);
    while (alreadySkipped.has(next)) next = subscriptionNext({ ...p, next });
    const updated: FinanceRecord<"subscription"> = { ...row, updated_at: Date.now(), payload: {
      ...p, next, state: p.until && next > p.until ? "cancelled" : p.state,
      ...(!paidDate ? { skipped: [...new Set([...(p.skipped ?? []), p.next])] } : {}),
    } };
    const persistence = new WorkspacePersistence(this.db);
    if (!paidDate) {
      await persistence.mutate(owner, [{ type: "life_finance_records", kind: "save", value: updated }], [{ type: "life_finance_records", id: row.id, revision: row.revision }]);
      return;
    }
    const terms = recurringTerms(p, p.next);
    const transaction = financeRow(owner, "transaction", {
      title: terms.title, notes: terms.notes, type: terms.type ?? "expense", date: paidDate, amount: terms.amount, account: terms.account,
      target: terms.target ?? "", targetAmount: terms.targetAmount ?? "0", category: terms.category, source, attachment: "", ...taskLink, ...details,
    }, txId);
    const changes:WorkspaceChange[] = [
      { type: "life_finance_records", kind: "save", value: transaction, createOnce: true },
      { type: "life_finance_records", kind: "save", value: updated },
    ];
    await persistence.mutate(owner, automatic?await this.automaticFinanceChanges(row,changes):changes,
      [{ type: "life_finance_records", id: row.id, revision: row.revision }]);
  }

  async readTimerStudySessions() {
    const owner = this.owner();
    const rows = await this.db.getAll("study_sessions") as import("../study/studySessions").StudySession[];
    if (this.owner() !== owner) throw Error("帳號已切換");
    return rows.filter(row => row.owner_id === owner && (row.ended_at != null || row.completed_at != null))
      .sort((a,b)=>(b.ended_at??b.completed_at??0)-(a.ended_at??a.completed_at??0)).slice(0,50);
  }

  async readTimerHistory() {
    const owner = this.owner();
    const rows = await this.db.getAll("life_timer_results") as TimerResult[];
    if (this.owner() !== owner) throw Error("帳號已切換");
    return rows.filter(row => row.workspace_owner_id === owner && row.deleted_at == null).sort((a, b) => b.ended_at - a.ended_at);
  }

  async saveTimerResult(result: TimerResult) {
    const owner = this.owner();
    if (result.workspace_owner_id !== owner) throw Error("帳號已切換");
    const existing = await this.db.get("life_timer_results", result.id);
    if (existing) return;
    if (this.owner() !== owner) throw Error("帳號已切換");
    try {
      await new WorkspacePersistence(this.db).mutate(owner, [{ type: "life_timer_results", kind: "save", value: result }]);
    } catch (error) {
      const saved = await this.db.get("life_timer_results", result.id);
      if (saved?.workspace_owner_id !== owner) throw error;
    }
  }

  async read(): Promise<LifeData> {
    const owner = this.owner(),
      tx = this.db.transaction([...LIFE_STORES], "readonly"),
      data = emptyLife();
    await Promise.all(
      LIFE_STORES.map(async (s) => {
        (data[s] as LifeRecord[]) = (await tx.objectStore(s).getAll()).map(row => withoutCustomIcons(s, row)).filter(
          (r: LifeRecord) => r.workspace_owner_id === owner,
        );
      }),
    );
    await tx.done;
    if (this.owner() !== owner) throw Error("帳號已切換");
    return data;
  }
  async readStock():Promise<StockData> {
    const owner=this.owner();
    const stock=emptyStock();
    const tx=this.db.transaction(["life_stock_events","life_stock_positions"],"readonly");
    stock.life_stock_events=(await tx.objectStore("life_stock_events").getAll()).filter(row=>row.workspace_owner_id===owner);
    stock.life_stock_positions=(await tx.objectStore("life_stock_positions").getAll()).filter(row=>row.workspace_owner_id===owner);
    await tx.done;
    if(owner!==this.owner())throw Error("帳號已切換");
    return stock;
  }
  private receiptChanges(item:LifeItem, lot:string, count:number, input:Pick<StockEvent,"capacity"|"unit"|"position_id"|"purchased_on"|"expiry"|"price"|"currency"|"note">,shoppingId?:string) {
    const owner=this.owner();
    if(item.workspace_owner_id!==owner)throw Error("帳號已切換");
    if(!Number.isSafeInteger(count)||count<1||count>100)throw Error("每次入庫請輸入 1 至 100 件");
    const base=lifeBase(owner,"");
    const operations=Array.from({length:count},(_,index):WorkspaceChange=>{
      const container=lot+"-"+(index+1);
      const value:StockEvent={...base,...input,shopping_id:shoppingId??null,id:stockId(container,1),item_id:item.id,lot_id:lot,container_id:container,
        sequence:1,action:"purchase",remaining:input.capacity,opened_on:null,state:"sealed"};
      return {type:"life_stock_events",kind:"save",value,createOnce:true};
    });
    return operations;
  }
  async receiveStock(item:LifeItem,lot:string,count:number,input:Pick<StockEvent,"capacity"|"unit"|"position_id"|"purchased_on"|"expiry"|"price"|"currency"|"note">){
    await new WorkspacePersistence(this.db).mutate(this.owner(),this.receiptChanges(item,lot,count,input));
  }
  async requestRestock(source:LifeItem,target:LifeList,terms:Pick<Replenishment,"planned"|"unit"|"price"|"currency"|"note">){
    const owner=this.owner();
    if(source.workspace_owner_id!==owner||target.workspace_owner_id!==owner||target.id===source.list_id)throw Error("請選擇同帳號的其他清單");
    const data=await this.read();
    if(this.owner()!==owner)throw Error("帳號已切換");
    const existing=data.life_items.find(item=>item.list_id===target.id&&item.deleted_at===null&&item.replenishment?.source===source.id
      &&!item.replenishment.cancelled&&purchasedCount(item.replenishment)<item.replenishment.planned);
    if(existing)throw Error("此清單已有待購入需求，請由購物項目調整");
    const replenishment={...terms,source:source.id,cancelled:false,receipts:[]};
    validateReplenishment(replenishment);
    const values=Object.fromEntries(target.fields.filter(field=>!field.archived&&field.defaultValue!==undefined).map(field=>[field.id,field.defaultValue]));
    const item:LifeItem={...lifeBase(owner,source.title),list_id:target.id,values,schema_version:target.schema_version,category_id:null,attachment_ids:[],replenishment};
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"life_items",kind:"save",value:item}],
      [{type:"life_items",id:source.id,revision:source.revision},{type:"life_lists",id:target.id,revision:target.revision}]);
  }
  async confirmPurchase(shopping:LifeItem,source:LifeItem,receipt:PurchaseReceipt,input:Pick<StockEvent,"capacity"|"unit"|"position_id"|"expiry">){
    const request=shopping.replenishment,owner=this.owner();
    if(!request||shopping.workspace_owner_id!==owner||source.workspace_owner_id!==owner||request.source!==source.id||request.cancelled)throw Error("補貨需求無效");
    const replenishment={...request,receipts:[...request.receipts,receipt]};
    validateReplenishment(replenishment);
    const changes:WorkspaceChange[]=[{type:"life_items",kind:"save",value:{...shopping,replenishment,updated_at:Date.now()}}];
    if(receipt.stocked)changes.push(...this.receiptChanges(source,receipt.id,receipt.quantity,{
      ...input,purchased_on:receipt.date,price:receipt.price,currency:receipt.currency,note:"補貨購入",
    },shopping.id));
    await new WorkspacePersistence(this.db).mutate(owner,changes,[{type:"life_items",id:source.id,revision:source.revision}]);
  }
  async reversePurchase(shopping:LifeItem,receipt:PurchaseReceipt){
    const request=shopping.replenishment,owner=this.owner();
    if(shopping.workspace_owner_id!==owner||!request||!request.receipts.some(row=>row.id===receipt.id)||request.reversals?.includes(receipt.id))throw Error("購入紀錄無效");
    const replenishment={...request,reversals:[...(request.reversals??[]),receipt.id]};
    const changes:WorkspaceChange[]=[{type:"life_items",kind:"save",value:{...shopping,replenishment,updated_at:Date.now()}}];
    if(receipt.stocked){
      const stock=await this.readStock();
      if(owner!==this.owner())throw Error("帳號已切換");
      const rows=stock.life_stock_events.filter(row=>row.shopping_id===shopping.id&&row.lot_id===receipt.id);
      if(rows.length!==receipt.quantity||rows.some(row=>row.sequence!==1))throw Error("此批次已有後續異動，請使用容器盤點修正");
      for(const row of rows){
        const value:StockEvent={...row,...lifeBase(owner,""),id:stockId(row.container_id,2),sequence:2,action:"discard",remaining:0,state:"discarded",note:"撤銷購入"};
        changes.push({type:"life_stock_events",kind:"save",value});
      }
    }
    await new WorkspacePersistence(this.db).mutate(owner,changes);
  }
  async changeStock(current:StockEvent, action:Exclude<StockEvent["action"],"purchase">, patch:Partial<Pick<StockEvent,"remaining"|"state"|"opened_on"|"position_id"|"note">>={},at=Date.now()) {
    const owner=this.owner();
    if(current.workspace_owner_id!==owner)throw Error("帳號已切換");
    if(action==="undo"){
      const prior=await this.db.get("life_stock_events",stockId(current.container_id,current.sequence-1)) as StockEvent|undefined;
      if(!prior||prior.workspace_owner_id!==owner||owner!==this.owner())throw Error("沒有可復原的庫存異動");
      patch={remaining:prior.remaining,state:prior.state,opened_on:prior.opened_on,position_id:prior.position_id};
    }
    const base=lifeBase(owner,"");
    const sequence=current.sequence+1;
    const value:StockEvent={...current,...base,...patch,used_at:action==="use"?at:null,note:patch.note??"",id:stockId(current.container_id,sequence),sequence,action};
    await new WorkspacePersistence(this.db).mutate(owner,[{type:"life_stock_events",kind:"save",value}]);
  }
  async consumeStock(current:StockEvent,amount:number,unit:string,at=Date.now()) {
    if(current.state!=="open"||current.unit!==unit)throw Error("請選擇使用中且單位相符的容器");
    if(!Number.isFinite(amount)||amount<=0||Number(amount.toFixed(6))!==amount)throw Error("用量須大於零，最多六位小數");
    if(amount>current.remaining)throw Error("容器剩餘量不足，請重新選擇容器");
    if(!Number.isSafeInteger(at)||at<=0||at>Date.now()+60000||new Date(at).toLocaleDateString("sv-SE")<(current.opened_on??current.purchased_on))throw Error("使用時間須介於開封日至現在");
    const remaining=Number((current.remaining-amount).toFixed(6));
    await this.changeStock(current,"use",{remaining,state:remaining===0?"used":"open"},at);
  }
  async saveStockPosition(position:StockPosition, remove=false){
    if(position.workspace_owner_id!==this.owner())throw Error("帳號已切換");
    await new WorkspacePersistence(this.db).mutate(this.owner(),[{type:"life_stock_positions",kind:remove?"soft_delete":"save",value:{...position,updated_at:Date.now()}}]);
  }
  async save(type: LifeStore, value: LifeRecord) {
    if (value.workspace_owner_id !== this.owner()) throw Error("帳號已切換");
    await new WorkspacePersistence(this.db).mutate(this.owner(), [{ type, kind: "save", value }]);
  }
  async importListItems(list:LifeList,items:LifeItem[]){
    const owner=this.owner();
    if(owner!==list.workspace_owner_id||items.some(item=>item.workspace_owner_id!==owner||item.list_id!==list.id))throw Error("帳號或清單已切換");
    const local=new WorkspacePersistence(this.db);
    await local.mutate(owner,items.map(value=>({type:"life_items",kind:"save",value})),[{type:"life_lists",id:list.id,revision:list.revision}]);
  }
  async transferItems(source:LifeList,target:LifeList,items:LifeItem[],mapping:Record<string,string>,category:string|null,copy:boolean){
    const owner=this.owner();
    if(owner!==source.workspace_owner_id)throw Error("帳號已切換");
    const plan=prepareListMove(source,target,items,mapping,category,copy);
    const changes:WorkspaceChange[]=plan.list!==target?[{type:"life_lists",kind:"save",value:plan.list}]:[];
    for(const row of plan.rows)changes.push({type:"life_items",kind:"save",value:row,moveFromList:copy?undefined:source.id});
    await new WorkspacePersistence(this.db).mutate(owner,changes,[
      {type:"life_lists",id:source.id,revision:source.revision},{type:"life_lists",id:target.id,revision:target.revision},
      ...items.map(item=>({type:"life_items" as const,id:item.id,revision:item.revision})),
    ]);
  }
  async convertField(list:LifeList,fieldId:string,target:"text"|"number",items:LifeItem[]) {
    const owner=this.owner();
    if(list.workspace_owner_id!==owner)throw Error("帳號已切換");
    const original=list.fields.find(field=>field.id===fieldId&&!field.archived&&!field.formula);
    if(!original||!(target==="text"?original.type==="number":["text","longtext"].includes(original.type)))throw Error("不支援這組型別轉換");
    const current=(await this.read()).life_items.filter(item=>item.list_id===list.id&&item.deleted_at==null);
    const revisions=new Map(items.map(item=>[item.id,item.revision]));
    if(current.length!==items.length||current.some(item=>revisions.get(item.id)!==item.revision)||this.owner()!==owner)throw Error("項目已更新，請重新預覽");
    const preview=previewFieldConversion(current,fieldId,target);
    if(preview.rejected.length)throw Error("仍有內容無法轉換");
    const id=crypto.randomUUID(), version=list.schema_version+1, stamp=Date.now();
    const updated={...list,schema_version:version,updated_at:stamp,fields:list.fields.flatMap(field=>field.id===fieldId?
      [{...field,archived:true},{id,name:field.name,type:target}]:[field])};
    await new WorkspacePersistence(this.db).mutate(owner,[
      {type:"life_lists",kind:"save",value:updated},
      ...current.filter(item=>Object.hasOwn(preview.converted,item.id)).map(item=>({
        type:"life_items" as const, kind:"save" as const,
        value:{...item,schema_version:version,updated_at:stamp,values:{...item.values,[id]:preview.converted[item.id]}},
      })),
    ]);
  }
  async remove(type: LifeStore, value: LifeRecord) {
    const data = await this.read();
    if (
      type === "life_categories" &&
      (data.life_categories.some((r) => r.parent_id === value.id && r.deleted_at == null) ||
        data.life_items.some((r) => r.category_id === value.id && r.deleted_at == null))
    )
      throw Error("請先移動或刪除子分類與項目");
    const changes: {
      type: LifeStore;
      kind: "soft_delete";
      value: LifeRecord;
    }[] =
      type === "life_lists"
        ? [
            ...data.life_items
              .filter((r) => r.list_id === value.id && r.deleted_at == null)
              .map((value) => ({
                type: "life_items" as const,
                kind: "soft_delete" as const,
                value,
              })),
            ...data.life_categories
              .filter((r) => r.list_id === value.id && r.deleted_at == null)
              .map((value) => ({
                type: "life_categories" as const,
                kind: "soft_delete" as const,
                value,
              })),
          ]
        : [];
    changes.push({ type, kind: "soft_delete", value });
    await new WorkspacePersistence(this.db).mutate(this.owner(), changes);
  }
}
