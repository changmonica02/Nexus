import { pageSchedule } from "../../features/life/LifeItemModel";
import { withoutCustomIcons } from "../../features/life/withoutCustomIcons";
import { stockHeads, stockId, validateStockTransition, type StockEvent, type StockPosition } from "../../features/life/inventory";
import { validateTaskPlan, type TaskExecution } from "../../features/life/taskPlan";
import type { HealthRecord } from "../../features/life/health/model";
import type { FinanceRecord } from "../../features/life/finance/model";
import { categoryReferences } from "../../features/life/finance/categories";
import { accountBalances, validateFinanceRelations } from "../../features/life/finance/ledger";
import { nextTaskId, nextTaskOccurrence } from "../../features/life/taskRepeat";
import { dashboardSettingsKey, isDashboardConfig, type LifeDashboardConfig } from "../../features/life/dashboard/model";
import type { IDBPTransaction } from "idb";
import { LIFE_SYNC_STORES, dashboardId, combineDashboardConfigs, validateLifeSyncRecord, type LifeSyncStore, type DashboardRecord, type ScheduleEvent, type Habit, type TimerResult, type AutomationRunRecord } from "../../features/life/syncRecords";
import {LIFE_STORES,emptyLife,validateLife,validateRequiredFields,validateFieldChange,type LifeRecord,type LifeList,type LifeItem,type LifeStore} from '../../features/life/lists';
import type { IDBPDatabase } from "idb";
import { isSupportedPage, type Attachment, type Page } from "../../lib/types";
import {OFFICIAL_CLEANUP_STORES,purgeOfficialDeck} from '../../features/study/officialPackCleanup';

/** Retired Page fields are read-only compatibility inputs, never persisted or sent again. */
export function withoutRetiredStudyItems<T extends object>(row:T):T {
  const clean={...row} as T & {presentation_data?:unknown;study_items?:unknown;default_mode?:unknown;creative_type?:unknown;character_data?:unknown;novel_settings?:unknown};
  delete clean.study_items;
  delete clean.default_mode;
  delete clean.presentation_data;
  delete clean.creative_type;
  delete clean.character_data;
  delete clean.novel_settings;
  return clean;
}
export const WORKSPACE_STORES = ["workspace_outbox", "workspace_sync_meta"] as const;
export type EntityType = "pages" | "attachments" | LifeStore | LifeSyncStore;
export type WorkspaceRecord = Page | Attachment | LifeRecord | DashboardRecord | ScheduleEvent | Habit | FinanceRecord | TimerResult | HealthRecord | AutomationRunRecord | TaskExecution | StockEvent | StockPosition;
export type OperationKind = "save" | "soft_delete" | "restore" | "hard_delete" | "binary";
export type WorkspaceChange = { type: EntityType; kind: OperationKind; value: WorkspaceRecord; data?: string; blob?: Blob;
  moveFromList?:string; createOnce?: boolean; operationId?: string; automationField?:"title"|"priority"|"completed" };
export interface WorkspaceOperation {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  kind: OperationKind;
  expected_revision: number;
  move_from_list?:string;
  value?: WorkspaceRecord;
  automation_field?:"title"|"priority"|"completed";
  data?: string;
}
export interface WorkspaceBatch {
  id: string;
  owner_id: string | null;
  sequence: number;
  operations: WorkspaceOperation[];
  error?: string;
}
export interface WorkspaceResult {
  entity_type: EntityType;
  entity_id: string;
  revision: number;
  deleted_at: number | null;
  hard_deleted: boolean;
  discarded?: boolean;
  row?: Record<string, unknown>;
}
interface Meta {
  id: string;
  owner_id: string | null;
  revision: number;
  hard_deleted?: boolean;
  official_deck_deleted?:boolean;
  cloudDashboard?: DashboardRecord;
  remoteApplied?:boolean;
}
const key = (owner: string | null, type: EntityType, id: string) => JSON.stringify([owner, type, id]);
const notify = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event("nexus-workspace-changed")); };
const baseStores = ["pages", "attachments", "binaries", ...WORKSPACE_STORES];
const storesFor = (db:IDBPDatabase) => [...baseStores,...[...LIFE_STORES,...LIFE_SYNC_STORES].filter(s=>db.objectStoreNames.contains(s))];

/** Local records and immutable upload intents commit together. Remote merges never enqueue. */
export class WorkspacePersistence {
  constructor(private db: IDBPDatabase) {}

  /** Delete retired cache content; retain authenticated operation bytes until the server acknowledges them. */
  async purgeRetiredCreation(): Promise<void> {
    const tx=this.db.transaction(["pages","workspace_outbox","workspace_sync_meta"],"readwrite");
    const pages=tx.objectStore("pages");
    for(const page of await pages.getAll() as Page[]){
      if(!isSupportedPage(page)){await pages.delete(page.id);continue;}
      if(["presentation_data","creative_type","character_data","novel_settings"].some(field=>Object.hasOwn(page,field)))await pages.put(withoutRetiredStudyItems(page));
    }
    // Purge retired page payloads even for signed-in offline devices. Keep unrelated operation IDs intact.
    for(const batch of await tx.objectStore("workspace_outbox").getAll() as WorkspaceBatch[]){

      const retired=new Set(batch.operations.filter(op=>op.entity_type==="pages"&&op.value&&(batch.owner_id===null ? !isSupportedPage(op.value as Page) : ["note","document","presentation","web","score"].includes((op.value as Page).kind??""))).map(op=>op.entity_id));
      const operations=batch.operations.filter(op=>op.entity_type!=="pages"||!retired.has(op.entity_id));
      if(operations.length===batch.operations.length)continue;
      if(operations.length)await tx.objectStore("workspace_outbox").put({...batch,operations});
      else await tx.objectStore("workspace_outbox").delete(batch.id);
    }
    await tx.done;
  }

  async pending(owner: string): Promise<WorkspaceBatch[]> {
    return (await this.db.getAll("workspace_outbox") as WorkspaceBatch[])
      .filter(batch => batch.owner_id === owner).sort((a, b) => a.sequence - b.sequence);
  }

  async migrateDashboard(owner: string): Promise<void> {
    if (!this.db.objectStoreNames.contains("life_dashboard_configs")) return;
    const tx = this.db.transaction(["settings", "life_dashboard_configs", ...WORKSPACE_STORES], "readwrite");
    const legacy = await tx.objectStore("settings").get(dashboardSettingsKey(owner));
    if (isDashboardConfig(legacy?.value)) {
      const current = await tx.objectStore("life_dashboard_configs").get(dashboardId(owner)) as DashboardRecord | undefined;
      const config = current ? combineDashboardConfigs(current.config, legacy.value) : legacy.value;
      if (!current || config.boards.length !== current.config.boards.length) await stageDashboard(tx, owner, config);
      await tx.objectStore("settings").delete(dashboardSettingsKey(owner));
    }
    await tx.done;
  }

  async resolveDashboard(owner: string, preferLocal: boolean): Promise<boolean> {
    const storeName = "life_dashboard_configs";
    const tx = this.db.transaction([storeName, ...WORKSPACE_STORES], "readwrite");
    const id = dashboardId(owner);
    const local = await tx.objectStore(storeName).get(id) as DashboardRecord | undefined;
    const meta = await tx.objectStore("workspace_sync_meta").get(key(owner, storeName, id)) as Meta | undefined;
    const outbox = tx.objectStore("workspace_outbox");
    const related = (await outbox.getAll() as WorkspaceBatch[]).filter(batch => batch.owner_id === owner
      && batch.operations.some(op => op.entity_type === storeName && op.entity_id === id));
    if (!local || !meta?.cloudDashboard || !related.some(batch => batch.error?.includes("Workspace revision conflict"))
      || related.some(batch => batch.operations.some(op => op.entity_type !== storeName || op.entity_id !== id))) {
      await tx.done;
      return false;
    }
    for (const batch of related) await outbox.delete(batch.id);
    await tx.objectStore(storeName).put(meta.cloudDashboard);
    const config = preferLocal
      ? combineDashboardConfigs(local.config, meta.cloudDashboard.config)
      : combineDashboardConfigs(meta.cloudDashboard.config, local.config);
    await stageDashboard(tx, owner, config);
    await tx.done;
    notify();
    return true;
  }

  async hasDashboardConflict(owner: string): Promise<boolean> {
    const id = dashboardId(owner);
    const batches = await this.pending(owner);
    return batches.some(batch => batch.error?.includes("Workspace revision conflict")
      && batch.operations.some(op => op.entity_type === "life_dashboard_configs" && op.entity_id === id));
  }

  async mutate(owner: string | null, changes: WorkspaceChange[], guards: {type: EntityType; id:string; revision:number | null}[] = [],
    categoryGuard?: { source: string; expectedIds: readonly string[] },
    balanceGuard?: { account: string; date: string; target: bigint }): Promise<void> {
    const work = [...changes];
    const repeatIds = new Map(await Promise.all(work.flatMap(change => {
      const page = change.value as Page;
      return change.type === "pages" && change.kind === "save" && page.kind === "todo" && page.completed && page.task_repeat
        ? [nextTaskId(page.id).then(id => [page.id, id] as const)] : [];
    })));
    const tx = this.db.transaction(storesFor(this.db), "readwrite", { durability: "strict" });
    try {
      for (const guard of guards) {
        const record=await tx.objectStore(guard.type).get(guard.id) as WorkspaceRecord|undefined;
        if (guard.revision === null && !record) continue;
        if (!record || (record.workspace_owner_id??null)!==owner || record.deleted_at!=null || !("revision" in record) || record.revision!==guard.revision) throw new Error("資料版本已變更，請重新預覽。 / Revision conflict");
      }
      if (categoryGuard) {
        const rows = await tx.objectStore("life_finance_records").getAll() as FinanceRecord[];
        const affected = rows.filter(row => row.workspace_owner_id === owner && row.deleted_at == null &&
          categoryReferences(row).includes(categoryGuard.source));
        const expected = new Set(categoryGuard.expectedIds);
        if (affected.length !== expected.size || affected.some(row => !expected.has(row.id))) {
          throw Error("分類引用已變更，請重新確認。");
        }
      }
      const outbox = tx.objectStore("workspace_outbox");
      const metadata = tx.objectStore("workspace_sync_meta");
      const queued = await outbox.getAll() as WorkspaceBatch[];
      const operations: WorkspaceOperation[] = [];
      const pendingByEntity=new Map<string,WorkspaceOperation>();
      for(const batch of queued.filter(batch=>batch.owner_id===owner).sort((a,b)=>a.sequence-b.sequence)){
        for(const operation of batch.operations)pendingByEntity.set(key(owner,operation.entity_type,operation.entity_id),operation);
      }
      for (const change of work) {
        const { type, kind } = change;
        const value = type==='pages'?withoutRetiredStudyItems(structuredClone(change.value)):withoutCustomIcons(type, structuredClone(change.value));
        if ((value.workspace_owner_id ?? null) !== owner) throw new Error("Workspace ownership mismatch");
        const store = tx.objectStore(type);
        const old = await store.get(value.id) as WorkspaceRecord | undefined;
        if (old && (old.workspace_owner_id ?? null) !== owner) throw new Error("Workspace ownership mismatch");
        if (type === "pages" && (kind === "save" || kind === "restore") &&
            (!isSupportedPage(value as Page) || (old && !isSupportedPage(old as Page)))) {
          throw Error("Retired page cannot be saved or restored in Nexus");
        }
        if(change.createOnce&&(old||(await metadata.get(key(owner,type,value.id)))?.hard_deleted))continue;
        if(type==="pages"&&(kind==="save"||kind==="restore")&&(value as Page).life_mode==="schedule"){
          const event=pageSchedule(value as Page);
          if(!event||(value as Page).kind!=="todo")throw Error("行程資料格式無效");
          validateLifeSyncRecord("life_schedule_events",event);
        }
        if (type==="pages" && kind==="save" && (value as Page).task_plan) {
          if ((value as Page).kind!=="todo") throw Error("僅任務可設定週期");
          validateTaskPlan((value as Page).task_plan!);
        }
        if(type==="life_stock_events"){
          const event=value as StockEvent;
          if(kind!=="save"||old)throw Error("庫存異動為追加式紀錄");
          const item=await tx.objectStore("life_items").get(event.item_id) as LifeItem|undefined;
          const list=item&&await tx.objectStore("life_lists").get(item.list_id) as LifeList|undefined;
          if(!item||item.workspace_owner_id!==owner||item.deleted_at!=null||!list?.configuration?.inventory)throw Error("這個物品未啟用庫存");
          if(event.position_id){
            const position=await tx.objectStore("life_stock_positions").get(event.position_id) as StockPosition|undefined;
            if(!position||position.workspace_owner_id!==owner||position.deleted_at!=null)throw Error("找不到存放位置");
          }
          const previous=event.sequence>1?await store.get(stockId(event.container_id,event.sequence-1)) as StockEvent|undefined:undefined;
          const prior=event.sequence>2?await store.get(stockId(event.container_id,event.sequence-2)) as StockEvent|undefined:undefined;
          if(event.sequence>1&&(!previous||previous.workspace_owner_id!==owner))throw Error("庫存已更新，請重新載入");
          validateStockTransition(event,previous,prior);
        }
        if(type==="life_stock_positions"){
          const position=value as StockPosition;
          const positions=(await store.getAll() as StockPosition[]).filter(row=>row.workspace_owner_id===owner&&row.deleted_at===null);
          if(kind==="soft_delete"&&(positions.some(row=>row.parent_id===position.id)
            ||stockHeads((await tx.objectStore("life_stock_events").getAll() as StockEvent[]).filter(row=>row.workspace_owner_id===owner))
             .some(row=>row.position_id===position.id&&(row.state==="sealed"||row.state==="open"))))throw Error("請先移走子位置及庫存");
          let parent=position.parent_id;
          const seen=new Set([position.id]);
          while(parent){
            const row=positions.find(row=>row.id===parent);
            if(!row||seen.has(parent))throw Error("位置關聯無效或形成循環");
            seen.add(parent); parent=row.parent_id;
          }
        }
        if (type==="life_task_executions") {
          const parent=await tx.objectStore("pages").get((value as TaskExecution).task_id) as Page|undefined;
          if (kind!=="save" || !parent?.task_plan || parent.deleted_at!=null || (parent.workspace_owner_id??null)!==owner)
            throw Error("找不到此執行紀錄的任務");
        }
        if (LIFE_SYNC_STORES.includes(type as LifeSyncStore)) {
          if (type === "life_dashboard_configs" || type === "life_automation_runs" ? kind !== "save" || type === "life_automation_runs" && !!old : type==="life_health_records" ? !["save","hard_delete"].includes(kind) : !["save", "soft_delete", "restore"].includes(kind)) throw Error("不支援的生活資料操作");
          validateLifeSyncRecord(type as LifeSyncStore, value as DashboardRecord | ScheduleEvent | Habit | FinanceRecord | TimerResult | HealthRecord | AutomationRunRecord | TaskExecution | StockEvent | StockPosition);
          if (type === "life_task_executions" && !old && (value as TaskExecution).revision !== 0) throw Error("執行紀錄已變更，請重新載入");
          if (old && (value as DashboardRecord).revision !== (old as DashboardRecord).revision) throw Error("生活資料已更新，請重新載入");
        }
        if (LIFE_STORES.includes(type as LifeStore)) {
          if(!["save","soft_delete","restore"].includes(kind))throw Error("不支援的清單操作");
          if (old && (value as LifeRecord).revision !== (old as LifeRecord).revision) throw Error('清單版本已變更，請重新載入後重試');
          if (old && 'list_id' in old && 'list_id' in value && old.list_id !== value.list_id) {
            if(type!=="life_items"||kind!=="save"||change.moveFromList!==old.list_id)throw Error("不可跨清單移動");
            const target=await tx.objectStore("life_lists").get(value.list_id);
            if(!target||target.workspace_owner_id!==owner)throw Error("目的清單無效");
            if(!target.configuration?.inventory){
              const journal=tx.objectStore("life_stock_events");
              const hasStock=journal.indexNames.contains("by_item")?await journal.index("by_item").count(value.id)>0:(await journal.getAll()).some(row=>row.item_id===value.id);
              if(hasStock)throw Error("目的清單須先啟用庫存，才能保留容器與歷史");
            }
          }
          if (type === 'life_lists' && old) validateFieldChange(old as LifeList,value as LifeList,await tx.objectStore('life_items').getAll() as LifeItem[]);
          if (type === 'life_items' && kind === 'save') {
            const list=await tx.objectStore('life_lists').get((value as LifeItem).list_id);
            if (!list || list.schema_version !== (value as LifeItem).schema_version) throw Error('清單欄位已更新，請重新載入');
            validateRequiredFields(list as LifeList,value as LifeItem);
          }
        }
        const repeatId = type === "pages" && kind === "save" ? repeatIds.get(value.id) : undefined;
        if (repeatId && old && !(old as Page).completed) {
          const next = nextTaskOccurrence(value as Page, repeatId);
          if (next && !await store.get(repeatId) && !(await metadata.get(key(owner, "pages", repeatId)))?.hard_deleted) {
            work.push({ type: "pages", kind: "save", value: next });
          }
        }
        const metaId = key(owner, type, value.id);
        const meta = await metadata.get(metaId) as Meta | undefined;
        if (meta?.hard_deleted) throw new Error("此物件已永久刪除，不能重新儲存。");
        if (kind === "save" && (old?.deleted_at != null || value.deleted_at != null)) throw new Error("已刪除物件只能透過還原操作恢復。");
        if (kind !== "save" && !old) throw new Error("Workspace object not found");
        const previous=pendingByEntity.get(metaId);
        // Existing, pre-outbox caches are not new objects: a missing cloud row must conflict.
        const revision = previous ? previous.expected_revision + 1 : meta?.revision ?? (old ? ("revision" in old ? old.revision ?? 1 : 1) : 0);
        const op: WorkspaceOperation = { id: change.operationId ?? crypto.randomUUID(), entity_type: type, entity_id: value.id, kind, expected_revision: revision };
        if (kind === "save") op.value = value;
        if(change.moveFromList)op.move_from_list=change.moveFromList;
        if(change.automationField)op.automation_field=change.automationField;
        if (kind === "binary") op.data = change.data;
        operations.push(op);
        pendingByEntity.set(metaId,op);
        await metadata.put({ ...meta, id: metaId, owner_id: owner, revision: meta?.revision ?? revision, hard_deleted: kind === "hard_delete" });
        if (kind === "hard_delete") {
          await store.delete(value.id);
          if (type === "attachments") await tx.objectStore("binaries").delete(value.id);
        } else if (kind === "binary") {
          if (old?.deleted_at != null) throw new Error("Attachment is deleted");
          await tx.objectStore("binaries").put({ id: value.id, owner_id: owner, blob: change.blob, updated_at: Date.now() });
        } else {
          const next = kind === "save" ? value : withoutCustomIcons(type, { ...old!, deleted_at: kind === "restore" ? null : Date.now(), updated_at: Date.now() });
          if (LIFE_STORES.includes(type as LifeStore) || LIFE_SYNC_STORES.includes(type as LifeSyncStore)) (next as LifeRecord).revision=revision+1;
          await store.put(next);
        }
      }
      if(changes.some(c=>LIFE_STORES.includes(c.type as LifeStore)||c.type==='attachments'&&c.kind!=='save'&&c.kind!=='binary') && this.db.objectStoreNames.contains('life_lists')){
        const data=emptyLife();for(const s of LIFE_STORES)(data[s] as LifeRecord[])=(await tx.objectStore(s).getAll()).filter((r:LifeRecord)=>r.workspace_owner_id===owner);
        validateLife(data,owner,await tx.objectStore('attachments').getAll());
      }
      if (changes.some(change => change.type === "life_finance_records")) {
        const finance = (await tx.objectStore("life_finance_records").getAll() as FinanceRecord[])
          .filter(row => row.workspace_owner_id === owner);
        const activeFinance = finance.filter(row => row.deleted_at == null);
        const changedFinanceIds = new Set(operations.filter(op => op.entity_type === "life_finance_records").map(op => op.entity_id));
        validateFinanceRelations(activeFinance, finance, changedFinanceIds);
        // Check the target inside the same transaction so concurrent changes roll back this adjustment.
        if (balanceGuard && accountBalances(activeFinance, balanceGuard.date).get(balanceGuard.account) !== balanceGuard.target) {
          throw Error("帳戶餘額已變更，請重新確認");
        }
      }
      if (changes.some(change => change.type==="life_health_records" && change.kind==="save"
        && (change.value as HealthRecord).data.managedSlot===true)) {
        const rows=(await tx.objectStore("life_health_records").getAll() as HealthRecord[])
          .filter(row=>row.workspace_owner_id===owner&&row.deleted_at==null&&row.kind==="dose"&&row.data.planned);
        const slots=new Map<string,number>();
        for(const row of rows){
          const key=JSON.stringify([row.data.medication,row.data.date,row.data.planned]);
          slots.set(key,(slots.get(key)??0)+1);
        }
        for(const change of changes){
          if(change.type!=="life_health_records"||change.kind!=="save")continue;
          const {data}=change.value as HealthRecord;
          if(data.managedSlot===true&&(slots.get(JSON.stringify([data.medication,data.date,data.planned]))??0)>1){
            throw Error("這個預定時段已有服用紀錄，請開啟原紀錄修改。");
          }
        }
      }
      for(const type of ["life_health_records","life_finance_records"] as const){
        const touched=changes.filter(change=>change.type===type&&change.kind==="save").map(change=>type==="life_health_records"?
          (change.value as HealthRecord).data:(change.value as FinanceRecord<"transaction">).payload).filter(data=>data.taskRunOnce===true&&data.taskOccurrence);
        if(!touched.length)continue;
        const ownerRows=(await tx.objectStore(type).getAll() as (HealthRecord|FinanceRecord)[])
          .filter(row=>row.workspace_owner_id===owner&&row.deleted_at==null);
        const links=ownerRows.flatMap(row=>{
          const data = "data" in row ? row.data : row.kind === "transaction" ? row.payload : undefined;
          return data ? [{ task: data.task, taskOccurrence: data.taskOccurrence, taskRunOnce: data.taskRunOnce }] : [];
        });
        for(const link of touched){
          if(links.filter(row=>row.task===link.task&&row.taskOccurrence===link.taskOccurrence&&row.taskRunOnce===true).length>1){
            throw Error("本次任務已有正式紀錄，請編輯原紀錄");
          }
        }
      }
      if(!operations.length){ await tx.done; return; }
      const counter = await metadata.get("sequence");
      const sequence = (counter?.value ?? 0) + 1;
      await metadata.put({ id: "sequence", value: sequence });
      await outbox.add({ id: crypto.randomUUID(), owner_id: owner, sequence, operations } satisfies WorkspaceBatch);
      await tx.done;
    } catch (error) {
      try { tx.abort(); } catch {}
      await tx.done.catch(() => undefined);
      throw error;
    }
    notify();
  }

  async fail(batch: WorkspaceBatch, message: string): Promise<void> {
    const tx = this.db.transaction("workspace_outbox", "readwrite");
    const current = await tx.store.get(batch.id);
    if (current) await tx.store.put({ ...current, error: message });
    await tx.done;
  }

  async attachmentSnapshot(owner:string):Promise<Map<string,Record<string,unknown>>>{
    const rows=(await this.db.getAll("attachments") as Attachment[]).filter(row=>row.workspace_owner_id===owner&&row.deleted_at==null);
    const result=new Map<string,Record<string,unknown>>();
    for(const row of rows){
      const meta=await this.db.get("workspace_sync_meta",key(owner,"attachments",row.id));
      const binary=await this.db.get("binaries",row.id);
      if(meta&&!meta.hard_deleted&&(!binary||binary.owner_id!==owner||binary.server_revision!==meta.revision||!(binary.blob instanceof Blob)||binary.blob.size!==binary.verified_size))result.set(row.id,{...row,revision:meta.revision});
    }
    return result;
  }
  async resetSyncCursor(owner:string):Promise<void>{await this.db.delete("workspace_sync_meta",JSON.stringify(["workspace-delta",owner]));}
  async syncCursor(owner:string):Promise<string|undefined>{
    return (await this.db.get("workspace_sync_meta",JSON.stringify(["workspace-delta",owner])))?.cursor;
  }
  async merge(owner: string, results: WorkspaceResult[], acknowledged?: string, cursor?:string): Promise<boolean> {
    if(!results.length&&!acknowledged&&cursor===undefined)return false;
    let changed=false;
    const tx = this.db.transaction([...storesFor(this.db),...OFFICIAL_CLEANUP_STORES.filter(name=>this.db.objectStoreNames.contains(name))], "readwrite", { durability: "strict" });
    try {
      if (acknowledged) await tx.objectStore("workspace_outbox").delete(acknowledged);
      const pending = (await tx.objectStore("workspace_outbox").getAll() as WorkspaceBatch[])
        .filter(b => b.owner_id === owner).flatMap(b => b.operations);
      for (const result of results) {
        const id = key(owner, result.entity_type, result.entity_id);
        const meta = await tx.objectStore("workspace_sync_meta").get(id) as Meta | undefined;
        if ((meta?.revision ?? -1) > result.revision) continue;
        const related = pending.filter(op => op.entity_type === result.entity_type && op.entity_id === result.entity_id);
        if(result.discarded){
          if(!acknowledged||result.entity_type!=="life_items"||!/^automation_relation_[0-9a-f]{64}$/.test(result.entity_id))throw Error("不支援的工作區操作回覆");
          if(!related.length){
            const store=tx.objectStore(result.entity_type);
            const row=await store.get(result.entity_id) as LifeItem|undefined;
            if(row&&row.workspace_owner_id!==owner)throw Error("Workspace ownership mismatch");
            await store.delete(result.entity_id);
            await tx.objectStore("workspace_sync_meta").delete(id);
          }
          continue;
        }
        const hardDeleted = result.hard_deleted || !!meta?.hard_deleted;
        const nextMeta={...meta,id, owner_id: owner, revision: result.revision, hard_deleted: hardDeleted};
        if (result.entity_type === "life_dashboard_configs" && result.row && isDashboardConfig(result.row.config)) {
          const { owner_id: _owner, ...record } = result.row;
          nextMeta.cloudDashboard = { ...record, workspace_owner_id: owner } as unknown as DashboardRecord;
        }
        const store = tx.objectStore(result.entity_type);
        const local = await store.get(result.entity_id);
        if (local && (local.workspace_owner_id ?? null) !== owner) throw new Error("Workspace ownership mismatch");
        // Equal revisions are only redundant if the previous authoritative row
        // was applied and no local operation needs acknowledgement/reconciliation.
        if(!acknowledged&&!related.length&&meta?.revision===result.revision&&
          (hardDeleted?meta.hard_deleted&&!local:local&&meta.remoteApplied===true&&!meta.hard_deleted))continue;
        await tx.objectStore("workspace_sync_meta").put({...nextMeta,remoteApplied:hardDeleted||!!result.row&&(!related.length||result.deleted_at!=null)});
        changed=true;
        if (hardDeleted) {
          if(result.hard_deleted&&result.entity_type==='pages'&&await purgeOfficialDeck(tx,owner,result.entity_id,!!local?.official_pack_id))await tx.objectStore('workspace_sync_meta').put({...nextMeta,official_deck_deleted:true});
          await store.delete(result.entity_id);
          if (result.entity_type === "attachments") await tx.objectStore("binaries").delete(result.entity_id);
        } else if (result.entity_type==="pages" && result.row && !isSupportedPage(result.row as unknown as Page)) {
          await store.delete(result.entity_id);
        } else if (result.row && (!related.length || result.deleted_at != null)) {
          const { owner_id: _owner, ...row } = result.row;
          await store.put({ ...(result.entity_type==='pages'?withoutRetiredStudyItems(row):withoutCustomIcons(result.entity_type,row)), workspace_owner_id: owner });
        }
      }
      if(cursor!==undefined){
        const cursorKey=JSON.stringify(["workspace-delta",owner]);
        const metaStore=tx.objectStore("workspace_sync_meta");
        const previous=await metaStore.get(cursorKey);
        if(!previous||BigInt(cursor)>BigInt(previous.cursor))await metaStore.put({id:cursorKey,owner_id:owner,cursor});
      }
      await tx.done;
      return changed;
    } catch (error) {
      try { tx.abort(); } catch {}
      await tx.done.catch(() => undefined);
      throw error;
    }
  }

  /** Shared IndexedDB lease works across tabs, including browsers without Web Locks.
   * Expiration recovers crashed tabs; downloads have a shorter network deadline.
   * The token is checked again at commit, so a late old response cannot win. */
  async claimBinary(owner: string, id: string, revision: number): Promise<string | null> {
    if (!Number.isSafeInteger(revision) || revision < 1) throw new Error("Invalid attachment revision");
    const tx = this.db.transaction(["attachments", "binaries", ...WORKSPACE_STORES], "readwrite");
    const attachment = await tx.objectStore("attachments").get(id);
    const meta = await tx.objectStore("workspace_sync_meta").get(key(owner, "attachments", id));
    const binary = await tx.objectStore("binaries").get(id);
    const pending = (await tx.objectStore("workspace_outbox").getAll() as WorkspaceBatch[])
      .some(b => b.owner_id === owner && b.operations.some(op => op.entity_type === "attachments" && op.entity_id === id));
    const leaseKey = JSON.stringify(["binary-lease", owner, id]);
    const lease = await tx.objectStore("workspace_sync_meta").get(leaseKey);
    const cached = binary?.owner_id === owner && binary.server_revision === revision
      && binary.blob instanceof Blob && binary.blob.size === binary.verified_size;
    let token: string | null = null;
    if (attachment?.workspace_owner_id === owner && attachment.deleted_at == null && !meta?.hard_deleted
      && meta?.revision === revision && !pending && !cached && !(lease?.expires_at > Date.now())) {
      token = crypto.randomUUID();
      await tx.objectStore("workspace_sync_meta").put({ id: leaseKey, owner_id: owner, token, expires_at: Date.now() + 60000 });
    }
    await tx.done;
    return token;
  }

  async releaseBinary(owner: string, id: string, token: string): Promise<void> {
    const tx = this.db.transaction("workspace_sync_meta", "readwrite");
    const leaseKey = JSON.stringify(["binary-lease", owner, id]);
    if ((await tx.store.get(leaseKey))?.token === token) await tx.store.delete(leaseKey);
    await tx.done;
  }

  async commitBinary(owner: string, id: string, revision: number, token: string, blob: Blob, alive = () => true): Promise<void> {
    const tx = this.db.transaction(["attachments", "binaries", ...WORKSPACE_STORES], "readwrite");
    const attachment = await tx.objectStore("attachments").get(id);
    const meta = await tx.objectStore("workspace_sync_meta").get(key(owner, "attachments", id));
    const lease = await tx.objectStore("workspace_sync_meta").get(JSON.stringify(["binary-lease", owner, id]));
    const pending = (await tx.objectStore("workspace_outbox").getAll() as WorkspaceBatch[])
      .some(b => b.owner_id === owner && b.operations.some(op => op.entity_type === "attachments" && op.entity_id === id));
    if (alive() && attachment?.workspace_owner_id === owner && attachment.deleted_at == null && !meta?.hard_deleted
      && meta?.revision === revision && !pending && lease?.token === token && lease.expires_at > Date.now()) {
      await tx.objectStore("binaries").put({ id, owner_id: owner, server_revision: revision, verified_size: blob.size,
        blob: blob.slice(0, blob.size, attachment.mime_type || "application/octet-stream"), updated_at: Date.now() });
    }
    await tx.done;
  }

}

/** Queue a complete dashboard snapshot inside migration or backup transactions. */
export async function stageDashboard(tx: IDBPTransaction<unknown, string[], "readwrite">, owner: string, config: LifeDashboardConfig) {
  const type = "life_dashboard_configs";
  const id = dashboardId(owner);
  const store = tx.objectStore(type);
  const metadata = tx.objectStore("workspace_sync_meta");
  const outbox = tx.objectStore("workspace_outbox");
  const current = await store.get(id) as DashboardRecord | undefined;
  const queued = (await outbox.getAll() as WorkspaceBatch[]).filter(batch => batch.owner_id === owner)
    .sort((a, b) => a.sequence - b.sequence)
    .flatMap(batch => batch.operations).filter(op => op.entity_type === type && op.entity_id === id).at(-1);
  const meta = await metadata.get(key(owner, type, id)) as Meta | undefined;
  const expected = queued ? queued.expected_revision + 1 : meta?.revision ?? current?.revision ?? 0;
  const now = Date.now();
  const record: DashboardRecord = {
    id, config, workspace_owner_id: owner, revision: expected + 1,
    created_at: current?.created_at ?? now, updated_at: now, deleted_at: null,
  };
  validateLifeSyncRecord(type, record);
  await store.put(record);
  const sequence = ((await metadata.get("sequence"))?.value ?? 0) + 1;
  await metadata.put({ id: "sequence", value: sequence });
  await outbox.add({
    id: crypto.randomUUID(), owner_id: owner, sequence,
    operations: [{ id: crypto.randomUUID(), entity_type: type, entity_id: id, kind: "save", expected_revision: expected, value: record }],
  } satisfies WorkspaceBatch);
}
