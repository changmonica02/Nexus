"use client";
import {useState,useRef} from 'react';
import {getSupabase} from '../../infrastructure/supabase/client';
import {prepareV3Bulk,type V3BulkPreview,type V3Progress} from './exchangeV3Bulk';
import {DictionaryV3Transaction} from './DictionaryV3Transaction';
import {v3ErrorText} from './v3ErrorText';

export function DictionaryImportReview({raw,format,onBusy,onSaved}:{sourceName:string;raw:string;format:string;onBusy:(busy:boolean)=>void;onSaved:()=>void|Promise<void>}){
 const [preview,setPreview]=useState<V3BulkPreview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [progress,setProgress]=useState<V3Progress|null>(null);
 const running=useRef(false);
 async function prepare(){
  if(running.current)return;
  running.current=true;setBusy(true);onBusy(true);setError('');setProgress(null);
  try{
   if(format!=='json')throw Error('僅接受 V3 JSON 交換檔');
   const client=getSupabase();
   if(!client)throw Error('無法連線至字典資料庫');
   setPreview(await prepareV3Bulk(client,raw,setProgress));
  }catch(e){setError(v3ErrorText(e));}finally{running.current=false;setBusy(false);onBusy(false);}
 }
 return <section className="space-y-2">
 <button type="button" disabled={busy||!raw.trim()||!!preview} onClick={()=>void prepare()} className="rounded border px-3 py-2 disabled:opacity-40">{busy?'正在準備預覽…':'預覽 V3 變更'}</button>
 {busy&&<div role="status" className="space-y-1 text-sm">
  <p>{!progress?'正在解析 JSON…':progress.phase==='validate'?`正在驗證整批 ${progress.total.toLocaleString()} 個詞條（尚未寫入正式字典）…`:progress.phase==='upload'?`已處理 ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()} 個詞條`:`讀取變更預覽 ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()}`}</p>
  {progress&&progress.phase!=='validate'?<progress className="w-full" value={progress.done} max={progress.total||1}/>:<progress className="w-full"/>}
 </div>}
 {error&&<p role="alert">{error}</p>}
 {preview&&<DictionaryV3Transaction preview={preview} onBusy={onBusy} onClose={()=>setPreview(null)} onCommitted={()=>{setPreview(null);void onSaved();}}/>}
 </section>;
}
