"use client";
import {useEffect} from 'react';
export default function InputModality(){
 useEffect(()=>{
  const root=document.documentElement;
  const pointer=()=>{root.dataset.inputModality='pointer';};
  const keyboard=(e:KeyboardEvent)=>{if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Escape'].includes(e.key))root.dataset.inputModality='keyboard';};
  window.addEventListener('pointerdown',pointer,true);
  window.addEventListener('keydown',keyboard,true);
  return ()=>{window.removeEventListener('pointerdown',pointer,true);window.removeEventListener('keydown',keyboard,true);delete root.dataset.inputModality;};
 },[]);
 return null;
}
