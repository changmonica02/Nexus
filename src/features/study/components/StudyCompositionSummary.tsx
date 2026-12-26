"use client";
import { useMemo, useLayoutEffect, useRef, useState } from 'react';
import type {PublishedDetail} from '../../dictionary/reader';
import { studyComposition } from '../../dictionary/studyComposition';
import { useLanguage } from '../../../lib/LanguageContext';

/** Uses the same preloaded public detail as derivations and examples. */
export default function StudyCompositionSummary({detail,front,inline=false}:{detail:PublishedDetail|null;front:string;inline?:boolean}) {
  const {t}=useLanguage();
  const summary=useMemo(()=>detail?studyComposition(detail,front):null,[detail,front]);
  const word=useRef<HTMLSpanElement>(null),[hintHeight,setHintHeight]=useState(0),[conceptHeight,setConceptHeight]=useState(0);
  useLayoutEffect(()=>{
    if(!inline||!word.current)return;
    const hints=word.current.querySelectorAll<HTMLElement>('[data-segment-hint]');
    const concept=word.current.querySelector<HTMLElement>('[data-word-concept]');
    let active=true;
    const measure=()=>{
      if(!active)return;
      // Measure from the original centered anchors on every pass.
      const items=Array.from(hints,h=>{h.style.left='50%';return h;});
      const rects=items.map(h=>h.getBoundingClientRect());
      // Pool adjacent colliding groups; preserve order and minimize total displacement.
      const offsets:number[]=[];
      rects.forEach((r,i)=>{offsets.push(i===0?0:offsets[i-1]+(rects[i-1].width+r.width)/2+2);});
      const groups:{start:number;end:number;sum:number;count:number}[]=[];
      rects.forEach((r,i)=>{
        groups.push({start:i,end:i,sum:(r.left+r.right)/2-offsets[i],count:1});
        while(groups.length>1){
          const b=groups[groups.length-1],a=groups[groups.length-2];
          if(a.sum/a.count<=b.sum/b.count)break;
          groups.splice(groups.length-2,2,{start:a.start,end:b.end,sum:a.sum+b.sum,count:a.count+b.count});
        }
      });
      groups.forEach(g=>{for(let i=g.start;i<=g.end;i++){
        const r=rects[i],shift=g.sum/g.count+offsets[i]-(r.left+r.right)/2;
        if(Math.abs(shift)>0.001)items[i].style.left=`calc(50% + ${shift}px)`;
      }});
      setHintHeight(Math.max(0,...Array.from(hints,h=>h.getBoundingClientRect().height)));
      setConceptHeight(concept?.getBoundingClientRect().height??0);
    };
    const observer=new ResizeObserver(measure);
    observer.observe(word.current);
    word.current.querySelectorAll<HTMLElement>('[data-word-segment]').forEach(s=>observer.observe(s));
    hints.forEach(h=>observer.observe(h));
    if(concept)observer.observe(concept);
    document.fonts?.addEventListener('loadingdone',measure);
    void document.fonts?.ready.then(measure);
    measure();return()=>{active=false;observer.disconnect();document.fonts?.removeEventListener('loadingdone',measure);};
  },[inline,summary]);
  if(inline){
    if(!summary)return <>{front}</>;
    const annotated=summary.parts.length>1||!!summary.parts[0].meaning;
    if(!annotated&&!summary.concept)return <>{front}</>;
    // The word alone determines the centered line width. Hints and concept never push the speaker away.
    return <span role="region" aria-label={t('composition.title')} className="relative inline-block max-w-full align-top" style={{paddingBottom:summary.concept?conceptHeight+3:0}}>
      <span ref={word} data-word-annotation aria-label={front} className="relative inline-block max-w-full" style={{paddingBottom:annotated?hintHeight+5:0}}>{summary.parts.map((part,i)=><span key={i} data-word-segment className="relative inline-block max-w-full align-top"><span data-segment-spelling className="relative">{part.name}{annotated&&<span data-segment-underline aria-hidden="true" style={{position:'absolute',bottom:-1,left:1,right:1,borderBottom:'1px solid currentColor'}}/>}</span>{annotated&&part.meaning&&<span data-segment-hint aria-hidden="true" className="absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap text-center" style={{paddingTop:3,fontSize:'.46em',lineHeight:1.3}}>{part.meaning}</span>}</span>)}
        {summary.concept&&<span data-word-concept className="absolute left-1/2 top-full block max-w-[min(80vw,48rem)] -translate-x-1/2 whitespace-pre-wrap text-center [overflow-wrap:anywhere]" style={{width:'max-content',fontSize:'.46em',lineHeight:1.3}}>＝ {summary.concept}</span>}
      </span>
    </span>;
  }
  if(!summary?.concept)return null;
  return <section aria-label={t('composition.title')} className="mt-5 space-y-2 border-t pt-4 text-left text-sm leading-relaxed [overflow-wrap:anywhere]">
    {summary.concept&&<p><span className="font-medium">{t('composition.concept')}：</span>{summary.concept}</p>}
  </section>;
}
