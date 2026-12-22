import { useRef, type PointerEvent } from 'react';

export type PlanningDrop = {day:string;target?:string;parent?:string};
export function PlanningDragHandle({id,disabled,onStart,onEnd,onPlace}:{id:string;disabled:boolean;onStart:(id:string)=>void;onEnd:()=>void;onPlace:(id:string,drop:PlanningDrop)=>void}){
 const active=useRef<{pointer:number;x:number;y:number;moved:boolean}|null>(null);
 const finish=(event:PointerEvent<HTMLButtonElement>,cancel=false)=>{
  const drag=active.current;if(!drag||drag.pointer!==event.pointerId)return;
  active.current=null;
  if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  if(!cancel&&drag.moved){
   const target=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-planning-drop]');
   const day=target?.dataset.planningDay??target?.closest<HTMLElement>('[data-planning-day]')?.dataset.planningDay;
   if(target&&day)onPlace(id,{day,target:target.dataset.planningBefore,parent:target.dataset.planningParent});
  }
  onEnd();
 };
 return <button type="button" disabled={disabled} aria-label="拖曳排序" className="cursor-grab select-none touch-none px-2 py-2" draggable={!disabled}
 onDragStart={e=>{e.dataTransfer.setData('text/plain',id);onStart(id);}} onDragEnd={onEnd}
 onPointerDown={e=>{if(e.pointerType==='mouse'||disabled)return;active.current={pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false};e.currentTarget.setPointerCapture(e.pointerId);}}
 onPointerMove={e=>{const drag=active.current;if(!drag||drag.pointer!==e.pointerId)return;if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8){drag.moved=true;onStart(id);}}}
 onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)}>⠿</button>;
}
