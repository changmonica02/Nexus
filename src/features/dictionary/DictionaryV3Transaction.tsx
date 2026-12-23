"use client";
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../../infrastructure/supabase/client';
import {DictionaryModal} from './DictionaryModal';
import {DictionaryV3Confirmation,type V3ServerChange} from './DictionaryV3Confirmation';
import {v3ErrorText} from './v3ErrorText';
import {mapDictionaryDraft} from './draftPipeline';
import type {V3PlanItem} from './exchangeV3Plan';

export function DictionaryV3Transaction({plan,onClose,onCommitted,onBusy}:{plan:readonly V3PlanItem[];onClose:()=>void;onCommitted:()=>void;onBusy?:(busy:boolean)=>void}){
 const [operations]=useState(()=>plan.filter(p=>p.changes.length>0).map(p=>({entry_id:p.entry_id,operation:p.operation,version:p.version,...(p.after?{draft:mapDictionaryDraft(p.after)}:{})})));
 const [names]=useState(()=>Object.fromEntries(plan.map(p=>[p.entry_id,p.after?.headword??p.before?.headword??p.entry_id])));
 const [changes,setChanges]=useState<V3ServerChange[]|null>(null),[error,setError]=useState('');
 const [attempt,setAttempt]=useState(0);
 const committed=useRef(false),submitting=useRef(false),token=useRef<string|null>(null);
 useEffect(()=>{let active=true;
  async function preview(){
   if(!operations.length){if(active)setChanges([]);return;}
   const client=getSupabase();if(!client)throw Error('無法連線至字典資料庫');
   const {data,error}=await client.rpc('confirm_dictionary_exchange_v3',{operations,expected_changes:null});
   if(error)throw Error(v3ErrorText(error.message));
   if(!Array.isArray(data?.changes))throw Error('伺服器未回傳有效的變更預覽');
   if(data.changes.length&&typeof data.preview_token!=='string')throw Error('伺服器未簽發預覽憑證');
   if(active){token.current=data.preview_token??null;setChanges(data.changes);}
  }
  void preview().catch(e=>{if(active)setError(v3ErrorText(e));});
  return()=>{active=false;};
 },[operations,attempt]);
 async function confirmTransaction(){
  if(committed.current||submitting.current||!changes?.length)return;
  if(!token.current)throw Error('缺少預覽憑證，請重新預覽');
  const client=getSupabase();if(!client)throw Error('無法連線至字典資料庫');
  submitting.current=true;onBusy?.(true);
  try{
   const {error}=await client.rpc('confirm_dictionary_exchange_v3',{operations,expected_changes:changes,preview_token:token.current});
   if(error)throw Error(v3ErrorText(error.message));
   committed.current=true;
   onCommitted();
  }finally{submitting.current=false;onBusy?.(false);}
 }
 if(changes===null)return <DictionaryModal title="字典變更預覽" onClose={onClose}>{error?<><p role="alert">{error}</p><button type="button" onClick={()=>{setError('');token.current=null;setAttempt(n=>n+1);}}>重新預覽</button></>:<p role="status">正在驗證整批變更…</p>}</DictionaryModal>;
 return <DictionaryV3Confirmation changes={changes} entryNames={names} onConfirm={confirmTransaction} onClose={()=>{if(!submitting.current)onClose();}}/>;
}
