"use client";
import {useState} from "react";
import {Copy} from "lucide-react";
import type {DrawPlan,DrawItem} from "./engine";
export default function DrawResults({plan,groups,onAgain,onBack}:{plan:DrawPlan;groups:DrawItem[][][];onAgain:()=>void;onBack:()=>void}){
 const [feedback,setFeedback]=useState("");
 const labels=plan.rules.map((r,i)=>r.name||"條件 "+(i+1));
 const copy=async()=>{try{await navigator.clipboard.writeText(["組別\t"+labels.join("\t"),...groups.map((g,i)=>[i+1,...g.map(r=>r.map(x=>x.label).join("、"))].join("\t"))].join("\n"));setFeedback("已複製");}catch{setFeedback("無法複製結果");}};
 return <section className="space-y-4"><div className="flex items-center justify-between"><div><h2 className="font-semibold">{plan.name||"單次抽選"}</h2><p className="text-xs opacity-60">{groups.length} 組 · {groups.flat(2).length} 筆{plan.unique?" · 不重複":""}</p></div><button type="button" aria-label="複製結果" className="min-h-11 px-3" onClick={()=>void copy()}><Copy size={18}/></button></div><div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th className="p-2">組別</th>{labels.map((label,i)=><th key={i} className="p-2">{label}</th>)}</tr></thead><tbody>{groups.map((g,i)=><tr key={i} className="border-t border-[var(--color-border)]"><td className="p-2">{i+1}</td>{g.map((r,j)=><td key={j} className="p-2">{r.map(x=>x.label).join("、")}</td>)}</tr>)}</tbody></table></div><p role="status" className="text-xs">{feedback}</p><div className="grid grid-cols-2 gap-2"><button className="min-h-11 rounded-lg border border-[var(--color-border)]" onClick={onBack}>調整條件</button><button className="min-h-11 rounded-lg bg-blue-600 text-white" onClick={onAgain}>重新抽選</button></div></section>;
}
