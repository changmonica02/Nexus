"use client";
import type {ReactNode} from "react";
import FloatingPanel from "../../components/FloatingPanel";
import {OutlinedField} from "../../components/OutlinedField";
import type {DrawTag} from "./engine";
export const fieldClass="min-h-11 w-full min-w-0 bg-transparent px-3 py-2 outline-none";
export const btn="min-h-11 rounded-lg px-3 hover:bg-zinc-500/10";
export const primary=btn+" bg-blue-600 text-white hover:bg-blue-700";
export function Field({label,value,onChange,type="text",placeholder}:{label:string;value:string;onChange:(v:string)=>void;type?:string;placeholder?:string}){return <OutlinedField label={label}><input type={type} className={fieldClass} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/></OutlinedField>}
export function TagPicker({tags,value,onChange}:{tags:DrawTag[];value:string[];onChange:(v:string[])=>void}){return <div className="flex flex-wrap gap-2">{tags.map(t=><button type="button" key={t.id} aria-pressed={value.includes(t.id)} onClick={()=>onChange(value.includes(t.id)?value.filter(id=>id!==t.id):[...value,t.id])} className={"rounded-full border border-[var(--color-border)] px-3 py-2 text-sm "+(value.includes(t.id)?"bg-blue-600 text-white":"")}>{t.name}</button>)}</div>}
export function EditDialog({title,onClose,onSave,disabled,children,onDelete}:{title:string;onClose:()=>void;onSave:()=>void;disabled?:boolean;children:ReactNode;onDelete?:()=>void}){return <FloatingPanel open label={title} onClose={onClose}><form className="space-y-4" onSubmit={e=>{e.preventDefault();if(!disabled)onSave();}}><h2 className="text-lg font-semibold">{title}</h2>{children}<div className="flex items-center gap-2">{onDelete&&<button type="button" className={btn+" text-red-500"} onClick={onDelete}>刪除</button>}<span className="flex-1"/><button type="button" className={btn} onClick={onClose}>取消</button><button type="submit" disabled={disabled} className={primary+" disabled:opacity-40"}>完成</button></div></form></FloatingPanel>}
