"use client";
import {useRef} from 'react';
import {getSupabase} from '../../infrastructure/supabase/client';
import {DictionaryV3Confirmation} from './DictionaryV3Confirmation';
import {commitV3Bulk,type V3BulkPreview} from './exchangeV3Bulk';
import {v3ErrorText} from './v3ErrorText';

export function DictionaryV3Transaction({preview,onClose,onCommitted,onBusy}:{preview:V3BulkPreview;onClose:()=>void;onCommitted:()=>void;onBusy?:(busy:boolean)=>void}){
 const committed=useRef(false),submitting=useRef(false);
 async function confirmTransaction(){
  if(committed.current||submitting.current||!preview.changes.length)return;
  const client=getSupabase();if(!client)throw Error('無法連線至字典資料庫');
  submitting.current=true;onBusy?.(true);
  try{
   await commitV3Bulk(client,preview);
   committed.current=true;onCommitted();
  }catch(e){throw Error(v3ErrorText(e));}
  finally{submitting.current=false;onBusy?.(false);}
 }
 return <DictionaryV3Confirmation changes={preview.changes} entryNames={preview.names} onConfirm={confirmTransaction} onClose={()=>{if(!submitting.current)onClose();}}/>;
}
