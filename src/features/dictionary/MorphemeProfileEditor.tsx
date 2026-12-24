"use client";
import {useEffect,useRef,useState} from 'react';
import {ChevronsUpDown} from 'lucide-react';
import {OutlinedField} from '../../components/OutlinedField';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import {semanticDomains} from './semanticDomains';
import {sourceLanguages,type MorphemeProfile} from './morphemeProfile';
const control='w-full min-w-0 min-h-11 rounded-lg border border-transparent bg-zinc-500/5 focus:border-[var(--color-border)] p-2 text-sm';
export default function MorphemeProfileEditor({profile,onChange,nameField,kindField}:{nameField:React.ReactNode;kindField:React.ReactNode;profile:MorphemeProfile;onChange:(p:MorphemeProfile)=>void}){
 const {language}=usePaginationLanguage(),en=language==='en',label=(zh:string,english:string)=>en?english:zh;
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false);
 const menu=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const outside=(event:PointerEvent)=>{if(!menu.current?.contains(event.target as Node))setOpen(false);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[open]);
 const selected=sourceLanguages.find(l=>l[0]===profile.source_language);
 const domain=semanticDomains.find(d=>d.code===profile.semantic_domain);
 return <div className="@container"><div className="grid min-w-0 grid-cols-1 gap-x-2 gap-y-3 @min-[560px]:grid-cols-2 @min-[1000px]:grid-cols-3">{nameField}<OutlinedField className="min-w-0 text-sm" label={label('構詞義項','Root meaning')}><input aria-label={label('構詞義項','Root meaning')} className={control} value={profile.gloss_zh_tw} onChange={e=>onChange({...profile,gloss_zh_tw:e.target.value})}/></OutlinedField>
   <div ref={menu} className="relative min-w-0 text-sm">
    <OutlinedField className="min-w-0" label={label('來源語言','Source language')}><button type="button" className="flex w-full min-w-0 min-h-12 items-center justify-between rounded-lg border border-transparent bg-zinc-500/5 px-[.8rem] py-[.65rem] text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#458ac9]" aria-label={label('來源語言','Source language')} aria-expanded={open} onClick={()=>{setOpen(v=>!v);setQuery('');}}><span>{selected?.[en?2:1]}</span><ChevronsUpDown size={14} aria-hidden="true" className="shrink-0"/></button></OutlinedField>
    {open&&<div className="absolute z-20 w-full min-w-48 rounded border border-[var(--color-border)] bg-[var(--color-panel-bg)] p-2 shadow-lg">
     <OutlinedField label={label('搜尋語言','Search languages')}><input className={control} aria-label={label('搜尋語言','Search languages')} value={query} onChange={e=>setQuery(e.target.value)}/></OutlinedField>
     <div className="max-h-56 overflow-y-auto">{sourceLanguages.filter(l=>l.join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(l=><button type="button" className="block w-full rounded p-2 text-left hover:bg-zinc-500/10" key={l[0]} aria-pressed={profile.source_language===l[0]} onClick={()=>{onChange({...profile,source_language:l[0]});setOpen(false);}}>{l[en?2:1]}</button>)}</div>
    </div>}
   </div>
   {kindField}
   <OutlinedField className="min-w-0 text-sm" label={label('大分類','Semantic domain')}><select aria-label={label('大分類','Semantic domain')} className={control} value={profile.semantic_domain??''} onChange={e=>onChange({...profile,semantic_domain:e.target.value||null,semantic_subdomain:null})}><option value="">{label('未分類','Unclassified')}</option>{semanticDomains.map(d=><option key={d.code} value={d.code}>{en?d.en:d.zh}</option>)}</select></OutlinedField>
   <OutlinedField className="min-w-0 text-sm" label={label('小分類','Subdomain')}><select aria-label={label('小分類','Subdomain')} className={control} disabled={!domain} value={profile.semantic_subdomain??''} onChange={e=>onChange({...profile,semantic_subdomain:e.target.value||null})}><option value="">{label('未分類','Unclassified')}</option>{domain?.children.map(c=><option key={c[0]} value={c[0]}>{c[en?2:1]}</option>)}</select></OutlinedField>
 </div></div>;
}
