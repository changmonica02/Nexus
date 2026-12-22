import { useRef, type PointerEvent } from 'react';

export type PlanningDrop = {day:string;target?:string;parent?:string;minute?:number};
export function PlanningDragHandle({id,disabled,onStart,onEnd,onPlace,label="拖曳排序"}:{id:string;disabled:boolean;label?:string;onStart:(id:string)=>void;onEnd:()=>void;onPlace:(id:string,drop:PlanningDrop)=>void}){
 const active=useRef<{pointer:number;x:number;y:number;originX:number;originY:number;moved:boolean;preview?:HTMLDivElement;ghost?:HTMLElement;line?:HTMLDivElement;source?:HTMLElement;highlight?:HTMLElement;drop?:PlanningDrop;frame?:number}|null>(null);
 const update=()=>{
  const d=active.current;if(!d||!d.moved)return;
  d.highlight?.style.removeProperty('outline');d.highlight?.style.removeProperty('background-color');d.highlight=undefined;d.drop=undefined;if(d.line)d.line.style.display='none';
  const hit=document.elementFromPoint(d.x,d.y);
  const day=hit?.closest<HTMLElement>('[data-planning-day]');
  const row=hit?.closest<HTMLElement>('[data-planning-row]');
  const root=row?.closest<HTMLElement>('[data-planning-root]');
  let target:HTMLElement|undefined;let insertY:number|undefined;let label='移至有效位置';
  const timeline=hit?.closest<HTMLElement>('[data-planning-time]');
  if(timeline){
   const rect=timeline.getBoundingClientRect();
   const minute=Math.max(0,Math.min(1425,Math.floor((d.y-rect.top)/rect.height*96)*15));
   d.drop={day:timeline.dataset.planningTime!,minute};
   target=timeline;
   label='安排於 '+d.drop.day+' '+String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
  }else if(day){
   const left=day.getBoundingClientRect().left;
   const detach=d.x<d.originX-24&&d.x<left+55;
   if(detach){target=root??day;insertY=root?.getBoundingClientRect().top??day.getBoundingClientRect().bottom;d.drop={day:day.dataset.planningDay!,target:root?.dataset.planningRoot===id?undefined:root?.dataset.planningRoot};label='成為獨立任務';}
   else if(row&&row.dataset.planningRow!==id){
    const rect=row.getBoundingClientRect(),ratio=(d.y-rect.top)/Math.max(1,rect.height);
    if(ratio>.25&&ratio<.75&&row.dataset.planningParent){target=row;d.drop={day:day.dataset.planningDay!,parent:row.dataset.planningParent};label='移入此事項';}
    else if(root&&root.dataset.planningRoot!==id&&root.dataset.planningMovable==='true'){const after=ratio>=.75;const next=after?Array.from(day.querySelectorAll<HTMLElement>('[data-planning-root][data-planning-movable="true"]')).filter(el=>el.dataset.planningRoot!==id).find(el=>el.getBoundingClientRect().top>=root.getBoundingClientRect().bottom-1):root;target=root;insertY=after?root.getBoundingClientRect().bottom:root.getBoundingClientRect().top;d.drop={day:day.dataset.planningDay!,target:next?.dataset.planningRoot};label=after?'移至此事項之後':'移至此事項之前';}
   }else if(!row){target=day;insertY=day.getBoundingClientRect().bottom-4;d.drop={day:day.dataset.planningDay!};label='移至此日期末尾（獨立任務）';}
  }
  if(timeline&&d.drop?.minute!==undefined&&d.line){const rect=timeline.getBoundingClientRect();Object.assign(d.line.style,{display:'block',left:rect.left+'px',top:(rect.top+d.drop.minute/1440*rect.height)+'px',width:rect.width+'px'});}else if(target&&insertY!==undefined&&d.line){const rect=target.getBoundingClientRect();const left=day!.getBoundingClientRect().left;Object.assign(d.line.style,{display:'block',left:left+'px',top:insertY+'px',width:Math.max(0,rect.right-left)+'px'});}else if(target){d.highlight=target;target.style.outline='2px solid #3984ee';target.style.backgroundColor='rgba(57,132,238,.08)';}
  if(d.ghost){const w=d.ghost.offsetWidth;d.ghost.style.left=Math.max(8,Math.min(innerWidth-w-8,d.x+18))+'px';d.ghost.style.top=Math.max(8,Math.min(innerHeight-d.ghost.offsetHeight-8,d.y- d.ghost.offsetHeight/2))+'px';}
  if(d.preview){d.preview.style.left=Math.max(8,Math.min(innerWidth-220,d.x+12))+'px';d.preview.style.top=Math.max(8,Math.min(innerHeight-64,d.y+36))+'px';d.preview.textContent=label;}
 };
 const scroll=()=>{const d=active.current;if(!d?.moved)return;let el=document.elementFromPoint(d.x,d.y) as HTMLElement|null;while(el){if(el.scrollHeight>el.clientHeight&&/(auto|scroll)/.test(getComputedStyle(el).overflowY)){const r=el.getBoundingClientRect();const delta=d.y<r.top+48?-12:d.y>r.bottom-48?12:0;if(delta){el.scrollTop+=delta;update();}break;}el=el.parentElement;}d.frame=requestAnimationFrame(scroll);};
 const finish=(event:PointerEvent<HTMLButtonElement>,cancel=false)=>{
  const d=active.current;if(!d||d.pointer!==event.pointerId)return;
  if(!cancel&&d.moved)update();active.current=null;
  if(d.frame!==undefined)cancelAnimationFrame(d.frame);d.preview?.remove();d.ghost?.remove();d.line?.remove();d.source?.style.removeProperty('opacity');d.highlight?.style.removeProperty('outline');d.highlight?.style.removeProperty('background-color');
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  if(!cancel&&d.moved&&d.drop)onPlace(id,d.drop);onEnd();
 };
 return <button type="button" disabled={disabled} aria-label={label} className="cursor-grab select-none touch-none px-2 py-2"
 onPointerDown={e=>{if(disabled||e.button!==0)return;active.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,originX:e.clientX,originY:e.clientY,moved:false,source:e.currentTarget.closest<HTMLElement>('[data-planning-row]')??undefined};e.currentTarget.setPointerCapture(e.pointerId);}}
 onPointerMove={e=>{const d=active.current;if(!d||d.pointer!==e.pointerId)return;d.x=e.clientX;d.y=e.clientY;if(!d.moved&&Math.hypot(d.x-d.originX,d.y-d.originY)>8){d.moved=true;onStart(id);if(d.source){const original=d.source.firstElementChild as HTMLElement|null;const ghost=(original??d.source).cloneNode(true) as HTMLElement;ghost.removeAttribute('id');ghost.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));ghost.setAttribute('aria-hidden','true');ghost.inert=true;ghost.classList.add('fixed','z-[9998]','pointer-events-none','rounded-lg','border','shadow-lg','bg-[var(--color-bg)]','px-2');ghost.style.width=Math.min(420,d.source.getBoundingClientRect().width,innerWidth-16)+'px';document.body.append(ghost);d.ghost=ghost;d.source.style.opacity='0.4';}const line=document.createElement('div');line.className='fixed z-[9997] pointer-events-none h-[2px] rounded-full bg-blue-500';line.style.display='none';const dot=document.createElement('span');dot.className='absolute -left-1 -top-[3px] size-2 rounded-full bg-blue-500';line.append(dot);document.body.append(line);d.line=line;const p=document.createElement('div');p.className='fixed z-[9999] pointer-events-none rounded-lg bg-blue-600 px-3 py-2 text-sm text-white shadow-lg';document.body.append(p);d.preview=p;d.frame=requestAnimationFrame(scroll);}if(d.moved)update();}}
 onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}>⠿</button>;
}
