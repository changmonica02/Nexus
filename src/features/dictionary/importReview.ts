import {entryKey} from './entryIdentity';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {AISnapshot} from './aiDictionary';
import {cleanMorphemeDraft,mapDictionaryDraft,validateDictionaryDraft,type DictionaryDraftInput,type DraftIssue,type DraftRow} from './draftPipeline';

type Client=Pick<SupabaseClient,'rpc'>;
export type ImportAction='review'|'keep'|'incoming'|'fill'|'new_sense'|'skip'|'later';
type Section='entry'|'senses'|'etymologies'|'examples'|'learning_notes'|'relations'|'pronunciations'|'derivations'|'public_notes';
export interface ImportIssue {
  id:string;row:number;kind:string;headword:string;field:string;type:string;
  existing:unknown;incoming:unknown;reason:string;allowedActions:ImportAction[];selectedAction:ImportAction|null;
  target?:{section:Section;id?:string;field?:string};batchKey?:string;proposedSenseID?:string;proposedChildIDs?:Record<string,string>;
}
export interface ReplacementReference {id:string;entry_id:string;revision:number;version:string;issue_ids:string[]}
export interface ImportContext {snapshot:AISnapshot|null;similar:{id:string;kind:string;headword:string;status:string;revision:number}[];identities:Record<string,DraftRow[]>;exchange?:{version:string|null;reviews:unknown[];targets:{entry_id:string;sense_id:string}[];import_review_refs?:Omit<ReplacementReference,'issue_ids'>[]}}
export interface ImportOperation {owner_id:string;session_id:string;operation_id:string;source_type:string;preview_at:string;observed:ReturnType<typeof mapDictionaryDraft>;candidate:ReturnType<typeof mapDictionaryDraft>;expected_context:ImportContext;effect:'write'|'unchanged'|'review';exchange_version?:string|null}
export interface ImportItem {
  id:string;replacement_refs?:ReplacementReference[];excluded?:boolean;raw_candidate?:unknown;review_id?:string;exchange_version?:string|null;preview_at?:string;draft:DictionaryDraftInput;observed?:ReturnType<typeof mapDictionaryDraft>;context?:ImportContext;
  bucket:'safe'|'review';safeAction:'new'|'unchanged'|'normalize';issues:ImportIssue[];
  status:'pending'|'applied'|'unchanged'|'skipped'|'stale'|'failed';message?:string;
  operation?:ImportOperation;
}
export interface ImportSession {ignored_fields?:string[];durable_review?:true;source_name?:string;id:string;owner_id:string;source_type:'csv'|'legacy_csv'|'json'|'md';preview_at:string;items:ImportItem[]}
export const contentSections=['pronunciations','derivations','public_notes','senses','etymologies','learning_notes','relations','examples'] as const;
const tables:Record<typeof contentSections[number],string>={derivations:'dictionary_sense_derivations',public_notes:'dictionary_public_notes',pronunciations:'dictionary_pronunciations',senses:'dictionary_senses',etymologies:'dictionary_etymologies',learning_notes:'dictionary_learning_notes',relations:'dictionary_relations',examples:'dictionary_examples'};
const equal=(a:unknown,b:unknown)=>JSON.stringify(a??null,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)===JSON.stringify(b??null,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function storedRows(c:ImportContext,section:typeof contentSections[number]):DraftRow[]{
  if(!c.snapshot)return [];
  const detail=c.snapshot.detail;
  const rows=detail[section];
  return (rows??[]) as unknown as DraftRow[];
}
function addIssue(item:ImportItem,type:string,field:string,existing:unknown,incoming:unknown,reason:string,actions:ImportAction[],target?:ImportIssue['target'],row=item.draft.row??1){
  const issue:ImportIssue={id:crypto.randomUUID(),row,kind:item.draft.kind,headword:item.draft.headword,type,field,existing,incoming,reason,allowedActions:actions,selectedAction:null,target};
  if(type==='category_missing')issue.batchKey=JSON.stringify({type,kind:item.draft.kind,status:'draft',field,existing:null,incoming,actions});
  item.issues.push(issue);item.bucket='review';return issue;
}
/** CSV has no content-row IDs. Resolve only unambiguous slots under a stable sense ID, never by headword. */
export function reconcileProposedContent(draft:DictionaryDraftInput,context:ImportContext){
  const d=structuredClone(cleanMorphemeDraft(draft)),proposed=new Set(d.proposed_ids??[]);
  if(context.snapshot){
    d.revision=context.snapshot.detail.entry.revision;
    for(const section of contentSections){
      const rows=storedRows(context,section);
      for(let i=0;i<(d[section]??[]).length;i++){
        const incoming=d[section]![i];let old=rows.find(r=>r.id===incoming.id);
        if(!old&&section!=='senses'&&proposed.has(incoming.id)){
          const slots=rows.filter(r=>equal(r.sense_id,incoming.sense_id)&&equal(r.kind,incoming.kind));
          const exact=slots.filter(r=>section==='pronunciations'?r.ipa===incoming.ipa:section==='derivations'?r.gloss_zh_tw===incoming.gloss_zh_tw:r.body===incoming.body);
          if(exact.length===1)old=exact[0];else if(slots.length===1)old=slots[0];
          if(old){proposed.delete(incoming.id);const {updated_at,entry_id,...content}=old;void updated_at;void entry_id;
            const replacement=section==='pronunciations'||section==='derivations'?{...content,...incoming,id:old.id}:{...content,body:incoming.body} as DraftRow;
            d[section]![i]=replacement as never;
          }
        }
        if(old)d[section]![i].revision=old.revision;
      }
    }
  }
  d.proposed_ids=[...proposed];return d;
}
export function classifyImport(draft:DictionaryDraftInput,context:ImportContext,validation:DraftIssue[]=[]):ImportItem{
  draft=cleanMorphemeDraft(draft);
  const item:ImportItem={id:crypto.randomUUID(),draft,context,observed:mapDictionaryDraft(draft),bucket:'safe',safeAction:context.snapshot?'unchanged':'new',issues:[],status:'pending'};
  for(const e of validation)addIssue(item,'invalid',e.field,null,null,e.error,['skip','later'],undefined,e.row);
  const current=context.snapshot;
  if(current&&current.detail.entry.kind!==draft.kind&&(current.detail.entry.kind==='word'||draft.kind==='word'))addIssue(item,'identity_kind','kind',current.detail.entry.kind,draft.kind,'Stable ID 指向不同類型，不能轉型。',['skip','later']);
  for(const section of contentSections)for(const row of draft[section]??[]){
    const collision=context.identities[tables[section]]?.find(r=>r.id===row.id&&r.entry_id!==draft.entry_id);
    if(collision)addIssue(item,'identity_owner',section,collision,row,'Stable ID 已屬於其他詞條，不能挪用。',['skip','later']);
  }
  if(context.similar.length&&(!current||current.detail.entry.headword!==draft.headword))addIssue(item,'homograph','headword',context.similar,draft.headword,'同類同拼寫必須共用 Entry；既有 ID 不可自動合併，請開啟既有詞條新增義項。',['skip','later']);
  const compare=(section:Section,id:string|undefined,field:string,old:unknown,incoming:unknown,row?:number)=>{
    if(draft.kind!=='word'&&section==='etymologies'&&field==='data_source')return;
    if(equal(old,incoming))return;
    const actions:ImportAction[]=current?.detail.entry.status==='published'?['review','keep','skip','later']:['incoming','keep','later'];
    if(section==='senses'&&field==='gloss_zh_tw'&&current?.detail.entry.status==='draft')actions.splice(1,0,'new_sense');
    addIssue(item,current?.detail.entry.status==='published'?'published_change':'content_difference',field,old,incoming,current?.detail.entry.status==='published'?'Published 不直接修改；接受後建立完整 Review Draft，核准後才發布。':'相同 stable ID 的內容不同，需逐筆確認。',actions,{section,id,field},row);
  };
  if(current){
    if(draft.senses.some(s=>!current.detail.senses.some(old=>old.id===s.id))){
      const shared=contentSections.filter(s=>s!=='senses'&&s!=='relations'&&s!=='public_notes').flatMap(section=>storedRows(context,section).filter(r=>!r.sense_id));
      if(shared.length)addIssue(item,'shared_content_scope','sense_id',shared,null,'既有內容未限定義項；新增義項前請確認保留為詞條共用，或先在編輯器指定義項。',['keep','skip','later']);
    }
    compare('entry',undefined,'kind',current.detail.entry.kind,draft.kind);
    compare('entry',undefined,'headword',current.detail.entry.headword,draft.headword);
    if(draft.morpheme_profile!==undefined)compare('entry',undefined,'morpheme_profile',current.detail.entry.morpheme_profile??null,draft.morpheme_profile);
    if(draft.word_segments!==undefined)compare('entry',undefined,'word_segments',current.detail.entry.word_segments??null,draft.word_segments);
    if(draft.component_order!==undefined)compare('entry',undefined,'component_order',current.metadata?.component_order??[],draft.component_order);
    for(const section of contentSections)for(const row of draft[section]??[]){
      const old=storedRows(context,section).find(r=>r.id===row.id);
      if(!old){
        const slots=storedRows(context,section).filter(r=>equal(r.sense_id,row.sense_id)&&equal(r.kind,row.kind));
        addIssue(item,current.detail.entry.status==='published'?'published_change':slots.length>1?'ambiguous_content':'new_content',section,slots,row,current.detail.entry.status==='published'?'Published 不能直接增加內容。':slots.length>1?'有多筆相同義項的內容，不能唯一對應；採用表示追加，不覆寫。':'將在既有詞條新增內容。',current.detail.entry.status==='published'?['review','keep','skip','later']:['incoming','keep','later'],{section,id:row.id},Number(row.row??draft.row??1));
      }else{
        for(const [field,value]of Object.entries(row)){
          if(['id','entry_id','revision','updated_at','row','category'].includes(field))continue;
          compare(section,row.id,field,old[field],value,Number(row.row??draft.row??1));
        }
      }
    }
  }
  return item;
}
export function chooseIssue(item:ImportItem,issueID:string,action:ImportAction):ImportItem{
  if(item.operation)throw Error('此項已有待確認操作，請先重試或重新審核。');
  const next=structuredClone(item),issue=next.issues.find(i=>i.id===issueID);
  if(!issue||!issue.allowedActions.includes(action))throw Error('此情況不允許這個操作');
  issue.selectedAction=action;if(action==='new_sense')issue.proposedSenseID??=crypto.randomUUID();return next;
}
export function resolveImportItem(item:ImportItem):{draft:DictionaryDraftInput;effect:'write'|'unchanged'|'review'}|null{
  if(!item.context||item.issues.some(i=>!i.selectedAction||!Array.isArray(i.allowedActions)||!i.allowedActions.includes(i.selectedAction)||i.selectedAction==='later'||i.selectedAction==='skip'))return null;
  const d=structuredClone(item.draft);
  for(const issue of item.issues){
    const t=issue.target;if(!t)continue;
    if(issue.selectedAction==='keep'){
      if(t.section==='entry'){if(t.field==='kind')d.kind=issue.existing as DictionaryDraftInput['kind'];else if(t.field==='component_order')d.component_order=issue.existing as string[];else if(t.field==='morpheme_profile')d.morpheme_profile=issue.existing as DictionaryDraftInput['morpheme_profile'];else if(t.field==='word_segments')d.word_segments=issue.existing as DictionaryDraftInput['word_segments'];else d.headword=String(issue.existing);}
      else{
        const rows=d[t.section]??[];const row=rows.find(r=>r.id===t.id);
        if(t.field&&row)row[t.field]=issue.existing??null;
        else {d[t.section]=rows.filter(r=>r.id!==t.id) as never;
          if(t.section==='senses')for(const section of contentSections.filter(s=>s!=='senses'))d[section]=(d[section]??[]).filter(r=>r.sense_id!==t.id);
        }
      }
    }
  }
  for(const issue of item.issues)if(issue.selectedAction==='new_sense'&&issue.target?.id){
    const oldID=issue.target.id,newID=issue.proposedSenseID!;
    const sense=d.senses.find(s=>s.id===oldID);if(sense){sense.id=newID;delete sense.revision;}
    const derivedIds=new Map<string,string>();
    for(const derivation of d.derivations??[])if(derivation.sense_id===oldID){const newDerivationId=issue.proposedChildIDs?.[derivation.id]??crypto.randomUUID();derivedIds.set(derivation.id,newDerivationId);}
    for(const section of contentSections.filter(s=>s!=='senses'))for(const row of d[section]??[])if(row.sense_id===oldID){
      row.sense_id=newID;row.id=derivedIds.get(row.id)??issue.proposedChildIDs?.[row.id]??crypto.randomUUID();delete row.revision;
      if(section==='examples'&&typeof row.derivation_id==='string'&&derivedIds.has(row.derivation_id))row.derivation_id=derivedIds.get(row.derivation_id);
    }
  }
  // Reclassify the resolved patch: only actual incoming differences require a write.
  const remaining=classifyImport(d,item.context);
  const changed=!item.context?.snapshot||remaining.issues.some(i=>i.target);
  return {draft:d,effect:changed?(item.context?.snapshot?.detail.entry.status==='published'?'review':'write'):'unchanged'};
}
export async function inspectDrafts(client:Client,drafts:DictionaryDraftInput[],options:{exchange?:boolean;strictIdentity?:boolean;onProgress?:(done:number,total:number)=>void}={}):Promise<ImportContext[]>{
  const contexts:ImportContext[]=[];
  // Only overlap independent reads. Preserve input order and keep all writes serial.
  const width = options.exchange ? 3 : 1;
  for (let start = 0; start < drafts.length; start += 25 * width) {
    const pages = await Promise.all(
      Array.from({length: Math.min(width, Math.ceil((drafts.length - start) / 25))}, async (_, i) => {
        const offset = start + i * 25;
        const batch = drafts.slice(offset, offset + 25).map(mapDictionaryDraft);
        const {data, error} = await client.rpc(options.exchange ? 'inspect_dictionary_review_context' : 'inspect_dictionary_import', {drafts: batch});
        if (error) throw Error(error.message);
        if (!Array.isArray(data) || data.length !== batch.length) throw Error('Invalid import context response');
        return data;
      }),
    );
    for (const page of pages) {
      contexts.push(...page);
      options.onProgress?.(contexts.length, drafts.length);
    }
  }
  return contexts;
}
export async function buildImportSession(client:Client,owner:string,source:ImportSession['source_type'],drafts:DictionaryDraftInput[],issues:DraftIssue[]=[],sessionID=crypto.randomUUID(),options:{exchange?:boolean;strictIdentity?:boolean;onProgress?:(done:number,total:number)=>void}={}):Promise<ImportSession>{
  const session:ImportSession={id:sessionID,owner_id:owner,source_type:source,preview_at:new Date().toISOString(),items:[]};
  const valid:DictionaryDraftInput[]=[];
  for(const d of drafts){const rows=new Set([d.row??1,...d.senses.map(s=>s.row??d.row??1)]);const errors=[...issues.filter(e=>rows.has(e.row)),...validateDictionaryDraft([d])];
    if(errors.length){const c:ImportContext={snapshot:null,similar:[],identities:{}};const item=classifyImport(d,c,errors);delete item.context;delete item.observed;session.items.push(item);}else valid.push(d);
  }
  if(valid.length){
    let contexts=await inspectDrafts(client,valid,options);
    const matched=new Set<number>();
    const routed=valid.map((original,i)=>{
      const c=contexts[i];
      // Only a not-yet-persisted identity can be redirected. Never move an existing Entry.
      if(options.exchange||c.snapshot||c.similar.length!==1||options.strictIdentity&&!original.proposed_ids?.includes(original.entry_id))return original;
      const d=structuredClone(original),old=d.entry_id;d.entry_id=c.similar[0].id;delete d.revision;
      d.headword=c.similar[0].headword;
      for(const section of contentSections)for(const row of d[section]??[])if(row.entry_id===old)row.entry_id=d.entry_id;
      d.proposed_ids=d.proposed_ids?.filter(id=>id!==old);matched.add(i);return d;
    });
    if(matched.size){
      const redirects=new Map([...matched].map(i=>[valid[i].entry_id,routed[i].entry_id]));
      for(const draft of routed)for(const relation of draft.relations){const target=redirects.get(String(relation.target_entry_id));if(target)relation.target_entry_id=target;}
      contexts=await inspectDrafts(client,routed);
    }
    const reconciled=routed.map((d,i)=>options.exchange?structuredClone(d):reconcileProposedContent(d,contexts[i]));
    const frozen=options.exchange?contexts:await inspectDrafts(client,reconciled);
    const grouped=new Map<string,DictionaryDraftInput[]>();for(const draft of reconciled){const key=entryKey(draft.kind,draft.headword);const list=grouped.get(key)??[];list.push(draft);grouped.set(key,list);}
    for(let i=0;i<reconciled.length;i++){
      // If content changed between inspection and normalization, the frozen revision must agree.
      const d=reconciled[i],c=frozen[i],item=classifyImport(d,c);
      if(!matched.has(i)&&valid[i].revision!==undefined&&valid[i].revision!==c.snapshot?.detail.entry.revision)addIssue(item,'revision_conflict','revision',c.snapshot?.detail.entry.revision,valid[i].revision,'匯入版本較舊；目前差異已依最新版本重新比對，請確認後再採用。',c.snapshot?.detail.entry.status==='draft'?['incoming','skip','later']:['skip','later']);
      if(d.revision!==undefined&&d.revision!==c.snapshot?.detail.entry.revision)addIssue(item,'preview_changed','revision',d.revision,c.snapshot?.detail.entry.revision,'讀取期間內容已改變，請重新審核。',['skip','later']);
      if(matched.has(i))addIssue(item,'matching_entry','entry_id',c.snapshot?.detail.entry.headword,valid[i].headword,'同類同拼寫使用既有 Entry；接受後新增義項，不建立第二詞條。',c.snapshot?.detail.entry.status==='published'?['review','skip','later']:['incoming','skip','later']);
      const duplicates=(grouped.get(entryKey(d.kind,d.headword))??[]).filter(other=>other!==d);
      if(duplicates.length)addIssue(item,'batch_homograph','headword',duplicates.map(x=>x.entry_id),d.headword,'同一批次有多筆指向同一詞條，請合併為單一 Entry 的多個 Sense 後重新預覽。',['skip','later']);
      session.items.push(item);
    }
  }
  for(const item of session.items)item.preview_at=session.preview_at;
  return session;
}
