"use client";
import {useEffect,useRef,useState,type ReactNode} from 'react';
import ModalDialog from '../../components/ModalDialog';
import {getSupabase} from '../../infrastructure/supabase/client';
import {invalidateDictionary} from './dictionaryInvalidation';
import {clearCatalogPages} from './catalogMemory';

export interface BulkResult {
  signature:string; published:number; attempted:number; continuation:boolean;
  skipped?:number; remaining?:number; no_progress?:boolean;
}
export async function continueDictionaryBulk(next:()=>Promise<BulkResult>,onProgress:(result:BulkResult)=>void|Promise<void>,signal?:AbortSignal){
 let latest:BulkResult|undefined;
 for(;;){if(signal?.aborted)return latest;const result=await next();latest=result;await onProgress(result);
  if(!result.continuation||result.remaining===0||result.no_progress)return result;
  if(result.attempted===0)throw Error('批次沒有進展，已停止；請重新預覽。');
 }
}

export function DictionaryBulkPublish({disabled,children}:{disabled:boolean;children:(actions:{inspect:()=>void;disabled:boolean})=>ReactNode}){
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);

  async function publish(){
    if(controller.current)return;
    const run=new AbortController();
    controller.current=run;
    setBusy(true);
    setOpen(false);
    setMessage('發布中…');
    let token:string|null=null, published=0, skipped=0;
    try{
      await continueDictionaryBulk(async()=>{
        const {data,error}=await getSupabase()!.rpc('publish_safe_dictionary_drafts',{
          previous_token:token,content_verified:true,
        });
        if(error)throw Error(error.message);
        return data;
      },result=>{
        token=result.signature;
        published+=result.published;
        skipped+=result.skipped??0;
      },run.signal);
      setMessage(skipped?'部分草稿未能發布，請檢查詞條。':published?'已發布 '+published+' 筆草稿':'沒有可發布的安全草稿');
    }catch(error){
      setMessage(error instanceof Error?error.message:String(error));
    }finally{
      clearCatalogPages();
      invalidateDictionary();
      controller.current=null;
      setBusy(false);
    }
  }

  return <>
    {children({disabled:disabled||busy,inspect:()=>{setMessage('');setOpen(true);}})}
    {message&&<p role="status" className="text-sm">{message}</p>}
    {open&&<ModalDialog aria-label="發布全部草稿" dismissOnBackdrop onDismiss={()=>setOpen(false)}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-xl bg-[var(--color-bg)] p-5 text-[var(--color-text)] shadow-xl backdrop:bg-black/50">
      <p>此操作會發佈所有的安全草稿，不包含待審核詞條 你確定嗎？</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className="min-h-11 rounded px-4" onClick={()=>setOpen(false)}>取消</button>
        <button type="button" className="min-h-11 rounded border px-4" onClick={()=>void publish()}>確定</button>
      </div>
    </ModalDialog>}
  </>;
}
