"use client";
import {useLayoutEffect,useRef} from 'react';

// Save only the last clicked card and viewport position in this tab.
export function useCatalogPosition(key:string,ready:boolean,area:'admin'|'reader'){
 const ref=useRef<HTMLUListElement>(null);
 useLayoutEffect(()=>{
  const list=ref.current,main=list?.closest('main');
  if(!ready||!list||!main)return;
  const storageKey='dictionary-position:'+area;
  let frame=0;
  try{
   const saved=JSON.parse(sessionStorage.getItem(storageKey)??'null');
   if(saved?.key===key && Date.now()-saved.time<1800000){
    const card=Array.from(list.children).find(el=>el.getAttribute('data-entry')===saved.id);
    const restore=()=>{
     main.scrollTop=card?main.scrollTop+card.getBoundingClientRect().top-saved.top:saved.scroll;
    };
    restore();
    frame=requestAnimationFrame(()=>{restore();try{sessionStorage.removeItem(storageKey);}catch{}});
   }
  }catch{}
  const save=(event:MouseEvent)=>{
   const card=(event.target as Element).closest('li[data-entry]');
   if(!card||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   cancelAnimationFrame(frame);
   try{sessionStorage.setItem(storageKey,JSON.stringify({
    key,time:Date.now(),id:card.getAttribute('data-entry'),top:card.getBoundingClientRect().top,scroll:main.scrollTop,
   }));}catch{}
  };
  list.addEventListener('click',save,true);
  return ()=>{cancelAnimationFrame(frame);list.removeEventListener('click',save,true);};
 },[key,ready,area]);
 return ref;
}
