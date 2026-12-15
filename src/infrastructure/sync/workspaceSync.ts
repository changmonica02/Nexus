import { setFinanceSyncStatus, setFinanceWriteError } from "../../features/life/finance/financeSyncStatus";
import { LIFE_SYNC_STORES } from "../../features/life/syncRecords";
import {LIFE_STORES} from '../../features/life/lists';
import type { SupabaseClient } from "@supabase/supabase-js";
import { type EntityType, type WorkspaceResult, WorkspacePersistence,withoutRetiredStudyItems } from "./workspacePersistence";

/** Keyset pagination remains complete even when the API caps responses below our limit. */
export async function readWorkspaceRows(client: SupabaseClient, table: string, owner: string, columns = "*", alive = () => true): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  let cursor: string | undefined;
  for (;;) {
    if (!alive()) return rows;
    let query = client.from(table).select(columns).eq("owner_id", owner).order("id", { ascending: true }).limit(200);
    if (cursor !== undefined) query = query.gt("id", cursor);
    const { data: result, error } = await query;
    if (error) throw Object.assign(new Error(`${table}: ${error.message}`), {code:error.code});
    const data = result as unknown as Record<string, unknown>[] | null;
    if (!data?.length) return rows;
    const next = String(data[data.length - 1].id);
    // PostgreSQL collation can differ from JavaScript's UTF-16 ordering.
    if (next === cursor) throw new Error(`${table}: invalid pagination cursor`);
    rows.push(...data);
    cursor = next;
  }
}

export function remoteResult(type: EntityType, row: Record<string, unknown>): WorkspaceResult {
  if (!Number.isSafeInteger(Number(row.revision)) || Number(row.revision) < 1) throw new Error(`${type}: missing server revision`);
  return { entity_type: type, entity_id: String(row.id), revision: Number(row.revision),
    deleted_at: row.deleted_at == null ? null : Number(row.deleted_at), hard_deleted: false, row:type==='pages'?withoutRetiredStudyItems(row):row };
}

export async function pullWorkspaceMetadata(client: SupabaseClient, local: WorkspacePersistence, owner: string, alive = () => true) {
  const attachments = new Map<string, Record<string, unknown>>();
  const pullTombstones = async () => {
    const tombstones = await readWorkspaceRows(client, "workspace_tombstones", owner, "*", alive);
    if (alive()) await local.merge(owner, tombstones.filter(row=>["pages","attachments",...LIFE_STORES,...LIFE_SYNC_STORES].includes(String(row.entity_type))).map(row => ({
      entity_type: row.entity_type as EntityType, entity_id: String(row.entity_id),
      revision: Number(row.revision), deleted_at: Number(row.deleted_at), hard_deleted: true,
    })));
  };
  // Pull finance immediately after authoritative deletions, rather than waiting for unrelated modules.
  if(alive())setFinanceSyncStatus(owner, { state: "loading" });
  try { await pullTombstones(); } catch (error) {
    if (alive()) setFinanceSyncStatus(owner, { state: "error", message: error instanceof Error ? error.message : String(error) });
    throw error;
  }
  const stores: EntityType[] = ["life_finance_records", "pages", "attachments", ...LIFE_STORES, ...LIFE_SYNC_STORES.filter(type => type !== "life_finance_records")];
  for (const type of stores) {
    let rows:Record<string,unknown>[];
    try { rows = await readWorkspaceRows(client, type, owner, "*", alive); }
    catch(error) {
      // An early frontend release must not disable the existing workspace.
      // Only a missing new relation/schema-cache entry is optional; permission,
      // connectivity and all legacy-table errors remain visible failures.
      if (type === "life_finance_records" && alive()) setFinanceSyncStatus(owner, { state: "error", message: error instanceof Error ? error.message : String(error) });
      if([...LIFE_STORES,...LIFE_SYNC_STORES].some(store => store === type) && ['42P01','PGRST205'].includes(String((error as {code?:string}).code)))continue;
      throw error;
    }
    if (!alive()) return attachments;
    try { await local.merge(owner, rows.map(row => remoteResult(type, row))); }
    catch (error) {
      if (type === "life_finance_records" && alive()) setFinanceSyncStatus(owner, { state: "error", message: error instanceof Error ? error.message : String(error) });
      throw error;
    }
    if (type === "life_finance_records" && alive()) {
      setFinanceSyncStatus(owner, { state: "ready" });
      if (typeof window !== "undefined") window.dispatchEvent(new Event("nexus-workspace-refreshed"));
    }
    if (type === "life_dashboard_configs" && alive()) await local.migrateDashboard(owner);
    if (type === "attachments") for (const row of rows) attachments.set(String(row.id), row);
  }
  // A delete concurrent with the data pull still wins before any local intents upload.
  await pullTombstones();
  return attachments;
}

export async function pullWorkspaceBinaries(client: SupabaseClient, local: WorkspacePersistence, owner: string, attachments: ReadonlyMap<string, Record<string, unknown>>, alive = () => true): Promise<void> {
  if (!alive()) return;
  const failures: unknown[] = [];
  // Listing never includes Base64. Attachment revision is advanced atomically by
  // apply_workspace_operations whenever binary content changes.
  for (const row of await readWorkspaceRows(client, "binaries", owner, "id,owner_id", alive)) {
    if (!alive()) return;
    const id = String(row.id), attachment = attachments.get(id);
    if (!attachment || attachment.deleted_at != null) continue;
    const revision = Number(attachment.revision);
    const token = await local.claimBinary(owner, id, revision);
    if (!token) continue;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 45000);
    try {
      if (!alive()) return;
      const { data, error } = await client.from("binaries").select("id,owner_id,data")
        .eq("owner_id", owner).eq("id", id).abortSignal(abort.signal).maybeSingle();
      if (error) throw new Error(`附件下載未完成：${error.message}`);
      if (!alive() || !data) continue;
      if (data.id !== id || data.owner_id !== owner || typeof data.data !== "string") throw new Error("Invalid binary response");
      // Do not label content with a revision read before a concurrent update/delete.
      const verified = await client.from("attachments").select("id,revision,deleted_at")
        .eq("owner_id", owner).eq("id", id).eq("revision", revision).abortSignal(abort.signal).maybeSingle();
      if (verified.error) throw new Error(verified.error.message);
      if (!alive() || !verified.data || verified.data.deleted_at != null) continue;
      const bytes = Uint8Array.from(atob(data.data), char => char.charCodeAt(0));
      await local.commitBinary(owner, id, revision, token, new Blob([bytes]), alive);
    } catch (error) {
      failures.push(error);
    } finally {
      clearTimeout(timeout);
      await local.releaseBinary(owner, id, token);
    }
  }
  if (failures.length && alive()) throw failures[0];
}

// Missing RPC is the only permitted fallback during staged deployment.
export async function pullWorkspaceIncremental(client:SupabaseClient,local:WorkspacePersistence,owner:string,alive=()=>true,repair=false){
  const attachments=new Map<string,Record<string,unknown>>();
  let changed=false;
  let cursor=await local.syncCursor(owner);
  if(repair||cursor===undefined){
    const {data,error}=await client.rpc("workspace_sync_watermark");
    if(error){
      if(error.code==="PGRST202"||error.code==="42883")return {attachments:await pullWorkspaceMetadata(client,local,owner,alive),changed:true,full:true};
      throw Error(error.message);
    }
    if(typeof data!=="string"||!/^\d+$/.test(data))throw Error("Invalid workspace watermark");
    if(!alive())return {attachments,changed,full:false};
    await local.resetSyncCursor(owner);
    const initial=await pullWorkspaceMetadata(client,local,owner,alive);
    for(const [id,row] of initial)attachments.set(id,row);
    if(!alive())return {attachments,changed,full:false};
    cursor=data;
    await local.merge(owner,[],undefined,cursor);
    changed=true;
  }
  for(;;){
    if(!alive())return {attachments,changed,full:false};
    const {data,error}=await client.rpc("pull_workspace_changes",{after_sequence:cursor});
    if(error){
      if(error.code==="PGRST202"||error.code==="42883")return {attachments:await pullWorkspaceMetadata(client,local,owner,alive),changed:true,full:true};
      throw Error(error.message);
    }
    if(data?.reset===true){
      if(repair)throw Error("Workspace cursor reset failed");
      return pullWorkspaceIncremental(client,local,owner,alive,true);
    }
    if(!Array.isArray(data?.changes))throw Error("Invalid workspace changes");
    if(!data.changes.length)break;
    const rows:WorkspaceResult[]=[];
    let next:string=cursor!;
    for(const item of data.changes){
      if(typeof item.sequence!=="string"||!/^\d+$/.test(item.sequence)||BigInt(item.sequence)<=BigInt(next!)||
        !["pages","attachments",...LIFE_STORES,...LIFE_SYNC_STORES].includes(item.entity_type)||
        typeof item.entity_id!=="string"||!Number.isSafeInteger(item.revision)||item.revision<1||
        typeof item.hard_deleted!=="boolean"||
        (!item.hard_deleted&&(!item.row||item.row.owner_id!==owner||item.row.id!==item.entity_id)))throw Error("Invalid workspace change");
      next=item.sequence;
      rows.push(item);
      if(item.entity_type==="attachments"&&item.row)attachments.set(item.entity_id,item.row);
    }
    if(!alive())return {attachments,changed,full:false};
    changed=await local.merge(owner,rows,undefined,next)||changed;
    if(rows.some(row=>row.entity_type==="life_dashboard_configs"))await local.migrateDashboard(owner);
    cursor=next;
  }
  if(alive())setFinanceSyncStatus(owner,{state:"ready"});
  return {attachments,changed,full:false};
}

export async function pullWorkspace(client: SupabaseClient, local: WorkspacePersistence, owner: string, alive = () => true): Promise<void> {
  const attachments = await pullWorkspaceMetadata(client, local, owner, alive);
  await pullWorkspaceBinaries(client, local, owner, attachments, alive);
}

export async function flushWorkspace(client: SupabaseClient, local: WorkspacePersistence, owner: string, alive = () => true): Promise<void> {
  const blocked = new Set<string>();
  const errors: string[] = [];
  for (const batch of await local.pending(owner)) {
    if (!alive()) return;
    const keys = batch.operations.map(op => `${op.entity_type}:${op.entity_id}`);
    if (keys.some(key => blocked.has(key))) { keys.forEach(key => blocked.add(key)); continue; }
    try {
      // Persisted outbox operations are immutable: the server fingerprints each original
      // operation by ID. New writes are normalized in WorkspacePersistence.mutate.
      // Historical retries must keep their original bytes until a server-side retirement.
      const { data, error } = await client.rpc("apply_workspace_operations", { operations: batch.operations });
      if (error) throw new Error(error.message);
      if (!Array.isArray(data) || data.length !== batch.operations.length) throw new Error("Invalid workspace operation response");
      if (data.some((result, index) => result.entity_type !== batch.operations[index].entity_type || result.entity_id !== batch.operations[index].entity_id
        || !Number.isSafeInteger(result.revision) || (result.discarded
          ? result.revision!==0||result.hard_deleted||result.row||batch.operations[index].entity_type!=="life_items"
            ||batch.operations[index].expected_revision!==0||!/^automation_relation_[0-9a-f]{64}$/.test(result.entity_id)
          : result.revision < 1) || typeof result.hard_deleted !== "boolean")) throw new Error("Invalid workspace operation receipt");
      if (!alive()) return; // Receipt makes retry safe if the account changes after server commit.
      await local.merge(owner, data as WorkspaceResult[], batch.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await local.fail(batch, message);
      keys.forEach(key => blocked.add(key));
      errors.push(message);
    }
  }
  if(alive()){
    const remaining=await local.pending(owner);
    if(alive()){
      const failedFinance=remaining.find(batch=>batch.error&&batch.operations.some(op=>op.entity_type==="life_finance_records"));
      const blockedFinance=remaining.find(batch=>batch.operations.some(op=>op.entity_type==="life_finance_records"&&blocked.has(op.entity_type+":"+op.entity_id)));
      if(failedFinance||blockedFinance)setFinanceWriteError(owner,"財務變更已保存在此裝置，但尚未成功上傳。請重新同步。");
      else if(!remaining.some(batch=>batch.operations.some(op=>op.entity_type==="life_finance_records")))setFinanceWriteError(owner);
    }
  }
  if (errors.length) throw new Error(`工作區同步尚未完成（操作已保留）：${errors[0]}`);
}
