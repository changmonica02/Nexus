"use client";
import {useState,useEffect} from "react";
import {Plus,Settings,Folder,Images,ChevronRight,Copy,Eye,EyeOff,MoreVertical} from "lucide-react";
import {PageHeader} from "./WorkspaceNavigation";
import {OutlinedField,OutlinedFieldGroup} from "./OutlinedField";
import {confirmDialog} from "../lib/confirmDialog";
import type {Page} from "../lib/types";
const control="min-h-11 w-full min-w-0 bg-transparent px-3 py-2 outline-none";
const btn="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-3 hover:bg-zinc-500/10";
const shell="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--color-editor-bg)] text-[var(--color-text)]";
const panel="mx-auto w-full max-w-3xl space-y-4 px-4 py-4 sm:px-10";
type Album={id:string;name:string;expiry:string;days:number};
type ShotSettings={albums:Album[];directions:string[]};
const shotKey="nexus-local-screenshot-settings-v1";
const initial=():ShotSettings=>({albums:[{id:"default",name:"預設相簿",expiry:"forever",days:3}],directions:Array(5).fill("default")});
function readShots():ShotSettings{try{const x=JSON.parse(localStorage.getItem(shotKey)??"null");return x&&Array.isArray(x.albums)&&x.albums.length&&Array.isArray(x.directions)&&x.directions.length===5?x:initial();}catch{return initial();}}
const durations=[["forever","永久保留"],["hour","1 小時"],["1","24 小時"],["3","3 天"],["7","7 天"],["30","30 天"],["90","90 天"],["custom","自訂"]];
export function ScreenshotWorkspace(){
 const [data,setData]=useState(initial),[view,setView]=useState<"home"|"album"|"retention"|"settings">("home"),[selected,setSelected]=useState("default"),[creating,setCreating]=useState(false),[name,setName]=useState(""),[error,setError]=useState("");
 useEffect(()=>setData(readShots()),[]);
 const save=(next:ShotSettings)=>{try{localStorage.setItem(shotKey,JSON.stringify(next));setData(next);setError("");}catch{setError("無法儲存本機設定");}};
 const album=data.albums.find(a=>a.id===selected)??data.albums[0];
 const patch=(p:Partial<Album>)=>save({...data,albums:data.albums.map(a=>a.id===album.id?{...a,...p}:a)});
 const duration=(a:Album)=>a.expiry==="custom"?a.days+" 天":durations.find(d=>d[0]===a.expiry)?.[1]??"永久保留";
 return <main className={shell}><section className={panel}><PageHeader title={view==="home"?"截圖":view==="settings"?"截圖設定":view==="retention"?"相簿設定":album.name} onBack={view==="home"?undefined:()=>setView(view==="retention"?"album":"home")} actions={view==="home"?<><button className={btn} aria-label="新增相簿" onClick={()=>setCreating(!creating)}><Plus size={20}/></button><button className={btn} aria-label="截圖設定" onClick={()=>setView("settings")}><Settings size={20}/></button></>:view==="album"?<button className={btn} aria-label="相簿設定" onClick={()=>setView("retention")}><Settings size={20}/></button>:undefined}/>
 {error&&<p role="alert">{error}</p>}
 {view==="home"&&<><p className="text-xs opacity-60">本機功能 · 原生截圖與圖片管理尚未啟用</p>{creating&&<form className="flex gap-2" onSubmit={e=>{e.preventDefault();if(!name.trim())return;save({...data,albums:[...data.albums,{id:crypto.randomUUID(),name:name.trim(),expiry:"forever",days:3}]});setCreating(false);setName("");}}><OutlinedField label="相簿名稱" className="flex-1"><input className={control} value={name} onChange={e=>setName(e.target.value)}/></OutlinedField><button className={btn} type="submit">新增</button></form>}<div className="rounded-xl bg-zinc-500/10 p-5 text-center"><Images className="mx-auto opacity-60"/><p className="text-xl font-semibold">0</p><p className="text-xs opacity-60">本機截圖</p></div><h2 className="font-semibold">相簿</h2><div className="grid grid-cols-2 gap-3">{data.albums.map(a=><button key={a.id} className="min-w-0 rounded-xl border border-[var(--color-border)] p-4 text-left" onClick={()=>{setSelected(a.id);setView("album");}}><Folder className="mb-3 opacity-60"/><p className="break-words font-medium">{a.name}</p><p className="text-xs opacity-60">0 張 · {duration(a)}</p></button>)}</div></>}
 {view==="album"&&<div className="flex min-h-48 flex-col items-center justify-center gap-2 opacity-60"><Images/><p>尚無截圖</p><p className="text-xs">{duration(album)}</p></div>}
 {view==="retention"&&<><OutlinedField label="相簿名稱"><input className={control} value={album.name} onChange={e=>patch({name:e.target.value})}/></OutlinedField><OutlinedField label="自動銷毀期限"><select className={control} value={album.expiry} onChange={e=>patch({expiry:e.target.value})}>{durations.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></OutlinedField>{album.expiry==="custom"&&<OutlinedField label="保留天數"><input className={control} type="number" min={1} value={album.days} onChange={e=>patch({days:Math.max(1,Math.floor(Number(e.target.value)||1))})}/></OutlinedField>}<p className="text-xs opacity-60">自圖片移入相簿起計算；目前僅儲存設定，未執行自動銷毀。</p></>}
 {view==="settings"&&<><h2 className="font-semibold">快速歸檔</h2>{["點擊／預設","↑ 向上","↓ 向下","← 向左","→ 向右"].map((label,i)=><OutlinedField key={label} label={label}><select className={control} value={data.directions[i]} onChange={e=>save({...data,directions:data.directions.map((v,j)=>i===j?e.target.value:v)})}>{data.albums.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></OutlinedField>)}<p className="text-xs opacity-60">設定僅存於本機，不參與雲端同步。手勢功能待原生 App 實作。</p></>}
 </section></main>;
}
export function CredentialWorkspace({pages,page,onOpen,onCreate,onBack,onUpdate,onDelete}:{pages:Page[];page?:Page;onOpen:(id:string)=>void;onCreate:()=>void;onBack:()=>void;onUpdate:(patch:Partial<Page>)=>void;onDelete:(id:string)=>Promise<void>}){
 const [search,setSearch]=useState(""),[visible,setVisible]=useState(false),[menu,setMenu]=useState(false),[feedback,setFeedback]=useState("");
 useEffect(()=>{setVisible(false);setMenu(false);setFeedback("");},[page?.id]);
 const value=(page?.content_json??{}) as {account?:string;password?:string};
 const update=(key:"account"|"password",text:string)=>onUpdate({content_json:{account:value.account??"",password:value.password??"",[key]:text},content_text:""});
 async function copy(text:string){try{await navigator.clipboard.writeText(text);setFeedback("已複製");}catch{setFeedback("無法複製，請手動選取");}}
 return <main className={shell}><section className={panel}><PageHeader title={page?page.title||"未命名帳密":"帳密"} onBack={page?onBack:undefined} actions={page?<button className={btn} aria-label="帳密選單" aria-expanded={menu} onClick={()=>setMenu(!menu)}><MoreVertical size={20}/></button>:<button className={btn} aria-label="新增帳密" onClick={onCreate}><Plus size={20}/></button>}/>
 <p className="rounded-lg bg-amber-500/10 p-2 text-xs">開發測試功能：資料會同步至雲端，尚未提供端對端加密。請勿輸入真實帳號或密碼。</p>
 {page?<>{menu&&<div className="space-y-2 rounded-lg border border-[var(--color-border)] p-3"><OutlinedField label="名稱"><input className={control} value={page.title} onChange={e=>onUpdate({title:e.target.value})}/></OutlinedField><button className={btn+" text-red-500"} onClick={()=>void (async()=>{if(await confirmDialog("確定刪除此帳密項目？"))try{await onDelete(page.id);}catch{setFeedback("刪除失敗");}})()}>刪除帳密</button></div>}
 <OutlinedFieldGroup label="帳號"><div className="flex items-center gap-1"><input aria-label="帳號" autoComplete="off" spellCheck={false} className={control} value={value.account??""} onChange={e=>update("account",e.target.value)}/><button className={btn} aria-label="複製帳號" onClick={()=>void copy(value.account??"")}><Copy size={18}/></button></div></OutlinedFieldGroup>
 <OutlinedFieldGroup label="密碼"><div className="flex items-center gap-1"><input aria-label="密碼" type={visible?"text":"password"} autoComplete="new-password" spellCheck={false} className={control} value={value.password??""} onChange={e=>update("password",e.target.value)}/><button className={btn} aria-label={visible?"隱藏密碼":"顯示密碼"} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button><button className={btn} aria-label="複製密碼" onClick={()=>void copy(value.password??"")}><Copy size={18}/></button></div></OutlinedFieldGroup><p role="status" className="text-xs opacity-70">{feedback}</p></>:<><OutlinedField label="搜尋帳密"><input className={control} value={search} onChange={e=>setSearch(e.target.value)}/></OutlinedField><div className="divide-y divide-[var(--color-border)]">{pages.filter(p=>p.title.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(p=><button key={p.id} className="flex min-h-12 w-full items-center justify-between gap-3 py-3 text-left" onClick={()=>onOpen(p.id)}><span className="min-w-0 break-words">{p.title||"未命名帳密"}</span><ChevronRight size={18} className="shrink-0 opacity-60"/></button>)}</div>{!pages.length&&<p className="py-8 text-center text-sm opacity-60">尚無帳密項目</p>}</>}
 </section></main>;
}
