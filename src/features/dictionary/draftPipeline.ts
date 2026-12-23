import {validateMorphemeProfile,type MorphemeProfile} from './morphemeProfile';
import {validateMorphemeSenseFields} from './morphemeContract';
import {cleanPronunciation} from './retiredPronunciation';
import {validateWordSegments,type WordSegment} from './wordSegments';
import {mergeCoreConcepts} from './coreConcept';
import {compositionRow} from './composition';
import {validateSenseExtensions,type DerivationRow,type BilingualExampleRow} from './senseDerivations';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Bundle, BundleResult} from './adminImport';
import type {DictionaryKind} from './dictionary';

export type DraftRow = Record<string, unknown> & {id:string};
/** Current content model shared by the editor, exchange and Review. */
export interface DictionaryDraftInput {
  morpheme_profile?:MorphemeProfile|null;
  word_segments?:WordSegment[]|null;
  kind:DictionaryKind; entry_id:string; headword:string; revision?:number;
  senses:(DraftRow & {part_of_speech:string|null;gloss_zh_tw:string;row?:number})[];
  pronunciations?:DraftRow[];
  etymologies:DraftRow[]; learning_notes:DraftRow[]; relations:DraftRow[];
  examples:DraftRow[]; derivations?:DraftRow[]; public_notes?:DraftRow[];
  component_order?:string[]; row?:number; proposed_ids?:string[];
}
export interface DraftIssue {row:number;field:string;kind:string;error:string}
export class DraftValidationError extends Error {
  constructor(public issues:DraftIssue[]){super(issues.map(i=>`第 ${i.row} 列 · 類型：${i.kind} · 欄位：${i.field} · 錯誤：${i.error}`).join('\n'));}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Old exchange files may contain sources; never carry morpheme sources into a write. */
export function cleanMorphemeDraft<T extends DictionaryDraftInput>(d:T):T {
  if(d.kind==='word')return d;
  return {...d,etymologies:d.etymologies.map(r=>({...r,data_source:''}))};
}
export function validateDictionaryDraft(drafts:DictionaryDraftInput[]):DraftIssue[]{
  const errors:DraftIssue[]=[],seen=new Set<string>();
  for(const d of drafts){
    const issue=(field:string,error:string,row=d.row??1)=>errors.push({row,field,kind:d.kind,error});
    if('inflections' in (d as unknown as Record<string,unknown>)&&(d as unknown as Record<string,unknown>).inflections!==undefined)issue('inflections','獨立詞形已退役，請移除舊欄位；不再寫入資料庫。');
    if(Array.isArray((d as unknown as Record<string,unknown>).lexical_annotations)&&((d as unknown as Record<string,unknown>).lexical_annotations as unknown[]).length)issue('lexical_annotations','此舊欄位已移除；請備份原檔並重新比對，不會自動轉為詞形。');
    if(!['word','prefix','root','suffix'].includes(d.kind))issue('kind','必須是 word / prefix / root');
    if(!uuid.test(d.entry_id))issue('entry_id','必須為 UUID');
    if(seen.has(d.entry_id))issue('entry_id','重複 ID');seen.add(d.entry_id);
    if(!d.headword?.trim())issue('headword','必填');
    if(!validateMorphemeProfile(d.morpheme_profile,d.kind))issue('morpheme_profile','構詞基本資料無效');
    const segmentIssue=validateWordSegments(d.word_segments,d.headword,d.kind,d.relations);if(segmentIssue)issue('word_segments',segmentIssue);
    if(d.kind==='word'){
      if(!d.senses.length)issue('senses','單詞至少需要一個義項');
      for(const [field,rows] of [['pronunciations',d.pronunciations??[]],['learning_notes',d.learning_notes],['etymologies',d.etymologies]] as const)
        if(rows.length>1)issue(field,'單詞的讀音、記憶法及詞源皆最多一筆');
    }
    if(d.kind!=='word'){
      const scopes=new Set<unknown>();
      for(const note of d.etymologies){
        if(typeof note.body!=='string'||!note.body.trim())issue('etymologies','筆記不得為空，清空時請移除資料列');
        if(note.sense_id!=null){if(scopes.has(note.sense_id))issue('etymologies','每組衍生構詞最多一筆筆記');scopes.add(note.sense_id);}
      }
    }
    for(const s of d.senses){
      const morphIssue=validateMorphemeSenseFields(s);if(morphIssue)issue('senses',morphIssue,s.row);
      if(d.kind==='word'&&!s.gloss_zh_tw?.trim())issue('gloss_zh_tw','必填',s.row);
      if(d.kind==='word'&&!s.part_of_speech?.trim())issue('part_of_speech','Word 必須提供 part_of_speech',s.row);
      if(d.kind!=='word'&&s.part_of_speech)issue('part_of_speech','Prefix / Root 必須留空',s.row);
    }
    if(d.public_notes!==undefined){
      if(d.kind!=='word'||d.public_notes.length>1)issue('public_notes','公共筆記僅適用 Word，且每個詞條限一筆');
      for(const note of d.public_notes)if(typeof note.body!=='string'||!note.body.trim()||note.body.length>100000||note.entry_id!==undefined&&note.entry_id!==d.entry_id)issue('public_notes','公共筆記內容或所屬詞條無效');
    }
    if(d.kind==='word'&&d.examples.length>0&&d.derivations===undefined)issue('derivations','Word 例句必須提供衍生意思清單');
    if(d.kind!=='word'&&d.examples.length)issue('examples','構詞例詞欄位已退役；只接受 Word 衍生義例句');
    if(d.examples.some(r=>!r.derivation_id))issue('examples','舊版未連結衍生意思的例句已不支援');
    if(d.derivations!==undefined){
      for(const error of validateSenseExtensions(d.senses,d.derivations as DerivationRow[],d.examples as BilingualExampleRow[]))issue('derivations',error);
    }
    for(const [field,rows] of Object.entries({public_notes:d.public_notes??[],derivations:d.derivations??[],pronunciations:d.pronunciations??[],senses:d.senses,etymologies:d.etymologies,learning_notes:d.learning_notes,relations:d.relations,examples:d.examples}))for(const r of rows){
      if(!uuid.test(r.id))issue(field,'ID 必須為 UUID');
      if(seen.has(r.id))issue(field,'重複 ID');seen.add(r.id);
      if(['source_id','citation','license','level'].some(k=>k in r))issue(field,'不接受來源授權或 Study level 欄位');
      if(field==='examples'){
        if(typeof r.body!=='string'||(!r.body.trim()&&!(r.derivation_id&&typeof r.translation_zh_tw==='string'&&r.translation_zh_tw.trim())))issue(field,'內容必填');
        if(r.sort_order!==undefined&&(!Number.isSafeInteger(r.sort_order)||Number(r.sort_order)<0))issue(field,'排序必須為非負整數');
      }
      if(field==='etymologies'&&('verification' in r||'verification_note' in r))issue(field,'審核狀態欄位已移除；來源請使用 data_source。');
      if(field==='relations'){
        if(!uuid.test(String(r.target_entry_id))||!uuid.test(String(r.target_sense_id)))issue(field,'請選擇有效的詞條與義項');
        if(r.target_entry_id===d.entry_id)issue(field,'不可連結自身');
        const duplicates=d.relations.filter(x=>(x.sense_id??null)===(r.sense_id??null)&&x.target_sense_id===r.target_sense_id);
        // Existing legacy rows can differ only by retired metadata. Preserve their IDs; SQL rejects new/moved duplicates.
        if(duplicates.length>1&&duplicates.some(x=>!x.revision))issue(field,'重複構詞關聯');
      }
      if(field==='pronunciations'){
        if(typeof r.ipa!=='string'||!r.ipa.trim())issue(field,'ipa 必填');
        if(r.sort_order!==undefined&&(!Number.isSafeInteger(r.sort_order)||Number(r.sort_order)<0))issue(field,'排序必須為非負整數');
      }
      if(field==='learning_notes'&&d.kind!=='word'&&!r.sense_id)issue(field,'構詞概念必須隸屬個別義項');
      if(r.sense_id==='')issue(field,'請選擇適用義項或明確指定詞條共用');
      if(r.sense_id&&!d.senses.some(s=>s.id===r.sense_id))issue(field,'無效的所屬義項');
    }
  }
  return errors;
}
const strip=(r:Record<string,unknown>)=>Object.fromEntries(Object.entries(r).filter(([k])=>!['updated_at','published_at','status','row','category'].includes(k)));
export function draftsFromBundle(bundle:Bundle):DictionaryDraftInput[]{
  return (bundle.dictionary_entries??[]).map(e=>{
    const rows=(table:string)=>(bundle[table]??[]).filter(r=>r.entry_id===e.id).map(r=>strip(r) as DraftRow);
    return {kind:e.kind as DictionaryKind,entry_id:String(e.id),headword:String(e.headword),...(e.morpheme_profile!==undefined?{morpheme_profile:e.morpheme_profile as MorphemeProfile|null}:{}),...(e.word_segments!==undefined?{word_segments:e.word_segments as WordSegment[]|null}:{}),...(e.revision!==undefined?{revision:Number(e.revision)}:{}),
      senses:rows('dictionary_senses').map(s=>({...s,part_of_speech:s.part_of_speech as string|null,gloss_zh_tw:String(s.gloss_zh_tw)})),
      ...(e.kind==='word'&&bundle.dictionary_public_notes?{public_notes:rows('dictionary_public_notes')}:{}),
      ...(e.kind==='word'&&bundle.dictionary_sense_derivations?{derivations:rows('dictionary_sense_derivations')}:{}),
      pronunciations:rows('dictionary_pronunciations'),etymologies:rows('dictionary_etymologies').map(r=>e.kind==='word'?r:{...r,data_source:''}),learning_notes:mergeCoreConcepts(rows('dictionary_learning_notes')),relations:rows('dictionary_relations').map(compositionRow),examples:rows('dictionary_examples')};
  });
}
export function mapDictionaryDraft(d:DictionaryDraftInput){
  d=cleanMorphemeDraft(d);
  const own=(rows:DraftRow[])=>rows.map(r=>({...strip(r),entry_id:d.entry_id}));
  const bundle:Bundle={dictionary_entries:[{id:d.entry_id,kind:d.kind,headword:d.headword,...(d.morpheme_profile!==undefined?{morpheme_profile:d.morpheme_profile}:{}),...(d.word_segments!==undefined?{word_segments:d.word_segments}:{}),...(d.revision?{revision:d.revision}:{})}],dictionary_senses:own(d.senses),dictionary_relations:own(d.relations.map(compositionRow)),dictionary_etymologies:own(d.etymologies),dictionary_learning_notes:own(d.learning_notes)};
  return {...(d.component_order!==undefined?{component_order:d.component_order}:{}),origin:{row:d.row??1,kind:d.kind},bundle,
    ...(d.public_notes!==undefined?{public_notes:own(d.public_notes)}:{}),
    ...(d.derivations!==undefined?{derivations:own(d.derivations)}:{}),
    pronunciations:own(d.pronunciations??[]).map(cleanPronunciation),examples:own(d.examples)};
}
type Client=Pick<SupabaseClient,'rpc'>;
/** Resolve explicit IDs only. Freeze revisions in the candidate used by preview and apply. */
export async function prepareDictionaryDrafts(client:Client,drafts:DictionaryDraftInput[]){
  for(const d of drafts){
    const {data,error}=await client.rpc('get_dictionary_entry',{entry_uuid:d.entry_id});
    if(error)throw new Error(error.message);if(!data)continue;
    if(data.entry.kind!==d.kind&&(data.entry.kind==='word'||d.kind==='word'))throw new DraftValidationError([{row:d.row??1,kind:d.kind,field:'kind',error:'既有詞條類型不可修改'}]);
    if(data.entry.status==='published')throw new DraftValidationError([{row:d.row??1,kind:d.kind,field:'entry_id',error:'Published 不可直接覆蓋，請建立 Review Draft 並人工核准'}]);
    if(d.revision!==undefined&&d.revision!==data.entry.revision)throw new Error('Revision conflict');
    d.revision=data.entry.revision;
    for(const [field,table] of [['public_notes','public_notes'],['derivations','derivations'],['pronunciations','pronunciations'],['senses','senses'],['etymologies','etymologies'],['learning_notes','learning_notes'],['relations','relations'],['examples','examples']] as const){
      for(const row of d[field]??[]){const old=data[table]?.find((r:DraftRow)=>r.id===row.id);if(old)row.revision=old.revision;}
    }
  }
  return drafts;
}
export async function saveDictionaryDraft(client:Client,drafts:DictionaryDraftInput[],preview=false,allowEdits=false,ai?:Record<string,unknown>,replaceEditorChildren=false):Promise<BundleResult>{
  const errors=validateDictionaryDraft(drafts);if(errors.length)throw new DraftValidationError(errors);
  const {data,error}=await client.rpc('apply_dictionary_drafts',{drafts:drafts.map(d=>({...mapDictionaryDraft(d),...(ai?{ai}:{}),...(replaceEditorChildren?{component_order:d.relations.map(r=>r.id),...(d.revision?{replace_editor_children:true}:{})}:{})})),preview,allow_edits:allowEdits});
  if(error){
    if(error.message.includes('dictionary_entries_unique_kind_headword'))throw new Error('同類同拼寫已有詞條，請開啟既有 Entry 新增義項，或重新產生匯入審核。');
    let origin:unknown;try{origin=JSON.parse(error.details??'');}catch{}
    if(origin&&typeof origin==='object'&&'row' in origin&&'kind' in origin)throw new DraftValidationError([{row:Number(origin.row),kind:String(origin.kind),field:'draft',error:error.message}]);
    throw new Error(error.message);
  }return data as BundleResult;
}
export const previewDictionaryDraft=(client:Client,drafts:DictionaryDraftInput[],allowEdits=false)=>saveDictionaryDraft(client,drafts,true,allowEdits);
