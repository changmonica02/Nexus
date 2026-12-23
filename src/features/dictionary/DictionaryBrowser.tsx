"use client";
import DictionaryCatalogNavigation from './DictionaryCatalogNavigation';
import {useCatalogPosition} from "./useCatalogPosition";
import {readCatalog,catalogFilter} from './catalog';
import {PageHeader} from "../../components/WorkspaceNavigation";
import {Pagination} from '../../components/pagination/Pagination';
import {usePagedList} from '../../components/pagination/usePagedList';

import Link from 'next/link';
import {usePathname,useRouter,useSearchParams} from 'next/navigation';
import {offline} from './publicCache';
import {useEffect,useRef,useState} from 'react';
import {DictionaryWorkspace} from './DictionaryAdmin';
import {loadBrowsePage,readerNeighbours,swipeDirection,type BrowsePage,type BrowseRow} from './readerNavigation';
import {getSupabase} from '../../infrastructure/supabase/client';
import type {DictionaryKind} from './dictionary';
import {readPublishedEntry,type PublishedDetail} from './reader';
import {candidateSummary,type DictionaryCandidate} from './flashcardLinks';
import {DictionaryArticle} from './DictionaryArticle';
export {DictionaryArticle} from './DictionaryArticle';
import {dictionaryReturn,entryHref} from './browseRelations';
import {sourceLanguages} from './morphemeProfile';
import {usePaginationLanguage} from '../../lib/LanguageContext';

function DictionaryResultCard({entry,detail,href}:{entry:BrowseRow;detail?:PublishedDetail;href:string}){
 const {language}=usePaginationLanguage(),en=language==='en';
 const isWord=entry.kind==='word';
 const profile=entry.morpheme_profile??detail?.entry.morpheme_profile;
 const first=detail?.senses.slice().sort((a,b)=>a.id.localeCompare(b.id))[0];
 const meaning=(profile?.gloss_zh_tw||entry.summary||entry.gloss_zh_tw||first?.gloss_zh_tw||'').trim();
 const lang=sourceLanguages.find(l=>l[0]===(profile?.source_language??'unknown'));
 const metadata=isWord?(entry.part_of_speech??first?.part_of_speech):(lang?(en?lang[2]:lang[1]):undefined);
 const variants=isWord?[]:[...new Set((entry.variants??detail?.senses.flatMap(s=>s.variants??[])??[]).map(v=>v.form.trim()).filter(f=>f&&f!==entry.headword))];
 const ipa=isWord?detail?.pronunciations?.slice().sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id))[0]?.ipa:undefined;
 return <Link href={href} className="flex h-full min-w-0 flex-col gap-1 rounded-lg border border-[var(--color-border)] p-3 text-left break-words [overflow-wrap:anywhere] transition-colors hover:bg-[var(--color-panel-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-text)]">
  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5"><span className="min-w-0 text-base font-semibold">{entry.headword}</span>{metadata&&<span className="text-xs opacity-65">{metadata}</span>}</div>
  <div className="text-sm">{meaning||(en?'No Chinese meaning yet':'尚無中文意思')}</div>
  {(variants.length>0||ipa)&&<div className="text-xs leading-relaxed opacity-70">{variants.length>0?variants.join(' / '):ipa}</div>}
 </Link>;
}
function Content({path,admin,owner}:{path:string[];admin:boolean;owner:string}){
  const params=useSearchParams(),router=useRouter();
  const {language}=usePaginationLanguage();
  const kind:DictionaryKind|'all'=params.get('kind')==='prefix'?'prefix':params.get('kind')==='root'?'root':params.get('kind')==='word'?'word':'all';
  const navigationFilter=catalogFilter(new URLSearchParams(params));
  const query=params.get('q')??'',page=Math.max(0,Math.floor(Number(params.get('page'))||0));
  const category=params.get('category')??'';
  const component=kind==='word'?params.get('component')??'':'';
  const variant=(kind==='prefix'||kind==='root')?params.get('variant')??'':'';
  const sense=params.get('sense')??'';
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<{key:string;list?:BrowsePage;candidates?:DictionaryCandidate[];detail?:PublishedDetail|null;error?:string}|null>(null);
  const id=path[0],from=`/dictionary${id?`/${id}`:''}${params.size?`?${params}`:''}`;
  const key=JSON.stringify([id,kind,query,page,component,sense,variant,category,retry,params.get('edit')]);
  const change=(values:Record<string,string>)=>{const next=new URLSearchParams(params);for(const [k,v]of Object.entries(values)){if(v||k==='types')next.set(k,v);else next.delete(k);}const href=`/dictionary?${next}`;if(offline())window.history.pushState(null,'',href);else router.push(href);};
  useEffect(()=>{const refresh=()=>setRetry(n=>n+1);window.addEventListener('online',refresh);return()=>window.removeEventListener('online',refresh);},[]);
  useEffect(()=>{if(!id)return;let active=true;void readPublishedEntry(getSupabase()!,id).then(detail=>{if(active)setResult({key,detail});}).catch(e=>{if(active)setResult({key,error:String(e)});});return()=>{active=false;};},[id,key]);
  const browse=usePagedList(JSON.stringify([kind,query,component,sense,variant,category,id,retry,navigationFilter]),page,20,async p=>{
    if(id)return {items:[],has_more:false,total:undefined,page:p,candidates:[]};
    const catalogFrom=new URL(from,'https://nexus.invalid');if(!component&&!variant&&!category)catalogFrom.searchParams.set('catalog','1');
    const list=await loadBrowsePage(getSupabase()!,catalogFrom.pathname+catalogFrom.search,p);
    const details=await Promise.all(list.items.filter(e=>!('summary' in e)).map(e=>readPublishedEntry(getSupabase()!,e.id)));
    return {...list,candidates:details.filter((d):d is PublishedDetail=>!!d).map(detail=>({detail,summary:candidateSummary(detail)}))};
  },p=>change({page:String(p)}));
  const browseFrom=new URL(from,'https://nexus.invalid');if(!component&&!variant&&!category)browseFrom.searchParams.set('catalog','1');browseFrom.searchParams.set('page',String(browse.data?.page??page));
  const current:typeof result=id?(result?.key===key?result:null):browse.data?{key,list:browse.data,candidates:browse.data.candidates}:null;
  const positionKey=JSON.stringify([owner,navigationFilter,component,sense,variant,category,page]);
  const listRef=useCatalogPosition(positionKey,!id&&!browse.loading&&!!browse.data?.items.length,'reader');
  const canPrefetch=!id&&!navigationFilter.sourceLanguage&&!component&&!variant&&!category&&!browse.loading&&!browse.error&&browse.data?.has_more;
  const navKey=JSON.stringify(navigationFilter);
  useEffect(()=>{
    if(!canPrefetch||offline())return;
    const timer=setTimeout(()=>{
      if(document.visibilityState==='visible'&&!offline())void readCatalog(getSupabase()!,JSON.parse(navKey),page+1).catch(()=>{});
    },300);
    return ()=>clearTimeout(timer);
  },[canPrefetch,navKey,page]);
  if(path.length>1)return <p>找不到此詞條。</p>;
  return <>
    {!id&&<>

      <DictionaryCatalogNavigation filter={navigationFilter} sourceLanguageFilter onChange={next=>change({kind:next.scope,q:next.query,types:next.kinds.join(','),domain:next.domain??'',subdomain:next.subdomain??'',sourceLanguage:next.sourceLanguage??'',catalog:'1',page:'',category:'',component:'',sense:'',variant:''})}/>
      {(component||variant||category)&&<div className="mb-4 flex flex-wrap gap-2 text-sm">{component&&<Link className="underline" href={entryHref(component,from,sense)}>目前條件：使用此字首／字根{ sense?'義項':''}的單字</Link>}{variant&&<span>同字變體：{variant}</span>}{category&&<span>分類：{category==='__ungrouped__'?'未分類':category}</span>}<button className="underline" onClick={()=>change({component:'',sense:'',variant:'',category:'',page:''})}>清除條件</button></div>}
    </>}
    {!id&&browse.error&&<p role="alert" className="py-2 text-sm">{browse.error}<button className="ml-2 underline" onClick={browse.retry}>重試</button></p>}
    {!current?(!id&&browse.error?null:<p role="status" className="py-3 text-sm">讀取中…</p>):current.error?<div role="alert"><p>{current.error}</p><button onClick={()=>setRetry(n=>n+1)}>重試</button></div>:id?<ReaderEntry key={id} id={id} data={current.detail??null} from={from} admin={admin}/>:current.list&&<>
      <div className="space-y-2">
       <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"><span className="text-xs opacity-70" role="status">{current.list.total===undefined?(language==='en'?'Total unavailable':'總筆數尚未取得'):(language==='en'?`${current.list.total.toLocaleString('en-US')} results`:`共 ${current.list.total.toLocaleString('zh-TW')} 筆`)}</span><div className="ml-auto"><Pagination compact label="搜尋結果分頁" page={current.list.page} total={current.list.total} pageSize={20} hasMore={current.list.has_more} loading={browse.loading} onPageChange={p=>change({page:String(p)})}/></div></div>
       {!current.list.items.length?<p className="py-6 text-center text-sm opacity-70">沒有符合的已發布詞條。</p>:<div className="@container"><ul ref={listRef} className="grid min-w-0 grid-cols-1 gap-2 @min-[560px]:grid-cols-2 @min-[900px]:grid-cols-3">{current.list.items.map(e=><li key={e.id} data-entry={e.id} className="min-w-0"><DictionaryResultCard entry={e} detail={current.candidates?.find(c=>c.detail.entry.id===e.id)?.detail} href={entryHref(e.id,browseFrom.pathname+browseFrom.search,e.sense_id)}/></li>)}</ul></div>}
       <Pagination compact label="搜尋結果分頁" page={current.list.page} total={current.list.total} pageSize={20} hasMore={current.list.has_more} loading={browse.loading} onPageChange={p=>change({page:String(p)})}/>
      </div>

    </>}
  </>;
}
export function ReaderEditButton({admin,onClick}:{admin:boolean;onClick:()=>void}){return admin?<button className="rounded border px-3 py-2" onClick={onClick}>編輯</button>:null;}
function ReaderEntry({id,data,from,admin}:{id:string;data:PublishedDetail|null;from:string;admin:boolean}){
 const router=useRouter(),params=useSearchParams();const editing=params.get('edit')==='1'&&admin;
 const [neighbours,setNeighbours]=useState<{previous:string|null;next:string|null}>({previous:null,next:null}),[error,setError]=useState('');
 const [activeSense,setActiveSense]=useState<string|undefined>(undefined);
 useEffect(()=>{const read=()=>setActiveSense(window.location.hash.replace('#sense-','')||undefined);read();window.addEventListener('hashchange',read);return()=>window.removeEventListener('hashchange',read);},[]);
 const move=(href:string)=>{setActiveSense(new URL(href,'https://nexus.invalid').hash.replace('#sense-','')||undefined);if(offline())window.history.pushState(null,'',href);else router.push(href);};
 const start=useRef<{x:number;y:number;time:number}|null>(null);
 useEffect(()=>{let active=true;setNeighbours({previous:null,next:null});setError('');if(data&&!editing)void readerNeighbours(getSupabase()!,id,data.entry.headword,params.get('from'),activeSense).then(n=>{if(active)setNeighbours(n);}).catch(()=>{if(active)setError('相鄰詞條暫時無法讀取，仍可返回搜尋結果。');});return()=>{active=false;};},[id,data,editing,params,activeSense]);
 if(editing)return <><Link className="mb-4 inline-block underline" href={from.replace(/([?&])edit=1(&|$)/,(_,a,b)=>b?a:'').replace(/[?&]$/,'')}>結束編輯，返回詞條</Link><DictionaryWorkspace key={id} entryId={id} embedded/></>;
 return <div data-no-drawer style={{touchAction:'pan-y'}} onTouchStart={e=>{const t=e.touches[0];if(e.touches.length!==1||(e.target instanceof Element&&e.target.closest('button,a,input,textarea,select,summary')))start.current=null;else start.current={x:t.clientX,y:t.clientY,time:Date.now()};}} onTouchMove={e=>{if(e.touches.length!==1)start.current=null;}} onTouchCancel={()=>{start.current=null;}} onTouchEnd={e=>{const s=start.current;start.current=null;if(!s)return;const t=e.changedTouches[0],direction=swipeDirection(t.clientX-s.x,t.clientY-s.y,Date.now()-s.time,editing);if(direction&&neighbours[direction])move(neighbours[direction]!);}}>
 <div className="mb-4 flex justify-end"><ReaderEditButton admin={admin} onClick={()=>{const p=new URLSearchParams(params);p.set('edit','1');router.push(`/dictionary/${id}?${p}`);}}/></div>
 {data?<><nav aria-label="相鄰詞條" className="mb-4 flex justify-between gap-3">{neighbours.previous?<Link href={neighbours.previous} onClick={()=>setActiveSense(new URL(neighbours.previous!,'https://nexus.invalid').hash.replace('#sense-','')||undefined)}>← Previous</Link>:<span className="opacity-40">← Previous</span>}{neighbours.next?<Link href={neighbours.next} onClick={()=>setActiveSense(new URL(neighbours.next!,'https://nexus.invalid').hash.replace('#sense-','')||undefined)}>Next →</Link>:<span className="opacity-40">Next →</span>}</nav>{error&&<p role="status">{error}</p>}<DictionaryArticle data={data} from={from}/></>:<p>此詞條尚未收錄或尚未發布。</p>}
 </div>;
}
export default function DictionaryBrowser({path}:{path:string[]}){
  const params=useSearchParams(),pathname=usePathname();
  path=pathname?.startsWith('/dictionary')?pathname.slice('/dictionary'.length).split('/').filter(Boolean):path;
  const from=params.get('from');
  const back=dictionaryReturn(from,path.length?'/dictionary':'/study');
  const [client]=useState(getSupabase),[owner,setOwner]=useState<string|null|undefined>(undefined);
  const [admin,setAdmin]=useState<{owner:string;allowed:boolean}|null>(null);
  useEffect(()=>{if(!client)return;const {data}=client.auth.onAuthStateChange((_event,session)=>setOwner(session?.user.id??null));return()=>data.subscription.unsubscribe();},[client]);
  useEffect(()=>{if(!client||!owner||offline())return;let active=true;void client.rpc('is_dictionary_admin').then(({data,error})=>{if(active)setAdmin({owner,allowed:!error&&data===true});});return()=>{active=false;};},[client,owner]);
  const warmAdmin=()=>{
    if(client&&owner&&admin?.owner===owner&&admin.allowed&&!offline()){
      void readCatalog(client,{scope:'all',query:'',domain:null,subdomain:null,kinds:[]},0,true,[],[],owner).catch(()=>{});
    }
  };
  return <main onClickCapture={event=>{
    if(!offline()||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const link=(event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if(!link||link.target||link.hasAttribute('download'))return;
    const url=new URL(link.href,location.href);
    if(url.origin!==location.origin||!/^\/dictionary(?:\/[^/]+)?$/.test(url.pathname)||url.pathname==='/dictionary/admin'||url.searchParams.has('edit'))return;
    event.preventDefault();event.stopPropagation();
    // Public reading stays in the loaded client UI: no Next RSC fetch is needed offline.
    window.history.pushState(null,'',url.pathname+url.search+url.hash);
  }} className="dictionary-workspace h-full min-w-0 flex-1 overflow-y-auto" style={{background:'var(--color-editor-bg)',color:'var(--color-text)'}}><div className="dictionary-frame mx-auto max-w-5xl break-words"><PageHeader feature="字卡" title="字典" featureHref="/study" backHref={back} actions={owner&&admin?.owner===owner&&admin.allowed?<Link href="/dictionary/admin" onPointerEnter={warmAdmin} onFocus={warmAdmin} onPointerDown={warmAdmin} className="min-h-11 shrink-0 p-2 text-sm underline">管理字典</Link>:undefined}/>
    {!client?<p>資料服務尚未設定，字典目前無法讀取。</p>:owner===undefined?<p role="status">正在確認登入…</p>:!owner?<p>請先回到 Nexus 登入，再搜尋字典。</p>:<Content key={owner} owner={owner} path={path} admin={!!(admin?.owner===owner&&admin.allowed)}/>}
  </div></main>;
}
