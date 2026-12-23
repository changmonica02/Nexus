"use client";
import {useState} from 'react';
import {OutlinedField} from '../../components/OutlinedField';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import {semanticDomains} from './semanticDomains';
import {sourceLanguages,type MorphemeProfile} from './morphemeProfile';
const control='w-full min-w-0 min-h-11 rounded border border-[var(--color-border)] bg-transparent p-2 text-sm';
export default function MorphemeProfileEditor({profile,onChange,legacy,nameField}:{nameField:React.ReactNode;profile:MorphemeProfile;onChange:(p:MorphemeProfile)=>void;legacy:boolean}){
 const {language}=usePaginationLanguage(),en=language==='en',label=(zh:string,english:string)=>en?english:zh;
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false);
 const selected=sourceLanguages.find(l=>l[0]===profile.source_language);
 const domain=semanticDomains.find(d=>d.code===profile.semantic_domain);
 return <>
  <div className="grid min-w-0 grid-cols-2 gap-2">{nameField}<OutlinedField className="min-w-0 text-sm" label={label('構詞義項','Root meaning')}><input className={control} value={profile.gloss_zh_tw} onChange={e=>onChange({...profile,gloss_zh_tw:e.target.value})}/></OutlinedField></div>
  <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
   <div className="relative min-w-0 text-sm">
    <label>{label('來源語言','Source language')}</label>
    <button type="button" className={control+' text-left'} aria-expanded={open} onClick={()=>{setOpen(v=>!v);setQuery('');}}>{selected?.[en?2:1]} ▾</button>
    {open&&<div className="absolute z-20 w-full min-w-48 rounded border border-[var(--color-border)] bg-[var(--color-panel-bg)] p-2 shadow-lg">
     <input className={control} aria-label={label('搜尋語言','Search languages')} placeholder={label('搜尋語言','Search languages')} value={query} onChange={e=>setQuery(e.target.value)}/>
     <div className="max-h-56 overflow-y-auto">{sourceLanguages.filter(l=>l.join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(l=><button type="button" className="block w-full rounded p-2 text-left hover:bg-zinc-500/10" key={l[0]} aria-pressed={profile.source_language===l[0]} onClick={()=>{onChange({...profile,source_language:l[0]});setOpen(false);}}>{l[en?2:1]}</button>)}</div>
    </div>}
   </div>
   <OutlinedField className="min-w-0 text-sm" label={label('大分類','Semantic domain')}><select className={control} value={profile.semantic_domain??''} onChange={e=>onChange({...profile,semantic_domain:e.target.value||null,semantic_subdomain:null})}><option value="">{label('未分類','Unclassified')}</option>{semanticDomains.map(d=><option key={d.code} value={d.code}>{en?d.en:d.zh}</option>)}</select></OutlinedField>
   <OutlinedField className="min-w-0 text-sm" label={label('小分類','Subdomain')}><select className={control} disabled={!domain} value={profile.semantic_subdomain??''} onChange={e=>onChange({...profile,semantic_subdomain:e.target.value||null})}><option value="">{label('未分類','Unclassified')}</option>{domain?.children.map(c=><option key={c[0]} value={c[0]}>{c[en?2:1]}</option>)}</select></OutlinedField>
  </div>
  {legacy&&<p className="text-xs opacity-70">{label('舊分類及衍生義項仍保留；設定上層資料後以新分類為準。','Legacy categories and meanings are retained; the new category takes precedence when saved.')}</p>}
 </>;
}
