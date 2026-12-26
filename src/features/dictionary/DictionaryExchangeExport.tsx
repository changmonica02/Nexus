"use client";
import {useEffect,useMemo,useRef,useState} from 'react';
import {issueLabels} from './DictionaryRevisionFlag';
import {Plus,Trash2} from 'lucide-react';
import {getSupabase} from '../../infrastructure/supabase/client';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import {continueExport,createExportJob,downloadDictionaryJSON,exportDocument,loadExportJob,previewExport,readExportCandidates,type ExportJob,type ExportPreview} from './exchangeExport';
import {availableGroups,exportFields,exportKinds,filterOptions,reconcileCategoryRules,operatorLabels,requiresValue,selectExportRecords,type ExportField,type ExportLogic,type ExportOperator,type ExportRule} from './exportConditions';
import {exchangeFormat,parseExchangeV3,type ExchangeRecord,type ExchangeScope,type ExchangeV3Review} from './dictionaryExchange';

const secondary='min-h-11 rounded-lg px-3 py-2 text-sm hover:bg-zinc-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40';
const primary='min-h-11 rounded-lg bg-[var(--color-text)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40';
const control='min-h-11 w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-editor-bg)] px-2 py-2 text-sm';
const fileName='nexus-dictionary-exchange-v3.json';
const publishedScope=(kinds:string[]):ExchangeScope=>({kinds,statuses:['published'],query:'',pending_only:false});
type Source={key:string;preview:ExportPreview;records:ExchangeRecord[]|null};

export default function DictionaryExchangeExport({onBusy}:{onBusy:(busy:boolean)=>void}){
 const {t,language}=usePaginationLanguage(),en=language==='en',label=(zh:string,english:string)=>en?english:zh;
 const [owner,setOwner]=useState(''),[kinds,setKinds]=useState(exportKinds),[rules,setRules]=useState<ExportRule[]>([]),[logic,setLogic]=useState<ExportLogic>('and');
 const [markMode,setMarkMode]=useState<'all'|'marked'|'unmarked'>('all'),[issueTypes,setIssueTypes]=useState<number[]>([]),[flags,setFlags]=useState<Map<string,ExchangeV3Review>|null>(null);
 const [job,setJob]=useState<ExportJob|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[previewError,setPreviewError]=useState('');
 const [source,setSource]=useState<Source|null>(null),[scan,setScan]=useState<{done:number;total:number}|null>(null),[retry,setRetry]=useState(0),[downloadReady,setDownloadReady]=useState(false);
 const next=useRef(1),running=useRef(false),controller=useRef<AbortController|null>(null);
 const groups=availableGroups(kinds);
 const hasRules=rules.length>0||markMode!=='all';
 const sourceKey=exportKinds.filter(k=>kinds.includes(k)||(k==='word'&&rules.some(r=>r.field==='derivedLinks'))).join(',');
 const direct=markMode==='marked'&&!rules.some(r=>r.field==='derivedLinks');
 const key=sourceKey+(direct?':marked:'+issueTypes.join(','):hasRules?':detail':':count');
 const current=source?.key===key?source:null;
 useEffect(()=>{
  let active=true;
  void (async()=>{try{
   const {data,error}=await getSupabase()!.auth.getUser();
   if(error||!data.user)throw Error(t('transfer.signIn'));
   const saved=await loadExportJob(data.user.id);
   if(active){setOwner(data.user.id);if(saved&&saved.reviews&&!saved.scope.pending_only&&saved.scope.statuses.length===1&&saved.scope.statuses[0]==='published'&&!saved.complete)setJob(saved);}
  }catch(e){if(active)setError(String(e));}})();
  return()=>{active=false;controller.current?.abort();};
 },[t]);
 useEffect(()=>{
  if(!owner||!sourceKey||(direct&&!flags))return;
  const abort=new AbortController();
  const id=setTimeout(()=>{
   void (async()=>{
    setPreviewError('');setScan(null);
    try{
     const scope=publishedScope(sourceKey.split(','));
     if(direct){
      const ids=[...flags!].filter(([,v])=>!issueTypes.length||v.issue_types.some(n=>issueTypes.includes(n))).map(([id])=>id);
      const records:ExchangeRecord[]=[];
      for(let i=0;i<ids.length;i+=25){
       if(abort.signal.aborted)return;
       const {data,error}=await getSupabase()!.rpc('dictionary_v3_baselines',{entry_ids:ids.slice(i,i+25)});
       if(error)throw Error(error.message);
       if(!Array.isArray(data))throw Error('Invalid marked entry response');
       records.push(...data as ExchangeRecord[]);
      }
      if(!abort.signal.aborted)setSource({key,preview:{total:records.length,scope_version:'marked'},records});
      return;
     }
     const preview=await previewExport(getSupabase()!,scope);
     if(abort.signal.aborted)return;
     const records=hasRules?await readExportCandidates(getSupabase()!,scope,preview,abort.signal,(done,total)=>setScan({done,total})):null;
     if(!abort.signal.aborted){setSource({key,preview,records});setScan(null);}
    }catch(e){if(!abort.signal.aborted){setPreviewError(String(e));setScan(null);}}
   })();
  },hasRules?150:0);
  return()=>{clearTimeout(id);abort.abort();};
 },[owner,sourceKey,key,hasRules,retry,direct,flags]);
 useEffect(()=>{
 let active=true;setFlags(null);if(!owner)return;
 void (async()=>{try{const map=new Map<string,ExchangeV3Review>();let cursor:string|null=null;for(;;){let q=getSupabase()!.from('dictionary_revision_flags').select('entry_id,issue_types,note,revision').order('entry_id').limit(500);if(cursor)q=q.gt('entry_id',cursor);const {data,error}=await q;if(error)throw error;for(const row of data??[])map.set(row.entry_id,{marked:true,issue_types:row.issue_types,note:row.note,revision:row.revision});if(!data||data.length<500)break;cursor=data[data.length-1].entry_id;}if(active)setFlags(map);}catch(e){if(active)setPreviewError(String((e as {message?:string}).message??e));}})();
 return()=>{active=false;};
 },[owner,markMode,retry]);
 const matches=useMemo(()=>current?.records?selectExportRecords(current.records,kinds,rules,logic).filter(r=>{if(markMode==='all')return true;const types=flags?.get(r.snapshot.detail.entry.id)?.issue_types;return markMode==='unmarked'?!types:!!types&&(!issueTypes.length||types.some(n=>issueTypes.includes(n)));}):null,[current,kinds,rules,logic,markMode,flags,issueTypes]);
 const valid=rules.every(r=>!requiresValue(r.op)||r.value.trim());
 const count=!kinds.length?0:!valid||!current||!flags?null:matches?.length??current.preview.total;
 const clearResult=()=>{setDownloadReady(false);setError('');if(job?.complete)setJob(null);};
 function changeKinds(values:string[]){
  clearResult();setKinds(values);
  const available=availableGroups(values);
  setRules(old=>old.filter(r=>available.some(g=>Object.hasOwn(g.fields,r.field))));
 }
 function changeRule(id:number,patch:Partial<ExportRule>){clearResult();setRules(old=>reconcileCategoryRules(old.map(r=>r.id===id?{...r,...patch}:r),logic));}
 function addRule(){
  clearResult();
  const field=(Object.keys(groups[0].fields)[0]) as ExportField;
  setRules(old=>[...old,{id:next.current++,field,op:exportFields[field].ops[0],value:''}]);
 }
 function refresh(){setSource(null);setPreviewError('');setRetry(n=>n+1);}
 async function run(resume=false){
  if(running.current||!owner||(!resume&&(!current||!valid||!count)))return;
  running.current=true;setBusy(true);onBusy(true);setError('');setDownloadReady(false);
  controller.current=new AbortController();
  try{
   if(!resume&&direct&&matches){
    const doc=parseExchangeV3(JSON.stringify({format:exchangeFormat,schema_version:3,exported_at:new Date().toISOString(),scope:{kinds,query:''},records:matches.map(r=>({operation:'update',entry_id:r.snapshot.detail.entry.id,version:r.version,snapshot:r.snapshot,review:flags!.get(r.snapshot.detail.entry.id)}))}));
    downloadDictionaryJSON(doc,fileName);return;
   }
   const initial=resume&&job?job:await createExportJob(owner,publishedScope(sourceKey.split(',')),current!.preview,matches?{ids:matches.map(r=>r.snapshot.detail.entry.id),kinds}:undefined,Object.fromEntries(flags??[]));
   setJob(initial);
   const result=await continueExport(getSupabase()!,initial,setJob,controller.current.signal);
   setJob(result);
   if(result.complete){const doc=await exportDocument(result);downloadDictionaryJSON(doc,fileName);setDownloadReady(true);}
  }catch(e){
   setError(String(e));
   if(/scope changed|Invalid or changed export page|membership changed/i.test(String(e))){setJob(null);refresh();}
  }finally{running.current=false;setBusy(false);onBusy(false);}
 }
 return <section className="min-w-0 space-y-4">
  <fieldset disabled={busy} className="min-w-0 space-y-4">
   <div className="space-y-2">
    <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-medium">{label('詞條類型','Entry types')}</h3><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={kinds.length===exportKinds.length} ref={el=>{if(el)el.indeterminate=kinds.length>0&&kinds.length<exportKinds.length;}} onChange={e=>changeKinds(e.target.checked?exportKinds:[])}/>{label('全選','Select all')}</label></div>
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">{exportKinds.map(kind=><label key={kind} className="flex min-h-9 items-center gap-2"><input type="checkbox" checked={kinds.includes(kind)} onChange={e=>changeKinds(exportKinds.filter(k=>k===kind?e.target.checked:kinds.includes(k)))}/>{t('ui.'+kind)}</label>)}</div>
   </div>
   <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
    <h3 className="text-sm font-medium">{label('修訂標記','Revision flags')}</h3>
    <select className={control} aria-label={label('標記狀態','Flag status')} value={markMode} onChange={e=>{clearResult();setMarkMode(e.target.value as typeof markMode);setIssueTypes([]);}}><option value="all">{label('全部詞條','All entries')}</option><option value="marked">{label('僅已標記','Marked only')}</option><option value="unmarked">{label('僅未標記','Unmarked only')}</option></select>
    {markMode==='marked'&&<><p className="text-xs opacity-70">{label('符合任一所選問題種類；未選則不限','Match any selected issue type; none means all')}</p><div className="grid grid-cols-2 gap-2">{issueLabels.map((name,i)=><label key={i} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" checked={issueTypes.includes(i+1)} onChange={e=>{clearResult();setIssueTypes(old=>e.target.checked?[...old,i+1]:old.filter(n=>n!==i+1));}}/>{name}</label>)}</div></>}
   </div>
   <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium">{label('資料條件','Data conditions')}</h3>{rules.length>0&&<select className={control+' !w-auto max-w-full'} aria-label={label('條件組合','Match conditions')} value={logic} onChange={e=>{clearResult();const nextLogic=e.target.value as ExportLogic;setLogic(nextLogic);setRules(old=>reconcileCategoryRules(old,nextLogic));}}><option value="and">{label('符合所有條件','Match all')}</option><option value="or">{label('符合任一條件','Match any')}</option></select>}</div>
    {!rules.length&&<p className="rounded-lg bg-[var(--color-panel-bg)] p-3 text-sm opacity-75">{label('未設定額外條件，依所選詞條類型與修訂標記篩選正式發布詞條。','Without additional conditions, export all published entries of the selected types.')}</p>}
    {rules.map((r,i)=>{
     const options=filterOptions(r.field,current?.records??[],en,rules,logic);
     return <div key={r.id} className="space-y-2">
      {i>0&&<p className="text-xs opacity-60">{logic==='and'?label('且','AND'):label('或','OR')}</p>}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] items-center gap-2">
       <select aria-label={label('資料條件','Data condition')+' '+(i+1)} className={control} value={r.field} onChange={e=>{const field=e.target.value as ExportField;changeRule(r.id,{field,op:exportFields[field].ops[0],value:''});}}>{groups.map(g=><optgroup key={g.zh} label={en?g.en:g.zh}>{Object.entries(g.fields).map(([f,v])=><option key={f} value={f}>{en?v.en:v.zh}</option>)}</optgroup>)}</select>
       <select aria-label={label('判定方式','Operator')+' '+(i+1)} className={control} value={r.op} onChange={e=>changeRule(r.id,{op:e.target.value as ExportOperator,value:''})}>{exportFields[r.field].ops.map(op=><option key={op} value={op}>{r.field==='links'||r.field==='derivedLinks'?op==='partial'?label('部分未建立','Partially linked'):operatorLabels[op][en?1:0]:['pos','language','domain','subdomain'].includes(r.field)&&['present','missing'].includes(op)?op==='present'?label('已設定','Set'):label('未設定','Not set'):operatorLabels[op][en?1:0]}</option>)}</select>
       <button type="button" className={secondary+' px-0'} aria-label={label('移除條件','Remove condition')+' '+(i+1)} onClick={()=>{clearResult();setRules(old=>old.filter(x=>x.id!==r.id));}}><Trash2 size={17} className="mx-auto"/></button>
      </div>
      {requiresValue(r.op)&&(options?<select aria-label={label('篩選內容','Filter value')+' '+(i+1)} className={control} value={r.value} onChange={e=>changeRule(r.id,{value:e.target.value})}><option value="">{label('選擇內容','Select value')}</option>{options.map(v=><option key={v.value} value={v.value}>{v.label}</option>)}</select>:<input aria-label={label('篩選內容','Filter value')+' '+(i+1)} className={control} placeholder={label('輸入篩選內容','Enter filter value')} value={r.value} onChange={e=>changeRule(r.id,{value:e.target.value})}/>)}
     </div>;
    })}
    <button type="button" className={secondary+' inline-flex items-center gap-2'} disabled={!kinds.length} onClick={addRule}><Plus size={16}/>{label('新增條件','Add condition')}</button>
   </div>
  </fieldset>
  <footer className="space-y-3 border-t border-[var(--color-border)] pt-3">
   <div className="flex flex-wrap items-center justify-between gap-3">
    <div role="status" aria-live="polite"><p className="text-xs opacity-70">{label('符合條件','Matching entries')}</p><p className="text-xl font-semibold tabular-nums">{count===null?label(!valid?'請完成條件':previewError?'計算失敗':'計算中…',!valid?'Complete conditions':previewError?'Calculation failed':'Calculating…'):count.toLocaleString()+' '+t('persistent.entries')}</p></div>
    <div className="ml-auto flex flex-wrap justify-end gap-2"><button type="button" className={secondary} disabled={busy} onClick={()=>{clearResult();changeKinds(exportKinds);setRules([]);setLogic('and');setMarkMode('all');setIssueTypes([]);refresh();}}>{label('重設','Reset')}</button><button type="button" className={primary} disabled={busy||!owner||!count||!valid} onClick={()=>void run()}>{label('匯出 JSON','Export JSON')}</button></div>
   </div>
   {!current&&scan&&kinds.length>0&&<div role="status" className="space-y-1 text-xs"><p>{label('正在讀取篩選資料','Reading filter data')} · {scan.done.toLocaleString()} / {scan.total.toLocaleString()}</p><progress aria-label={label('計算進度','Calculation progress')} className="nexus-progress" max={scan.total||1} value={scan.done}/></div>}
   {previewError&&<div role="alert" className="text-sm break-words"><p>{previewError}</p><button type="button" className={secondary} disabled={busy} onClick={refresh}>{label('重新計算','Recalculate')}</button></div>}
   {job&&(!job.complete||busy||downloadReady||error)&&<div className="space-y-2 rounded-lg bg-[var(--color-panel-bg)] p-3 text-sm">
    <div role="status" className="flex flex-wrap justify-between gap-2"><span>{busy?label('正在匯出資料','Exporting'):job.complete?label('匯出完成','Export complete'):label('上次未完成的匯出','Previous incomplete export')}</span><span className="tabular-nums">{job.processed.toLocaleString()} / {job.total.toLocaleString()}</span></div>
    <p className="text-xs opacity-70">{(job.match?.kinds??job.scope.kinds).map(k=>t('ui.'+k)).join(' · ')}{job.match?' · '+label('條件篩選','Filtered'):''}</p>
    <progress className="nexus-progress" aria-label={label('匯出進度','Export progress')} value={job.match?job.scanned??0:job.processed} max={(job.match?job.sourceTotal:job.total)||1}/>
    {!job.complete&&!busy&&<button type="button" className={secondary} onClick={()=>void run(true)}>{t('exchange.resumeExport')}</button>}
    {busy&&<button type="button" className={secondary} onClick={()=>controller.current?.abort()}>{t('exchange.pause')}</button>}
    {job.complete&&!busy&&(downloadReady||error)&&<button type="button" className={secondary} onClick={()=>void exportDocument(job).then(doc=>downloadDictionaryJSON(doc,fileName)).catch(e=>setError(String(e)))}>{label('未收到檔案？重新下載','No file? Download again')}</button>}
   </div>}
   {error&&<p role="alert" className="whitespace-pre-wrap break-words text-sm text-red-600 dark:text-red-400">{error}</p>}
  </footer>
 </section>;
}
