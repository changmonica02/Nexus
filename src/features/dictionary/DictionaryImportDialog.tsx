"use client";
import {useDeferredValue,useEffect,useId,useMemo,useRef,useState} from 'react';
import {CircleHelp,FileJson,Upload,Trash2,ChevronDown,CheckCircle2,AlertCircle} from 'lucide-react';
import {DictionaryModal} from './DictionaryModal';
import {DictionaryImportReview} from './DictionaryImportReview';
import {AIImport} from './DictionaryAI';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import {confirmDialog} from '../../lib/confirmDialog';
import {importMaxBytes,inspectImportSource,type ImportFormat} from './importSource';

const secondary='min-h-11 rounded-lg px-4 py-2 text-sm hover:bg-zinc-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40';
const primary='min-h-11 rounded-lg bg-[var(--color-text)] px-5 py-2 text-sm font-medium text-[var(--color-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40';
type Mode='file'|'paste';
export function DictionaryImportDialog({raw,sourceName,format,busy,onInput,onBusy,onClose,onSaved,onAISaved}:{raw:string;sourceName:string;format:ImportFormat;busy:boolean;onInput:(raw:string,name:string,format:ImportFormat)=>void;onBusy:(busy:boolean)=>void;onClose:()=>void;onSaved:()=>void|Promise<void>;onAISaved:()=>Promise<void>}){
 const {t}=usePaginationLanguage();
 const [mode,setMode]=useState<Mode>('file'),[help,setHelp]=useState(false),[expanded,setExpanded]=useState(false),[analysis,setAnalysis]=useState(false),[readError,setReadError]=useState('');
 const fileInput=useRef<HTMLInputElement>(null),analyzeButton=useRef<HTMLButtonElement>(null),returned=useRef(false),reading=useRef(false);
 const id=useId();
 const deferred=useDeferredValue(raw);
 const validation=useMemo(()=>inspectImportSource(deferred,format),[deferred,format]);
 const validating=raw!==deferred;
 const valid=!validating&&!readError&&validation.state==='valid';
 const count=valid?validation.count:0;
 useEffect(()=>{if(!analysis&&returned.current){returned.current=false;analyzeButton.current?.focus({preventScroll:true});}},[analysis]);
 const clear=()=>{setExpanded(false);setReadError('');onInput('','',format);};
 async function switchMode(next:Mode){
  if(busy||next===mode)return false;
  if(raw.trim()&&!await confirmDialog('切換輸入方式會清除目前內容，確定切換？'))return false;
  clear();setMode(next);return true;
 }
 async function readFile(file:File){
  if(reading.current||busy)return;
  reading.current=true;onBusy(true);setExpanded(false);setReadError('');onInput('',file.name,format);
  try{
   if(!file.name.toLowerCase().endsWith('.json'))throw Error('只接受 JSON 檔案。');
   if(file.size>importMaxBytes)throw Error('檔案超過 64 MiB。');
   const text=await file.text();
   let detected:ImportFormat='json';
   try{if(JSON.parse(text.replace(/^\uFEFF/,'')).format==='nexus-dictionary-ai')detected='ai';}catch{/* show the parser's format error in the file card */}
   onInput(text,file.name,detected);
  }catch(error){setReadError(error instanceof Error?error.message:String(error));}
  finally{reading.current=false;onBusy(false);}
 }
 const returnToSource=()=>{returned.current=true;setAnalysis(false);};
 const beginAnalysis=()=>{if(!busy&&valid&&count>0){setHelp(false);onBusy(true);setAnalysis(true);}};
 if(analysis&&validation.state==='valid'){
  if(validation.format==='json')return <DictionaryImportReview document={validation.document} sourceName={sourceName} onBusy={onBusy} onClose={returnToSource} onSaved={onSaved}/>;
  return <DictionaryModal title="匯入分析" iconClose busy={busy} onClose={returnToSource}>
   <div className="min-w-0 text-sm"><p className="break-words font-medium">{sourceName||'貼上內容'}</p><p className="opacity-70">AI Dictionary JSON · {validation.count.toLocaleString()} 個詞條</p></div>
   <AIImport document={validation.document} onBusy={onBusy} onSaved={onAISaved}/>
  </DictionaryModal>;
 }
 const error=readError||(!validating&&validation.state==='invalid'?validation.error:!busy&&!validating&&sourceName&&validation.state==='empty'?'檔案沒有可分析內容。':'');
 const status=busy?'讀取檔案中…':validating?'正在驗證格式…':error?'格式驗證未通過':valid?`格式驗證通過 · ${count.toLocaleString()} 個詞條`:'尚無可分析內容';
 const statusStyle=error?'text-red-600 dark:text-red-400':valid?'text-emerald-700 dark:text-emerald-400':'opacity-70';
 return <DictionaryModal title={t('exchange.import')} iconClose busy={busy} onClose={onClose} headerActions={<button type="button" aria-label={t('transfer.formatHelp')} aria-expanded={help} aria-controls={`${id}-help`} onClick={()=>setHelp(v=>!v)} className="grid size-11 place-items-center rounded-full hover:bg-zinc-500/10 focus-visible:outline-2 focus-visible:outline-offset-2"><CircleHelp size={22}/></button>}>
  {help&&<section id={`${id}-help`} aria-label={t('transfer.formatHelp')} className="space-y-2 rounded-lg bg-[var(--color-panel-bg)] p-3 text-sm"><p>交換檔僅接受 Nexus JSON Exchange v3；AI Dictionary JSON 接受修改後儲存為草稿，發布由詞條編輯器處理。</p><p>Word 的每筆例句必須指定 sense_id 與 derivation_id；同一衍生義最多一組英文例句，中文翻譯可留空。未連結例句、獨立詞形、過時或未知欄位及 CSV／Markdown 舊格式一律拒絕。</p><p>單一檔案上限 64 MiB，V3 最多 50,000 個詞條。</p></section>}
  <div role="tablist" aria-label="匯入來源" className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--color-panel-bg)] p-1" onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?'file':event.key==='End'?'paste':mode==='file'?'paste':'file';const tabs=event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]');void switchMode(next).then(changed=>{if(changed)tabs[next==='file'?0:1]?.focus();});}}>
   {(['file','paste'] as const).map(tab=><button key={tab} id={`${id}-${tab}`} type="button" role="tab" tabIndex={mode===tab?0:-1} aria-selected={mode===tab} aria-controls={`${id}-source`} disabled={busy} onClick={()=>void switchMode(tab)} className={'min-h-10 rounded-lg px-2 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 '+(mode===tab?'bg-[var(--color-bg)] font-medium shadow-sm':'opacity-75 hover:opacity-100')}>{tab==='file'?'上傳檔案':'貼上內容'}</button>)}
  </div>
  <fieldset disabled={busy} className="min-w-0 space-y-4">
   <label className="block space-y-1 text-sm"><span className="font-medium">{t('exchange.inputFormat')}</span><select aria-label={t('exchange.inputFormat')} value={format} onChange={e=>{setExpanded(false);onInput(raw,sourceName,e.target.value as ImportFormat);}} className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 text-sm"><option value="json">Nexus JSON Exchange v3</option><option value="ai">AI Dictionary JSON（儲存草稿）</option></select></label>
   <div role="tabpanel" id={`${id}-source`} aria-labelledby={`${id}-${mode}`} className="min-w-0 space-y-3">
    {mode==='file'?<>
     <input ref={fileInput} aria-label={t('exchange.file')} type="file" accept=".json,application/json" tabIndex={-1} className="sr-only" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void readFile(file);}}/>
     {!sourceName?<button type="button" onClick={()=>fileInput.current?.click()} className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-panel-bg)] px-3 py-5 text-sm hover:bg-zinc-500/10 focus-visible:outline-2 focus-visible:outline-offset-2"><Upload size={24}/><span className="font-medium">選擇 JSON 檔案</span><span className="text-xs opacity-60">最大 64 MiB</span></button>:<article className="space-y-3 rounded-xl border border-[var(--color-border)] p-3">
      <div className="flex min-w-0 items-start gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-lg bg-[var(--color-panel-bg)]"><FileJson size={24}/></div><div className="min-w-0 flex-1"><p className="break-all text-sm font-medium">{sourceName}</p><p role="status" aria-live="polite" className={`mt-1 flex items-center gap-1 text-xs ${statusStyle}`}>{valid?<CheckCircle2 size={14}/>:error?<AlertCircle size={14}/>:null}{status}</p></div><button type="button" aria-label="移除檔案" title="移除檔案" onClick={clear} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-zinc-500/10 focus-visible:outline-2 focus-visible:outline-offset-2"><Trash2 size={18}/></button></div>
      <div className="flex flex-wrap items-center justify-end gap-2">{!!raw&&<button type="button" aria-expanded={expanded} aria-controls={`${id}-raw`} className={secondary+' flex items-center gap-1'} onClick={()=>setExpanded(v=>!v)}>JSON 原始內容<ChevronDown size={16} className={expanded?'rotate-180':''}/></button>}<button type="button" className={secondary} onClick={()=>fileInput.current?.click()}>更換檔案</button></div>
      {expanded&&<textarea id={`${id}-raw`} aria-label="JSON 原始內容" readOnly wrap="off" rows={7} value={raw} className="w-full min-w-0 resize-y rounded-lg border border-[var(--color-border)] bg-[var(--color-editor-bg)] p-2 font-mono text-xs"/>}
     </article>}
    </>:<><textarea aria-label="貼上 JSON 內容" placeholder="在此貼上 JSON 內容" value={raw} onChange={e=>{setReadError('');onInput(e.target.value,'',format);}} rows={7} wrap="off" className="w-full min-w-0 resize-y rounded-lg border border-[var(--color-border)] bg-[var(--color-editor-bg)] p-3 font-mono text-xs"/>{!!raw&&<p role="status" aria-live="polite" className={'text-sm '+statusStyle}>{status}</p>}</>}
   </div>
   {error&&<p role="alert" className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words text-sm text-red-600 dark:text-red-400">{error}</p>}
  </fieldset>
  <footer className="flex flex-wrap justify-end gap-2 border-t border-[var(--color-border)] pt-3"><button type="button" className={secondary} disabled={busy} onClick={onClose}>取消</button><button type="button" ref={analyzeButton} className={primary} disabled={busy||!valid||!count} onClick={beginAnalysis}>分析</button></footer>
 </DictionaryModal>;
}
