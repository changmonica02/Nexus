"use client";
import { useEffect, useRef, type ReactNode } from "react";
import ModalDialog from "./ModalDialog";
import { useLanguage } from "../lib/LanguageContext";

export default function FloatingSidebar({open,onOpen,onClose,children}:{
  open:boolean; onOpen:()=>void; onClose:()=>void; children:ReactNode;
}) {
  const {t}=useLanguage();
  const drawer=useRef<HTMLDialogElement>(null);
  const swipeReturnFocus=useRef<HTMLElement|null>(null);
  const actions=useRef({onOpen,onClose});
  useEffect(()=>{actions.current={onOpen,onClose};},[onOpen,onClose]);
  useEffect(()=>{
    const panel=drawer.current;
    if(!panel)return;
    if(!open)swipeReturnFocus.current=null;
    let start: {id:number;x:number;y:number;time:number;dragging:boolean}|undefined;
    let timer:number|undefined;
    const reset=()=>{
      panel.style.removeProperty("transform");
      panel.style.removeProperty("transition");
      panel.style.removeProperty("--shade");
    };
    const moveTo=(offset:number)=>{
      const width=panel.offsetWidth;
      if(!width)return;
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
          if(panel.open)panel.close();
          if(open)actions.current.onClose();
          else swipeReturnFocus.current=null;
        }else if(!open)actions.current.onOpen();
        reset();
      },panel.style.transition==="none"?0:160);
    };
    const cancel=()=>{
      if(start?.dragging)finish(open);
      start=undefined;
    };
    const usesHorizontalGesture=(target:Element)=>{
      if(target.closest("input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=slider],canvas,[draggable=true],[data-no-drawer]"))return true;
      for(let element:Element|null=target;element;element=element.parentElement){
        const style=window.getComputedStyle(element);
        if(style.touchAction==="none"||style.touchAction==="pan-x"||
          (/(auto|scroll)/.test(style.overflowX)&&element.scrollWidth>element.clientWidth+1))return true;
        if(element===panel)break;
      }
      return false;
    };
    const begin=(event:TouchEvent)=>{
      if(event.touches.length!==1)return cancel();
      if(timer!==undefined||!(event.target instanceof Element))return;
      // Do not compete with another modal, editing, or a horizontal scroller.
      if(Array.from(document.querySelectorAll("dialog[open]")).some(dialog=>dialog!==panel))return;
      if(open&&!panel.contains(event.target))return;
      if(usesHorizontalGesture(event.target)||window.getSelection()?.isCollapsed===false)return;
      const touch=event.touches[0];
      start={id:touch.identifier,x:touch.clientX,y:touch.clientY,time:event.timeStamp,dragging:false};
    };
    const move=(event:TouchEvent)=>{
      if(!start)return;
      if(event.touches.length!==1)return cancel();
      const touch=event.touches[0];
      if(touch.identifier!==start.id)return cancel();
      const dx=touch.clientX-start.x, dy=touch.clientY-start.y;
      if(!start.dragging){
        if(Math.max(Math.abs(dx),Math.abs(dy))<7)return;
        if(Math.abs(dx)<1.35*Math.abs(dy)||(open?dx>=0:dx<=0)||!event.cancelable)return cancel();
        start.dragging=true;
        // Preserve focus from before the modal preview for ModalDialog's close lifecycle.
        if(!open){
          swipeReturnFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
          if(!panel.open)panel.showModal();
        }
        panel.style.transition="none";
      }
      if(event.cancelable)event.preventDefault();
      event.stopPropagation();
      moveTo(open?dx:dx-panel.offsetWidth);
    };
    const end=(event:TouchEvent)=>{
      if(!start?.dragging){start=undefined;return;}
      const touch=Array.from(event.changedTouches).find(item=>item.identifier===start?.id);
      if(!touch)return cancel();
      const dx=(touch.clientX-start.x)*(open?-1:1);
      const flick=dx>30&&dx/Math.max(1,event.timeStamp-start.time)>.45;
      if(event.cancelable)event.preventDefault();
      event.stopPropagation();
      finish(dx>Math.min(96,panel.offsetWidth*.28)||flick?!open:open);
    };
    // Register before touchstart so the browser knows horizontal movement may be cancelled.
    window.addEventListener("touchstart",begin,{capture:true,passive:true});
    window.addEventListener("touchmove",move,{capture:true,passive:false});
    window.addEventListener("touchend",end,{capture:true,passive:false});
    window.addEventListener("touchcancel",cancel,true);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("touchstart",begin,true);
      window.removeEventListener("touchmove",move,true);
      window.removeEventListener("touchend",end,true);
      window.removeEventListener("touchcancel",cancel,true);
      if(!open&&panel.open)panel.close();
      reset();
    };
  },[open]);
  return <ModalDialog dialogRef={drawer} returnFocusRef={swipeReturnFocus} open={open} onDismiss={onClose} dismissOnBackdrop
    aria-label={t("ui.navigation")} data-workspace-drawer="" autoFocus
    className="m-0 h-dvh max-h-dvh w-[min(360px,88vw)] max-w-none border-0 bg-transparent p-0 text-[var(--color-text)]">
    <div className="flex h-full min-h-0 flex-col bg-[var(--color-sidebar-bg)] pb-[env(safe-area-inset-bottom)]">
      {children}
    </div>
  </ModalDialog>;
}
