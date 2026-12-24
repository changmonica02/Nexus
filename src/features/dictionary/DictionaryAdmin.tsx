"use client";
import { OutlinedField } from "../../components/OutlinedField";
import DictionaryCatalogNavigation from './DictionaryCatalogNavigation';
import {DictionaryResultCard} from './DictionaryResultCard';
import {catalogScope,type CatalogFilter} from './catalog';
import {ReviewApproval,reviewFailure,reviewFailureText,type ReviewFailure} from './reviewApproval';
import {useDictionaryText} from './useDictionaryText';
import {clearCatalogPages} from './catalogMemory';
import {useCatalogPosition} from './useCatalogPosition';
import {adminReviewHref,adminReturnPath,adminContext,adminListHref,adminEntryHref,adminNeighbours,adminWorkHref} from './adminNavigation';
import {invalidateDictionary,observeDictionaryInvalidation} from './dictionaryInvalidation';
import {useDictionaryAdminAccess} from './useDictionaryAdminAccess';
import AutoTextarea from "./AutoTextarea";
import EditorSection from "./EditorSection";
import FeatureIcon from "../../components/FeatureIcon";
import {ChevronLeft,ChevronRight,MoreVertical,ArrowLeft,AudioLines,Lightbulb,History,NotebookPen} from 'lucide-react';
import {PageHeader} from "../../components/WorkspaceNavigation";
import {PersistentReviewPanel} from './PersistentImportReview';
import {Pagination} from '../../components/pagination/Pagination';
import {usePagedList} from '../../components/pagination/usePagedList';

import {DraftAutosaveQueue,draftRevisions,draftContentSignature,type DraftSaveStatus} from './draftAutosave';
import {legacyWordSegments,wordSpelling,type WordSegment} from './wordSegments';
import WordSegmentsEditor from './WordSegmentsEditor';
import {compositionRow} from './composition';
import {entryKey} from './entryIdentity';
import {listAdminEntries,listAdminWork,adminSummaries,adminPageSize} from './adminQueries';
import {DictionaryReviewSync} from "./DictionaryReviewSync";
import {DictionaryListActions,actionRow} from "./DictionaryListActions";
import {DictionaryBulkPublish} from './DictionaryBulkPublish';
import {confirmDialog} from '../../lib/confirmDialog';


import { useEffect, useLayoutEffect, useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import MorphemeWordLinks from './MorphemeWordLinks';
import {readMorphemeWordLinks} from './morphemeLinks';
import MorphemeProfileEditor from './MorphemeProfileEditor';
import {effectiveMorphemeProfile,type MorphemeProfile} from './morphemeProfile';
import MorphemeSenseEditor from './MorphemeSenseEditor';
import type {MorphemeSenseFields,MorphemeVariant} from './morphemeContract';
import DictionaryExchangeExport from './DictionaryExchangeExport';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import {AIImport} from './DictionaryAI';
import {DictionaryModal} from './DictionaryModal';
import { getSupabase } from '../../infrastructure/supabase/client';
import { getDictionaryEntry, publishDictionaryEntry, type DictionaryDetail, type DictionaryEntry, type DictionarySense } from './dictionary';
import {draftsFromBundle,saveDictionaryDraft,validateDictionaryDraft} from './draftPipeline';
import {type Bundle} from './adminImport';
import {reviewSnapshot,type DictionaryReview} from './revisionLifecycle';
import {readAI} from './aiDictionary';
import {mapDictionaryDraft,type DictionaryDraftInput} from './draftPipeline';
import {DictionaryImportReview} from './DictionaryImportReview';
import {withoutSense,withoutDerivation} from './draftEditing';
import {deleteDictionaryEntry,deletionFailureText} from './deleteEntry';
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from '../life/workspaceSession';
import {useUnsavedDraft,navigateDictionary} from './useUnsavedDraft';

const control='scroll-mt-24 w-full min-w-0 rounded border border-[var(--color-border)] bg-[var(--color-editor-bg)] p-2 text-sm text-[var(--color-text)]';
const button='min-h-11 rounded border border-[var(--color-border)] bg-[var(--color-panel-bg)] px-3 py-2 text-sm text-[var(--color-text)] disabled:opacity-40';
const addButton='min-h-11 rounded px-2 py-1 text-sm hover:bg-zinc-500/10 disabled:opacity-40';
const labels={word:'單字',prefix:'字首',root:'字根',suffix:'字尾'};
type Row=Record<string,unknown>;
function Field({label,value,onChange,multiline=false,placeholder,compact=false}:{label:string;value:unknown;onChange:(v:string)=>void;multiline?:boolean;placeholder?:string;compact?:boolean}) {
  return <OutlinedField className={compact?"min-w-0 text-sm sm:mt-1":"min-w-0 text-sm"} label={label}>{multiline?<AutoTextarea placeholder={placeholder ?? " "} aria-label={label} className={control} value={String(value??'')} onChange={e=>onChange(e.target.value)}/>:<input aria-label={label} className={control} placeholder={placeholder} value={String(value??'')} onChange={e=>onChange(e.target.value)}/>}</OutlinedField>;
}

function hasExampleText(row:Row){
  return Boolean(String(row.body??'').trim()||String(row.translation_zh_tw??'').trim());
}

function clean(row:object):Row { const result={...row} as Row;for(const key of ['updated_at','published_at','status','source_id'])delete result[key];return result; }
export function DictionaryPreview({bundle,technical=true}:{bundle:Bundle;technical?:boolean}) {
  const tr=useDictionaryText();
  const order=['dictionary_entries','dictionary_senses','dictionary_pronunciations','dictionary_relations','dictionary_learning_notes','dictionary_etymologies','dictionary_public_notes','dictionary_examples'];
  const rank=(table:string)=>order.includes(table)?order.indexOf(table):order.length;
  return <div className="space-y-3" aria-label={tr("字典預覽")}>{Object.entries(bundle).filter(([,rows])=>technical||rows.length>0).sort(([a],[b])=>rank(a)-rank(b)).map(([table,rows])=><fieldset key={table} className="min-w-0 rounded-lg border border-[var(--color-border)] px-3 pb-2">
    <legend className="px-1 text-xs">{{dictionary_examples:tr('例句'),dictionary_sense_derivations:tr('衍生意思'),dictionary_entries:tr('詞條'),dictionary_pronunciations:tr('讀音'),dictionary_senses:tr('義項'),dictionary_relations:tr('構詞關聯'),dictionary_etymologies:tr('歷史詞源'),dictionary_learning_notes:tr('記憶法'),dictionary_public_notes:tr('公共補充筆記')}[table]??table}</legend>
    {rows.map(row=><article key={String(row.id)} className="my-2 space-y-2 whitespace-pre-wrap break-words text-sm">
      {<>
        {(technical||table==='dictionary_entries')&&!!row.kind&&<p>{tr("類型：")}{String(row.kind)}</p>}<p>{String(row.headword??row.gloss_zh_tw??row.form??row.ipa??row.body??tr('義項關聯'))}</p>
        {!!row.part_of_speech&&<p>{tr("詞性：")}{String(row.part_of_speech)}</p>}
        {table==='dictionary_etymologies'&&!(bundle.dictionary_entries??[]).some(e=>e.id===row.entry_id&&e.kind!=='word')&&!!row.data_source&&<p>{tr("資料來源：")}{String(row.data_source)}</p>}
        {technical&&!!row.target_sense_id&&<p>{tr("目標義項：")}{String(row.target_sense_id)}</p>}

      </>}
      {technical&&<details><summary>{tr("穩定識別與資料欄位")}</summary><pre className="whitespace-pre-wrap break-words text-xs">{JSON.stringify(table==='dictionary_etymologies'&&(bundle.dictionary_entries??[]).some(e=>e.id===row.entry_id&&e.kind!=='word')?Object.fromEntries(Object.entries(row).filter(([key])=>key!=='data_source')):row,null,2)}</pre></details>}
      {!!row.translation_zh_tw&&<p>{String(row.translation_zh_tw)}</p>}
    </article>)}
  </fieldset>)}</div>;
}
function editorBundle(detail:DictionaryDetail):Bundle {
  return {dictionary_entries:[clean(detail.entry)],...(detail.derivations?{dictionary_sense_derivations:detail.derivations.map(clean)}:{}),...(detail.public_notes?{dictionary_public_notes:detail.public_notes.map(clean)}:{}),...Object.fromEntries(['senses','relations','etymologies','learning_notes','pronunciations','examples'].map(key=>['dictionary_'+key,((detail as unknown as Record<string,object[]>)[key]??[]).map(clean)]))};
}
export function DictionaryEditor({detail,entries,onSaved,onDeleted,deletionEntry,reviewDraft=false,saveReview,onPublish,canPublish=false,publicationBusy=false,neighbours,recoveryRevision,returnHref,versionControl}:{versionControl?:React.ReactNode;returnHref?:string;recoveryRevision?:readonly [string,number];neighbours?:{previous:string|null;next:string|null};deletionEntry?:DictionaryEntry;onDeleted?:()=>void;onPublish?:(expectedRevision?:number)=>Promise<void>;canPublish?:boolean;publicationBusy?:boolean;saveReview?:(draft:DictionaryDraftInput)=>Promise<DictionaryReview|void>;reviewDraft?:boolean;detail:DictionaryDetail;entries:DictionaryEntry[];senses:DictionarySense[];onSaved:(id:string,checkpoint?:DictionaryDetail)=>Promise<void>}) {
  const tr=useDictionaryText();
  const {t}=usePaginationLanguage();
  const [bundle,setBundle]=useState<Bundle>(()=>({dictionary_entries:[{...clean(detail.entry),...(detail.entry.kind==='word'?{word_segments:legacyWordSegments(detail.entry.id,detail.entry.headword,detail.entry.word_segments)}:{})}],dictionary_senses:detail.senses.map(clean),...(detail.derivations?{dictionary_sense_derivations:detail.derivations.map(clean)}:{}),...(detail.public_notes?{dictionary_public_notes:detail.public_notes.map(clean)}:{}),dictionary_relations:detail.relations.map(row=>compositionRow(clean(row))),dictionary_etymologies:detail.etymologies.map(clean),dictionary_learning_notes:detail.learning_notes.map(clean),dictionary_pronunciations:[...(detail.pronunciations??[])].sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id)).map(clean),dictionary_examples:(detail.examples??[]).map(clean)}));
  const [moreOpen,setMoreOpen]=useState(false);
  const moreMenu=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!moreOpen)return;const outside=(event:PointerEvent)=>{if(!moreMenu.current?.contains(event.target as Node))setMoreOpen(false);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setMoreOpen(false);};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[moreOpen]);
  const [linkBusy,setLinkBusy]=useState(false);const linkOwner=useRef<string|null>(null);
  const [baseline,setBaseline]=useState(bundle);
  const [recoveryOwner,setRecoveryOwner]=useState<string|null>(null);
  const recoveryKey=workspaceKey(recoveryOwner,"dictionary.editor",detail.entry.id,detail.entry.revision,recoveryRevision,reviewDraft);
  const recovered=useRef<string|undefined>(undefined);
  useEffect(()=>{
    const auth=getSupabase()?.auth;
    if(!auth)return;
    let active=true;
    if(typeof auth.onAuthStateChange==='function'){
      const {data:{subscription}}=auth.onAuthStateChange((_event,session)=>setRecoveryOwner(session?.user.id??null));
      return ()=>subscription.unsubscribe();
    }
    void auth.getUser().then(({data})=>{if(active)setRecoveryOwner(data.user?.id??null);}).catch(()=>{});
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!recoveryKey||recovered.current===recoveryKey)return;
    recovered.current=recoveryKey;
    const cached=readWorkspaceDraft<Bundle>(recoveryKey);
    if(cached)setBundle(current=>JSON.stringify(current)===JSON.stringify(baseline)?cached:current);
  },[recoveryKey,baseline]);
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  const locked=detail.entry.status==='published'&&!saveReview;
  const [matches,setMatches]=useState<DictionaryEntry[]>([]);
  const headword=String(bundle.dictionary_entries[0].headword);
  useEffect(()=>{let active=true;setMatches([]);if(!headword.trim())return;const timer=setTimeout(()=>{const client=getSupabase();if(client)void listAdminEntries(client,{kinds:[detail.entry.kind],statuses:[],query:headword,page:0}).then(r=>{if(active)setMatches(r.items);}).catch(()=>{});},250);return()=>{active=false;clearTimeout(timer);};},[headword,detail.entry.kind]);
  const matching=(detail.entry.kind==='word'?[...entries,...matches].filter((e,i,all)=>all.findIndex(x=>x.id===e.id)===i).filter(e=>e.id!==detail.entry.id&&entryKey(e.kind,e.headword)===entryKey(detail.entry.kind,String(bundle.dictionary_entries[0].headword))):[]);
  const contentSense=(table:string,index:number,row:Row)=><OutlinedField className="min-w-0 text-sm" label={tr("適用義項")}><select aria-label={tr("適用義項")} className={control} value={String(row.sense_id??'__shared__')} onChange={e=>change(table,index,'sense_id',e.target.value==='__shared__'?null:e.target.value)}><option value="" disabled>{tr("請選擇義項")}</option><option value="__shared__">{table==='dictionary_relations'?tr('不分義項／詞條共用'):tr('詞條共用（不限定義項）')}</option>{bundle.dictionary_senses.map((sense,i)=><option key={String(sense.id)} value={String(sense.id)}>{tr("義項")}{i+1} · {String(sense.part_of_speech??'')} · {String(sense.gloss_zh_tw)}</option>)}</select></OutlinedField>;
  const newContentSense=()=>bundle.dictionary_senses.length===1?bundle.dictionary_senses[0].id:'';
  const extensionsLoaded=detail.entry.kind==='word'&&detail.derivations!==undefined;
  // All B2 fields use the existing atomic Draft and Review persistence RPCs.
  const dirty=!locked&&(JSON.stringify(bundle)!==JSON.stringify(baseline));
  const change=(table:string,index:number,key:string,value:unknown)=>setBundle(b=>({...b,[table]:b[table].map((r,i)=>i===index?{...r,[key]:value}:r)}));
  const add=(table:string,values:Row)=>setBundle(b=>({...b,[table]:[...b[table],{id:crypto.randomUUID(),entry_id:detail.entry.id,...values}]}));
  // Fixed fields are always visible. Blank means zero persisted rows; a first
  // keystroke creates the only row and clearing the field removes that row.
  const setFixedField=(table:'dictionary_pronunciations'|'dictionary_learning_notes'|'dictionary_etymologies'|'dictionary_public_notes',key:'ipa'|'body',value:string)=>{
    setBundle(b=>{
      const rows=b[table]??[];
      if(rows.length>1)return b; // Never silently discard unexpected data.
      if(!value.trim())return {...b,[table]:[]};
      if(rows.length)return {...b,[table]:[{...rows[0],[key]:value}]};
      return {...b,[table]:[{id:crypto.randomUUID(),entry_id:detail.entry.id,...(table==='dictionary_public_notes'?{}:{sense_id:null}),...(table==='dictionary_pronunciations'?{sort_order:0}:table==='dictionary_learning_notes'?{kind:'core_concept'}:table==='dictionary_etymologies'?{data_source:''}:{}),[key]:value}]};
    });
  };
  const fixedValue=(table:'dictionary_pronunciations'|'dictionary_learning_notes'|'dictionary_etymologies'|'dictionary_public_notes',key:'ipa'|'body')=>String(bundle[table]?.[0]?.[key]??'');
  const fixedSection=(table:'dictionary_pronunciations'|'dictionary_learning_notes'|'dictionary_etymologies'|'dictionary_public_notes',title:string,key:'ipa'|'body',multiline=false)=>{
    const Icon=table==='dictionary_pronunciations'?AudioLines:table==='dictionary_learning_notes'?Lightbulb:table==='dictionary_etymologies'?History:NotebookPen;
    return <div data-fixed-word-field={table} className="min-w-0 space-y-1 py-2"><div className="flex items-center gap-2 text-sm font-medium"><Icon size={16} className="opacity-60"/>{tr(title)}</div><div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          {multiline?<AutoTextarea aria-label={tr(title)} className={control+' !border-transparent !bg-zinc-500/5'} value={fixedValue(table,key)} onChange={e=>setFixedField(table,key,e.target.value)}/>:<input aria-label={tr(title)} className={control+' !border-transparent !bg-zinc-500/5'} value={fixedValue(table,key)} onChange={e=>setFixedField(table,key,e.target.value)}/>}
        </div>
        {<button type="button" className={addButton+' min-w-11 shrink-0'}
          aria-label={tr('清空')+tr(title)} disabled={!fixedValue(table,key)||bundle[table]?.length!==1}
          onClick={()=>setFixedField(table,key,'')}>
          <FeatureIcon feature="delete" size={16}/>
        </button>}
      </div></div>;
  };
  // Keep both inputs mounted even if the last save removed an empty example.
  const examplesFor=(derivation:Row):Row[]=>{
    const linked=bundle.dictionary_examples.filter(x=>x.derivation_id===derivation.id);
    return linked.length?linked:[{sense_id:derivation.sense_id,derivation_id:derivation.id,body:'',translation_zh_tw:''}];
  };
  const addSense=async()=>{
    const shared=['dictionary_pronunciations','dictionary_etymologies','dictionary_learning_notes','dictionary_examples'].some(table=>bundle[table]?.some(row=>row.sense_id===null));
    if(bundle.dictionary_senses.length&&shared&&!await confirmDialog(tr('既有內容有未限定義項的資料。新增義項後仍保留為詞條共用；若只屬於原義項，請取消並先指定適用義項。確認繼續？')))return;
    add('dictionary_senses',{part_of_speech:detail.entry.kind==='word'?'noun':null,gloss_zh_tw:''});
  };
  const [saveStatus,setSaveStatus]=useState<DraftSaveStatus>('saved');
  type EditorValue={bundle:Bundle};
  const stateRef=useRef({bundle,baseline,dirty});
  useLayoutEffect(()=>{stateRef.current={bundle,baseline,dirty};},[bundle,baseline,dirty]);
  const services=useRef({matching,saveReview,onSaved,t});
  useLayoutEffect(()=>{services.current={matching,saveReview,onSaved,t};},[matching,saveReview,onSaved,t]);
  const statusRef=useRef(saveStatus);
  const queue=useRef<DraftAutosaveQueue<EditorValue>|null>(null);
  queue.current??=new DraftAutosaveQueue<EditorValue>({
    read:()=>({bundle:stateRef.current.bundle}),
    dirty:()=>stateRef.current.dirty,
    // Preserve CAS/Review validation for all shared Word content; never fake a successful save.
    valid:value=>!services.current.matching.length&&!validateDictionaryDraft(draftsFromBundle(prepareEditorBundle(value.bundle))).length,
    save:async value=>{
      const drafts=draftsFromBundle(prepareEditorBundle(value.bundle));
      const review=services.current.saveReview?await services.current.saveReview(drafts[0]):null;
      let stored:import('./aiDictionary').AISnapshot|null=null;
      let writeError:unknown;
      if(!services.current.saveReview){
        try{await saveDictionaryDraft(getSupabase()!,drafts,false,true,undefined,true);}catch(error){writeError=error;}
        stored=await readAI(getSupabase()!,detail.entry.id).catch(()=>null);
        if(!stored||stored.detail.entry.status!=='draft')throw writeError??Error('draft.conflict');
        const currentDraft=draftsFromBundle(editorBundle(stored.detail))[0];
        const actual={...mapDictionaryDraft(currentDraft),component_order:stored.metadata?.component_order??currentDraft.relations.map(r=>r.id)};
        const sent={...mapDictionaryDraft(drafts[0]),component_order:drafts[0].relations.map(r=>r.id)};
        if(draftContentSignature(actual)!==draftContentSignature(sent))throw writeError??Error('draft.conflict');
      }
      const saved=review?reviewSnapshot(review).detail:stored?.detail;
      const ack={...value,bundle:saved?draftRevisions(value.bundle,editorBundle(saved)):value.bundle};
      if(!services.current.saveReview)await services.current.onSaved(detail.entry.id,saved);
      return ack;
    },
    checkpoint:(_sent,ack)=>{
      const latest=stateRef.current,live=draftRevisions(latest.bundle,ack.bundle);
      const stillDirty=JSON.stringify(live)!==JSON.stringify(ack.bundle);
      stateRef.current={...latest,bundle:live,baseline:ack.bundle,dirty:stillDirty};
      setBundle(live);setBaseline(ack.bundle);
    },
    status:(status,error)=>{statusRef.current=status;setSaveStatus(status);if(status==='saving'||status==='saved')setMessage('');if(error){const reason=error instanceof Error?error.message:String(error);setMessage(reason.includes('dictionary_relations_target_entry_id_target_sense_id_fkey')?services.current.t('此義項仍被其他單字引用，請先解除關聯並完成發布，再重新儲存。'):services.current.t(reason));}},
  });
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const complete=useCallback(()=>{if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>{if(!locked&&!queue.current!.composing)void queue.current!.flush();},180);},[locked]);
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
  const save=async()=>{if(timer.current)clearTimeout(timer.current);setMessage('');const ok=await queue.current!.flush();if(!ok&&statusRef.current!=='failed')setMessage(t('draft.invalidLeave'));return ok;};
  const saving=saveStatus==='saving';
  const clearRecovery=()=>discardWorkspaceDraft(recoveryKey);
  const navigation=useUnsavedDraft(dirty,busy||saving||publicationBusy||linkBusy,async()=>{
    const ok=await save();
    if(ok)clearRecovery();
    return ok;
  },recoveryKey?()=>stashWorkspaceDraft(recoveryKey,stateRef.current.bundle):undefined,clearRecovery);
  useEffect(()=>{
    if(saveStatus==='saved'&&!dirty)discardWorkspaceDraft(recoveryKey);
  },[saveStatus,dirty,recoveryKey]);
  const moving=useRef(false);
  const adjacent=async(href:string|null)=>{if(!href||moving.current||linkOwner.current)return;moving.current=true;try{if(await save())navigation.leave(()=>window.location.assign(href));}finally{moving.current=false;}};
  const deletePending=useRef(false),deleteOperation=useRef<{id:string;snapshot?:{detail:{entry:{revision:number}}}}|null>(null);
  const deleteTarget=deletionEntry??{...detail.entry,revision:Number(baseline.dictionary_entries[0].revision)};
  const removeEntry=async()=>{
    if(deletePending.current||busy||linkOwner.current||queue.current!.saving||publicationBusy||!onDeleted||deleteTarget.revision===0)return;
    if(timer.current)clearTimeout(timer.current);
    deletePending.current=true;setBusy(true);setMessage('');
    try{
      if(deleteOperation.current?.snapshot&&deleteOperation.current.snapshot.detail.entry.revision!==deleteTarget.revision)deleteOperation.current=null;
      deleteOperation.current??={id:crypto.randomUUID()};
      const removed=await deleteDictionaryEntry(getSupabase()!,deleteTarget,()=>confirmDialog({title:t('dictionary.deleteEntry'),message:t('dictionary.confirmDeleteEntry',{kind:t('ui.'+deleteTarget.kind),name:deleteTarget.headword}),confirmLabel:t('dictionary.confirmDeletion'),danger:true}),deleteOperation.current);
      if(removed){invalidateDictionary();navigation.leave(onDeleted);}
    }catch(e){setMessage(deletionFailureText(e,t));}finally{deletePending.current=false;setBusy(false);}
  };
  const removingSense=useRef(false);
  const removeSense=async(row:Row)=>{
    if(busy||locked||removingSense.current||linkOwner.current)return;
    if(bundle.dictionary_senses.length<=1){setMessage(tr('至少必須保留一個義項'));return;}
    removingSense.current=true;
    try{
      const id=String(row.id);
      withoutSense(stateRef.current.bundle,id);
      if(detail.entry.kind!=='word'&&Number(row.revision)>0){
        const client=getSupabase();
        if(!client)throw Error(tr('無法確認連結單字，請稍後再試。'));
        const links=await readMorphemeWordLinks(client,detail.entry.id,id);
        if(!links||!Array.isArray(links.items)||!Number.isFinite(links.total))throw Error(tr('無法確認連結單字，請稍後再試。'));
        if(links.total>0||links.items.length>0||links.has_more){
          const names=[...new Set(links.items.map(link=>link.headword))].join('、');
          setMessage(tr('此衍生構詞仍有連結單字，請先從下方「連結單字」解除關聯；已發布單字須完成發布後才能刪除。')+(names?' '+names:''));
          return;
        }
      }
      if(Number(row.revision)>0&&!await confirmDialog(t('draft.confirmRemove')))return;
      const live=stateRef.current.bundle;
      if(live.dictionary_senses.length<=1){setMessage(tr('至少必須保留一個義項'));return;}
      if(linkOwner.current)return;
      const next=withoutSense(live,id);setBundle(next);complete();
    }catch(error){setMessage(error instanceof Error?error.message:String(error));}
    finally{removingSense.current=false;}
  };
  const removeContent=async(table:'dictionary_etymologies'|'dictionary_learning_notes'|'dictionary_examples'|'dictionary_pronunciations',row:Row,_title:string)=>{
    void _title;
    if(busy||locked)return;
    if(Number(row.revision)>0&&!await confirmDialog(t('draft.confirmRemove')))return;
    setBundle(b=>({...b,[table]:b[table].filter(r=>r.id!==row.id)}));complete();
  };
  const contentSection=(table:'dictionary_learning_notes'|'dictionary_etymologies'|'dictionary_examples',title:string)=>(
    <EditorSection title={title} collapsible={table!=='dictionary_learning_notes'} count={bundle[table].filter(row=>(table!=='dictionary_etymologies'||detail.entry.kind==='word'||row.sense_id==null)&&!(table==='dictionary_examples'&&extensionsLoaded&&row.derivation_id)).length} actions={(table==='dictionary_examples'&&extensionsLoaded||detail.entry.kind==='word'&&bundle[table].length>=1)?undefined:<button type="button" className={addButton} onClick={()=>add(table,{sense_id:detail.entry.kind==='word'&&table!=='dictionary_examples'?null:table==='dictionary_etymologies'&&detail.entry.kind!=='word'?null:newContentSense(),body:'',...(table==='dictionary_learning_notes'?{kind:'core_concept'}:table==='dictionary_etymologies'?{data_source:''}:{sort_order:bundle[table].length})})} aria-label={tr('新增')+title}>{tr('＋新增')}{title}</button>}>
      <section className="min-w-0 space-y-2" data-content-section={title}>
        {bundle[table].map((row,i)=>(table==='dictionary_examples'&&extensionsLoaded&&row.derivation_id||table==='dictionary_etymologies'&&detail.entry.kind!=='word'&&row.sense_id!=null)?null:<div key={String(row.id)} className="flex min-w-0 items-start gap-2">
          <div className="min-w-0 flex-1 space-y-2">
            {bundle.dictionary_senses.length>1&&(detail.entry.kind!=='word'||table==='dictionary_examples')&&contentSense(table,i,row)}
            {detail.entry.kind==='word'&&table!=='dictionary_examples'&&row.sense_id!=null&&<p className="text-xs opacity-65" data-legacy-note-scope={String(row.sense_id)}>{tr('既有義項來源保留；本欄位現在作為整個單字的共用內容顯示。')}</p>}
            <Field label={table==='dictionary_examples'?tr('英文例句'):title} multiline value={row.body} onChange={v=>change(table,i,'body',v)}/>
            {table==='dictionary_examples'&&extensionsLoaded&&<>
              <Field label={tr('中文翻譯')} multiline value={row.translation_zh_tw} onChange={v=>change(table,i,'translation_zh_tw',v)}/>
              <OutlinedField className="block min-w-0 text-sm" label={tr('對應衍生意思')}><select className={control} value={String(row.derivation_id??'')} onChange={e=>change(table,i,'derivation_id',e.target.value||null)}>
                  <option value="">{tr('不指定衍生意思')}</option>
                  {(bundle.dictionary_sense_derivations??[]).filter(x=>x.sense_id===row.sense_id).map(x=><option key={String(x.id)} value={String(x.id)}>{String(x.gloss_zh_tw)}</option>)}
                </select>
              </OutlinedField>
            </>}
            {table==='dictionary_etymologies'&&detail.entry.kind==='word'&&<Field label={tr('資料來源')} multiline value={row.data_source} onChange={v=>change(table,i,'data_source',v)}/>}
          </div>
          <button type="button" aria-label={t('ui.delete')+' '+title} className={addButton+' mt-5 shrink-0'} onClick={()=>void removeContent(table,row,title)}><FeatureIcon feature="delete" size={16}/></button>
        </div>)}
      </section>
    </EditorSection>
  );
  return <section className="min-w-0 space-y-3" aria-label={tr("詞條編輯器")}>
    <header className="sticky top-[var(--editor-top,0px)] z-20 flex flex-wrap items-center gap-2 border-b bg-[var(--color-bg)] py-2">
      {returnHref&&<button type="button" className="flex size-9 shrink-0 items-center justify-center rounded hover:bg-zinc-500/10 disabled:opacity-40" aria-label={tr('返回詞條')} disabled={busy||saving||publicationBusy||linkBusy} onClick={()=>navigateDictionary(()=>window.location.assign(returnHref))}><ArrowLeft size={18}/></button>}
      {neighbours&&<button type="button" className="flex size-9 shrink-0 items-center justify-center rounded hover:bg-zinc-500/10 disabled:opacity-40" aria-label={t('draft.previous')} disabled={!neighbours.previous||busy||publicationBusy||linkBusy} onClick={()=>void adjacent(neighbours?.previous??null)}><ChevronLeft size={18}/></button>}
      <h2 className="min-w-0 truncate font-semibold">{headword||tr('新增詞條')} <span role="status" aria-live="polite" className="ml-2 text-xs font-normal opacity-60">{tr(labels[bundle.dictionary_entries[0].kind as DictionaryEntry['kind']])} · {locked?t('draft.latest'):t('draft.'+(saving?'saving':dirty&&saveStatus==='failed'?'failed':dirty?'pending':'saved'))}</span></h2>
      {neighbours&&<button type="button" className="flex size-9 shrink-0 items-center justify-center rounded hover:bg-zinc-500/10 disabled:opacity-40" aria-label={t('draft.next')} disabled={!neighbours.next||busy||publicationBusy||linkBusy} onClick={()=>void adjacent(neighbours?.next??null)}><ChevronRight size={18}/></button>}
      <div className="flex-1"/>
      {versionControl}
      {versionControl&&<div className="flex-1"/>}
      <button type="button" className={`${button} shrink-0`} disabled={busy||publicationBusy||locked||(!dirty&&!saving)} onClick={()=>void save()}>{t(saving?'draft.saving':'draft.save')}</button>
      {onPublish&&<button type="button" className={button} disabled={busy||saving||publicationBusy||linkBusy||!canPublish} onClick={()=>{if(dirty){setMessage(tr('尚有未儲存變更，請先儲存後再發布。'));return;}void onPublish(Number(baseline.dictionary_entries[0].revision));}}>{publicationBusy?tr('處理中…'):tr('發布')}</button>}
      {onDeleted&&deleteTarget.revision>0&&<div ref={moreMenu} className="relative shrink-0"><button type="button" className="flex size-9 items-center justify-center rounded hover:bg-zinc-500/10" aria-label={tr('更多操作')} aria-expanded={moreOpen} onClick={()=>setMoreOpen(v=>!v)}><MoreVertical size={18}/></button>{moreOpen&&<div className="absolute right-0 top-full z-30 min-w-32 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-1 shadow-lg"><button type="button" className="w-full whitespace-nowrap rounded px-3 py-2 text-left text-sm text-red-600 hover:bg-red-500/10 disabled:opacity-40" disabled={busy||saving||publicationBusy||linkBusy} onClick={()=>{setMoreOpen(false);void removeEntry();}}>{t('dictionary.deleteEntry')}</button></div>}</div>}
    </header>
    {navigation.pending&&<DictionaryModal title={tr("離開編輯")} onClose={navigation.cancel} busy={busy||publicationBusy}><p>{tr("有尚未儲存的修改。")}</p><div className="flex flex-wrap gap-2"><button className={button} disabled={busy||publicationBusy} onClick={()=>void navigation.saveAndLeave()}>{tr("儲存變更")}</button><button className={button} disabled={busy||publicationBusy} onClick={navigation.discard}>{tr("放棄變更")}</button>{recoveryKey&&<button className={button} disabled={busy||publicationBusy} onClick={navigation.stashAndLeave}>{tr("暫存並離開")}</button>}<button className={button} disabled={busy||publicationBusy} onClick={navigation.cancel}>{tr("繼續編輯")}</button></div></DictionaryModal>}
    {message&&<p role="alert" className="whitespace-pre-wrap break-words text-sm">{message}</p>}
    {matching.length>0&&<div role="alert" className="space-y-2"><p>{tr("同類同拼寫已有詞條，請在既有詞條新增中文義項。")}</p>{matching.map(e=><button key={e.id} className={button} onClick={()=>void (async()=>{if(await confirmDialog(tr('開啟既有詞條？目前尚未儲存的表單將捨棄，請先保留需要的內容。')))await onSaved(e.id);})()}>{tr("開啟")}{e.headword} · {e.status==='published'?tr('已發布（需 Review Draft）'):tr('草稿')}</button>)}</div>}
    {locked&&<p>{tr("目前公開版本為唯讀；請建立 Review Draft 後編輯及核准。")}</p>}

    <fieldset disabled={busy||publicationBusy||locked} className="min-w-0 space-y-2"
      onCompositionStartCapture={()=>{queue.current!.composing=true;}}
      onCompositionEndCapture={()=>{queue.current!.composing=false;complete();}}
      onBlurCapture={complete}
      onChangeCapture={event=>{if(event.target instanceof HTMLSelectElement||event.target instanceof HTMLInputElement&&['checkbox','radio'].includes(event.target.type))complete();}}
      onClickCapture={event=>{if(event.target instanceof Element&&event.target.closest('button'))complete();}}
      onKeyDownCapture={event=>{if(event.key==='Enter'&&event.target instanceof HTMLInputElement&&!event.target.closest('[data-morpheme-links]')&&!event.nativeEvent.isComposing&&event.nativeEvent.keyCode!==229){event.preventDefault();complete();}}}>
      <EditorSection title="" collapsible={false}>
        {detail.entry.kind==='word'?<WordSegmentsEditor entryId={detail.entry.id} segments={bundle.dictionary_entries[0].word_segments as WordSegment[]} relations={bundle.dictionary_relations} senses={bundle.dictionary_senses} onChange={(segments,relations)=>setBundle(b=>({...b,dictionary_entries:b.dictionary_entries.map(e=>({...e,word_segments:segments,headword:wordSpelling(segments)})),dictionary_relations:relations}))}/>:<>
          <MorphemeProfileEditor nameField={<Field label={tr('構詞名稱')} value={bundle.dictionary_entries[0].headword} onChange={v=>change('dictionary_entries',0,'headword',v)}/>} profile={effectiveMorphemeProfile(bundle.dictionary_entries[0].morpheme_profile as MorphemeProfile|null|undefined,bundle.dictionary_senses)} kindField={<OutlinedField className="block text-sm" label={tr('構詞分類')}><select aria-label={tr('構詞分類')} className={control} value={String(bundle.dictionary_entries[0].kind)} onChange={e=>change('dictionary_entries',0,'kind',e.target.value)}>{(['prefix','root','suffix'] as const).map(k=><option key={k} value={k}>{tr(labels[k])}</option>)}</select></OutlinedField>} onChange={v=>setBundle(b=>({...b,dictionary_entries:b.dictionary_entries.map(e=>({...e,morpheme_profile:v}))}))}/>
        </>}
      </EditorSection>
      {detail.entry.kind==='word'?<>
        {fixedSection('dictionary_pronunciations','讀音（IPA）','ipa')}
        {fixedSection('dictionary_learning_notes','記憶法','body',true)}
      </>:null}
      <EditorSection title={tr(detail.entry.kind==='word'? "義項":"衍生構詞")} collapsible={false} count={bundle.dictionary_senses.length} actions={<button type="button" className={addButton} onClick={()=>void addSense()} aria-label={detail.entry.kind==='word'?tr('＋新增義項'):tr('＋新增衍生構詞')}>{tr(detail.entry.kind==='word'?'＋新增義項':'＋新增衍生構詞')}</button>}>
      {bundle.dictionary_senses.map((row,i)=>detail.entry.kind!=='word'?<MorphemeSenseEditor key={String(row.id)} sense={row as unknown as {id:string;gloss_zh_tw:string}&MorphemeSenseFields} histories={bundle.dictionary_etymologies.filter(h=>h.sense_id===row.id) as unknown as {id:string;body:unknown;data_source?:unknown}[]} onChange={patch=>setBundle(b=>({...b,dictionary_senses:b.dictionary_senses.map(s=>s.id===row.id?{...s,...patch}:s)}))} onVariants={update=>setBundle(b=>({...b,dictionary_senses:b.dictionary_senses.map(s=>s.id===row.id?{...s,variants:update((s.variants??[]) as MorphemeVariant[])}:s)}))} onNote={body=>setBundle(b=>{
        const histories=b.dictionary_etymologies.filter(h=>h.sense_id===row.id);
        const existing=[...histories].sort((a,c)=>String(a.id).localeCompare(String(c.id)))[0];
        const other=b.dictionary_etymologies.filter(h=>h.sense_id!==row.id);
        return {...b,dictionary_etymologies:body.trim()?[...other,{...(existing??{id:crypto.randomUUID(),entry_id:detail.entry.id,sense_id:row.id}),body,data_source:''}]:other};
      })} onRemove={()=>void removeSense(row)}>{bundle.dictionary_learning_notes.filter(n=>n.sense_id===row.id).map(n=><div key={String(n.id)} className="flex items-start gap-2"><div className="min-w-0 flex-1"><Field label={tr('概念')} value={n.body} multiline onChange={v=>setBundle(b=>({...b,dictionary_learning_notes:b.dictionary_learning_notes.map(x=>x.id===n.id?{...x,body:v}:x)}))}/></div><button type="button" className={addButton} onClick={()=>void removeContent('dictionary_learning_notes',n,tr('概念'))}>{tr('刪除')}</button></div>)}<MorphemeWordLinks entryId={detail.entry.id} senseId={String(row.id)} beforeWrite={async()=>{if(linkOwner.current)return false;linkOwner.current=String(row.id);setLinkBusy(true);return save();}} afterWrite={()=>{if(linkOwner.current===String(row.id)){linkOwner.current=null;setLinkBusy(false);}}}/></MorphemeSenseEditor>:<div key={String(row.id)} data-sense-row={String(row.id)} className="flex min-w-0 items-start gap-2">
        {bundle.dictionary_senses.length>1&&<span className="pt-7 text-xs opacity-50">{i+1}</span>}
        <div data-word-sense-row={detail.entry.kind==='word'?String(row.id):undefined} className={"grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_44px] items-end gap-2 "+"sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_44px]"}>
        {detail.entry.kind==='word'&&<Field label={tr("詞性")} placeholder={tr("未設定")} value={row.part_of_speech} onChange={v=>change('dictionary_senses',i,'part_of_speech',v||null)}/>}
        <div className={detail.entry.kind==='word'?"col-start-1 sm:col-start-auto":""}><Field label={tr("中文意思")} value={row.gloss_zh_tw} onChange={v=>change('dictionary_senses',i,'gloss_zh_tw',v)}/></div>

        <button type="button" aria-label={tr('刪除義項')+' '+(i+1)} className="col-start-2 row-start-1 min-h-11 shrink-0 p-2 opacity-70 hover:bg-zinc-500/10 sm:col-start-auto sm:row-start-auto" onClick={()=>void removeSense(row)}><FeatureIcon feature="delete" size={16}/></button>
        {extensionsLoaded&&<section className="col-span-full space-y-2 border-t border-[var(--color-border)] pt-2" data-sense-derivations={String(row.id)}>
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-medium">{tr('衍生意思')}</h4>
            <button type="button" className={addButton} onClick={()=>add('dictionary_sense_derivations',{sense_id:row.id,gloss_zh_tw:'',sort_order:(bundle.dictionary_sense_derivations??[]).filter(x=>x.sense_id===row.id).length})}>{tr('＋新增衍生意思')}</button>
          </div>
          {(bundle.dictionary_sense_derivations??[]).filter(x=>x.sense_id===row.id).map((derivation,n)=><div key={String(derivation.id)} data-derivation-pair={String(derivation.id)} className="min-w-0 space-y-2 rounded-lg border border-[var(--color-border)] p-3">
            <div className="flex min-w-0 items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label={tr('衍生意思')+' '+(n+1)} value={derivation.gloss_zh_tw} onChange={v=>setBundle(b=>({...b,dictionary_sense_derivations:(b.dictionary_sense_derivations??[]).map(x=>x.id===derivation.id?{...x,gloss_zh_tw:v}:x)}))}/>
              </div>
              <button type="button" className={addButton} aria-label={tr('刪除衍生意思')+' '+(n+1)} onClick={async()=>{
                if(bundle.dictionary_examples.some(x=>x.derivation_id===derivation.id&&hasExampleText(x))&&!await confirmDialog(tr('刪除後，例句也會被刪除')))return;
                const current=stateRef.current.bundle;
                try{const next=withoutDerivation({...current,dictionary_examples:current.dictionary_examples.filter(x=>x.derivation_id!==derivation.id)},String(derivation.id));setBundle(next);complete();}catch(error){setMessage(error instanceof Error?error.message:String(error));}}}><FeatureIcon feature="delete" size={16}/></button>
            </div>
            {examplesFor(derivation).map((example,position)=>{
              const index=bundle.dictionary_examples.findIndex(x=>x.id===example.id);
              return <div key={position} className="grid min-w-0 gap-2" data-paired-example={String(example.id??derivation.id)}>
                {(['body','translation_zh_tw'] as const).map(key=>{
                  const label=tr(key==='body'?'英文例句':'中文翻譯');
                  const update=(value:string)=>{
                    if(index>=0)change('dictionary_examples',index,key,value);
                    else if(value)add('dictionary_examples',{...example,[key]:value,sort_order:bundle.dictionary_examples.length});
                  };
                  return <div key={key} className="flex min-w-0 items-center gap-2">
                    <div className="min-w-0 flex-1"><Field label={label} multiline value={example[key]} onChange={update}/></div>
                    <button type="button" className={addButton} aria-label={tr('清空')+label} onClick={()=>update('')}><FeatureIcon feature="delete" size={16}/></button>
                  </div>;
                })}
              </div>;
            })}
          </div>)}
        </section>}</div>
      </div>)}
      </EditorSection>

      {(detail.entry.kind!=='word'&&bundle.dictionary_etymologies.some(h=>h.sense_id==null))&&contentSection('dictionary_etymologies',tr('歷史詞源'))}
      {detail.entry.kind!=='word'&&bundle.dictionary_examples.length>0&&contentSection('dictionary_examples',tr('例詞'))}
      {detail.entry.kind==='word'&&<>
        {fixedSection('dictionary_etymologies','詞源','body',true)}
        {fixedSection('dictionary_public_notes','筆記','body',true)}
      </>}
    </fieldset>
    {reviewDraft&&<p>{tr("這是舊版複製型審核草稿，沒有可靠的 base revision，不能直接核准。請從原 Published 建立新版 Review Draft 並重新比對；舊資料保留。")}</p>}
  </section>;
}

export function prepareEditorBundle(bundle:Bundle):Bundle {
  return Object.fromEntries(Object.entries(bundle).filter(([table])=>table!=='dictionary_sources').map(([table,rows])=>[table,rows.filter(row=>table!=='dictionary_examples'||!row.derivation_id||hasExampleText(row)).map(row=>{const copy={...row};delete copy.source_id;return copy;})]));
}
export function visibleAdminEntries(entries:DictionaryEntry[],kinds:string[]|string,query:string,statuses:string[]=[]){const types=Array.isArray(kinds)?kinds:kinds==='all'?[]:[kinds];return entries.filter(e=>(!types.length||types.includes(e.kind))&&(!statuses.length||statuses.includes(e.status))&&e.headword.toLowerCase().includes(query.toLowerCase()));}
export function DictionaryListFilters({kinds,statuses,onKinds,onStatuses,hideStatuses=false}:{kinds:string[];statuses:string[];onKinds:(values:string[])=>void;onStatuses:(values:string[])=>void;hideStatuses?:boolean}){
  const {t}=usePaginationLanguage();
  return <div className="flex min-w-0 flex-wrap gap-4">{[{title:'類型',values:kinds,options:labels,change:onKinds},{title:'狀態',values:statuses,options:{draft:'草稿',published:'已發布'},change:onStatuses}].filter(group=>!hideStatuses||group.title!=='狀態').map(group=><fieldset key={group.title} className="min-w-0"><legend className="mb-2 text-sm">{t(group.title==='類型'?'ui.kind':'ui.status')}</legend><div className="flex flex-wrap gap-3">{Object.entries(group.options).map(([value])=><label key={value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={group.values.includes(value)} onChange={e=>group.change(e.target.checked?[...group.values,value]:group.values.filter(v=>v!==value))}/>{t('ui.'+value)}</label>)}</div></fieldset>)}</div>;
}
export function PublishedWorkspace({detail,entries,senses,refresh,onCommitted,neighbours,returnHref}:{returnHref?:string;neighbours?:{previous:string|null;next:string|null};onCommitted?:()=>void;detail:DictionaryDetail;entries:DictionaryEntry[];senses:DictionarySense[];refresh:(id:string)=>Promise<void>}){
  const tr=useDictionaryText(),{t}=usePaginationLanguage();
  const [reviews,setReviews]=useState<DictionaryReview[]>([]),[chosen,setChosen]=useState<DictionaryReview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [view,setView]=useState<'latest'|'draft'>('draft');
  const running=useRef(false),failure=useRef<ReviewFailure|null>(null);const [approval]=useState(()=>new ReviewApproval());
  const run=async(work:()=>Promise<void>)=>{if(running.current)return;running.current=true;setBusy(true);setError('');try{await work();}catch(e){failure.current=reviewFailure(e);setError(reviewFailureText(failure.current,t));}finally{running.current=false;setBusy(false);}};
  const chosenRef=useRef(chosen);useLayoutEffect(()=>{chosenRef.current=chosen;},[chosen]);
  const [editorEpoch,setEditorEpoch]=useState(0);
  const [base,setBase]=useState<import('./aiDictionary').AISnapshot|null>(null),[ready,setReady]=useState(false);
  useEffect(()=>{let active=true;void (async()=>{try{const snapshot=await readAI(getSupabase()!,detail.entry.id);const {data,error}=await getSupabase()!.from('dictionary_review_drafts').select('*').eq('entry_id',detail.entry.id).eq('state','active').order('updated_at',{ascending:false});if(error)throw Error(error.message);if(active){setBase(snapshot);setReviews(data??[]);if(data?.length===1)setChosen(data[0]);setReady(true);}}catch(e){if(active){failure.current=reviewFailure(e,'get_dictionary_ai_snapshot');setError(reviewFailureText(failure.current,t));}}})();return()=>{active=false;};},[detail.entry.id,t]);
  if(!ready||!base)return <section><p role="status">{error||tr('正在讀取編輯內容…')}</p></section>;
  const activeReviews=reviews.filter(r=>r.state==='active');
  const snapshot=chosen?reviewSnapshot(chosen):base;
  const stale=!!chosen&&chosen.base_revision!==detail.entry.revision;
  const saveCurrent=async(draft:DictionaryDraftInput)=>{
    if(approval.blocked)throw reviewFailure({message:t('approval.unknown')},'approve_dictionary_review','unknown');
    if(stale)throw Error(tr('此草稿的 Published 基底已變更。請保留輸入，重新載入版本資訊後比對；不會覆蓋公開內容。'));
    let saved:DictionaryReview;
    const current=chosenRef.current;
    const candidate={...mapDictionaryDraft(draft),component_order:draft.relations.map(r=>r.id)};
    const result=current?await getSupabase()!.rpc('save_dictionary_review',{review_uuid:current.id,expected_revision:current.revision,candidate}):await getSupabase()!.rpc('create_dictionary_edit_review',{entry_uuid:detail.entry.id,expected_snapshot:base,candidate});
    if(result.error){
      const found=await getSupabase()!.from('dictionary_review_drafts').select('*').eq('entry_id',detail.entry.id).eq('state','active');
      const rows=found.data as DictionaryReview[]|null;
      if(found.error||rows?.length!==1||(current&&rows[0].id!==current.id)||rows[0].base_revision!==base.detail.entry.revision||draftContentSignature(rows[0].candidate)!==draftContentSignature(candidate))throw Error(result.error.message);
      saved=rows[0];
    }else saved=result.data;

    clearCatalogPages();chosenRef.current=saved;setChosen(saved);setReviews(rs=>[saved,...rs.filter(r=>r.id!==saved.id)]);return saved;
  };
  const publish=async()=>run(async()=>{const selected=chosenRef.current;if(!selected||stale)return;if(!await confirmDialog({title:tr('核准發布新版本'),message:tr('我已完成內容與構詞依據的查證，確認發布已儲存的審核草稿。發布後將取代目前公開版本，不保留舊內容。'),confirmLabel:tr('發布')}))return;await approval.approve(getSupabase()!,selected);invalidateDictionary();try{await refresh(detail.entry.id);onCommitted?.();}catch(error){throw reviewFailure(error,'refresh_dictionary','refresh');}});
  const checkPublication=()=>navigateDictionary(()=>void run(async()=>{const status=await approval.check(getSupabase()!);if(status==='committed'){try{await refresh(detail.entry.id);onCommitted?.();}catch(error){throw reviewFailure(error,'refresh_dictionary','refresh');}}else setError(t('approval.'+status));}));
  const latestBundle:Bundle={dictionary_entries:[base.detail.entry as unknown as Row],dictionary_senses:base.detail.senses as unknown as Row[],...(base.detail.public_notes?{dictionary_public_notes:base.detail.public_notes as unknown as Row[]}:{}),...(base.detail.derivations?{dictionary_sense_derivations:base.detail.derivations as unknown as Row[]}:{}),dictionary_relations:base.detail.relations as unknown as Row[],dictionary_etymologies:base.detail.etymologies as unknown as Row[],dictionary_learning_notes:base.detail.learning_notes as unknown as Row[],dictionary_pronunciations:(base.detail.pronunciations??[]) as unknown as Row[],dictionary_examples:(base.detail.examples??[]) as unknown as Row[]};
  const versionControl=activeReviews.length?(<div role="tablist" aria-label={tr("詞條版本")} className="flex shrink-0 items-center gap-1 rounded-md border p-0.5">{(['latest','draft'] as const).map(tab=><button type="button" role="tab" tabIndex={view===tab?0:-1} onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const next=e.key==='Home'?'latest':e.key==='End'?'draft':view==='latest'?'draft':'latest';setView(next);const tabs=e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');tabs?.[next==='latest'?0:1]?.focus();}} aria-selected={view===tab} key={tab} onClick={()=>setView(tab)} className="min-h-9 whitespace-nowrap rounded px-2 text-xs" style={{background:view===tab?'var(--color-border)':undefined}}>{tab==='latest'?tr('最新版本'):tr('草稿')}</button>)}</div>):null;
  return <section className="min-w-0 space-y-3">
    {!!activeReviews.length&&view==='latest'&&<section aria-label={tr("最新版本")}><header className="sticky top-[var(--editor-top,0px)] z-20 flex flex-wrap items-center gap-2 border-b bg-[var(--color-bg)] py-2"><h2 className="min-w-0 truncate font-semibold">{detail.entry.headword} <span className="ml-2 text-xs font-normal opacity-60">{tr(labels[detail.entry.kind])} {tr("· 已發布")}</span></h2><div className="flex-1"/>{versionControl}<div className="flex-1"/></header><DictionaryPreview bundle={latestBundle} technical={false}/></section>}
    <div hidden={!!activeReviews.length&&view==='latest'}>
    {activeReviews.length>1&&<OutlinedField className="block text-sm" label={tr("選擇草稿")}><select aria-label={tr("選擇草稿")} className={control} value={chosen?.id??''} onChange={e=>{const reviewId=e.currentTarget.value;navigateDictionary(()=>{setChosen(activeReviews.find(r=>r.id===reviewId)??null);setEditorEpoch(n=>n+1);});}}><option value="">{tr("請選擇")}</option>{activeReviews.map((r,i)=><option key={r.id} value={r.id}>{tr("草稿")}{i+1} · {r.source}</option>)}</select></OutlinedField>}
    {activeReviews.length>1&&!chosen?<div>{versionControl}<p role="alert">{tr("有多筆既有草稿，請選擇要續編的草稿；不會新增或覆蓋。")}</p></div>:<DictionaryEditor key={`${detail.entry.id}:${editorEpoch}`} detail={snapshot.detail} recoveryRevision={chosen?[chosen.id,chosen.revision]:undefined} entries={entries} senses={senses} onSaved={async()=>{}} deletionEntry={detail.entry} onDeleted={()=>window.location.assign(adminReturnPath(new URLSearchParams(window.location.search).get('from'),true))} saveReview={saveCurrent} versionControl={view==='draft'?versionControl:null} neighbours={neighbours} returnHref={returnHref} onPublish={publish} canPublish={!!chosen&&!stale&&!approval.blocked} publicationBusy={busy}/>}
    {stale&&<p role="alert">{tr("最新版本已變更，這份草稿不能發布。請保留輸入並重新開啟詞條確認最新內容。")}</p>}

    </div>
    {error&&<p role="alert" className="whitespace-pre-wrap">{error}</p>}
    {approval.blocked&&<button type="button" className={button} disabled={busy} onClick={checkPublication}>{t("approval.check")}</button>}

  </section>;
}

export function DictionaryWorkspace({entryId,newKind,embedded=false,onCommitted,owner,returnHref}:{returnHref?:string;owner?:string;onCommitted?:()=>void;entryId?:string;newKind?:DictionaryEntry['kind'];embedded?:boolean}){
  const senses:DictionarySense[]=[];
  const [source]=useState(()=>typeof window==='undefined'?null:adminContext(entryId||newKind?new URLSearchParams(window.location.search).get('from'):window.location.pathname+window.location.search));
  const [page,setPage]=useState(source?.page??0),[reload,setReload]=useState(0),[work,setWork]=useState<string[]>(Array.isArray(source?.work)?source.work:[]),[reviewTarget,setReviewTarget]=useState<string|null>(()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('review')?new URLSearchParams(window.location.search).get('review')==='all'?'*':new URLSearchParams(window.location.search).get('review'):null);
  const [detail,setDetail]=useState<DictionaryDetail|null>(()=>{
    if(!newKind)return null;
    const id=crypto.randomUUID();
    return {entry:{id,kind:newKind,headword:'',status:'draft',published_at:null,revision:0,updated_at:''},senses:[{id:crypto.randomUUID(),entry_id:id,part_of_speech:newKind==='word'?'noun':null,gloss_zh_tw:'',revision:0,updated_at:''}],relations:[],etymologies:[],learning_notes:[]};
  }),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [statuses]=useState<string[]>(source?.statuses??[]);
  const [kinds,setKinds]=useState<string[]>(source?.kinds??[]),[query,setQuery]=useState(source?.query??'');
  const [scope,setScope]=useState<CatalogFilter['scope']>(source?.scope??catalogScope(source?.kinds??[])),[domain,setDomain]=useState<string|null>(source?.domain??null),[subdomain,setSubdomain]=useState<string|null>(source?.subdomain??null);
  const {t}=usePaginationLanguage();
  const [format,setFormat]=useState<'json'|'ai'>('json');
  const [fileText,setFileText]=useState(''),[sourceName,setSourceName]=useState(''),[importRevision,setImportRevision]=useState(0);
  const [importSuccess,setImportSuccess]=useState(false);

  const [modal,setModal]=useState<'new'|'import'|'export'|'sync'|null>(null),[createKind,setCreateKind]=useState<DictionaryEntry['kind']>('word');
  const [reviewDraft,setReviewDraft]=useState(false);
  const closeModal=async ()=>{if(!busy&&(!fileText||await confirmDialog('有尚未匯入的內容，確定關閉？'))){setModal(null);setFileText('');setSourceName('');}};
  async function loadDetail(id:string){const client=getSupabase()!;
    const [d,{data:meta,error}]=await Promise.all([
      getDictionaryEntry(client,id),
      client.from('dictionary_ai_metadata').select('published_entry_id,component_order').eq('entry_id',id).maybeSingle(),
    ]);
    if(error)throw new Error(error.message);if(d&&meta?.component_order){const order:string[]=meta.component_order;d.relations.sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):999999)-(order.includes(b.id)?order.indexOf(b.id):999999));}return {d,review:!!meta?.published_entry_id};}
  useUnsavedDraft(!detail&&!!fileText,busy);
  async function refresh(id?:string){clearCatalogPages();setReload(n=>n+1);if(id){const {d,review}=await loadDetail(id);setReviewDraft(review);setDetail(d);if(!embedded)window.history.replaceState(window.history.state,"",`/dictionary/admin?entry=${encodeURIComponent(id)}${source?'&from='+encodeURIComponent(adminListHref(source)):''}`);}}
  const listing=usePagedList(JSON.stringify([kinds,statuses,query,work,reload,entryId,newKind,scope,domain,subdomain]),page,adminPageSize,async p=>{
    if(entryId||newKind)return {items:[],total:0,page:0,stats:null,workAvailable:false,summaries:{} as Record<string,string>};
    const result=await listAdminWork(getSupabase()!,{kinds,statuses,query,work,page:p,catalog:true,scope,domain,subdomain},owner);
    return {...result,summaries:await adminSummaries(getSupabase()!,result.items),page:p};
  },p=>{setPage(p);});
  const revalidate=useRef(listing.retry);
  useEffect(()=>{revalidate.current=listing.retry;});
  useEffect(()=>{if(entryId||newKind)return;return observeDictionaryInvalidation(()=>{clearCatalogPages();revalidate.current();});},[entryId,newKind]);
  const entries=listing.data?.items??[],loading=listing.loading;
  const listKey=adminListHref({kinds,statuses,query,work,page,catalog:true,scope,domain,subdomain});
  const listRef=useCatalogPosition(owner+listKey,!entryId&&!newKind&&!loading&&entries.length>0,'admin');
  const total=listing.data?.total??0;
  useEffect(()=>{
    if(!owner||loading||entryId||newKind||listing.error||(page+1)*adminPageSize>=total)return;
    const next=adminContext(listKey)!;
    const timer=setTimeout(()=>{
      if(document.visibilityState==='visible')void listAdminWork(getSupabase()!,{...next,page:next.page+1},owner).catch(()=>{});
    },300);
    return ()=>clearTimeout(timer);
  },[listKey,owner,loading,page,total,listing.error,entryId,newKind]);
  async function action(work:()=>Promise<void>){setBusy(true);setMessage('');try{await work();}catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
  useEffect(()=>{if(!entryId)return;let active=true;void loadDetail(entryId).then(({d,review})=>{if(active){setReviewDraft(review);setDetail(d);if(!d)setMessage('找不到此詞條。');}}).catch(e=>{if(active)setMessage(String(e));});return()=>{active=false;};},[entryId]);
  const [neighbours,setNeighbours]=useState<{previous:string|null;next:string|null}>({previous:null,next:null});
  const neighbourEntry=useRef(detail);useLayoutEffect(()=>{neighbourEntry.current=detail;},[detail]);
  const neighbourId=detail&&detail.entry.revision>0?detail.entry.id:undefined;
  useEffect(()=>{if(embedded||!neighbourId||!neighbourEntry.current)return;let active=true;void adminNeighbours(getSupabase()!,neighbourEntry.current.entry,new URLSearchParams(window.location.search).get('from'),owner).then(value=>{if(active)setNeighbours(value);}).catch(error=>{if(active)setMessage(t(error instanceof Error?error.message:String(error)));});return()=>{active=false;};},[neighbourId,t,embedded,owner]);
  useEffect(()=>{if(entryId||newKind||embedded)return;const href=new URL(adminListHref({kinds,statuses,query,work,page,catalog:true,scope,domain,subdomain}),window.location.origin),current=new URLSearchParams(window.location.search);for(const key of ['review','deleted'])if(current.has(key))href.searchParams.set(key,current.get(key)!);window.history.replaceState(window.history.state,'',href.pathname+href.search);},[entryId,newKind,embedded,kinds,statuses,query,work,page,scope,domain,subdomain]);
  const visible=entries;

  const publishDraft=(expectedRevision=detail?.entry.revision)=>action(async()=>{
    if(!detail||detail.entry.status!=='draft'||detail.entry.revision<1||reviewDraft)return;
    if(!await confirmDialog({title:'發布詞條',message:`我已完成「${detail.entry.headword}」的內容與構詞依據查證，確認發布已儲存的草稿。`,confirmLabel:'發布'}))return;
    const current=await getDictionaryEntry(getSupabase()!,detail.entry.id);
    if(!current||current.entry.status!=='draft'||current.entry.revision!==expectedRevision)throw Error('草稿版本已變更，請保留輸入並重新開啟詞條確認；本次未發布。');
    await publishDictionaryEntry(getSupabase()!,detail.entry.id);
    invalidateDictionary();
    await refresh(detail.entry.id);
    onCommitted?.();
  });
  if(detail?.entry.status==='published')return <><PersistentReviewPanel entryId={detail.entry.id} compact/><PublishedWorkspace key={`${detail.entry.id}:${detail.entry.revision}`} detail={detail} entries={entries} senses={senses} refresh={refresh} onCommitted={onCommitted} neighbours={embedded?undefined:neighbours} returnHref={returnHref}/></>;
  if(detail)return <>{message&&<p role="alert" className="whitespace-pre-wrap">{message}</p>}<PersistentReviewPanel entryId={detail.entry.id} compact/><DictionaryEditor key={detail.entry.id} detail={detail} reviewDraft={reviewDraft} neighbours={embedded?undefined:neighbours} returnHref={returnHref} entries={entries} senses={senses} onPublish={reviewDraft?undefined:publishDraft} canPublish={detail.entry.revision>0&&!reviewDraft} publicationBusy={busy} onSaved={async(id,checkpoint)=>{if(!checkpoint){await refresh(id);return;}clearCatalogPages();setDetail(checkpoint);setReload(n=>n+1);if(!embedded)window.history.replaceState(window.history.state,'',source?adminEntryHref(id,source):'/dictionary/admin?entry='+encodeURIComponent(id));}} onDeleted={()=>window.location.assign(adminReturnPath(new URLSearchParams(window.location.search).get('from'),true))}/></>;
  if(entryId)return <div><p role="status">{message||'正在讀取詞條…'}</p></div>;
  return <div className="space-y-2">
    {reviewTarget&&<DictionaryModal title={t('persistent.queue')} onClose={()=>setReviewTarget(null)}><PersistentReviewPanel entryId={reviewTarget==='*'?undefined:reviewTarget} onChanged={()=>setReload(n=>n+1)}/></DictionaryModal>}
    <DictionaryBulkPublish disabled={busy||loading}>{bulk=>{
      const actions=<DictionaryListActions busy={busy||loading} onNew={()=>setModal('new')}>
        <button className={actionRow} disabled={busy||loading} onClick={()=>{setImportSuccess(false);setMessage('');setModal('import');}}>{t("exchange.import")}</button>
        <button className={actionRow} disabled={busy||loading} onClick={()=>setModal('export')}>{t("exchange.export")}</button>
        <hr className="my-1"/>
        {listing.data?.workAvailable&&<Link className={actionRow} href={adminReviewHref(undefined,listKey)}>{t('persistent.openQueue')}</Link>}
        <button className={actionRow} disabled={busy||loading} onClick={()=>setModal('sync')}>{t("dictionary.syncReviews")}</button>
        <button className={actionRow} disabled={bulk.disabled} onClick={bulk.inspect}>{t('exchange.publishAll')}</button>

      </DictionaryListActions>;
      return <PageHeader feature="字卡" featureHref="/study" title="字典管理" breadcrumbs={[{label:"字典",onClick:()=>window.location.assign("/dictionary")},{label:"字典管理"}]} backHref="/dictionary" actions={actions}/>;
    }}</DictionaryBulkPublish>
    {typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('deleted')==='1'&&<p role="status">{t('dictionary.entryDeleted')}</p>}
    {modal==='sync'&&<DictionaryReviewSync button={button} onClose={()=>setModal(null)} onRefresh={()=>{setPage(0);setReload(n=>n+1);}}/>}
    {importSuccess&&<div role="status" className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3 text-sm"><span>字典變更已成功套用。</span><button type="button" className={button} onClick={()=>setImportSuccess(false)}>關閉</button></div>}
    {listing.error&&<p role="alert">{listing.error}<button className="ml-2 underline" onClick={listing.retry}>重試</button></p>}


    {modal==='export'&&<DictionaryModal title={t("exchange.export")} onClose={closeModal} busy={busy}><DictionaryExchangeExport onBusy={setBusy}/></DictionaryModal>}
    {modal==='new'&&<DictionaryModal title={t('dictionary.text.新增詞條')} onClose={closeModal}><OutlinedField className="block text-sm" label={t('dictionary.text.詞條類別')}><select className={control} value={createKind} onChange={e=>setCreateKind(e.target.value as DictionaryEntry['kind'])}><option value="word">{t('ui.word')}</option><option value="root">{t('ui.morpheme')}</option></select></OutlinedField><Link className={`${button} inline-block`} href={'/dictionary/admin?'+new URLSearchParams({new:createKind,from:listKey})}>{t('dictionary.text.開始新增')}</Link></DictionaryModal>}
    <DictionaryCatalogNavigation filter={{scope,query,kinds:scope==='morpheme'?kinds:['prefix','root','suffix'],domain,subdomain}} onChange={next=>{setScope(next.scope);setKinds(next.scope==='word'?['word']:next.scope==='morpheme'?next.kinds:[]);setQuery(next.query);setDomain(next.domain);setSubdomain(next.subdomain);setPage(0);}}/>
    {listing.data?.workAvailable&&<div data-dictionary-filters className="min-w-0"><fieldset className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm"><legend className="sr-only">{t('persistent.workFilter')}</legend>{(['red','yellow','green'] as const).map(color=><label key={color} className="flex min-h-7 items-center gap-2"><input type="checkbox" checked={work.includes(color)} onChange={e=>{setWork(e.target.checked?[...work,color]:work.filter(v=>v!==color));setPage(0);}}/>{t('persistent.'+color)}</label>)}</fieldset></div>}
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      {listing.data?.workAvailable&&<p role="status" className="text-xs opacity-70">{t('ui.redCount',{n:listing.data.stats!.red})}</p>}
      <div className="ml-auto"><Pagination compact label={t("ui.dictionaryPagination")} page={listing.data?.page??0} total={listing.data?.total} pageSize={adminPageSize} loading={loading} disabled={busy||!listing.data} onPageChange={p=>{setPage(p);}}/></div>
    </div>
    {loading&&!listing.data&&<p role="status" className="py-6 text-center">{t('common.loading')}</p>}
    <div className="@container"><ul ref={listRef} data-dictionary-list className="grid min-w-0 grid-cols-1 gap-2 @min-[560px]:grid-cols-2 @min-[900px]:grid-cols-3">{visible.map(e=><li key={e.id} data-entry={e.id} className="min-w-0"><DictionaryResultCard entry={{...e,summary:e.summary??listing.data?.summaries[e.id]}} prefetch={false} href={adminWorkHref(e,{kinds,statuses,query,work,page:listing.data?.page??page,catalog:true,scope,domain,subdomain})} status={<span className="shrink-0 text-xs" role="img" aria-label={e.work_status?t('persistent.'+e.work_status):e.status==='draft'?'草稿':'已發布'} title={e.work_status?t('persistent.'+e.work_status):e.status==='draft'?'草稿':'已發布'}>{e.work_status==='red'?'🔴':e.work_status==='yellow'||!e.work_status&&e.status==='draft'?'🟡':'🟢'}</span>}/></li>)}</ul></div>
    <Pagination compact label={t("ui.dictionaryPagination")} page={listing.data?.page??0} total={listing.data?.total} pageSize={adminPageSize} loading={loading} disabled={busy||!listing.data} onPageChange={p=>{setPage(p);}}/>
    <>{modal==='import'&&<DictionaryModal title={t("exchange.import")} onClose={closeModal} busy={busy}><section className="space-y-3">

      <details><summary>{t("transfer.formatHelp")}</summary><div className="space-y-2 text-sm"><p>交換檔僅接受 Nexus JSON Exchange v3；AI Dictionary JSON 暫時沿用既有流程。</p><p>Word 的每筆例句必須指定 sense_id 與 derivation_id；同一衍生義最多一組英文例句，中文翻譯可留空。未連結例句、獨立詞形、過時或未知欄位及 CSV／Markdown 舊格式一律拒絕。</p></div></details>
      <fieldset disabled={busy} className="space-y-3">

      <OutlinedField label={t("exchange.inputFormat")}><select aria-label={t("exchange.inputFormat")} className={control} value={format} onChange={e=>setFormat(e.target.value as 'json'|'ai')}><option value="json">Nexus JSON Exchange v3</option><option value="ai">AI Dictionary JSON（既有 Diff 流程）</option></select></OutlinedField>
      <input aria-label={t("exchange.file")} type="file" accept=".json" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void action(async()=>{if(file.size>64*1024*1024)throw Error("File exceeds 64 MiB");if(!file.name.toLowerCase().endsWith(".json"))throw Error("只接受新版 JSON 檔案");const text=await file.text();setSourceName(file.name);let nextFormat:typeof format="json";if(nextFormat==="json"){try{if(JSON.parse(text.replace(/^\uFEFF/,'')).format==="nexus-dictionary-ai")nextFormat="ai";}catch{}}setFormat(nextFormat);setFileText(text);setImportRevision(n=>n+1);});}}/>
      {format==='json'&&sourceName&&fileText?<div className="flex items-center justify-between gap-2 rounded border p-3 text-sm"><span className="min-w-0 break-all">{sourceName}</span><button type="button" className={button} onClick={()=>{setFileText('');setSourceName('');setImportRevision(n=>n+1);}}>移除檔案</button></div>:<OutlinedField className="block space-y-1 text-sm" label={t("exchange.pasteFile")}><textarea aria-label={t("exchange.pasteFile")} className={control+" max-h-64 resize-y font-mono text-xs"} rows={8} value={fileText} onChange={e=>{setFileText(e.target.value);setImportRevision(n=>n+1);}}/></OutlinedField>}
      </fieldset>
      {format==='ai'?<AIImport key={fileText} raw={fileText} onBusy={setBusy} onSaved={()=>refresh()}/>:<DictionaryImportReview key={importRevision} sourceName={sourceName} raw={fileText} format={format} onBusy={setBusy} onSaved={async()=>{setModal(null);setFileText('');setSourceName('');setFormat('json');setMessage('');setBusy(false);setImportSuccess(true);invalidateDictionary();await refresh();}}/>}
    </section>{message&&<p role="alert" className="whitespace-pre-wrap">{message}</p>}</DictionaryModal>}</>
    {modal!=='import'&&message&&<p role="alert" className="whitespace-pre-wrap">{message}</p>}
  </div>;
}
export default function DictionaryAdmin({entryId,newKind}:{entryId?:string;newKind?:DictionaryEntry['kind']}={}){
  const {access,error}=useDictionaryAdminAccess();
  return <main className="dictionary-workspace h-full min-w-0 flex-1 overflow-y-auto" style={{color:'var(--color-text)',background:'var(--color-bg)'}}><div className={`dictionary-frame mx-auto ${entryId||newKind?'max-w-none':'max-w-5xl'} space-y-5 [&_*]:border-[var(--color-border)]`}>{(entryId||newKind||!access?.allowed||error)&&<PageHeader feature="字卡" featureHref="/study" title="字典管理" breadcrumbs={[{label:"字典",onClick:()=>window.location.assign("/dictionary")},{label:"字典管理"}]} backHref={entryId||newKind?(adminReturnPath(typeof window!=='undefined'?new URLSearchParams(window.location.search).get('from'):null)):'/dictionary'}/>}{!getSupabase()?<p>尚未設定 Supabase。</p>:error?<p role="alert">{error}</p>:access?.allowed?<DictionaryWorkspace key={`${access.owner}:${entryId??newKind??"list"}`} entryId={entryId} newKind={newKind} owner={access.owner}/>:access?<p>此帳號沒有字典管理權限。</p>:<p>確認管理權限中…</p>}</div></main>;
}
