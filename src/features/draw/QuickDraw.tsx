"use client";
import {useState,useRef,useEffect} from "react";
import {OutlinedField} from "../../components/OutlinedField";
import {PageHeader} from "../../components/WorkspaceNavigation";
import {readQuick,writeQuick} from "./quickPreferences";
import {shuffle,numbers,integer,weightedIndex} from "./engine";
const control="min-h-11 w-full min-w-0 bg-transparent px-3 py-2";
const button="min-h-11 rounded-lg border border-[var(--color-border)] px-3 py-2";
export const modes=[["number","隨機號碼"],["sort","隨機排序"],["wheel","轉盤"],["dice","骰子"],["group","隨機分組"],["list","名單抽取"]] as const;
export type Mode=typeof modes[number][0];
export function QuickDraw({mode,onBack,owner}:{mode:Mode;onBack:()=>void;owner:string|null}){
 const [prefs,setPrefs]=useState(()=>readQuick(mode,owner));
 const [result,setResult]=useState<string[]>([]),[error,setError]=useState(""),[angle,setAngle]=useState(0),[spinning,setSpinning]=useState(false);
 const [winner,setWinner]=useState<number|null>(null);
 const {min,max,count,repeat,items,sides,groups,groupMode,remove,weighted}=prefs;
 const patch=(p:Partial<typeof prefs>)=>{setPrefs(old=>{const next={...old,...p};return next;});setResult([]);setWinner(null);setError("");setAngle(0);};
 useEffect(()=>{writeQuick(mode,owner,prefs);},[mode,owner,prefs]);
 const setMin=(v:string)=>patch({min:v}),setMax=(v:string)=>patch({max:v}),setCount=(v:string)=>patch({count:v}),setRepeat=(v:boolean)=>patch({repeat:v}),setItems=(v:string)=>patch({items:v}),setSides=(v:string)=>patch({sides:v}),setGroups=(v:string)=>patch({groups:v}),setGroupMode=(v:string)=>patch({groupMode:v}),setRemove=(v:boolean)=>patch({remove:v}),setWeighted=(v:boolean)=>patch({weighted:v});
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
 const list=items.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,1000);
 const wheel=list.map(x=>{const p=x.lastIndexOf("|");return weighted&&p>=0?{label:x.slice(0,p).trim(),weight:Number(x.slice(p+1))}:{label:x,weight:1};});
 const total=wheel.reduce((s,x)=>s+(Number.isFinite(x.weight)&&x.weight>0?x.weight:0),0);
 let start=0;const segments=wheel.map(x=>{const from=start;start+=total>0&&Number.isFinite(x.weight)&&x.weight>0?x.weight/total*360:0;return {...x,from,to:start};});
 const palette=["#79988b","#b5a07d","#809ab7","#a085ad","#bb8380","#929b75"];
 function run(){if(spinning)return;setError("");setResult([]);setWinner(null);try{
  if(mode==="number")setResult(numbers(Number(min),Number(max),Number(count),repeat).map(String));
  else if(mode==="dice")setResult(numbers(1,integer(Number(sides),2,100000),integer(Number(count),1,100),true).map(String));
  else {if(!list.length)throw Error("請輸入候選資料");
   if(mode==="sort")setResult(shuffle(list));
   if(mode==="list"){const n=integer(Number(count),1,1000);if(!repeat&&n>list.length)throw Error("候選資料不足");setResult(repeat?Array.from({length:n},()=>list[Math.floor(Math.random()*list.length)]):shuffle(list).slice(0,n));}
   if(mode==="group"){const n=integer(Number(groups),1,list.length);const shuffled=shuffle(list);const size=groupMode==="size"?Math.ceil(list.length/n):n;const buckets=Array.from({length:size},()=>[] as string[]);shuffled.forEach((x,i)=>buckets[groupMode==="size"?Math.floor(i/n):i%size].push(x));setResult(buckets.map((x,i)=>"第 "+(i+1)+" 組："+x.join("、")));}
   if(mode==="wheel"){if(wheel.some(x=>!x.label||!Number.isFinite(x.weight)||x.weight<=0))throw Error("轉盤權重須大於零");const i=weightedIndex(wheel.map(x=>x.weight));const target=360-(segments[i].from+segments[i].to)/2;setSpinning(true);setAngle(old=>Math.ceil(old/360)*360+1440+target);timer.current=setTimeout(()=>{setResult([wheel[i].label]);setWinner(i);setSpinning(false);},1900);}
  }
 }catch(e){setError(e instanceof Error?e.message:"抽選失敗");}}
 const field=(label:string,value:string,change:(v:string)=>void)=><OutlinedField label={label}><input aria-label={label} type="number" className={control} value={value} onChange={e=>change(e.target.value)}/></OutlinedField>;
 return <main className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--color-editor-bg)] text-[var(--color-text)]"><section className="mx-auto max-w-3xl space-y-4 p-4 sm:px-10"><PageHeader title={modes.find(m=>m[0]===mode)?.[1]??"快速抽選"} onBack={onBack}/>
 <fieldset disabled={spinning} className="grid min-w-0 gap-3">
 {mode==="number"&&<div className="grid grid-cols-2 gap-3">{field("最小號碼",min,setMin)}{field("最大號碼",max,setMax)}</div>}
 {mode==="dice"&&field("骰子面數",sides,setSides)}
 {!["number","dice"].includes(mode)&&<OutlinedField label={mode==="wheel"&&weighted?"每行一筆：內容 | 權重":"每行一筆候選資料"}><textarea rows={5} className={control} value={items} onChange={e=>setItems(e.target.value)}/></OutlinedField>}
 {["number","dice","list"].includes(mode)&&field(mode==="dice"?"骰子數量":"抽取數量",count,setCount)}
 {mode==="number"&&<div className="flex gap-2"><button type="button" className={button} onClick={()=>setCount("1")}>抽取 1 個</button><button type="button" className={button} onClick={()=>{patch({count:String(Number(max)-Number(min)+1),repeat:false});}}>全部亂序</button></div>}
 {["number","list"].includes(mode)&&<label><input type="checkbox" checked={repeat} onChange={e=>setRepeat(e.target.checked)}/> 允許重複</label>}
 {mode==="group"&&<><OutlinedField label="分組方式"><select className={control} value={groupMode} onChange={e=>setGroupMode(e.target.value)}><option value="groups">指定組數</option><option value="size">每組人數</option></select></OutlinedField>{field(groupMode==="size"?"每組人數":"組數",groups,setGroups)}</>}
 {mode==="wheel"&&<><div className="flex flex-wrap gap-3"><label><input type="checkbox" checked={weighted} onChange={e=>setWeighted(e.target.checked)}/> 權重</label><label><input type="checkbox" checked={remove} onChange={e=>setRemove(e.target.checked)}/> 抽中後可移除</label></div>{segments.length>0&&total>0&&<div className="relative mx-auto aspect-square w-full max-w-72"><div className="absolute left-1/2 top-0 z-10 -translate-x-1/2 border-x-[10px] border-t-[22px] border-x-transparent border-t-[var(--color-text)]"/><div className="absolute inset-3 rounded-full border border-[var(--color-border)]" style={{background:"conic-gradient("+segments.map((x,i)=>palette[i%palette.length]+" "+x.from+"deg "+x.to+"deg").join(",")+")",transform:"rotate("+angle+"deg)",transition:spinning?"transform 1.8s cubic-bezier(.12,.7,.1,1)":"none"}}>{segments.length<=24&&segments.map((x,i)=><span key={i} className="absolute max-w-[35%] truncate text-xs text-white" style={{left:50+32*Math.sin((x.from+x.to)*Math.PI/360)+"%",top:50-32*Math.cos((x.from+x.to)*Math.PI/360)+"%",transform:"translate(-50%,-50%)"}}>{x.label}</span>)}</div></div>}</>}
 <button type="button" className={button+" font-semibold"} onClick={run}>{spinning?"旋轉中":mode==="wheel"?"旋轉轉盤":mode==="sort"?"打亂排序":mode==="dice"?"擲骰":mode==="group"?"開始分組":"開始抽選"}</button></fieldset>
 {error&&<p role="alert">{error}</p>}{result.length>0&&<section className="space-y-2"><div className="flex items-center justify-between"><h3 className="font-semibold">抽選結果</h3><button type="button" className={button} onClick={()=>void navigator.clipboard.writeText(result.join("\n")).catch(()=>setError("無法複製結果"))}>複製</button></div><ol className={mode==="number"||mode==="dice"?"grid grid-cols-5 gap-2":"space-y-1"}>{result.map((x,i)=><li key={i} className="rounded-lg bg-zinc-500/10 p-2 break-words">{x}</li>)}</ol>{mode==="dice"&&<p>合計：{result.reduce((s,x)=>s+Number(x),0)}</p>}{mode==="wheel"&&remove&&winner!==null&&<button type="button" className={button} onClick={()=>setItems(list.filter((_,i)=>i!==winner).join("\n"))}>移除抽中的項目</button>}</section>}</section></main>;
}
