"use client";
import Link from 'next/link';
import type {ReactNode} from 'react';
import type {BrowseRow} from './readerNavigation';
import type {PublishedDetail} from './reader';
import {sourceLanguages} from './morphemeProfile';
import {usePaginationLanguage} from '../../lib/LanguageContext';

export function DictionaryResultCard({entry,detail,href,prefetch,status}:{entry:BrowseRow;detail?:PublishedDetail;href:string;prefetch?:boolean;status?:ReactNode}){
 const {language}=usePaginationLanguage(),en=language==='en';
 const isWord=entry.kind==='word';
 const profile=entry.morpheme_profile??detail?.entry.morpheme_profile;
 const first=detail?.senses.slice().sort((a,b)=>a.id.localeCompare(b.id))[0];
 const meaning=(profile?.gloss_zh_tw||entry.summary||entry.gloss_zh_tw||first?.gloss_zh_tw||'').trim();
 const lang=sourceLanguages.find(l=>l[0]===(profile?.source_language??'unknown'));
 const metadata=isWord?(entry.part_of_speech??first?.part_of_speech):(lang?(en?lang[2]:lang[1]):undefined);
 const variants=isWord?[]:[...new Set((entry.variants??detail?.senses.flatMap(s=>s.variants??[])??[]).map(v=>v.form.trim()).filter(f=>f&&f!==entry.headword))];
 const ipa=isWord?detail?.pronunciations?.slice().sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id))[0]?.ipa:undefined;
 return <Link href={href} prefetch={prefetch} className="flex h-full min-w-0 flex-col gap-1 rounded-lg border border-[var(--color-border)] p-3 text-left break-words [overflow-wrap:anywhere] transition-colors hover:bg-[var(--color-panel-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-text)]">
  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5"><span className="min-w-0 text-base font-semibold">{entry.headword}</span>{(metadata||status)&&<span className="ml-auto flex min-w-0 items-center gap-2">{metadata&&<span className="text-xs opacity-65">{metadata}</span>}{status}</span>}</div>
  <div className="text-sm">{meaning||(en?'No Chinese meaning yet':'尚無中文意思')}</div>
  {(variants.length>0||ipa)&&<div className="text-xs leading-relaxed opacity-70">{variants.length>0?variants.join(' / '):ipa}</div>}
 </Link>;
}
