import type {SupabaseClient} from '@supabase/supabase-js';
import {parseExchangeV3,type ExchangeRecord,type ExchangeV3Document} from './dictionaryExchange';
import {planExchangeV3} from './exchangeV3Plan';
import {mapDictionaryDraft} from './draftPipeline';

type Client=Pick<SupabaseClient,'rpc'>;
export type V3ServerChange={entry_id:string;collection:string;id:string;operation:'create'|'update'|'delete';before:unknown;after:unknown};
export type V3BulkPreview={token:string|null;changes:V3ServerChange[];names:Record<string,string>};
export type V3Progress={phase:'upload'|'validate'|'preview';done:number;total:number};
const batchSize=200;
// Keep request bodies small even for entries with many child records.
const targetBytes=1024*1024;
const encoder=new TextEncoder();

// pg_cron executes one long server transaction outside the client API time limit.
async function runJob(client:Client,jobId:string,kind:'preview'|'commit',counts?:{batch_count:number;operation_count:number}){
 const queued=await client.rpc('dictionary_v3_enqueue',{job_id:jobId,job_kind:kind,...counts});
 if(queued.error)throw Error(queued.error.message);
 let failures=0;
 for(;;){
  const {data,error}=await client.rpc('dictionary_v3_job_status',{job_id:jobId,job_kind:kind});
  if(error){
   if(++failures>=3)throw Error(error.message);
  }else{
   failures=0;
   if(data?.state==='done')return data.result;
   if(data?.state==='failed')throw Error(data.error??'字典交易失敗');
   if(data?.state!=='pending')throw Error('伺服器未回傳有效的交易狀態');
  }
  await new Promise(resolve=>setTimeout(resolve,3000));
 }
}

export async function prepareV3Bulk(client:Client,raw:string|ExchangeV3Document,progress:(p:V3Progress)=>void):Promise<V3BulkPreview>{
 const doc=typeof raw==='string'?parseExchangeV3(raw):raw;
 const uploadId=crypto.randomUUID();
 const names:Record<string,string>={};
 let batchCount=0,operationCount=0;
 const issues:string[]=[];
 for(let offset=0;offset<doc.records.length;offset+=batchSize){
  const records=doc.records.slice(offset,offset+batchSize);
  const current=new Map<string,ExchangeRecord>();
  // Creates need no client snapshot. The authoritative transaction still
  // checks their IDs and protected references under its original locks.
  const ids=records.filter(r=>r.operation!=='create').map(r=>r.entry_id);
  if(ids.length){
   const {data,error}=await client.rpc('dictionary_v3_baselines',{entry_ids:ids});
   if(error)throw Error(error.message);
   if(!Array.isArray(data))throw Error('無效的伺服器詞條資料');
   for(const r of data as ExchangeRecord[])current.set(r.snapshot.detail.entry.id,r);
  }
  const plan:ReturnType<typeof planExchangeV3>=[];
  for(const [index,record] of records.entries()){
   try{
    const items=planExchangeV3({...doc,records:[record]},current,offset+index);
    for(const item of items){
     for(const section of ['derivations','examples'] as const){
      const old=new Map((item.before?.[section]??[]).map(row=>[row.id,row] as const));
      for(const row of item.after?.[section]??[]){
       const prior=old.get(row.id);
       if(!prior)continue;
       const a=prior as unknown as Record<string,unknown>,b=row as unknown as Record<string,unknown>;
       for(const field of section==='examples'?['sense_id','derivation_id']:['sense_id']){
        if(a[field]!==b[field])issues.push(`${item.after?.headword??record.entry_id} | ${section} | ${row.id} | ${field}: ${a[field]} → ${b[field]} (ownership immutable)`);
       }
      }
     }
    }
    plan.push(...items);
   }catch(error){
    issues.push(`${(record.operation==='delete'?record.entry_id:record.snapshot.detail.entry.headword)} | ${record.entry_id} | ${error instanceof Error?error.message:String(error)}`);
   }
  }
  try{planExchangeV3({...doc,records},current,offset);}catch(error){
   issues.push(`Batch ${offset+1}–${offset+records.length}: ${error instanceof Error?error.message:String(error)}`);
  }
  let operations:unknown[]=[],bytes=2;
  async function flush(){
   if(!operations.length)return;
   const {data,error}=await client.rpc('dictionary_v3_stage_batch',{upload_id:uploadId,batch_no:batchCount,operations});
   if(error)throw Error(error.message);
   if(data!==operations.length)throw Error('伺服器未確認完整上傳批次');
   operationCount+=operations.length;batchCount++;operations=[];bytes=2;
  }
  const reviews=new Map(records.map(r=>[r.entry_id,r.review]));
  for(const p of plan){
   if(!p.changes.length)continue;
   names[p.entry_id]=p.after?.headword??p.before?.headword??p.entry_id;
   const op={entry_id:p.entry_id,operation:p.operation,version:p.version,review_revision:reviews.get(p.entry_id)?.revision??null,...(p.after?{draft:mapDictionaryDraft(p.after)}:{})};
   const size=encoder.encode(JSON.stringify(op)).byteLength+1;
   if(size>3*targetBytes)throw Error('單一詞條超過 3 MiB，請縮小該詞條內容：'+names[p.entry_id]);
   if(bytes+size>targetBytes)await flush();
   operations.push(op);bytes+=size;
  }
  await flush();
  progress({phase:'upload',done:offset+records.length,total:doc.records.length});
 }
 if(issues.length)throw Error([...new Set(issues)].join('\n'));
 if(!operationCount)return {token:null,changes:[],names};
 progress({phase:'validate',done:0,total:operationCount});
 const data=await runJob(client,uploadId,'preview',{batch_count:batchCount,operation_count:operationCount});
 if(!Number.isSafeInteger(data?.change_count)||data.change_count<0)throw Error('伺服器未回傳有效的變更預覽');
 const total:number=data.change_count;
 if(total&&typeof data.preview_token!=='string')throw Error('伺服器未簽發預覽憑證');
 const changes:V3ServerChange[]=[];
 for(let offset=0;offset<total;offset+=1000){
  const page=await client.rpc('dictionary_v3_preview_page',{preview_token:data.preview_token,page_offset:offset});
  if(page.error)throw Error(page.error.message);
  if(!Array.isArray(page.data)||page.data.length!==Math.min(1000,total-offset))throw Error('伺服器未回傳完整的變更預覽');
  for(const c of page.data)changes.push(c);
  progress({phase:'preview',done:changes.length,total});
 }
 return {token:data.preview_token??null,changes,names};
}

export async function commitV3Bulk(client:Client,preview:V3BulkPreview){
 if(!preview.token||!preview.changes.length)throw Error('缺少預覽憑證，請重新預覽');
 const data=await runJob(client,preview.token,'commit');
 if(data?.change_count!==preview.changes.length)throw Error('無法確認寫入結果，請先重新讀取正式字典');
}
