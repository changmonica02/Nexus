"use client";
import { OutlinedField } from "../../components/OutlinedField";
import {Pagination} from '../../components/pagination/Pagination';
import {usePagedList} from '../../components/pagination/usePagedList';

import {useEffect,useState} from 'react';
import {getSupabase} from '../../infrastructure/supabase/client';
import {readCardDictionaryLink} from './cardDictionary';
import {searchCandidates,suggestDictionaryLink,type DictionaryCandidate} from './flashcardLinks';
export default function DictionaryLinkPicker({cardId,front,back,onChange,disabled=false}:{cardId?:string;front:string;back:string;onChange:(id:string|null)=>void;disabled?:boolean}){
 const [items,setItems]=useState<DictionaryCandidate[]>([]),[status,setStatus]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[query,setQuery]=useState(front),[linked,setLinked]=useState<string|null>(null),[selected,setSelected]=useState<string|null|undefined>(undefined),[page,setPage]=useState(0),[manual,setManual]=useState<string|null>(null);
 useEffect(()=>{let active=true;setManual(null);setPage(0);setError('');setBusy(true);const timer=setTimeout(()=>{void(async()=>{const c=getSupabase();if(!c)throw Error('請登入並連線以搜尋字典。');const [suggestion,id]=await Promise.all([suggestDictionaryLink(c,front,back),cardId?readCardDictionaryLink(c,cardId):Promise.resolve(null)]);if(active){setItems(suggestion.items);setStatus(suggestion.status==='high'?'高信心：英文與中文義相符，仍需確認':suggestion.status==='multiple'?'候選詞條：請依詞性與中文義確認':'無候選，可手動搜尋');setLinked(id);}})().catch(e=>{if(active)setError(String(e));}).finally(()=>{if(active)setBusy(false);});},300);return()=>{active=false;clearTimeout(timer);};},[cardId,front,back]);
 const listing=usePagedList(JSON.stringify([manual,cardId]),page,20,async p=>manual===null?{items:[],has_more:false,page:0,total:0}:searchCandidates(getSupabase()!,manual,p),setPage);
 const search=(p=0)=>{setStatus('手動搜尋：確認後才連結');setManual(query.trim());setPage(p);listing.retry();};
 const visible=manual===null?items:listing.data?.items??[];
 return <section className="min-w-0 space-y-2 rounded border p-3" aria-label="建議字典連結"><h3 className="font-medium">建議字典連結</h3><p className="text-xs opacity-70">{status}。不會自動改寫字卡；按上方儲存才套用。</p>{(selected??linked)&&<p className="text-sm">{selected===undefined?'已有字典連結':'已選擇連結'} <button type="button" disabled={disabled} className="underline" onClick={()=>{setSelected(null);setLinked(null);onChange(null);}}>解除連結</button></p>}
 <div className="flex min-w-0 gap-2"><OutlinedField label="手動搜尋字典連結" className="min-w-0 flex-1"><input className="min-w-0 flex-1 rounded border bg-transparent p-2" maxLength={120} value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();search();}}}/></OutlinedField><button type="button" disabled={disabled||busy} className="shrink-0 rounded border px-2" onClick={()=>search()}>搜尋</button></div>
 {(busy||(manual!==null&&listing.loading))&&<p role="status">查詢候選中…</p>}{listing.error&&<p role="alert">{listing.error}<button className="ml-2 underline" onClick={listing.retry}>重試</button></p>}{error&&<p role="alert">{error}；可照常儲存未連結字卡。</p>}
 {visible.map(c=><div key={c.detail.entry.id} className="min-w-0 rounded border p-2"><p className="break-words font-medium">{c.detail.entry.headword}</p><p className="whitespace-pre-wrap break-words text-sm">{c.summary}</p><button type="button" disabled={disabled||busy} className="mt-2 rounded border px-2 py-1 text-sm" onClick={()=>{setSelected(c.detail.entry.id);onChange(c.detail.entry.id);}}>{selected===c.detail.entry.id?'已選取':'確認連結此詞條'}</button></div>)}
 {manual!==null&&<Pagination page={listing.data?.page??0} total={listing.data?.total} pageSize={20} hasMore={listing.data?.has_more} loading={listing.loading} disabled={disabled||!listing.data} onPageChange={setPage}/>}
 </section>;
}
