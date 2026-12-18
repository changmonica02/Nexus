"use client";
import { useEffect, useRef, type ReactNode } from "react";
import ModalDialog from "./ModalDialog";
import { useLanguage } from "../lib/LanguageContext";

export default function FloatingSidebar({open,onOpen,onClose,children}:{
  open:boolean; onOpen:()=>void; onClose:()=>void; children:ReactNode;
}) {
  const {t}=useLanguage();
  const drawer=useRef<HTMLDialogElement>(null);
  const actions=useRef({onOpen,onClose});
  useEffect(()=>{actions.current={onOpen,onClose};},[onOpen,onClose]);
  useEffect(()=>{
    const panel=drawer.current;
    if(!panel)return;
    let start: {x:number;y:number;time:number;dragging:boolean}|undefined;
    let timer:number|undefined;
    const reset=()=>{
      panel.style.removeProperty("transform");
      panel.style.removeProperty("transition");
      panel.style.removeProperty("--shade");
    };
    const moveTo=(offset:number)=>{
      const width=panel.offsetWidth;
      const x=Math.max(-width,Math.min(0,offset));
      panel.style.transform="translateX("+x+"px)";
      panel.style.setProperty("--shade",String(.3*(1+x/width)));
    };
    const finish=(show:boolean)=>{
      start=undefined;
      panel.style.transition=matchMedia("(prefers-reduced-motion: reduce)").matches?"none":"transform 160ms ease-out";
      moveTo(show?0:-panel.offsetWidth);
      timer=window.setTimeout(()=>{
        timer=undefined;
        if(!show){
          if(open)actions.current.onClose();
          else panel.close();
        }else if(!open)actions.current.onOpen();
        reset();
      },panel.style.transition==="none"?0:160);
    };
    const detach=()=>{
      window.removeEventListener("touchmove",move,true);
      window.removeEventListener("touchend",end,true);
      window.removeEventListener("touchcancel",cancel,true);
    };
    const cancel=()=>{
      detach();
      if(start?.dragging)finish(open);
      start=undefined;
    };
    const begin=(event:TouchEvent)=>{
      if(event.touches.length!==1)return cancel();
      if(timer!==undefined||!(event.target instanceof Element))return;
      const touch=event.touches[0];
      if(open?!panel.contains(event.target):touch.clientX>32||document.querySelector("dialog[open]"))return;
      if(event.target.closest("input,textarea,select,[contenteditable=true],[role=slider],canvas,[data-no-drawer]"))return;
      window.addEventListener("touchmove",move,{capture:true,passive:false});
      window.addEventListener("touchend",end,{capture:true,passive:false});
      window.addEventListener("touchcancel",cancel,true);
      start={x:touch.clientX,y:touch.clientY,time:event.timeStamp,dragging:false};
    };
    const move=(event:TouchEvent)=>{
      if(!start||event.touches.length!==1)return;
      const touch=event.touches[0], dx=touch.clientX-start.x, dy=touch.clientY-start.y;
      if(!start.dragging){
        if(Math.max(Math.abs(dx),Math.abs(dy))<9)return;
        if(Math.abs(dx)<1.4*Math.abs(dy)||(open?dx>=0:dx<=0)||!event.cancelable)return cancel();
        start.dragging=true;
        // Preview with the native modal, then hand focus management to ModalDialog on commit.
        if(!open)panel.showModal();
        panel.style.transition="none";
      }
      if(event.cancelable)event.preventDefault();
      event.stopPropagation();
      moveTo(open?dx:dx-panel.offsetWidth);
    };
    const end=(event:TouchEvent)=>{
      detach();
      if(!start?.dragging){start=undefined;return;}
      const dx=(event.changedTouches[0].clientX-start.x)*(open?-1:1);
      const flick=dx>36&&dx/Math.max(1,event.timeStamp-start.time)>.5;
      if(event.cancelable)event.preventDefault();
      event.stopPropagation();
      finish(dx>panel.offsetWidth*.32||flick?!open:open);
    };
    window.addEventListener("touchstart",begin,{capture:true,passive:true});
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("touchstart",begin,true);
      detach();
      if(!open&&panel.open)panel.close();
      reset();
    };
  },[open]);
  return <ModalDialog dialogRef={drawer} open={open} onDismiss={onClose} dismissOnBackdrop
    aria-label={t("ui.navigation")} data-workspace-drawer=""
    className="m-0 h-dvh max-h-dvh w-[min(360px,88vw)] max-w-none border-0 bg-transparent p-0 text-[var(--color-text)]">
    <div className="flex h-full min-h-0 flex-col bg-[var(--color-sidebar-bg)] pb-[env(safe-area-inset-bottom)]">
      {children}
    </div>
  </ModalDialog>;
}
