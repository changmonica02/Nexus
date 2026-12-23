"use client";
import {OutlinedField} from "../../components/OutlinedField";
import {useEffect,useRef,useState} from 'react';
import {Search,SlidersHorizontal} from 'lucide-react';
import {semanticDomains} from './semanticDomains';
import {morphemeKinds,type CatalogFilter} from './catalog';
import {sourceLanguages} from './morphemeProfile';
import {usePaginationLanguage} from '../../lib/LanguageContext';

const focus='focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-text)]';
const categoryButton='min-h-9 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm transition-colors hover:bg-[var(--color-panel-bg)] '+focus;
const control='min-h-11 w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 text-sm';

export default function DictionaryCatalogNavigation({filter,onChange,sourceLanguageFilter=false}:{filter:CatalogFilter;onChange:(next:CatalogFilter)=>void;sourceLanguageFilter?:boolean}){
 const {language}=usePaginationLanguage(),en=language==='en',text=(zh:string,english:string)=>en?english:zh;
 const [input,setInput]=useState(filter.query),[expanded,setExpanded]=useState(false);
 useEffect(()=>setInput(filter.query),[filter.query]);
 const composing=useRef(false),filterMenu=useRef<HTMLDivElement>(null),filterButton=useRef<HTMLButtonElement>(null);
 const selected=semanticDomains.find(d=>d.code===filter.domain);
 const hasKinds=filter.scope==='morpheme',hasSubdomains=!!selected?.children.length;
 const showFilters=hasKinds||hasSubdomains;
 const activeCount=Number(hasKinds&&filter.kinds.length!==morphemeKinds.length)+Number(!!filter.subdomain)+Number(!!filter.sourceLanguage);
 useEffect(()=>{setExpanded(false);},[filter.scope]);
 useEffect(()=>{if(!showFilters)setExpanded(false);},[showFilters]);
 useEffect(()=>{if(!expanded)return;const outside=(event:PointerEvent)=>{if(!filterMenu.current?.contains(event.target as Node))setExpanded(false);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setExpanded(false);filterButton.current?.focus();}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[expanded]);
 const update=(patch:Partial<CatalogFilter>)=>{if(!composing.current)onChange({...filter,query:input.trim(),...patch});};
 const scopeChange=(scope:CatalogFilter['scope'])=>update({scope,kinds:[...morphemeKinds],domain:null,subdomain:null,sourceLanguage:undefined});
 const languageLabel=sourceLanguages.find(l=>l[0]===filter.sourceLanguage);
 const subdomainLabel=selected?.children.find(c=>c[0]===filter.subdomain);
 const filterLabels=[hasKinds&&filter.kinds.length!==morphemeKinds.length?filter.kinds.map(k=>k==='prefix'?text('字首','Prefix'):k==='root'?text('字根','Root'):text('字尾','Suffix')).join(' / '):'',subdomainLabel?(en?subdomainLabel[2]:subdomainLabel[1]):'',languageLabel?(en?languageLabel[2]:languageLabel[1]):''].filter(Boolean);
 const searchLabel=hasKinds?text('搜尋構詞或變體','Search morphemes or variants'):text('搜尋單字或構詞','Search words or morphemes');
 return <section data-dictionary-navigation className="min-w-0 space-y-3 pb-2">
  <div role="tablist" aria-label={text('詞條分類','Entry types')} className="grid grid-cols-3 border-b border-[var(--color-border)]" onKeyDown={event=>{const scopes=['all','word','morpheme'] as const,current=scopes.indexOf(filter.scope);const index=event.key==='ArrowRight'?(current+1)%3:event.key==='ArrowLeft'?(current+2)%3:event.key==='Home'?0:event.key==='End'?2:-1;if(index<0)return;event.preventDefault();scopeChange(scopes[index]);event.currentTarget.querySelectorAll('button')[index]?.focus();}}>{(['all','word','morpheme'] as const).map(scope=><button key={scope} type="button" role="tab" tabIndex={filter.scope===scope?0:-1} aria-selected={filter.scope===scope} className={`min-h-11 border-b-2 px-2 text-sm ${focus} ${filter.scope===scope?'border-[var(--color-text)] font-semibold':'border-transparent opacity-65 hover:opacity-100'}`} onClick={()=>scopeChange(scope)}>{scope==='all'?text('全部','All'):scope==='word'?text('單字','Words'):text('構詞','Morphemes')}</button>)}</div>
  <form className="flex min-w-0 items-center gap-2" onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} onSubmit={e=>{e.preventDefault();if(composing.current)return;update({query:String(new FormData(e.currentTarget).get('query')??input).trim()});}}>
   <div className="relative min-w-0 flex-1">
    <OutlinedField className="block" label={searchLabel}><input name="query" aria-label={searchLabel} placeholder={searchLabel+'…'} maxLength={120} className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--color-border)] bg-transparent pl-3 !pr-12 text-sm" value={input} onChange={e=>setInput(e.target.value)}/></OutlinedField>
    <button type="submit" className={'absolute right-0 top-0 flex size-11 items-center justify-center rounded-lg hover:bg-[var(--color-panel-bg)] '+focus} aria-label={text('搜尋','Search')}><Search size={18}/></button>
   </div>
   {showFilters&&<div ref={filterMenu} className="relative shrink-0">
    <button ref={filterButton} type="button" className={'relative flex size-11 items-center justify-center rounded-lg border border-[var(--color-border)] hover:bg-[var(--color-panel-bg)] '+focus+(activeCount?' bg-[var(--color-panel-bg)]':'')} aria-label={hasKinds?text('篩選構詞分類','Filter morpheme types'):text('篩選小分類','Filter subdomains')} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}><SlidersHorizontal size={18}/>{activeCount>0&&<span className="absolute right-1 top-0.5 text-[10px] font-semibold">{activeCount}</span>}</button>
    {expanded&&<div className="absolute right-0 top-full z-30 mt-2 w-[min(18rem,calc(100vw-3rem))] space-y-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] p-3 shadow-sm">
     {hasKinds&&<div role="group" aria-label={text('構詞分類','Morpheme types')}>
      <p className="mb-1 text-xs opacity-70">{text('構詞分類','Morpheme types')}</p>
      <div className="grid grid-cols-4 gap-1">{(['all',...morphemeKinds] as const).map((kind,i)=>{const active=kind==='all'?filter.kinds.length===morphemeKinds.length:filter.kinds.length===1&&filter.kinds.includes(kind);return <button key={kind} type="button" aria-pressed={active} className={'min-h-11 rounded-lg px-1 text-sm hover:bg-[var(--color-panel-bg)] '+focus+(active?' bg-[var(--color-panel-bg)] font-semibold':'')} onClick={()=>update({kinds:kind==='all'?[...morphemeKinds]:[kind]})}>{en?['All','Prefix','Root','Suffix'][i]:['全部','字首','字根','字尾'][i]}</button>;})}</div>
     </div>}
     {hasSubdomains&&<OutlinedField label={text('語意小分類','Semantic subdomains')}><select aria-label={text('語意小分類','Semantic subdomains')} className={control} value={filter.subdomain??''} onChange={e=>update({subdomain:e.target.value||null})}><option value="">{text('全部','All')}</option>{selected!.children.map(c=><option key={c[0]} value={c[0]}>{en?c[2]:c[1]}</option>)}</select></OutlinedField>}
     {hasKinds&&sourceLanguageFilter&&<OutlinedField label={text('來源語言','Source language')}><select aria-label={text('來源語言','Source language')} className={control} value={filter.sourceLanguage??''} onChange={e=>update({sourceLanguage:e.target.value||undefined})}><option value="">{text('全部','All')}</option>{sourceLanguages.map(l=><option key={l[0]} value={l[0]}>{en?l[2]:l[1]}</option>)}</select></OutlinedField>}
     <div className="flex justify-between gap-2 text-sm"><button type="button" className={'min-h-11 px-2 underline '+focus} onClick={()=>update({kinds:[...morphemeKinds],subdomain:null,sourceLanguage:undefined})}>{text('清除篩選','Clear filters')}</button><button type="button" className={'min-h-11 px-2 font-semibold '+focus} onClick={()=>{setExpanded(false);filterButton.current?.focus();}}>{text('完成','Done')}</button></div>
    </div>}
   </div>}
  </form>
  {filterLabels.length>0&&<div className="flex flex-wrap items-center gap-2 text-xs"><span className="opacity-70">{filterLabels.join(' · ')}</span><button type="button" className={'min-h-9 underline '+focus} onClick={()=>update({kinds:[...morphemeKinds],subdomain:null,sourceLanguage:undefined})}>{text('清除','Clear')}</button></div>}
  <div role="group" aria-label={text('語意大分類','Semantic domains')} className="flex min-w-0 gap-1 overflow-x-auto pb-1"><button type="button" className={categoryButton+(!selected?' font-semibold bg-[var(--color-panel-bg)]':' opacity-70')} aria-pressed={!selected} onClick={()=>update({domain:null,subdomain:null})}>{text('總覽','Overview')}</button>{semanticDomains.map(d=><button key={d.code} type="button" className={categoryButton+(selected?.code===d.code?' font-semibold bg-[var(--color-panel-bg)]':' opacity-70')} aria-pressed={selected?.code===d.code} onClick={()=>update({domain:d.code,subdomain:null})}>{en?d.en:d.zh}</button>)}</div>
 </section>;
}
