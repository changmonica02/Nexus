"use client";
import {useDictionaryText} from './useDictionaryText';
import type {ReactNode} from "react";
import Link from "./DictionaryReadLink";
import type {PublishedDetail} from "./reader";
import {DictionaryConnections} from "./DictionaryConnections";
import {browseHref,entryHref} from "./browseRelations";
import {sourceLanguages,effectiveMorphemeProfile} from './morphemeProfile';
import {semanticDomains} from './semanticDomains';
import {usePaginationLanguage} from '../../lib/LanguageContext';
import {validateWordSegments} from './wordSegments';
import {SafeMarkdown} from './SafeMarkdown';
const kinds={word:"單字",prefix:"字首",root:"字根",suffix:"字尾"};
function DetailSection({title,children}:{title?:ReactNode;children:ReactNode}){return <section className="min-w-0 space-y-1">{title&&<h2 className="text-lg font-semibold">{title}</h2>}{children}</section>;}
function SourceText({text}:{text:string}){return <>{text.split(/(https?:\/\/[^\s]+)/g).map((part,i)=>/^https?:\/\//.test(part)?<a key={i} href={part} target="_blank" rel="noopener noreferrer" className="underline break-all">{part}</a>:part)}</>;}
function WordComposition({data,from}:{data:PublishedDetail;from:string}) {
  const tr=useDictionaryText();
  return <DetailSection title={tr('構詞')}><div data-composition-tiles className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] max-[359px]:grid-cols-1">{data.entry.word_segments!.map(segment=>{
    const relation=data.relations.find(r=>r.id===segment.relation_id);
    const related=relation?data.related.find(r=>r.id===relation.target_entry_id&&r.sense_id===relation.target_sense_id):null;
    return <div key={segment.id} data-composition-tile className="min-w-0 rounded-lg border border-[var(--color-border)] p-3 text-sm [overflow-wrap:anywhere]">
      <h3 className="font-semibold">{segment.text}{segment.hint&&' · '+segment.hint}</h3>
      {related&&<Link className="block underline" href={entryHref(related.id,from,related.sense_id)}>{related.headword}</Link>}
      {related?.gloss_zh_tw.trim()&&<p data-composition-overview className="whitespace-pre-wrap">{related.gloss_zh_tw}</p>}
      {related&&<Link className="block text-xs underline" href={browseHref('word',{component:related.id,sense:related.sense_id},from)}>{tr('查看使用')}{related.headword} {tr('的單字')}</Link>}
      {relation?.sense_id&&data.senses.length>1&&<p className="text-xs opacity-60">{data.senses.find(s=>s.id===relation.sense_id)?.gloss_zh_tw}</p>}

    </div>;
  })}</div></DetailSection>;
}
export function DictionaryArticle({data,from=`/dictionary/${data.entry.id}`,showConnections=true,showHeading=true}:{data:PublishedDetail;from?:string;showConnections?:boolean;showHeading?:boolean}){
  const tr=useDictionaryText();const {language}=usePaginationLanguage();
  const profile=data.entry.kind==='word'?null:effectiveMorphemeProfile(data.entry.morpheme_profile,data.senses.map(s=>({...s}))),profileDomain=semanticDomains.find(d=>d.code===profile?.semantic_domain),profileSubdomain=profileDomain?.children.find(c=>c[0]===profile?.semantic_subdomain);
  const profileLabels=[...(!showHeading?[sourceLanguages.find(l=>l[0]===profile?.source_language)?.[language==='en'?2:1]]:[]),profileDomain?.[language==='en'?'en':'zh'],profileSubdomain?.[language==='en'?2:1]].filter(Boolean).join(' · ');
  const sections=[...[...data.senses].sort((a,b)=>a.id.localeCompare(b.id)).map((s,i)=>({id:s.id,title:s.gloss_zh_tw,pos:data.entry.kind==='word'?s.part_of_speech:null,label:`義項 ${i+1}`})),{id:null,title:null,pos:null,label:null}];
  const section=(title:string,children:ReactNode)=><section className="space-y-2"><h3 className="font-semibold">{title}</h3>{children}</section>;
  const orderedExamples=[...(data.examples??[])].sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id));
  const renderExample=(x:NonNullable<PublishedDetail['examples']>[number])=><div key={x.id} data-example-id={x.id} className="space-y-1"><p className="whitespace-pre-wrap">{x.body}</p>{x.translation_zh_tw&&<p className="whitespace-pre-wrap text-sm opacity-75">{x.translation_zh_tw}</p>}</div>;
  function scoped<T extends {id:string;sense_id:string|null}>(rows:T[],render:(row:T)=>ReactNode,ordered=false){
    if(ordered)return rows.map(row=>{const scope=sections.find(s=>s.id===row.sense_id);return <div key={row.id}>{(row.sense_id!==null&&data.senses.length>1)&&<p className="text-xs opacity-60">{scope?.label}</p>}{render(row)}</div>;});
    return sections.map(scope=>{const own=rows.filter(r=>r.sense_id===scope.id);return own.length?<div key={scope.id??'shared'} className="space-y-2">{(scope.id!==null&&data.senses.length>1)&&<p className="text-xs opacity-60">{scope.label}</p>}{own.map(render)}</div>:null;});
  }
  return <article className={`min-w-0 leading-relaxed [overflow-wrap:anywhere] ${data.entry.kind==='word'?'space-y-7':'space-y-3'}`}>
    {showHeading&&<header><p className="text-sm opacity-60">{tr(kinds[data.entry.kind])}{data.entry.kind!=='word'&&profile&&' · '+(sourceLanguages.find(l=>l[0]===profile.source_language)?.[language==='en'?2:1]??'')}</p><h1 className="text-3xl font-semibold break-words">{data.entry.headword}</h1></header>}
    {data.entry.kind!=='word'&&profile&&<div className="space-y-1"><p className="text-lg font-medium">{profile.gloss_zh_tw}</p>{profileLabels&&<p className="text-sm opacity-70">{profileLabels}</p>}</div>}
    {data.entry.kind!=='word'&&data.senses.length>0&&<h2 className="text-lg font-semibold">{language==='en'?'Derived forms':'衍生構詞'}</h2>}
    {data.entry.kind==='word'&&data.entry.word_segments&&!validateWordSegments(data.entry.word_segments,data.entry.headword,'word',data.relations)&&<WordComposition data={data} from={from}/>}
    {data.entry.kind==='word'&&!!data.learning_notes.some(n=>n.body.trim())&&<DetailSection title={tr('記憶法')}>{data.learning_notes.filter(n=>n.body.trim()).map(n=><p key={n.id} className="whitespace-pre-wrap">{n.body}</p>)}</DetailSection>}
    {sections.map(scope=>{
      const sense=data.senses.find(s=>s.id===scope.id),domain=semanticDomains.find(d=>d.code===sense?.semantic_domain),subdomain=domain?.children.find(c=>c[0]===sense?.semantic_subdomain);
      const belongs=(row:{sense_id:string|null})=>row.sense_id===scope.id;
      const segmented=data.entry.kind==='word'&&data.entry.word_segments&&!validateWordSegments(data.entry.word_segments,data.entry.headword,'word',data.relations);
      const represented=new Set(segmented?data.entry.word_segments!.map(s=>s.relation_id):[]);
      const relations=data.relations.filter(belongs).filter(r=>!represented.has(r.id));
      const derivations=(data.derivations??[]).filter(d=>d.sense_id===scope.id).sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id));
      const examples=orderedExamples.filter(x=>x.sense_id===scope.id);
      if(scope.id===null&&!relations.length&&!(data.entry.kind==='word'&&examples.length))return null;
      const morpheme=data.entry.kind!=='word';
      const forms=sense?.variants?.map(v=>v.form).filter(Boolean).join(' / ');
      return <div key={scope.id??'shared'} id={scope.id?`sense-${scope.id}`:undefined} className={morpheme&&scope.id?'border-t border-[var(--color-border)] pt-3':''}><DetailSection title={scope.id?<>{scope.pos&&<span>({scope.pos}) </span>}<span>{morpheme?(forms||data.entry.headword):(scope.title||tr('尚無中文意思'))}</span></>:scope.title}>
        {morpheme&&scope.id&&<p className="whitespace-pre-wrap">{scope.title||tr('尚無中文意思')}</p>}
        <div className={`min-w-0 ${morpheme?'space-y-2':'space-y-4'}`}>
        {data.entry.kind!=='word'&&!data.entry.morpheme_profile&&domain&&<p className="text-sm opacity-70">{language==='en'?domain.en:domain.zh}{subdomain?' · '+subdomain[language==='en'?2:1]:''}</p>}
        {data.entry.kind!=='word'&&data.learning_notes.filter(n=>belongs(n)&&n.body.trim()).map(n=><p key={n.id} className="whitespace-pre-wrap">{n.body}</p>)}
        {morpheme&&sense?.variants?.some(v=>v.condition)&&<dl className="space-y-1 text-sm opacity-75">{sense.variants.filter(v=>v.condition).map(v=><div key={v.id}><dt className="inline font-medium">{v.form}</dt><dd className="ml-2 inline whitespace-pre-wrap">{v.condition}</dd></div>)}</dl>}
        {morpheme&&data.etymologies.filter(h=>belongs(h)&&(h.body.trim()||h.data_source)).map(h=><div key={h.id} className="text-sm opacity-75"><p className="whitespace-pre-wrap">{h.body}</p>{h.data_source&&<p className="text-sm whitespace-pre-wrap">{tr("資料來源：")}<SourceText text={h.data_source}/></p>}</div>)}
        {data.entry.kind==='word'&&scope.id!==null&&!!derivations.length&&section(tr('衍生意思'),<ul className="ml-5 list-disc space-y-3">{derivations.map(d=><li key={d.id} data-derivation-id={d.id}><p>{d.gloss_zh_tw}</p>{examples.filter(x=>x.derivation_id===d.id).map(renderExample)}</li>)}</ul>)}
        {data.entry.kind==='word'&&!!examples.filter(x=>!x.derivation_id).length&&section(tr('例句'),examples.filter(x=>!x.derivation_id).map(renderExample))}
        {!!relations.length&&section(tr('構詞'),relations.map(r=>{const target=data.related.find(t=>t.sense_id===r.target_sense_id);return <div key={r.id}>{target?<><Link className="underline" href={entryHref(target.id,from,target.sense_id)}>{target.headword} · {tr(kinds[target.kind])} · {target.gloss_zh_tw}</Link><Link className="ml-2 text-sm underline" href={browseHref('word',{component:target.id,sense:target.sense_id},from)}>{tr("查看使用")}{target.headword} {tr("的單字")}</Link></>:<p>{tr("相關詞條尚未提供。")}</p>}</div>;}))}

        {morpheme&&scope.id&&showConnections&&<DictionaryConnections key={scope.id} data={data} from={from} senseId={scope.id}/>}
        </div>
      </DetailSection></div>;
    })}
    {showHeading&&!!data.pronunciations?.length&&<DetailSection title={tr("讀音")}>{scoped([...data.pronunciations].sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id)),p=><p key={p.id}>{p.ipa}</p>,true)}</DetailSection>}
    {!!data.etymologies.some(n=>(n.body.trim()||(data.entry.kind!=='word'&&n.data_source))&&(data.entry.kind==='word'||n.sense_id===null))&&<DetailSection title={data.entry.kind==='word'?tr('歷史詞源'):tr('筆記')}>{(data.entry.kind==='word'?data.etymologies.filter(n=>n.body.trim()).map(h=><div key={h.id}><p className="whitespace-pre-wrap">{h.body}</p>{h.data_source&&<p className="text-sm whitespace-pre-wrap">{tr("資料來源：")}<SourceText text={h.data_source}/></p>}</div>):scoped(data.etymologies.filter(n=>(n.body.trim()||n.data_source)&&n.sense_id===null),h=><div key={h.id}><p className="whitespace-pre-wrap">{h.body}</p>{h.data_source&&<p className="text-sm whitespace-pre-wrap">{tr("資料來源：")}<SourceText text={h.data_source}/></p>}</div>))}</DetailSection>}
    {!!data.public_notes?.some(n=>n.body.trim())&&data.entry.kind==='word'&&<DetailSection title={tr('公共補充筆記')}>{data.public_notes.filter(n=>n.body.trim()).map(n=><SafeMarkdown key={n.id} source={n.body}/>) }</DetailSection>}
    {data.entry.kind!=='word'&&!!orderedExamples.length&&<DetailSection title={tr('例句')}>{scoped(orderedExamples,renderExample,true)}</DetailSection>}
    {showConnections&&data.entry.kind!=='word'&&!data.senses.length&&<DictionaryConnections key={data.entry.id} data={data} from={from}/>}
  </article>;
}
