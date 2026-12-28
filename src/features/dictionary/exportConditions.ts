import {isSkippedWordHint} from './wordSegments';
import type { DictionaryDetail } from './dictionary';
import type { ExchangeRecord, ExchangeV3Review } from './dictionaryExchange';
import { effectiveMorphemeProfile, sourceLanguages } from './morphemeProfile';
import { semanticDomains } from './semanticDomains';

export const exportKinds = ['word','prefix','root','suffix'];
const textOps = ['present','missing','contains','notContains','equals','notEquals'] as const;
const multiOps = [...textOps,'partial','allMissing'] as const;
const categoryOps = ['present','missing','equals','notEquals'] as const;
const completenessOps = ['complete','incomplete'] as const;
const collectionOps = ['present','missing'] as const;
const linkOps = ['linked','unlinked','partial'] as const;
export type ExportOperator = typeof multiOps[number] | typeof linkOps[number] | typeof completenessOps[number];
export type ExportRule = {id:number;field:ExportField;op:ExportOperator;value:string};
export type ExportLogic = 'and'|'or';
const field = (zh:string,en:string,ops:readonly ExportOperator[])=>({zh,en,ops});
export const exportGroups = [
 {kind:'all',zh:'共用資料',en:'Common',fields:{
  name:field('詞條名稱','Entry name',textOps),
  revisionFlag:field('修訂標記','Revision flag',collectionOps),
  revisionNote:field('修訂筆記（補充說明）','Revision note',collectionOps),
 }},
 {kind:'word',zh:'單字',en:'Word',fields:{
  pos:field('詞性','Part of speech',categoryOps),
  meaning:field('中文義項','Chinese meaning',multiOps),
  ipa:field('讀音（IPA）','Pronunciation (IPA)',textOps),
  split:field('構詞拆分','Word decomposition',collectionOps),
  hint:field('構詞提示','Component hint',multiOps),
  links:field('構詞關聯','Component links',linkOps),
  derivedMeaning:field('衍生意思','Derived meaning',multiOps),
  example:field('英文例句','English example',completenessOps),
  translation:field('中文翻譯','Chinese translation',completenessOps),
  etymology:field('詞源','Etymology',textOps),
  memory:field('記憶法','Mnemonic',textOps),
  note:field('筆記','Note',textOps),
 }},
 {kind:'morph',zh:'構詞基本資料',en:'Morpheme profile',fields:{
  rootMeaning:field('構詞義項','Root meaning',textOps),
  language:field('來源語言','Source language',categoryOps),
  domain:field('大分類','Semantic domain',categoryOps),
  subdomain:field('小分類','Subdomain',categoryOps),
 }},
 {kind:'morph',zh:'衍生構詞',en:'Derived forms',fields:{
  derived:field('衍生構詞','Derived forms',collectionOps),
  form:field('衍生構詞字形','Derived form spelling',multiOps),
  derivedGloss:field('衍生構詞義項','Derived form meaning',multiOps),
  derivedNote:field('衍生構詞筆記','Derived form note',multiOps),
  derivedLinks:field('衍生構詞連結單字','Linked words',linkOps),
 }},
] as const;
type Keys<T> = T extends {fields:infer F}?keyof F:never;
export type ExportField = Keys<typeof exportGroups[number]>;
export const exportFields = Object.assign({},...exportGroups.map(g=>g.fields)) as Record<ExportField,ReturnType<typeof field>>;
export const operatorLabels:Record<ExportOperator,[string,string]> = {
 complete:['資料完整','Complete'],incomplete:['缺少資料','Missing data'],
 present:['有資料','Has content'],missing:['無資料','No content'],contains:['包含','Contains'],notContains:['不包含','Does not contain'],equals:['等於','Equals'],notEquals:['不等於','Does not equal'],partial:['部分缺少','Partially missing'],allMissing:['全部缺少','All missing'],linked:['已建立','All linked'],unlinked:['未建立','None linked'],
};
export const requiresValue = (op:ExportOperator)=>['contains','notContains','equals','notEquals'].includes(op);
export function availableGroups(kinds:readonly string[]){
 return exportGroups.filter(g=>kinds.length>0&&(g.kind==='all'||(g.kind==='word'?kinds.includes('word'):kinds.some(k=>k!=='word'))));
}
const clean=(value:unknown)=>typeof value==='string'?value.trim().toLocaleLowerCase():'';
const has=(value:unknown)=>clean(value)!=='';
const linkedKey=(entry:string,sense:string)=>entry+':'+sense;
export function publishedWordLinks(records:readonly ExchangeRecord[]){
 const links=new Set<string>();
 for(const r of records){const d=r.snapshot?.detail;if(d?.entry.kind==='word'&&d.entry.status==='published')for(const rel of d.relations)links.add(linkedKey(rel.target_entry_id,rel.target_sense_id));}
 return links;
}
export function fieldValues(d:DictionaryDetail,f:ExportField,reverse:ReadonlySet<string>,review?:ExchangeV3Review):unknown[]{
 const segments=d.entry.word_segments??[], senses=d.senses, profile=()=>effectiveMorphemeProfile(d.entry.morpheme_profile,senses.map(s=>({...s})));
 const pairs=(key:'body'|'translation_zh_tw')=>(d.derivations??[]).map(v=>(d.examples??[]).filter(e=>e.derivation_id===v.id).map(e=>e[key]).filter(has).join('\n'));
 switch(f){
  case 'name':return [d.entry.headword];
  case 'revisionFlag':return review?.marked?['marked']:[];
  case 'revisionNote':return review?.marked?[review.note]:[];
  case 'pos':return senses.map(s=>s.part_of_speech);
  case 'meaning':return senses.map(s=>s.gloss_zh_tw);
  case 'ipa':return (d.pronunciations??[]).map(p=>p.ipa);
  case 'split':return (segments.length>1||(segments.length===1&&isSkippedWordHint(segments[0].hint)))?segments.map(s=>s.text):[];
  case 'hint':return segments.map(s=>s.hint);
  case 'links':return segments.filter(s=>!isSkippedWordHint(s.hint)).map(s=>d.relations.some(r=>r.id===s.relation_id)?'linked':'');
  case 'derivedMeaning':return (d.derivations??[]).map(s=>s.gloss_zh_tw);
  case 'example':return pairs('body');
  case 'translation':return pairs('translation_zh_tw');
  case 'etymology':return d.etymologies.map(e=>e.body);
  case 'memory':return d.learning_notes.map(n=>n.body);
  case 'note':return (d.public_notes??[]).map(n=>n.body);
  case 'rootMeaning':return [profile().gloss_zh_tw];
  case 'language':return [profile().source_language];
  case 'domain':return [profile().semantic_domain];
  case 'subdomain':return [profile().semantic_subdomain];
  case 'derived':return senses.map(s=>s.id);
  case 'form':return senses.flatMap(s=>s.variants?.length?s.variants.map(v=>v.form):['']);
  case 'derivedGloss':return senses.map(s=>s.gloss_zh_tw);
  case 'derivedNote':return senses.map(s=>d.etymologies.filter(e=>e.sense_id===s.id).map(e=>e.body).filter(has).join('\n'));
  case 'derivedLinks':return senses.map(s=>reverse.has(linkedKey(d.entry.id,s.id))?'linked':'');
 }
}
export function matchesExportRule(d:DictionaryDetail,rule:ExportRule,reverse:ReadonlySet<string>,review?:ExchangeV3Review){
 if(!availableGroups([d.entry.kind]).some(g=>Object.hasOwn(g.fields,rule.field)))return false;
 const values=fieldValues(d,rule.field,reverse,review).map(clean);
 const populated=values.filter(v=>v!==''&&!(rule.field==='language'&&v==='unknown'));
 const n=populated.length, value=clean(rule.value);
 switch(rule.op){
  case 'complete':return values.length>0&&n===values.length;
  case 'incomplete':return values.length===0||n<values.length;
  case 'present':return n>0;
  case 'missing':return n===0;
  case 'partial':return n>0&&n<values.length;
  case 'allMissing':return values.length>0&&n===0;
  case 'linked':return values.length>0&&n===values.length;
  case 'unlinked':return values.length>0&&n===0;
  case 'contains':return !!value&&values.some(v=>v.includes(value));
  case 'notContains':return !!value&&n>0&&!values.some(v=>v.includes(value));
  case 'equals':return !!value&&values.some(v=>v===value);
  case 'notEquals':return !!value&&n>0&&!values.some(v=>v===value);
 }
}
export function selectExportRecords(records:readonly ExchangeRecord[],kinds:readonly string[],rules:readonly ExportRule[],logic:ExportLogic,reviews?:ReadonlyMap<string,ExchangeV3Review>){
 const reverse=rules.some(r=>r.field==='derivedLinks')?publishedWordLinks(records):new Set<string>();
 return records.filter(r=>{
  const d=r.snapshot?.detail;
  if(!d||d.entry.status!=='published'||!kinds.includes(d.entry.kind))return false;
  return !rules.length||(logic==='and'?rules.every(rule=>matchesExportRule(d,rule,reverse,reviews?.get(d.entry.id))):rules.some(rule=>matchesExportRule(d,rule,reverse,reviews?.get(d.entry.id))));
 });
}
/** The existing marked-entry shortcut is safe only when every candidate must be marked. */
export function usesMarkedCandidates(rules:readonly ExportRule[],logic:ExportLogic){
 if(!rules.length||rules.some(r=>r.field!=='revisionFlag'&&r.field!=='revisionNote'))return false;
 return logic==='and'?rules.some(r=>r.op==='present'):rules.every(r=>r.op==='present');
}
export function filterOptions(f:ExportField,records:readonly ExchangeRecord[],en:boolean,rules:readonly ExportRule[]=[],logic:ExportLogic='or'):{value:string;label:string}[]|null{
 if(f==='language')return sourceLanguages.map(l=>({value:l[0],label:l[en?2:1]}));
 if(f==='domain')return semanticDomains.map(d=>({value:d.code,label:en?d.en:d.zh}));
 if(f==='subdomain')return semanticDomains.filter(d=>logic!=='and'||rules.every(r=>r.field!=='domain'||r.op!=='equals'||!r.value||r.value===d.code)).flatMap(d=>d.children.map(c=>({value:c[0],label:(en?d.en:d.zh)+' / '+c[en?2:1]})));
 // Word editor accepts free-text POS; offer actual existing values, not invented enums.
 if(f==='pos')return [...new Set(records.flatMap(r=>r.snapshot?.detail.entry.kind==='word'?r.snapshot.detail.senses.map(s=>s.part_of_speech??'').filter(has):[]))].sort().map(v=>({value:v,label:v}));
 return null;
}

/** Clear only incompatible selected subdomains when the AND constraints change. */
export function reconcileCategoryRules(rules:ExportRule[],logic:ExportLogic):ExportRule[]{
 const allowed=filterOptions('subdomain',[],false,rules,logic)!;
 return rules.map(r=>r.field==='subdomain'&&requiresValue(r.op)&&r.value&&!allowed.some(o=>o.value===r.value)?{...r,value:''}:r);
}
