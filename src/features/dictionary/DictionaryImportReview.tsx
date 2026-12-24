"use client";
import {useState,useRef} from 'react';
import {getSupabase} from '../../infrastructure/supabase/client';
import {parseExchangeV3,type ExchangeRecord} from './dictionaryExchange';
import {planExchangeV3,type V3PlanItem} from './exchangeV3Plan';
import {DictionaryV3Transaction} from './DictionaryV3Transaction';
import {v3ErrorText} from './v3ErrorText';

export function DictionaryImportReview({raw,format,onBusy,onSaved}:{sourceName:string;raw:string;format:string;onBusy:(busy:boolean)=>void;onSaved:()=>void|Promise<void>}){
 const [plan,setPlan]=useState<V3PlanItem[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const running=useRef(false);
 async function prepare(){
  if(running.current)return;
  running.current=true;setBusy(true);onBusy(true);setError('');
  try{
   if(format!=='json')throw Error('僅接受 V3 JSON 交換檔');
   const doc=parseExchangeV3(raw),client=getSupabase();
   if(!client)throw Error('無法連線至字典資料庫');
   const current=new Map<string,ExchangeRecord>();
   const ids=doc.records.map(r=>r.entry_id);
   for(let i=0;i<ids.length;i+=200){
    const {data,error}=await client.rpc('dictionary_v3_baselines',{entry_ids:ids.slice(i,i+200)});
    if(error)throw Error(error.message);
    if(!Array.isArray(data))throw Error('無效的伺服器詞條資料');
    for(const r of data as ExchangeRecord[])current.set(r.snapshot.detail.entry.id,r);
   }
   setPlan(planExchangeV3(doc,current));
  }catch(e){setError(v3ErrorText(e));}finally{running.current=false;setBusy(false);onBusy(false);}
 }
 return <section className="space-y-2">
 <button type="button" disabled={busy||!raw.trim()||!!plan} onClick={()=>void prepare()} className="rounded border px-3 py-2 disabled:opacity-40">{busy?'正在讀取正式字典…':'預覽 V3 變更'}</button>
 {error&&<p role="alert">{error}</p>}
 {plan&&<DictionaryV3Transaction plan={plan} onBusy={onBusy} onClose={()=>setPlan(null)} onCommitted={()=>{setPlan(null);void onSaved();}}/>}
 </section>;
}
