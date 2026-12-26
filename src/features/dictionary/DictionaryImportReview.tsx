"use client";
import {useCallback,useEffect,useState,useRef} from 'react';
import {getSupabase} from '../../infrastructure/supabase/client';
import {prepareV3Bulk,type V3BulkPreview,type V3Progress} from './exchangeV3Bulk';
import type {ExchangeV3Document} from './dictionaryExchange';
import {DictionaryV3Transaction} from './DictionaryV3Transaction';
import {DictionaryModal} from './DictionaryModal';
import {v3ErrorText} from './v3ErrorText';

export function DictionaryImportReview({document,sourceName,onBusy,onClose,onSaved}:{document:ExchangeV3Document;sourceName:string;onBusy:(busy:boolean)=>void;onClose:()=>void;onSaved:()=>void|Promise<void>}){
 const [preview,setPreview]=useState<V3BulkPreview|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const [progress,setProgress]=useState<V3Progress|null>(null);
 const running=useRef(false),started=useRef(false);
 const changeBusy=useCallback((value:boolean)=>{setBusy(value);onBusy(value);},[onBusy]);
 const prepare=useCallback(async()=>{
  if(running.current)return;
  running.current=true;changeBusy(true);setError('');setProgress(null);
  try{
   const client=getSupabase();
   if(!client)throw Error('無法連線至字典資料庫');
   setPreview(await prepareV3Bulk(client,document,setProgress));
  }catch(e){setError(v3ErrorText(e));}finally{running.current=false;changeBusy(false);}
 },[document,changeBusy]);
 useEffect(()=>{if(started.current)return;started.current=true;void prepare();},[prepare]);
 return <DictionaryModal title="匯入分析" busy={busy} onClose={onClose} iconClose>
 <div className="min-w-0 text-sm"><p className="break-words font-medium">{sourceName||'貼上內容'}</p><p className="opacity-70">Nexus JSON Exchange v3 · {document.records.length.toLocaleString()} 個詞條</p></div>
 {!preview&&busy&&<section role="status" aria-live="polite" className="space-y-2 rounded-lg bg-[var(--color-panel-bg)] p-3 text-sm">
  <div className="flex items-center justify-between gap-2"><span>{!progress?'準備分析…':progress.phase==='validate'?'驗證整批資料':progress.phase==='upload'?'處理並上傳詞條':'讀取變更預覽'}</span>{progress&&progress.phase!=='validate'&&<span className="shrink-0 tabular-nums">{progress.done.toLocaleString()} / {progress.total.toLocaleString()} · {(progress.done/(progress.total||1)*100).toFixed(1)}%</span>}</div>
  <div role="progressbar" aria-label="分析進度" aria-valuenow={progress&&progress.phase!=='validate'?progress.done:undefined} aria-valuemin={0} aria-valuemax={progress&&progress.phase!=='validate'?progress.total||1:undefined} className="dictionary-progress"><div className={'dictionary-progress-fill '+(!progress||progress.phase==='validate'?'dictionary-progress-indeterminate':'')} style={progress&&progress.phase!=='validate'?{width:`${Math.min(100,Math.max(0,progress.done/(progress.total||1)*100))}%`}:undefined}/></div>
  <p className="text-xs opacity-70">{progress?.phase==='validate'?`正在驗證 ${progress.total.toLocaleString()} 個詞條，尚未寫入正式字典。`:'分析不會寫入正式字典。'}</p>
 </section>}
 {error&&<><p role="alert" className="whitespace-pre-wrap break-words text-sm text-red-600 dark:text-red-400">{error}</p><div className="flex justify-end gap-2"><button type="button" className="rounded-lg px-4 py-2 hover:bg-zinc-500/10" onClick={onClose}>返回</button><button type="button" className="rounded-lg bg-[var(--color-text)] px-4 py-2 text-[var(--color-bg)]" onClick={()=>void prepare()}>重新分析</button></div></>}
 {preview&&<DictionaryV3Transaction preview={preview} onBusy={changeBusy} onClose={onClose} onCommitted={()=>{void onSaved();}}/>}
 </DictionaryModal>;
}
