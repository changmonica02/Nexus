import { OutlinedField } from "../../components/OutlinedField";
import { control } from "./dashboard/styles";

export type LifeItemKind="task"|"schedule";
export function LifeItemKindSelect({value,change}:{value:LifeItemKind;change:(kind:LifeItemKind)=>void}){
 return <div role="group" aria-label="事項類型" className="grid grid-cols-2 gap-2">{(["task","schedule"] as const).map(kind=><button key={kind} type="button" aria-pressed={value===kind} className={control+(value===kind?" bg-zinc-500/15 font-semibold":"")} onClick={()=>change(kind)}>{kind==="task"?"任務":"行程"}</button>)}</div>;
}
export function LifeItemTitle({value,change,maxLength=160}:{value:string;change:(title:string)=>void;maxLength?:number}){
 return <OutlinedField className="grid gap-1" label="名稱"><input autoFocus required className={control} maxLength={maxLength} value={value} onChange={event=>change(event.target.value)}/></OutlinedField>;
}
