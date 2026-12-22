import { useRef, type PointerEvent } from 'react';

export type PlanningDrop = {day:string;target?:string;parent?:string};
export function PlanningDragHandle({id,disabled,onStart,onEnd,onPlace}:{id:string;disabled:boolean;onStart:(id:string)=>void;onEnd:()=>void;onPlace:(id:string,drop:PlanningDrop)=>void}){
 const active=useRef<{pointer:number;x:number;y:number;originX:number;originY:number;moved:boolean;preview?:HTMLDivElement;highlight?:HTMLElement;drop?:PlanningDrop;frame?:number}|null>(null);
 const update=()=>{
  const d=active.current;if(!d||!d.moved)return;
  d.highlight?.style.removeProperty('outline');d.highlight?.style.removeProperty('background-color');d.highlight=undefined;d.drop=undefined;
  const hit=document.elementFromPoint(d.x,d.y);
  const day=hit?.closest<HTMLElement>('[data-planning-day]');
  const row=hit?.closest<HTMLElement>('[data-planning-row]');
  const root=row?.closest<HTMLElement>('[data-planning-root]');
  let target:HTMLElement|undefined;let label='移至有效位置';
  if(day){
   const left=day.getBoundingClientRect().left;
   const detach=d.x<d.originX-24&&d.x<left+55;
   if(detach){target=root??day;d.drop={day:day.dataset.planningDay!,target:root?.dataset.planningRoot===id?undefined:root?.dataset.planningRoot};label='成為獨立任務';}
   else if(row&&row.dataset.planningRow!==id){
    const rect=row.getBoundingClientRect(),ratio=(d.y-rect.top)/Math.max(1,rect.height);
    if(ratio>.25&&ratio<.75&&row.dataset.planningParent){target=row;d.drop={day:day.dataset.planningDay!,parent:row.dataset.planningParent};label='移入此事項';}
    else if(root&&root.dataset.planningRoot!==id&&root.dataset.planningMovable==='true'){target=root;d.drop={day:day.dataset.planningDay!,target:root.dataset.planningRoot};label='移至此事項之前';}
   }else if(!row){target=day;d.drop={day:day.dataset.planningDay!};label='移至此日期末尾（獨立任務）';}
  }
  if(target){d.highlight=target;target.style.outline='2px solid #3984ee';target.style.backgroundColor='rgba(57,132,238,.08)';}
  if(d.preview){d.preview.style.left=Math.max(8,Math.min(innerWidth-220,d.x+12))+'px';d.preview.style.top=Math.max(8,Math.min(innerHeight-64,d.y+16))+'px';d.preview.textContent=label;}
 };
 const scroll=()=>{const d=active.current;if(!d?.moved)return;let el=document.elementFromPoint(d.x,d.y) as HTMLElement|null;while(el){if(el.scrollHeight>el.clientHeight&&/(auto|scroll)/.test(getComputedStyle(el).overflowY)){const r=el.getBoundingClientRect();const delta=d.y<r.top+48?-12:d.y>r.bottom-48?12:0;if(delta){el.scrollTop+=delta;update();}break;}el=el.parentElement;}d.frame=requestAnimationFrame(scroll);};
 const finish=(event:PointerEvent<HTMLButtonElement>,cancel=false)=>{
  const d=active.current;if(!d||d.pointer!==event.pointerId)return;
  if(!cancel&&d.moved)update();active.current=null;
  if(d.frame!==undefined)cancelAnimationFrame(d.frame);d.preview?.remove();d.highlight?.style.removeProperty('outline');d.highlight?.style.removeProperty('background-color');
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  if(!cancel&&d.moved&&d.drop)onPlace(id,d.drop);onEnd();
 };
 return <button type="button" disabled={disabled} aria-label="拖曳排序" className="cursor-grab select-none touch-none px-2 py-2"
 onPointerDown={e=>{if(disabled||e.button!==0)return;active.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,originX:e.clientX,originY:e.clientY,moved:false};e.currentTarget.setPointerCapture(e.pointerId);}}
 onPointerMove={e=>{const d=active.current;if(!d||d.pointer!==e.pointerId)return;d.x=e.clientX;d.y=e.clientY;if(!d.moved&&Math.hypot(d.x-d.originX,d.y-d.originY)>8){d.moved=true;onStart(id);const p=document.createElement('div');p.className='fixed z-[9999] pointer-events-none rounded-lg bg-blue-600 px-3 py-2 text-sm text-white shadow-lg';document.body.append(p);d.preview=p;d.frame=requestAnimationFrame(scroll);}if(d.moved)update();}}
 onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>finish(e,true)}>⠿</button>;
}
