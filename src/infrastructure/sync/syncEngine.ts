import { setFinanceSyncStatus, setFinanceWriteError } from "../../features/life/finance/financeSyncStatus";
import { flushWorkspace, pullWorkspaceBinaries, pullWorkspaceMetadata, pullWorkspaceIncremental, remoteResult } from "./workspaceSync";
import type { EntityType } from "./workspacePersistence";
import { syncStudy,studyErrorMessage } from "../../features/study/studySync";
import {translate,type Language} from '../../lib/i18n';
/**
 * Nexus Sync Engine ??Shared Workspace
 * Per-account workspace sync via Supabase.
 */

import type { SupabaseClient, RealtimeChannel } from "@supabase/supabase-js";
import type { Page, Attachment } from "../../lib/types";
import type { StorageAdapter } from "../storage/StorageAdapter";

export type SyncStatus = "idle" | "syncing" | "error" | "offline" | "connected";

export interface SyncState {
  status: SyncStatus;
  lastSyncAt: number;
  error: string | null;
  pendingPushes: number;
}

type SyncListener = (state: SyncState) => void;

export class SyncEngine {
  private supabase: SupabaseClient;
  private storage: StorageAdapter;
  private userId: string;
  private listeners: Set<SyncListener> = new Set();
  private syncInterval: ReturnType<typeof setInterval> | null = null;
  private state: SyncState = { status: "idle", lastSyncAt: 0, error: null, pendingPushes: 0 };
  private isSyncing: boolean = false;
  private workspaceSync: Promise<void> | null = null;
  private workspaceAgain = false;
  private scheduledWorkspaceMode: "full" | "push" = "push";
  private activeWorkspaceMode: "full" | "push" = "full";
  private lastWorkspaceAttempt = 0;
  private workspaceRetryDelay=0;
  private lastRepair=0;
  private studySync: Promise<void> | null = null;
  private studySyncTimer: ReturnType<typeof setTimeout> | null = null;
  private studyError: string | null = null;
  private studyOnline = () => { void this.syncStudyNow(); };
  private workspaceTimer: ReturnType<typeof setTimeout> | null = null;
  private scheduleWorkspace = (mode: "full" | "push") => {
    if (this.destroyed) return;
    if (mode === "full") this.scheduledWorkspaceMode = "full";
    if (this.isSyncing) { this.workspaceAgain = true; return; }
    if (this.workspaceTimer) return;
    this.workspaceTimer = setTimeout(() => {
      this.workspaceTimer = null;
      const pull = this.scheduledWorkspaceMode === "full";
      this.scheduledWorkspaceMode = "push";
      void this.fullSync(pull);
    }, Math.max(this.workspaceRetryDelay,typeof document !== "undefined" && document.hidden ? 5000 : 300));
  };
  private workspaceChanged = () => this.scheduleWorkspace("full");
  private workspaceOnline = () => { this.startRealtime(); this.workspaceChanged(); };
  private workspaceLocalChanged = () => this.scheduleWorkspace("push");
  private workspaceVisible = () => {
    if (!document.hidden) {
      if (this.workspaceTimer) { clearTimeout(this.workspaceTimer); this.workspaceTimer = null; }
      this.workspaceChanged();
    }
  };
  private periodicWorkspace = () => {
    if (typeof document !== "undefined" && document.hidden && Date.now() - this.lastWorkspaceAttempt < 300000) return;
    void this.fullSync();
  };
  // Answers are already durable in IndexedDB. Coalesce bursts of answers
  // before competing with foreground transactions, but never postpone forever.
  private studyBurstStarted = 0;
  private studyRetryDelay = 0;
  private studyChanged = () => {
    if (this.destroyed || this.studySync) return;
    const now = Date.now();
    if (!this.studyBurstStarted) this.studyBurstStarted = now;
    if (this.studySyncTimer) clearTimeout(this.studySyncTimer);
    const delay = Math.max(this.studyRetryDelay, Math.min(1500, Math.max(0, 5000 - (now - this.studyBurstStarted))));
    this.studySyncTimer = setTimeout(() => {
      this.studySyncTimer = null;
      this.studyBurstStarted = 0;
      void this.syncStudyNow();
    }, delay);
  };
  async syncStudyNow(): Promise<void> {
    if (this.destroyed) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      const pendingPushes = (await this.storage.getStudyRepository().pending()).length;
      this.setState({ status: "offline", error: null, pendingPushes });
      return;
    }
    if (this.studySync) return this.studySync;
    if (this.studySyncTimer) { clearTimeout(this.studySyncTimer); this.studySyncTimer = null; }
    this.studyBurstStarted = 0;
    this.studySync = (async () => {
      try {
        await syncStudy(this.storage.getStudyRepository(), this.supabase, this.userId, () => !this.destroyed);
        if (!this.destroyed) {
          const previousError = this.studyError;
          this.studyError = null;
          this.studyRetryDelay = 0;
          const repository=this.storage.getStudyRepository();
          const pendingPushes = (await repository.pending()).length;
          this.setState({ pendingPushes, ...(previousError && this.state.error === previousError ? { status: "connected" as const, error: null } : {}) });

        }
      } catch (error) {
        if (!this.destroyed) {
          const saved=await this.storage.getLanguagePreference().catch(()=>null);
          if(this.destroyed)return;
          const language:Language=saved==='en'||saved==='zh-TW'?saved:typeof navigator!=='undefined'&&navigator.language?.startsWith('zh')?'zh-TW':'en';
          this.studyError = studyErrorMessage(error,key=>translate(language,key));
          this.studyRetryDelay = Math.min(60000, Math.max(2000, this.studyRetryDelay * 2));
          const repository=this.storage.getStudyRepository();
          this.setState({ status: "error", error: this.studyError, pendingPushes: (await repository.pending()).length });
        }
      }
    })();
    try { await this.studySync; } finally {
      this.studySync = null;
      if (!this.destroyed && this.state.pendingPushes && (typeof navigator === "undefined" || navigator.onLine !== false)) this.studyChanged();
    }
  }
  private destroyed: boolean = false;
  private realtimeChannel: RealtimeChannel | null = null;
  private onRemoteChange: (() => void) | null = null;

  constructor(supabase: SupabaseClient, storage: StorageAdapter, userId: string) {
    this.supabase = supabase;
    this.storage = storage;
    this.userId = userId;
    setFinanceSyncStatus(userId, { state: typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "loading" });
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => { this.listeners.delete(listener); };
  }

  private setState(partial: Partial<SyncState>): void {
    this.state = { ...this.state, ...partial };
    if (partial.status === "connected" && this.studyError) this.state = { ...this.state, status: "error", error: this.studyError };
    this.listeners.forEach((l) => l(this.state));
  }

  /** Set a callback for when remote data changes (to trigger UI refresh) */
  setOnRemoteChange(callback: () => void): void {
    this.onRemoteChange = callback;
  }

  /** Realtime starts after the initial tombstone/data/outbox pass. */
  startRealtime(): void {
    if (this.destroyed || this.realtimeChannel) return;
    if (typeof window !== "undefined") {
      window.addEventListener("nexus-study-changed", this.studyChanged);
      window.addEventListener("nexus-workspace-changed", this.workspaceLocalChanged);
      window.addEventListener("nexus-workspace-refresh-request", this.workspaceChanged);
      window.addEventListener("online", this.studyOnline);
      window.addEventListener("online", this.workspaceOnline);
      document.addEventListener("visibilitychange", this.workspaceVisible);
    }
    if (!this.syncInterval) this.syncInterval = setInterval(this.periodicWorkspace, 60000);
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    this.realtimeChannel = this.supabase.channel(`nexus-${this.userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "pages", filter: `owner_id=eq.${this.userId}` }, payload => {
        void this.handleRemoteChange("pages", payload);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "attachments", filter: `owner_id=eq.${this.userId}` }, payload => {
        void this.handleRemoteChange("attachments", payload);
      })
      .on("postgres_changes", {event:"*",schema:"public",table:"life_lists",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_categories",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_items",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_dashboard_configs",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_schedule_events",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_task_executions",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_stock_positions",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_stock_events",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_habits",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_finance_records",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", {event:"*",schema:"public",table:"life_timer_results",filter:`owner_id=eq.${this.userId}`},()=>this.workspaceChanged())
      .on("postgres_changes", { event: "*", schema: "public", table: "workspace_tombstones", filter: `owner_id=eq.${this.userId}` }, () => this.workspaceChanged())
      .on("postgres_changes", { event: "*", schema: "public", table: "binaries", filter: `owner_id=eq.${this.userId}` }, () => this.workspaceChanged())
      .subscribe(status => {
        // Realtime only accelerates discovery. The existing periodic and
        // foreground pulls still reconcile data if the subscription drops.
        if (status === "SUBSCRIBED") this.workspaceChanged();
      });
  }

  private async handleRemoteChange(type: EntityType, payload: { eventType: string; new: Record<string, unknown>; old: Record<string, unknown> }): Promise<void> {
    if (this.destroyed) return;
    const row = payload.eventType === "DELETE" ? payload.old : payload.new;
    if (!row?.id) return;
    try {
      if (payload.eventType === "DELETE") {
        // DELETE may only contain the primary key. Fetch authoritative, owner-scoped
        // tombstone rather than trusting a missing payload.new or a client timestamp.
        const { data, error } = await this.supabase.from("workspace_tombstones").select("*")
          .eq("owner_id", this.userId).eq("entity_type", type).eq("entity_id", row.id).maybeSingle();
        if (error) throw new Error(error.message);
        if (data && !this.destroyed) await this.storage.getWorkspacePersistence().merge(this.userId, [{
          entity_type: type, entity_id: String(row.id), revision: Number(data.revision), deleted_at: Number(data.deleted_at), hard_deleted: true,
        }]);
        // A legacy/admin DELETE without a tombstone is not evidence to invent one.
        // New server operations always create it atomically; periodic pull retries.
      } else if (row.owner_id === this.userId) {
        await this.storage.getWorkspacePersistence().merge(this.userId, [remoteResult(type, row)]);
      }
      if (!this.destroyed) this.onRemoteChange?.();
      this.workspaceChanged();
    } catch (error) {
      if (!this.destroyed) this.setState({ status: "error", error: String(error) });
    }
  }

  fullSync(pull = true): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    if (this.workspaceSync) {
      if (pull && this.activeWorkspaceMode === "push") this.scheduledWorkspaceMode = "full";
      this.workspaceAgain = true;
      return this.workspaceSync;
    }
    if (this.scheduledWorkspaceMode === "full") pull = true;
    if (this.workspaceTimer) { clearTimeout(this.workspaceTimer); this.workspaceTimer = null; }
    this.scheduledWorkspaceMode = "push";
    this.activeWorkspaceMode = pull ? "full" : "push";
    this.workspaceSync = this.runFullSync(pull).finally(() => {
      this.isSyncing = false;
      this.workspaceSync = null;
      if (this.workspaceAgain && !this.destroyed) {
        this.workspaceAgain = false;
        const mode = this.scheduledWorkspaceMode;
        this.scheduledWorkspaceMode = "push";
        this.scheduleWorkspace(mode);
      }
    });
    return this.workspaceSync;
  }

  private async runFullSync(pull: boolean): Promise<void> {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      const pending=await this.storage.getWorkspacePersistence().pending(this.userId);
      if(this.destroyed)return;
      if (pull) setFinanceSyncStatus(this.userId, { state: "offline" });
      if(pending.some(batch=>batch.operations.some(op=>op.entity_type==="life_finance_records")))setFinanceWriteError(this.userId,"財務變更已保存在此裝置，恢復網路連線後將自動同步。");
      const pendingPushes=pending.length;
      this.setState({ status: "offline", error: null, pendingPushes });
      return;
    }
    this.isSyncing = true;
    this.lastWorkspaceAttempt = Date.now();
    this.setState({ status: "syncing", error: null });
    const local = this.storage.getWorkspacePersistence();
    let changed=false;
    try {
      const alive = () => !this.destroyed;
      const repair=pull&&Date.now()-this.lastRepair>24*60*60*1000&&this.lastRepair!==0;
      const delta=pull?await pullWorkspaceIncremental(this.supabase,local,this.userId,alive,repair):null;
      if(pull&&(!this.lastRepair||repair))this.lastRepair=Date.now();
      const attachments=delta?await local.attachmentSnapshot(this.userId):undefined;
      if(attachments&&delta)for(const [id,row] of delta.attachments)attachments.set(id,row);
      changed=!!delta?.changed||(await local.pending(this.userId)).length>0;
      if (!alive()) return;
      // Reconcile deletions before sending writes. Attachment bodies can fail
      // independently of uploads and should not hold up the durable outbox.
      const transfers = await Promise.allSettled([
        flushWorkspace(this.supabase, local, this.userId, alive),
        attachments?.size ? pullWorkspaceBinaries(this.supabase, local, this.userId, attachments, alive) : Promise.resolve(),
      ]);
      const failed = transfers.find(result => result.status === "rejected");
      if (failed) throw failed.reason;
      if (this.destroyed) return;
      this.workspaceRetryDelay=0;
      this.setState({ status: "connected", lastSyncAt: Date.now(), error: null });
    } catch (error) {
      this.workspaceRetryDelay=Math.min(60000,Math.max(2000,this.workspaceRetryDelay*2));
      if (!this.destroyed) {this.setState({ status: "error", error: error instanceof Error ? error.message : String(error) });this.scheduledWorkspaceMode="full";this.workspaceAgain=true;}
    } finally {
      if (!this.destroyed) {
        // A tombstone pull must refresh the UI even if a stale queued save conflicts.
        if(changed){
          this.onRemoteChange?.();
          if (typeof window !== "undefined") window.dispatchEvent(new Event("nexus-workspace-refreshed"));
        }
        if (pull) await this.syncStudyNow();
        this.setState({ pendingPushes: this.state.pendingPushes + (await local.pending(this.userId)).length });
      }
    }
  }

  // Callers already persist their intent atomically through StorageAdapter. Never
  // reconstruct upload intent from UI snapshots or from cloud absence here.
  async pushPage(page: Page): Promise<void> { await this.pushPages([page]); }
  async pushPages(pages: Page[]): Promise<void> {
    if (pages.length && pages.every(page => page.workspace_owner_id === this.userId)) await this.fullSync(false);
  }
  async pushAttachment(attachment: Attachment): Promise<void> {
    if (attachment.workspace_owner_id === this.userId) await this.fullSync(false);
  }
  /** Flush workspace changes already committed to the durable local outbox. */
  async flushPendingWorkspaceChanges(): Promise<void> { await this.fullSync(false); }

  destroy(): void {
    if (typeof window !== "undefined") { window.removeEventListener("nexus-study-changed", this.studyChanged); window.removeEventListener("online", this.studyOnline); }
    if (this.studySyncTimer) clearTimeout(this.studySyncTimer);
    if (this.workspaceTimer) clearTimeout(this.workspaceTimer);
    if (typeof window !== "undefined") {
      window.removeEventListener("nexus-workspace-changed", this.workspaceLocalChanged);
      window.removeEventListener("nexus-workspace-refresh-request", this.workspaceChanged);
    }
    if (typeof window !== "undefined") window.removeEventListener("online", this.workspaceOnline);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.workspaceVisible);
    this.destroyed = true;
    this.stopPeriodicSync();
    if (this.realtimeChannel) {
      this.supabase.removeChannel(this.realtimeChannel);
      this.realtimeChannel = null;
    }
    this.listeners.clear();
  }

  private stopPeriodicSync(): void {
    if (this.syncInterval) { clearInterval(this.syncInterval); this.syncInterval = null; }
  }
}
