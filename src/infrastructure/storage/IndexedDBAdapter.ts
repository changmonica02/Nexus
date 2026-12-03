import { withoutCustomIcons } from "../../features/life/withoutCustomIcons";
import { validateTaskPlan, type TaskExecution } from "../../features/life/taskPlan";
import { LIFE_SYNC_STORES, validateLifeSyncRecord, type ScheduleEvent, type Habit } from "../../features/life/syncRecords";
import { dashboardSettingsKey, isDashboardConfig, isDashboardSettingsKey } from "../../features/life/dashboard/model";
import {mergeCardVisibility,validateCardVisibility} from '../../features/study/cardVisibility';
import {LifeRepository} from '../../features/life/LifeRepository';
import {LIFE_STORES,validateLife,type LifeRecord,type LifeData} from '../../features/life/lists';
import { validateWorldEntities } from "../../features/worldMap/worldMapRepository";
import {validateStudyStyle} from '../../features/study/studyStyles';
import {createScore} from "../../features/score/score";
import { sameStudyRecord } from "../../features/study/studyFSRS";
import { StudyRepository, STUDY_STORES } from "../../features/study/StudyRepository";
import {originalEvent,effectiveEvent,reliableEvent} from '../../features/study/studyReliability';
import {getSupabase} from '../supabase/client';
import {syncStudy,StudyRecoveryNotice} from '../../features/study/studySync';
import { openDB, type IDBPDatabase } from "idb";
import { nanoid } from "nanoid";
import type {
  ID, Page, PageQuery, CreatePageInput, Attachment,
  WorkspaceBackup, WorkspaceBackupAttachmentEntry,
} from "../../lib/types";
import type { StorageAdapter } from "./StorageAdapter";
import { WorkspacePersistence, stageDashboard, withoutRetiredStudyItems, WORKSPACE_STORES, type WorkspaceBatch } from "../sync/workspacePersistence";

const DB_NAME = "nexus";
const DB_VERSION = 15;
const BACKUP_SCHEMA_VERSION = 4;

function newPageId(): ID { return `page_${nanoid()}`; }
function newBlockId(): ID { return `blk_${nanoid()}`; }
function newAttachmentId(): ID { return `att_${nanoid()}`; }

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mimeType });
}

export class IndexedDBAdapter implements StorageAdapter {
  private db: IDBPDatabase | null = null;
  getWorkspacePersistence(): WorkspacePersistence {
    if (!this.db) throw new Error("DB not initialized");
    return new WorkspacePersistence(this.db);
  }
  getLifeRepository():LifeRepository {if(!this.db)throw Error("DB not initialized");const owner=this.workspaceOwnerId;return new LifeRepository(this.db,()=>{if(this.workspaceOwnerId!==owner)throw Error("帳號已切換");return owner;});}
  private studyRepository: StudyRepository | null = null;
  private studyRepositoryDB: IDBPDatabase | null = null;
  private studyRepositoryOwner: string | null | undefined;
  getStudyRepository(): StudyRepository {
    if (!this.db) throw new Error("DB not initialized");
    if (!this.studyRepository || this.studyRepositoryDB!==this.db || this.studyRepositoryOwner !== this.workspaceOwnerId) {
      const owner = this.workspaceOwnerId;
      this.studyRepositoryOwner = owner;
      this.studyRepositoryDB = this.db;
      this.studyRepository = new StudyRepository(this.db, () => owner, this.deviceId);
    }
    return this.studyRepository;
  }
  private deviceId: ID = `dev_${nanoid()}`;
  // IndexedDB is shared by browser profiles, unlike Supabase. Keep its records
  // explicitly partitioned so changing accounts never exposes another account's
  // cached pages or attachments.
  private workspaceOwnerId: ID | null = null;

  getWorkspaceOwner(): ID | null { return this.workspaceOwnerId; }

  setWorkspaceOwner(ownerId: ID | null): void {
    this.workspaceOwnerId = ownerId;
  }

  async claimAnonymousWorkspace(ownerId: ID): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    const claimKey = "anonymous_workspace_claimed_owner";
    if (await this.db.get("settings", claimKey)) return;

    // This is intentionally a one-time, explicit migration: the user asked
    // for all current local data to belong to their account. Later anonymous
    // workspaces must not be silently claimed by whichever account signs in.
    const tx = this.db.transaction(["pages", "attachments", "settings", ...STUDY_STORES, ...WORKSPACE_STORES,...LIFE_STORES,...LIFE_SYNC_STORES], "readwrite");
    const pages = await tx.objectStore("pages").getAll();
    const attachments = await tx.objectStore("attachments").getAll();
    for (const page of pages) {
      if ((page.workspace_owner_id ?? null) === null) {
        await tx.objectStore("pages").put({ ...page, workspace_owner_id: ownerId });
      }
    }
    for (const attachment of attachments) {
      if ((attachment.workspace_owner_id ?? null) === null) {
        await tx.objectStore("attachments").put({ ...attachment, workspace_owner_id: ownerId });
      }
    }
    for(const store of [...LIFE_STORES,"life_schedule_events","life_habits","life_task_executions","life_stock_positions","life_stock_events"])for(const row of await tx.objectStore(store).getAll())if(row.workspace_owner_id==null)await tx.objectStore(store).put({...row,workspace_owner_id:ownerId});
    // Only explicit, post-upgrade offline intents are claimed for upload. Old cached
    // rows without an outbox record never become inferred cloud creations.
    for (const batch of await tx.objectStore("workspace_outbox").getAll() as WorkspaceBatch[]) {
      if (batch.owner_id == null) await tx.objectStore("workspace_outbox").put({ ...batch, owner_id: ownerId,
        operations: batch.operations.map(op => ({ ...op, ...(op.value ? { value: { ...op.value, workspace_owner_id: ownerId } } : {}) })) });
    }
    for (const meta of await tx.objectStore("workspace_sync_meta").getAll()) {
      if (meta.id !== "sequence" && meta.owner_id == null) {
        const [, type, id] = JSON.parse(meta.id);
        await tx.objectStore("workspace_sync_meta").delete(meta.id);
        await tx.objectStore("workspace_sync_meta").put({ ...meta, id: JSON.stringify([ownerId, type, id]), owner_id: ownerId });
      }
    }
    const claimStudy = (record: Record<string, unknown>): Record<string, unknown> => {
      const claimed: Record<string, unknown> = { ...record, owner_id: ownerId };
      for (const field of ["value", "before", "after", "session"]) {
        if (record[field] && typeof record[field] === "object") claimed[field] = claimStudy(record[field] as Record<string, unknown>);
      }
      return claimed;
    };
    for (const name of STUDY_STORES) {
      for (const record of await tx.objectStore(name).getAll()) {
        if (record.owner_id == null) {
          const claimed=claimStudy(record);
          if(name==='study_sync_meta'){
            const key=JSON.parse(record.id);key[0]=ownerId;claimed.id=JSON.stringify(key);
            await tx.objectStore(name).delete(record.id);
          }
          await tx.objectStore(name).put(claimed);
        }
      }
    }
    await tx.objectStore("settings").put({ key: claimKey, value: ownerId });
    await tx.done;
  }

  async init(): Promise<void> {
    let rejectBlocked:(reason:Error)=>void=()=>{};
    const blocked=new Promise<never>((_,reject)=>{rejectBlocked=reject;});
    const opening = openDB(DB_NAME, DB_VERSION, {
      blocked(){rejectBlocked(new Error('本機資料升級被其他 Nexus 頁籤阻擋。請關閉其他 Nexus 頁籤後重新載入；尚未同步資料會保留，請勿清除網站資料。'));},
      upgrade(db, oldVersion, _newVersion, transaction) {
        for (const name of [...STUDY_STORES,...WORKSPACE_STORES,...LIFE_STORES,...LIFE_SYNC_STORES]) {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: "id" });
            if(name==="life_stock_events"){store.createIndex("by_item","item_id");store.createIndex("by_position","position_id");}
            if (name === "study_cards" || name === "study_states" || name === "study_events") store.createIndex("deck", "deck_id");
          }
        }
        const events=transaction.objectStore('study_events');
        if(!events.indexNames.contains('deck_at'))events.createIndex('deck_at',['deck_id','at']);
        if(!events.indexNames.contains('deck_day'))events.createIndex('deck_day',['deck_id','local_day']);
        if (!db.objectStoreNames.contains("pages")) {
          const store = db.createObjectStore("pages", { keyPath: "id" });
          store.createIndex("by_updated", "updated_at");
          store.createIndex("by_deleted", "deleted_at");
        }
        if (!db.objectStoreNames.contains("settings")) {
          db.createObjectStore("settings", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("attachments")) {
          const store = db.createObjectStore("attachments", { keyPath: "id" });
          store.createIndex("by_updated", "updated_at");
          store.createIndex("by_deleted", "deleted_at");
          store.createIndex("by_kind", "kind");
        }
        if (!db.objectStoreNames.contains("binaries")) {
          db.createObjectStore("binaries", { keyPath: "id" });
        }
        // H3 fix (方案 A): quick_note/todo 統一為 pages store 的 kind，不再建立獨立 store。
        // 既有 DB 若已存在 quick_notes/todos store（舊版建立），upgrade 不會移除它們，
        // 但程式碼不再讀寫；未來可在 DB_VERSION 4 的 upgrade 中清理。
      },
    });
    try { this.db=await Promise.race([opening,blocked]); }
    catch(error){
      // An IndexedDB open request cannot be cancelled while blocked. If it opens
      // after the user closes the old tab, release that abandoned connection.
      void opening.then(db=>db.close(),()=>{});
      if((error as Error).name==='VersionError')throw new Error('本機資料來自較新版本 Nexus，請重新載入最新版本；請勿降版或清除網站資料。');
      throw error;
    }
  }

  async getPage(id: ID): Promise<Page | null> {
    if (!this.db) throw new Error("DB not initialized");
    return (await this.db.get("pages", id)) ?? null;
  }

  async listPages(query?: PageQuery): Promise<Page[]> {
    if (!this.db) throw new Error("DB not initialized");
    const all = await this.db.getAllFromIndex("pages", "by_updated");
    const visible = all.reverse();
    const workspacePages = visible.filter((p) => (p.workspace_owner_id ?? null) === this.workspaceOwnerId);
    if (!query?.includeDeleted) return workspacePages.filter((p) => p.deleted_at === null);
    return workspacePages;
  }

  async savePage(page: Page): Promise<Page> {
    const current=await this.getPage(page.id);
    if(current?.official_pack_id&&page.title!==current.title)throw new Error('官方單字集標題不可編輯。');
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "pages", kind: "save", value: page }]);
    return page;
  }

  async savePageChecked(page:Page,expectedRevision:number,source?:{id:string;revision:number}):Promise<Page>{
    const current=await this.getPage(page.id);if(current?.official_pack_id && current.title!==page.title)throw Error("官方單字集標題不可編輯。");
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId,[{type:"pages",kind:"save",value:page}],
      [{type:"pages",id:page.id,revision:expectedRevision},...(source?[{type:"pages" as const,id:source.id,revision:source.revision}]:[])]);
    return page;
  }

  async savePages(pages: Page[]): Promise<void> {
    if (pages.length) await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, pages.map(value => ({ type: "pages", kind: "save", value })));
  }

  async createPage(input?: CreatePageInput): Promise<Page> {
    if (!this.db) throw new Error("DB not initialized");
    const now = Date.now();
    const page: Page = {
      id: newPageId(),
      title: input?.title ?? (input?.kind === "score" ? "新樂譜" : "Untitled"),
      content_json: input?.kind === "score" ? createScore(input.title ?? "新樂譜", "numbered", now) : { type: "doc", content: [{ type: "paragraph", attrs: { id: newBlockId() } }] },
      content_text: "",
      tags: input?.tags ?? [],
      folder: input?.folder ?? null,
      links: [],
      attachment_ids: input?.attachment_ids ?? [],
      primary_attachment_id: input?.primary_attachment_id ?? null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      revision: 1,
      device_id: this.deviceId,
      kind: input?.kind ?? "note",
      ...(input?.kind === "todo" ? {
        due_date: input.due_date ?? null, completed: input.completed ?? false, priority: input.priority,
        task_start_at: input.task_start_at, task_steps: input.task_steps,
        task_plan: input.task_plan, task_repeat: input.task_repeat, task_repeat_day: input.task_repeat_day,
      } : {}),
      presentation_data: input?.kind === "presentation" ? { theme: "minimal", slides: [] } : undefined,
      format: input?.format ?? (input?.kind === "presentation" ? "16:9" : "flow"),
      sort_order: input?.sort_order,
      parent_id: input?.parent_id ?? null,
      workspace_owner_id: this.workspaceOwnerId,
    };
    await this.savePage(page);
    return page;
  }

  async deletePage(id: ID): Promise<void> {
    const page = await this.getPage(id);
    if (!page) return;
    if(page.official_pack_id)throw new Error('請從官方單字集選單刪除，以一併移除學習進度。');
    page.deleted_at = Date.now();
    page.updated_at = Date.now();
    page.revision += 1;
    page.device_id = this.deviceId;
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "pages", kind: "soft_delete", value: page }]);
  }

  async restorePage(id: ID): Promise<Page> {
    const page = await this.getPage(id);
    if (!page) throw new Error("Page not found");
    page.deleted_at = null;
    page.updated_at = Date.now();
    page.revision += 1;
    page.device_id = this.deviceId;
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "pages", kind: "restore", value: page }]);
    return (await this.getPage(id))!;
  }

  async permanentDeletePage(id: ID): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    const page = await this.getPage(id);
    if (page) await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "pages", kind: "hard_delete", value: page }]);
    const activeId = await this.getActivePageId();
    if (activeId === id) await this.setActivePageId(null);
  }

  async getActivePageId(): Promise<ID | null> {
    if (!this.db) throw new Error("DB not initialized");
    const record = await this.db.get("settings", "active_page_id");
    return record?.value ?? null;
  }

  async setActivePageId(id: ID | null): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    if (id === null) await this.db.delete("settings", "active_page_id");
    else await this.db.put("settings", { key: "active_page_id", value: id });
  }

  async getDeviceId(): Promise<ID> { return this.deviceId; }

  async getLanguagePreference(): Promise<string | null> {
    if (!this.db) throw new Error("DB not initialized");
    const record = await this.db.get("settings", "language_preference");
    return record?.value ?? null;
  }

  async setLanguagePreference(language: string): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    await this.db.put("settings", { key: "language_preference", value: language });
  }

  async getThemePreference(): Promise<string | null> {
    if (!this.db) throw new Error("DB not initialized");
    const record = await this.db.get("settings", "theme_preference");
    return record?.value ?? null;
  }

  async setThemePreference(theme: string): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    await this.db.put("settings", { key: "theme_preference", value: theme });
  }

  async getPageNightAdaptPreference(): Promise<boolean | null> {
    if (!this.db) throw new Error("DB not initialized");
    const record = await this.db.get("settings", "page_night_adapt");
    return record?.value ?? null;
  }

  async setPageNightAdaptPreference(adapt: boolean): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    await this.db.put("settings", { key: "page_night_adapt", value: adapt });
  }

  async listAttachments(includeDeleted = false): Promise<Attachment[]> {
    if (!this.db) throw new Error("DB not initialized");
    const all = await this.db.getAllFromIndex("attachments", "by_updated");
    return all.reverse().filter((a) => (includeDeleted || a.deleted_at === null) && (a.workspace_owner_id ?? null) === this.workspaceOwnerId);
  }

  async getAttachment(id: ID): Promise<Attachment | null> {
    if (!this.db) throw new Error("DB not initialized");
    const attachment = await this.db.get("attachments", id);
    return attachment && (attachment.workspace_owner_id ?? null) === this.workspaceOwnerId ? attachment : null;
  }

  async saveAttachment(attachment: Attachment): Promise<Attachment> {
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "attachments", kind: "save", value: attachment }]);
    return attachment;
  }

  async deleteAttachment(id: ID): Promise<void> {
    const attachment = await this.getAttachment(id);
    if (!attachment) return;
    attachment.deleted_at = Date.now();
    attachment.updated_at = Date.now();
    attachment.device_id = this.deviceId;
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "attachments", kind: "soft_delete", value: attachment }]);
  }

  async restoreAttachment(id: ID): Promise<Attachment> {
    const attachment = await this.getAttachment(id);
    if (!attachment) throw new Error("Attachment not found");
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "attachments", kind: "restore", value: attachment }]);
    return (await this.getAttachment(id))!;
  }

  async permanentDeleteAttachment(id: ID): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    const attachment = await this.getAttachment(id);
    if (attachment) await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "attachments", kind: "hard_delete", value: attachment }]);
  }

  async attachBinary(attachmentId: ID, blob: Blob): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    const attachment = await this.getAttachment(attachmentId);
    if (!attachment) throw new Error("Attachment not found");
    const data = await blobToBase64(blob);
    await this.getWorkspacePersistence().mutate(this.workspaceOwnerId, [{ type: "attachments", kind: "binary", value: attachment, data, blob }]);
  }

  async readBinary(attachmentId: ID): Promise<Blob | null> {
    if (!this.db) throw new Error("DB not initialized");
    const owner = this.workspaceOwnerId;
    const attachment = await this.getAttachment(attachmentId);
    if (!attachment || attachment.deleted_at != null) return null;
    const record = await this.db.get("binaries", attachmentId);
    if (this.workspaceOwnerId !== owner || (record?.owner_id != null && record.owner_id !== owner)) return null;
    if (!(record?.blob instanceof Blob)) return null;
    if (record.server_revision != null) {
      const meta = await this.db.get("workspace_sync_meta", JSON.stringify([owner, "attachments", attachmentId]));
      if (record.server_revision !== meta?.revision || record.blob.size !== record.verified_size) {
        // An offline user edit remains readable; an obsolete remote cache does not.
        const pending = (await this.db.getAll("workspace_outbox") as WorkspaceBatch[]).some(batch => batch.owner_id === owner
          && batch.operations.some(op => op.entity_type === "attachments" && op.entity_id === attachmentId && op.kind === "binary"));
        if (!pending) return null;
      }
    }
    if (this.workspaceOwnerId !== owner) return null;
    return record?.blob ?? null;
  }

  async createAttachment(input: { kind: Attachment["kind"]; name: string; mime_type: string; size_bytes: number; page_count?: number }): Promise<Attachment> {
    if (!this.db) throw new Error("DB not initialized");
    const now = Date.now();
    const attachment: Attachment = {
      id: newAttachmentId(),
      kind: input.kind,
      name: input.name,
      mime_type: input.mime_type,
      size_bytes: input.size_bytes,
      storage_key: `bin_${nanoid()}`,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      device_id: this.deviceId,
      page_count: input.page_count,
      workspace_owner_id: this.workspaceOwnerId,
    };
    await this.saveAttachment(attachment);
    return attachment;
  }

  async exportWorkspaceBackup(): Promise<WorkspaceBackup> {
    if (!this.db) throw new Error("DB not initialized");
    const snapshotTime = Date.now();
    const owner = this.workspaceOwnerId;
    const tx = this.db.transaction(["pages", "attachments", "settings", ...STUDY_STORES], "readonly");
    const [allPages, allAttachments, allSettingsRecords, cards, states, events, settings, sessions,studyMeta] = await Promise.all(
      ["pages", "attachments", "settings", "study_cards", "study_states", "study_events", "study_settings", "study_sessions","study_sync_meta"].map(name => tx.objectStore(name).getAll())
    );
    await tx.done;
    const owned = <T extends {owner_id?:string|null}>(rows:T[]) => rows.filter(row => (row.owner_id??null)===owner);
    const study = { cards:owned(cards), states:owned(states), events:owned(events), settings:owned(settings), sessions:owned(sessions), clears:studyMeta.filter(r=>r.owner_id===owner&&r.clear).map(r=>r.clear), recovery_events:studyMeta.filter(r=>r.owner_id===owner&&r.notice==='study.clearInvalidEvent'&&r.event).map(r=>r.event) };
    const attachmentEntries: WorkspaceBackupAttachmentEntry[] = [];
    for (const attachment of allAttachments.filter(row => (row.workspace_owner_id??null)===owner)) {
      const binaryRecord = await this.db.get("binaries", attachment.id);
      if(binaryRecord?.owner_id != null && binaryRecord.owner_id !== owner)throw Error("Backup binary ownership mismatch");
      const binaryBase64 = binaryRecord?.blob ? await blobToBase64(binaryRecord.blob) : null;
      attachmentEntries.push({ attachment, binary_base64: binaryBase64 });
    }
    const world_map_drafts: NonNullable<WorkspaceBackup["world_map_drafts"]> = [];
    for(const draft of await this.db.getAll("workspace_sync_meta")) {
      if(draft.owner_id!==owner || !draft.world_id || !draft.map_id || !(draft.blob instanceof Blob))continue;
      world_map_drafts.push({owner_id:draft.owner_id,world_id:draft.world_id,map_id:draft.map_id,base_revision:draft.base_revision,binary_base64:await blobToBase64(draft.blob)});
    }
    if(this.workspaceOwnerId !== owner)throw Error("Account changed during backup");
    // A map backup must never silently omit the native project needed for editing.
    for(const page of allPages.filter(row => (row.workspace_owner_id??null)===owner)) {
      validateWorldEntities(page);
      for(const map of page.character_data?.world_maps??[]) {
        if(!map.attachment_id)continue;
        const entry=attachmentEntries.find(item=>item.attachment.id===map.attachment_id);
        if(!entry?.binary_base64)throw Error("Map project is missing from this device; synchronize it before backup");
      }
    }
    const lifeRepo = this.getLifeRepository();
    const [life, dashboard, schedule, habits, executions] = await Promise.all([lifeRepo.read(), lifeRepo.readDashboard(), lifeRepo.readSchedule(), lifeRepo.readHabits(), lifeRepo.readTaskExecutions()]);
    validateLife(life,owner,allAttachments);
    if (this.workspaceOwnerId !== owner) throw Error("Account changed during backup");
    return {
      life,
      life_schedule_events: schedule,
      life_habits: habits,
      life_task_executions: executions,
      world_map_drafts,
      schema_version: BACKUP_SCHEMA_VERSION,
      exported_at: snapshotTime,
      device_id: this.deviceId,
      pages: allPages.filter(row => (row.workspace_owner_id??null)===owner).map(withoutRetiredStudyItems),
      attachments: attachmentEntries,
      settings: [
        ...allSettingsRecords.filter(setting => !isDashboardSettingsKey(setting.key)),
        ...(dashboard ? [{key: dashboardSettingsKey(owner), value: dashboard}] : []),
      ],
      study,
    };
  }

  async importWorkspaceBackup(backup: WorkspaceBackup): Promise<void> {
    if (!this.db) throw new Error("DB not initialized");
    if (!backup || typeof backup.schema_version !== "number") throw new Error("Invalid backup file.");
    if (backup.schema_version > BACKUP_SCHEMA_VERSION) throw new Error(`Backup schema_version (${backup.schema_version}) is newer than supported (${BACKUP_SCHEMA_VERSION}).`);
    if (backup.schema_version >= 2 && !backup.study) throw new Error("新版備份缺少字卡資料，還原已停止。");
    if (backup.schema_version >= 3 && !Array.isArray(backup.study?.sessions)) throw new Error("新版備份缺少 session 資料。");
    const owner=this.workspaceOwnerId;
    if(!Array.isArray(backup.pages)||!Array.isArray(backup.attachments))throw Error("Invalid backup records");
    if(backup.pages.some(row=>(row.workspace_owner_id??null)!==owner)
      ||backup.attachments.some(entry=>(entry.attachment.workspace_owner_id??null)!==owner)
      ||[...(backup.study?.cards??[]),...(backup.study?.states??[]),...(backup.study?.events??[]),...(backup.study?.settings??[]),...(backup.study?.sessions??[]),...(backup.study?.recovery_events??[])].some(row=>(row.owner_id??null)!==owner))throw Error("Backup belongs to a different account; no data was changed");
    if(backup.schema_version>=4&&!backup.life)throw Error('新版備份缺少清單資料');
    if(backup.life)validateLife(backup.life,owner,backup.attachments.map(e=>e.attachment));
    const timeStores = [
      ["life_schedule_events", backup.life_schedule_events],
      ["life_habits", backup.life_habits],
    ] as const;
    for (const [type, rows] of timeStores) {
      if (rows !== undefined && !Array.isArray(rows)) throw Error("生活備份格式無效");
      for (const row of rows ?? []) {
        if (row.workspace_owner_id !== owner || typeof row.id !== "string" || !row.id || row.deleted_at !== null) {
          throw Error("生活備份帳號或資料不符");
        }
        validateLifeSyncRecord(type, row);
      }
    }
    for(const page of backup.pages) {
      validateWorldEntities(page);
      if(page.task_plan)validateTaskPlan(page.task_plan);
    }
    for(const page of backup.pages)for(const map of page.character_data?.world_maps??[]){
      if(map.world_id!==page.id)throw Error("Invalid world map membership in backup");
      if(!map.attachment_id)continue;
      const entry=backup.attachments.find(item=>item.attachment.id===map.attachment_id);
      if(!entry?.binary_base64)throw Error("Backup is missing an editable map project");
      const raw=base64ToBlob(entry.binary_base64,entry.attachment.mime_type);
      const digest=await crypto.subtle.digest("SHA-256",await raw.arrayBuffer());
      const hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
      if(raw.size!==entry.attachment.size_bytes||hash!==map.project_sha256)throw Error("Map project integrity check failed; no data was changed");
    }
    for(const draft of backup.world_map_drafts??[]) {
      const page=backup.pages.find(page=>page.id===draft.world_id);
      const map=page?.character_data?.world_maps?.find(map=>map.id===draft.map_id);
      if(draft.owner_id!==owner || !map || map.world_id!==draft.world_id || !Number.isSafeInteger(draft.base_revision)||draft.base_revision<1||!draft.binary_base64)throw Error("Invalid map recovery draft in backup");
    }
    if(this.workspaceOwnerId!==owner)throw Error("Account changed during backup validation");
    backup.pages=backup.pages.map(page=>{const clean={...page} as Page & {study_items?:unknown};delete clean.study_items;return clean;});
    if (backup.study) {
      const study = backup.study;
      if (![study.cards, study.states, study.events, study.settings].every(Array.isArray)) throw new Error("字卡備份格式不完整。");
      for(const setting of study.settings){if(setting.record_type==='style'){validateStudyStyle(setting.style!);if(setting.id!==setting.style!.id)throw Error('Style identity mismatch');}}
      const styles=new Set(study.settings.filter(s=>s.record_type==='style').map(s=>s.id));
      for(const setting of study.settings)if(setting.style_id&&!styles.has(setting.style_id))throw Error('Backup is missing assigned study style');
      for(const session of study.sessions??[])if(session.settings_snapshot)validateStudyStyle(session.settings_snapshot);
      for(const card of study.cards)validateCardVisibility(card);
      const cards = new Map(study.cards.map(card => [card.id, card]));
      const events = new Map(study.events.map(event => [event.id, event]));
      if (events.size !== study.events.length || cards.size !== study.cards.length) throw new Error("備份有重複 ID。");
      for (const event of study.events) {
        const parent=effectiveEvent(event).parent;
        if (!cards.has(event.card_id) || (parent && !events.has(parent))) throw new Error("備份缺少卡片或前序作答，還原已停止。");
        if(event.projection&&!reliableEvent(event))throw Error('study.clearInvalidEvent');
      }
      for (const state of study.states) {
        if (!cards.has(state.id) || (state.head && !events.has(state.head))) throw new Error("備份排程缺少對應的歷史，還原已停止。");
      }
      for(const session of study.sessions??[]) {
        if(!Array.isArray(session.targets) || !Array.isArray(session.queue) || !Number.isInteger(session.revision)) throw new Error("練習備份格式錯誤。");
        for(const target of session.targets) {
          const event=target.official_event_id ? events.get(target.official_event_id) : null;
          if(!cards.has(target.card_id) || target.official_event_id && (!event || event.session_id!==session.id || event.card_id!==target.card_id)) throw new Error("練習備份缺少對應正式評分。");
        }
      }
    }
    // A file's clear metadata is informational, never authority. Fetch the account's
    // barrier before restoring modern study content; retired Page-only cards are ignored.
    if(owner&&((backup.study?.cards.length??0)>0||backup.pages.some(p=>p.kind==='study_set'))) {
      const client=getSupabase();if(!client||typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('study.clearOnline');
      const {data:{user},error}=await client.auth.getUser();if(error||user?.id!==owner)throw Error('study.clearOnline');
      await syncStudy(this.getStudyRepository(),client,owner,()=>this.workspaceOwnerId===owner).catch(error=>{if(!(error instanceof StudyRecoveryNotice))throw error;});
      if(this.workspaceOwnerId!==owner)throw Error('Account changed during backup validation');
    }
    const tx = this.db.transaction(["pages", "attachments", "binaries", "settings", ...STUDY_STORES, ...WORKSPACE_STORES,...LIFE_STORES,...LIFE_SYNC_STORES], "readwrite", { durability: "strict" });
    try {
    // Import canonical list records in the SAME backup transaction. Existing data,
    // queued work and tombstones win over conflicting snapshots; no silent overwrite.
    const lifeRestore:import('../sync/workspacePersistence').WorkspaceOperation[]=[];
    const lifeDeletes:import('../sync/workspacePersistence').WorkspaceOperation[]=[];
    for (const [type, rows] of timeStores) for (const record of rows ?? []) {
      const store = tx.objectStore(type);
      const current = await store.get(record.id) as ScheduleEvent | Habit | undefined;
      if (current) {
        if (current.workspace_owner_id !== owner) throw Error("生活備份帳號不符");
        continue;
      }
      const meta = await tx.objectStore("workspace_sync_meta").get(JSON.stringify([owner,type,record.id]));
      if (meta?.hard_deleted || meta?.revision) continue;
      const row = withoutCustomIcons(type, { ...record, revision: 1 });
      await store.put(row);
      lifeRestore.push({ id: crypto.randomUUID(), entity_type: type, entity_id: row.id,
        kind: "save", expected_revision: 0, value: row });
    }
    if(backup.life){
      const needed=new Set(backup.life.life_items.filter(r=>r.deleted_at==null).flatMap(r=>r.attachment_ids));
      for(const entry of backup.attachments.filter(e=>needed.has(e.attachment.id))){
        const a=entry.attachment,existing=await tx.objectStore('attachments').get(a.id);
        if(existing&&(existing.workspace_owner_id??null)!==owner)throw Error('Attachment ownership mismatch');
        const meta=await tx.objectStore('workspace_sync_meta').get(JSON.stringify([owner,'attachments',a.id]));
        if(meta?.hard_deleted||existing?.deleted_at!=null)throw Error('清單備份引用已刪除附件');
        if(!existing){
          const revision=meta?.revision??0;
          lifeRestore.push({id:crypto.randomUUID(),entity_type:'attachments',entity_id:a.id,kind:'save',expected_revision:revision,value:a});
          if(entry.binary_base64!=null)lifeRestore.push({id:crypto.randomUUID(),entity_type:'attachments',entity_id:a.id,kind:'binary',expected_revision:revision+1,data:entry.binary_base64});
        }
      }
      for(const store of LIFE_STORES)for(const record of backup.life[store]){
        const row = withoutCustomIcons(store, record);
        const existing=await tx.objectStore(store).get(row.id);
        const meta=await tx.objectStore('workspace_sync_meta').get(JSON.stringify([owner,store,row.id]));
        if(meta?.hard_deleted)throw Error('備份含已永久刪除的清單資料');
        if(existing&&!sameStudyRecord(withoutCustomIcons(store, existing),row))throw Error('清單備份與本機版本衝突，還原已停止');
        if(!existing){
          await tx.objectStore(store).put(row);
          const revision=meta?.revision??0;
          lifeRestore.push({id:crypto.randomUUID(),entity_type:store,entity_id:row.id,kind:'save',expected_revision:revision,value:{...row,deleted_at:null,...(store==='life_items'?{schema_version:backup.life.life_lists.find(l=>l.id===(row as import('../../features/life/lists').LifeItem).list_id)!.schema_version}:{})}});
          if(row.deleted_at!=null)lifeDeletes.push({id:crypto.randomUUID(),entity_type:store,entity_id:row.id,kind:'soft_delete',expected_revision:revision+1});
        }
      }
    }
    if(lifeRestore.length){
        const sequence=((await tx.objectStore('workspace_sync_meta').get('sequence'))?.value??0)+1;
        await tx.objectStore('workspace_sync_meta').put({id:'sequence',value:sequence});
        await tx.objectStore('workspace_outbox').put({id:crypto.randomUUID(),owner_id:owner,sequence,operations:[...lifeRestore,...lifeDeletes]});
    }
    // Never erase review history when importing an older or partial backup.
    if (backup.study) {
      for(const record of [...backup.study.events.filter(e=>e.projection),...backup.study.states.filter(s=>s.cleared_at)]) {
        if(!await tx.objectStore('study_sync_meta').get(JSON.stringify([owner,'clear',record.deck_id])))throw Error('study.clearInvalidEvent');
      }
      for(const event of backup.study.recovery_events??[]) {
        if(!event.id||!event.deck_id||!event.card_id)throw Error('Invalid study recovery fact');
        const id=JSON.stringify([owner,'clear-recovery',event.id]),existing=await tx.objectStore('study_sync_meta').get(id);
        if(existing&&!sameStudyRecord(originalEvent(existing.event),originalEvent(event)))throw Error('Study recovery event ID collision');
        await tx.objectStore('study_sync_meta').put({id,owner_id:owner,deck_id:event.deck_id,event:originalEvent(event),notice:'study.clearInvalidEvent'});
      }
      for (const event of backup.study.events) {
        const existing = await tx.objectStore("study_events").get(event.id);
        if (existing && !sameStudyRecord(originalEvent(existing), originalEvent(event))) throw new Error("備份中的事件 ID 與既有內容衝突，還原已停止。");
        if (!existing) await tx.objectStore("study_events").add(event);
      }
      for (const [store, records] of [["study_cards", backup.study.cards], ["study_settings", backup.study.settings]] as const) {
        for (const record of records) {
          const local = await tx.objectStore(store).get(record.id);
          if(store==='study_cards'){
            const incoming=mergeCardVisibility(local,record as import('../../features/study/studyFSRS').StudyCard);
            const retained=local?mergeCardVisibility(record as import('../../features/study/studyFSRS').StudyCard,local):null;
            if(!local||local.updated_at<record.updated_at)await tx.objectStore(store).put(incoming);
            else if(retained)await tx.objectStore(store).put(retained);
          }else if (!local || local.updated_at < record.updated_at) await tx.objectStore(store).put(record);
        }
      }
      for (const state of backup.study.states) {
        const local = await tx.objectStore("study_states").get(state.id);
        if (!local) await tx.objectStore("study_states").put(state);
        else if (local.head !== state.head) await tx.objectStore("study_states").put({ ...local, conflict: true });
      }
      for (const card of backup.study.cards) await tx.objectStore("study_outbox").put({ id: crypto.randomUUID(), owner_id: card.owner_id, kind: "card", value: card });
      for (const setting of backup.study.settings) await tx.objectStore("study_outbox").put({ id: crypto.randomUUID(), owner_id: setting.owner_id, kind: "settings", value: setting });
      for (const state of backup.study.states) {
        const first = backup.study.events.filter(event => event.card_id === state.id).sort((a,b) => a.at-b.at).find(event => event.parent === null);
        const seed = first?.before ?? state;
        await tx.objectStore("study_outbox").put({ id: crypto.randomUUID(), owner_id: seed.owner_id, kind: "seed", value: seed });
      }
      for (const event of backup.study.events) await tx.objectStore("study_outbox").put({ id: crypto.randomUUID(), owner_id: event.owner_id, kind: "event", value: event, restore:true });
      for (const session of backup.study.sessions??[]) {
        const local=await tx.objectStore("study_sessions").get(session.id);
        if(local && !sameStudyRecord(local,session)) {
          await tx.objectStore("study_sessions").put({...local,conflict:true});
        } else {
          await tx.objectStore("study_sessions").put(session);
          await tx.objectStore("study_outbox").put({id:crypto.randomUUID(),owner_id:session.owner_id,kind:"session",value:session,restore:true});
        }
      }
    }
    await this.getStudyRepository().reconcileBackupIn(tx);
    // A backup is not an explicit restore of a deleted cloud object. Preserve
    // delete barriers and unacknowledged local work even when replacing the cache.
    const queued = (await tx.objectStore("workspace_outbox").getAll() as WorkspaceBatch[]).flatMap(batch => batch.operations);
    const preservedPages = (await tx.objectStore("pages").getAll()).filter(row => (row.workspace_owner_id??null)!==owner || row.deleted_at != null || queued.some(op => op.entity_type === "pages" && op.entity_id === row.id));
    const lifeAttachmentIds=new Set((await tx.objectStore("life_items").getAll()).flatMap(r=>r.attachment_ids));
    const preservedAttachments = (await tx.objectStore("attachments").getAll()).filter(row => (row.workspace_owner_id??null)!==owner || row.deleted_at != null || lifeAttachmentIds.has(row.id) || queued.some(op => op.entity_type === "attachments" && op.entity_id === row.id));
    const preservedBinaries = (await tx.objectStore("binaries").getAll()).filter(row => preservedAttachments.some(att => att.id === row.id));
    const isHardDeleted = async (type: string, row: Page | Attachment) =>
      (await tx.objectStore("workspace_sync_meta").get(JSON.stringify([row.workspace_owner_id ?? null, type, row.id])))?.hard_deleted;
    await tx.objectStore("pages").clear();
    await tx.objectStore("attachments").clear();
    await tx.objectStore("binaries").clear();
    const savedDashboards = (await tx.objectStore("settings").getAll()).filter(row => isDashboardSettingsKey(row.key));
    await tx.objectStore("settings").clear();
    for (const setting of savedDashboards) await tx.objectStore("settings").put(setting);
    for (const page of backup.pages) if (!await isHardDeleted("pages", page)) await tx.objectStore("pages").put(page);
    for (const entry of backup.attachments) {
      if (await isHardDeleted("attachments", entry.attachment)) continue;
      await tx.objectStore("attachments").put(entry.attachment);
      if (entry.binary_base64) {
        const blob = base64ToBlob(entry.binary_base64, entry.attachment.mime_type || "application/octet-stream");
        await tx.objectStore("binaries").put({ id: entry.attachment.id, blob, updated_at: Date.now() });
      }
    }
    for (const page of preservedPages) await tx.objectStore("pages").put(page);
    for (const attachment of preservedAttachments) await tx.objectStore("attachments").put(attachment);
    for (const binary of preservedBinaries) await tx.objectStore("binaries").put(binary);
    for (const setting of backup.settings) {
      if (isDashboardSettingsKey(setting.key)) {
        if (setting.key === dashboardSettingsKey(owner) && isDashboardConfig(setting.value)) {
          if (owner && await tx.objectStore("life_dashboard_configs").get(setting.key)) {
            await stageDashboard(tx, owner, setting.value);
          } else {
            await tx.objectStore("settings").put({ key: setting.key, value: setting.value, owner_id: owner });
          }
        }
      } else {
        await tx.objectStore("settings").put(setting);
      }
    }
    const executionOps: import("../sync/workspacePersistence").WorkspaceOperation[] = [];
    const queuedTasks = new Set(queued.filter(op=>op.entity_type==="pages").map(op=>op.entity_id));
    for (const record of backup.life_task_executions ?? []) {
      if (record.workspace_owner_id!==owner||record.deleted_at!==null) throw Error("執行紀錄備份帳號不符");
      validateLifeSyncRecord("life_task_executions",record);
      const parent=await tx.objectStore("pages").get(record.task_id) as Page|undefined;
      if (!parent?.task_plan || parent.deleted_at!=null || (parent.workspace_owner_id??null)!==owner)
        throw Error("執行紀錄備份缺少對應任務");
      const store=tx.objectStore("life_task_executions");
      if(await store.get(record.id))continue;
      const meta=await tx.objectStore("workspace_sync_meta").get(JSON.stringify([owner,"life_task_executions",record.id]));
      if(meta?.hard_deleted||meta?.revision)continue;
      if(owner&&!queuedTasks.has(parent.id)){
        const parentMeta=await tx.objectStore("workspace_sync_meta").get(JSON.stringify([owner,"pages",parent.id]));
        if(!parentMeta?.revision)executionOps.push({id:crypto.randomUUID(),entity_type:"pages",entity_id:parent.id,
          kind:"save",expected_revision:0,value:parent});
        queuedTasks.add(parent.id);
      }
      const restored:TaskExecution={...record,revision:1};
      await store.put(restored);
      executionOps.push({id:crypto.randomUUID(),entity_type:"life_task_executions",entity_id:restored.id,
        kind:"save",expected_revision:0,value:restored});
    }
    if(executionOps.length){
      const outbox=tx.objectStore("workspace_outbox"),meta=tx.objectStore("workspace_sync_meta");
      const sequence=((await meta.get("sequence"))?.value??0)+1;
      await meta.put({id:"sequence",value:sequence});
      await outbox.put({id:crypto.randomUUID(),owner_id:owner,sequence,operations:executionOps});
    }
    for(const draft of backup.world_map_drafts??[]){
      const id=JSON.stringify(["world-map-draft",owner,draft.world_id,draft.map_id]);
      // Existing local recovery work wins; the imported file retains any alternative draft.
      if(!await tx.objectStore("workspace_sync_meta").get(id))await tx.objectStore("workspace_sync_meta").put({...draft,id,token:crypto.randomUUID(),blob:base64ToBlob(draft.binary_base64,"application/octet-stream"),updated_at:Date.now()});
    }
    const lifeData=await this.readLifeInTransaction(tx,owner);
    validateLife(lifeData,owner,await tx.objectStore('attachments').getAll());
    await tx.done;
    } catch (error) {
      try { tx.abort(); } catch {}
      await tx.done.catch(() => undefined);
      throw error;
    }
  }

  private async readLifeInTransaction(tx:import('idb').IDBPTransaction<unknown,string[],"readwrite">,owner:string|null):Promise<LifeData>{
    const data={life_lists:[],life_categories:[],life_items:[]} as LifeData;
    for(const name of LIFE_STORES)(data[name] as LifeRecord[])=(await tx.objectStore(name).getAll()).filter((r:LifeRecord)=>r.workspace_owner_id===owner);
    return data;
  }
  async close(): Promise<void> { this.db?.close(); }
}

