import { downloadBlobFile } from "../../lib/fileDownload";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  dictionaryJobDatabase,
  loadDictionaryJob,
  saveDictionaryJob,
} from "./dictionaryJobStore";
import {
  exchangeFormat,
  parseExchangeV3,
  type ExchangeV3Document,
  type ExchangeV3Review,
  type ExchangeRecord,
  type ExchangeScope,
} from "./dictionaryExchange";
export interface ExportMatch {
  /** IDs frozen from the same versioned source pages used to count the results. */
  ids: string[];
  kinds: string[];
}
export interface ExportPreview {
  scope_version: string;
  total: number;
  largePages?: boolean;
}
export interface ExportJob {
  id: string;
  owner_id: string;
  scope: ExchangeScope;
  exported_at: string;
  cursor: string | null;
  scope_version: string | null;
  pages: number;
  processed: number;
  total: number;
  complete: boolean;
  transfer?: boolean;
  largePages?: boolean;
  match?: ExportMatch;
  scanned?: number;
  sourceTotal?: number;
  reviews?: Record<string,ExchangeV3Review>;
}
export const loadExportJob = (owner: string) =>
  loadDictionaryJob<ExportJob>(owner, "export");
export async function createExportJob(
  owner: string,
  scope: ExchangeScope,
  preview?: ExportPreview,
  match?: ExportMatch,
  reviews?: Record<string,ExchangeV3Review>,
): Promise<ExportJob> {
  const job: ExportJob = {
    id: crypto.randomUUID(),
    owner_id: owner,
    scope: structuredClone(scope),
    exported_at: new Date().toISOString(),
    cursor: null,
    scope_version: preview?.scope_version || null,
    pages: 0,
    processed: 0,
    total: match?.ids.length??preview?.total??0,
    ...(match?{match:structuredClone(match),scanned:0,sourceTotal:preview?.total}:{}),
    complete: false,
    reviews:reviews??{},
    transfer: !!preview,
    largePages: preview?.largePages === true,
  };
  await saveDictionaryJob(owner, "export", job);
  return job;
}
export async function continueExport(
  client: Pick<SupabaseClient, "rpc">,
  saved: ExportJob,
  onProgress: (job: ExportJob) => void,
  signal?: AbortSignal,
): Promise<ExportJob> {
  let job = { ...saved };
  const matched=job.match?new Set(job.match.ids):null;
  while (!job.complete && !signal?.aborted) {
    const data = await readExportPage(client,job.scope,job.cursor,job.scope_version,!!job.largePages,!!job.transfer,signal);
    if (signal?.aborted) break;
    const records = job.match ? data.records.filter(r=>matched!.has(r.snapshot?.detail.entry.id??'')) : data.records;
    const next = {
      ...job,
      cursor: data.cursor ?? job.cursor,
      scope_version: data.scope_version,
      total: job.match?job.match.ids.length:data.total,
      processed: job.processed + records.length,
      pages: job.pages + 1,
      complete: !data.has_more,
      ...(job.match?{scanned:(job.scanned??0)+data.records.length,sourceTotal:data.total}:{}),
    };
    if (job.match && data.total!==job.sourceTotal)
      throw Error("Export scope changed; restart export");
    if (next.complete && (next.processed !== next.total || (job.match && next.scanned!==next.sourceTotal)))
      throw Error("Export membership changed; restart export");
    const db = await dictionaryJobDatabase();
    try {
      const tx = db.transaction(["jobs", "export_pages"], "readwrite", {
        durability: "strict",
      });
      const done = tx.done;
      void done.catch(() => {});
      try {
        await tx.objectStore("export_pages").put({
          key: JSON.stringify([job.owner_id, job.id, job.pages]),
          job_id: JSON.stringify([job.owner_id, job.id]),
          page: job.pages,
          records,
        });
        await tx
          .objectStore("jobs")
          .put({ key: JSON.stringify([job.owner_id, "export"]), value: next });
        await done;
      } catch (error) {
        try {
          tx.abort();
        } catch {}
        await done.catch(() => {});
        throw error;
      }
    } finally {
      db.close();
    }
    job = next;
    onProgress(job);
  }
  return job;
}
export async function exportDocument(
  job: ExportJob,
): Promise<ExchangeV3Document> {
  if (!job.complete) throw Error("Export is incomplete");
  const db = await dictionaryJobDatabase();
  let records: ExchangeRecord[];
  try {
    records = (
      await db.getAllFromIndex(
        "export_pages",
        "job",
        JSON.stringify([job.owner_id, job.id]),
      )
    )
      .sort((a, b) => a.page - b.page)
      .flatMap((p) => p.records);
  } finally {
    db.close();
  }
  if (
    records.length !== job.total ||
    new Set(records.map((r) => r.entry_id??r.snapshot?.detail.entry.id)).size !==
      records.length
  )
    throw Error("Export checkpoint is incomplete or contains duplicate IDs");
  return parseExchangeV3(JSON.stringify({
    format: exchangeFormat,
    schema_version: 3,
    exported_at: job.exported_at,
    scope: {kinds: job.match?.kinds??job.scope.kinds, query: job.scope.query},
    records: records.map(record => {
      if (!record.snapshot || record.snapshot.detail.entry.status !== "published" || !record.version || record.reviews?.length || record.import_reviews?.length || record.import_candidate !== undefined)
        throw Error("V3 export requires a formal entry without pending reviews");
      return {operation:"update", entry_id:record.snapshot.detail.entry.id, version:record.version, snapshot:record.snapshot,review:job.reviews?.[record.snapshot.detail.entry.id]??{marked:false,issue_types:[],note:'',revision:null}};
    }),
  }));
}
export function downloadDictionaryJSON(value: unknown, name: string) {
  downloadBlobFile(name, new Blob([JSON.stringify(value, null, 2)], {
    type: "application/json;charset=utf-8",
  }));
}

/** Freeze the same membership/version used by the paginated export, without exporting a page. */
export async function previewExport(client:Pick<SupabaseClient,"rpc">,scope:ExchangeScope,signal?:AbortSignal,countOnly=false){
 if(!scope.kinds.length)throw Error("Select at least one entry type");
 const request=client.rpc(countOnly?"count_dictionary_exchange_scope":"export_dictionary_exchange_page",{kind_filters:scope.kinds,status_filters:scope.statuses,query_text:scope.query,after_id:null,expected_scope:null,pending_only:!!scope.pending_only,preview_only:true});
 const {data,error}=await (signal?request.abortSignal(signal):request);
 if(error)throw Error(error.message);
 if(!data||!Number.isSafeInteger(data.total)||typeof data.scope_version!=="string")throw Error("Invalid export preview");
 return {total:data.total as number,scope_version:data.scope_version as string,...(data.large_pages===true?{largePages:true}:{})};
}


interface ExportPage extends ExportPreview {
 records: ExchangeRecord[];
 cursor: string|null;
 has_more: boolean;
}
async function readExportPage(client:Pick<SupabaseClient,"rpc">,scope:ExchangeScope,cursor:string|null,version:string|null,large:boolean,transfer:boolean,signal?:AbortSignal):Promise<ExportPage>{
 const request=client.rpc(large?"export_dictionary_exchange_large_page":"export_dictionary_exchange_page",{
  kind_filters:scope.kinds,status_filters:scope.statuses,query_text:scope.query,after_id:cursor,expected_scope:version,
  ...(transfer?{pending_only:!!scope.pending_only,preview_only:false}:{}),
 });
 const {data,error}=await (signal?request.abortSignal(signal):request);
 if(error)throw Error(error.message);
 if(!data||!Array.isArray(data.records)||data.records.length>(large?300:100)||!Number.isSafeInteger(data.total)||typeof data.scope_version!=="string"||
  (version!==null&&data.scope_version!==version)||(data.has_more&&(!data.cursor||data.cursor===cursor||!data.records.length)))
  throw Error("Invalid or changed export page; restart export");
 return data;
}
/** Read once per source scope, not per condition. The caller reuses the snapshot for local condition changes. */
export async function readExportCandidates(client:Pick<SupabaseClient,"rpc">,scope:ExchangeScope,preview:ExportPreview,signal:AbortSignal,onProgress:(done:number,total:number)=>void){
 const records:ExchangeRecord[]=[];
 const seen=new Set<string>();
 let cursor:string|null=null;
 for(;;){
  if(signal.aborted)throw new DOMException("Aborted","AbortError");
  const page=await readExportPage(client,scope,cursor,preview.scope_version,!!preview.largePages,true,signal);
  if(signal.aborted)throw new DOMException("Aborted","AbortError");
  if(page.total!==preview.total)throw Error("Export scope changed; restart export");
  for(const record of page.records){
   const id=record.entry_id??record.snapshot?.detail.entry.id;
   if(!id||seen.has(id))throw Error("Invalid or duplicate export entry");
   seen.add(id);records.push(record);
  }
  onProgress(records.length,preview.total);
  if(!page.has_more)break;
  cursor=page.cursor;
 }
 if(records.length!==preview.total)throw Error("Export membership changed; restart export");
 return records;
}
