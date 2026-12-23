"use client";
import {useRef,useState,type ReactNode} from 'react';
import {OutlinedField} from '../../components/OutlinedField';
import type {MorphemeSenseFields,MorphemeVariant} from './morphemeContract';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import AutoTextarea from './AutoTextarea';
import FeatureIcon from '../../components/FeatureIcon';
const control='w-full min-w-0 min-h-11 rounded-lg border border-[var(--color-border)] bg-transparent p-2 text-sm';
const button='flex size-9 shrink-0 items-center justify-center rounded hover:bg-zinc-500/10 disabled:opacity-40';
type History={id:string;body:unknown;data_source?:unknown};

/** Match unchanged forms before reusing identities for renamed forms, even across reordering.
 * The focus snapshot also survives temporary empty text while replacing a form. */
function reconcileForms(current:MorphemeVariant[],original:MorphemeVariant[],text:string):MorphemeVariant[]{
 const forms=text.split('/').map(s=>s.trim()).filter(Boolean);
 const pool=[...original.map(v=>current.find(r=>r.id===v.id)??v),...current.filter(v=>!original.some(r=>r.id===v.id))];
 const used=new Set<string>();
 const matches=forms.map(form=>{const row=original.find(v=>v.form===form&&!used.has(v.id))??pool.find(v=>v.form===form&&!used.has(v.id));if(row)used.add(row.id);return row;});
 return forms.map((form,i)=>{
  const previous=matches[i]??pool.find(v=>!used.has(v.id));
  if(previous){used.add(previous.id);return {...previous,form};}
  return {id:crypto.randomUUID(),form,condition:''};
 });
}
export default function MorphemeSenseEditor({sense,histories,onChange,onVariants,onHistory,onAddHistory,onRemoveHistory,onRemove,children}:{sense:{id:string;gloss_zh_tw:string}&MorphemeSenseFields;histories:History[];onChange:(patch:Record<string,unknown>)=>void;onVariants:(change:(rows:MorphemeVariant[])=>MorphemeVariant[])=>void;onHistory:(id:string,patch:Record<string,unknown>)=>void;onAddHistory:(body?:string)=>void;onRemoveHistory:(id:string)=>void;onRemove:()=>void;children?:ReactNode}){
 const {language}=usePaginationLanguage(),en=language==='en',label=(zh:string,english:string)=>en?english:zh;
 const variants=sense.variants??[];
 const snapshot=useRef<MorphemeVariant[]>([]);
 const [input,setInput]=useState<string|null>(null);
 const update=(id:string,patch:Partial<MorphemeVariant>)=>onVariants(rows=>rows.map(v=>v.id===id?{...v,...patch}:v));
 const notes: (History|null)[]=histories.length?histories:[null];
 return <section data-morpheme-sense={sense.id} className="@container min-w-0 space-y-2 rounded-lg border border-[var(--color-border)] p-3">
  <div className="flex min-w-0 items-start gap-1">
   <div className="grid min-w-0 flex-1 grid-cols-1 gap-x-2 gap-y-1 @min-[480px]:grid-cols-2">
    <OutlinedField className="min-w-0 text-sm" label={label('字形','Form')}><input aria-label={label('字形','Form')} className={control} value={input??variants.map(v=>v.form).join(' / ')} placeholder={label('字形一 / 字形二','Form 1 / Form 2')} onFocus={()=>{snapshot.current=variants.map(v=>({...v}));setInput(variants.map(v=>v.form).join(' / '));}} onChange={e=>{const value=e.target.value;setInput(value);const next=reconcileForms(variants,snapshot.current,value);onVariants(()=>next);}} onBlur={()=>setInput(null)}/></OutlinedField>
    <OutlinedField className="min-w-0 text-sm" label={label('義項','Meaning')}><input aria-label={label('義項','Meaning')} className={control} value={sense.gloss_zh_tw} onChange={e=>onChange({gloss_zh_tw:e.target.value})}/></OutlinedField>
   </div>
   <button type="button" className={button+' mt-2'} aria-label={label('刪除衍生構詞','Delete derived form')} onClick={onRemove}><FeatureIcon feature="delete" size={16}/></button>
  </div>
  {variants.some(v=>v.condition)&&<details className="text-sm"><summary className="cursor-pointer text-xs opacity-70">{label('既有字形筆記','Existing form notes')}</summary>{variants.filter(v=>v.condition).map(v=><OutlinedField key={v.id} label={v.form+' · '+label('字形筆記','Form note')}><input className={control} value={v.condition} onChange={e=>update(v.id,{condition:e.target.value})}/></OutlinedField>)}</details>}
  {notes.map((h,i)=><div key={i===0?'primary':h!.id} className="flex min-w-0 items-start gap-1"><div className="min-w-0 flex-1 space-y-1">
   <OutlinedField label={label('筆記（選填）','Note (optional)')}><AutoTextarea aria-label={label('筆記','Note')} placeholder=" " className={control} value={String(h?.body??'')} onChange={e=>h?onHistory(h.id,{body:e.target.value}):onAddHistory(e.target.value)}/></OutlinedField>
   {h&&<details><summary className="cursor-pointer text-xs opacity-70">{label('資料來源','Data source')}</summary><OutlinedField label={label('資料來源','Data source')}><AutoTextarea placeholder=" " aria-label={label('資料來源','Data source')} className={control} value={String(h.data_source??'')} onChange={e=>onHistory(h.id,{data_source:e.target.value})}/></OutlinedField></details>}
  </div>{h&&<button type="button" className={button+' mt-2'} aria-label={label('刪除筆記','Delete note')} onClick={()=>onRemoveHistory(h.id)}><FeatureIcon feature="delete" size={16}/></button>}</div>)}
  {histories.length>0&&<button type="button" className="rounded px-2 py-1 text-xs hover:bg-zinc-500/10" onClick={()=>onAddHistory()}>{label('＋新增筆記','＋ Add note')}</button>}
  {children}
 </section>;
}
