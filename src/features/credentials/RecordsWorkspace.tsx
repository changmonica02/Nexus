"use client";
import {useEffect,useRef,useState} from "react";
import {CredentialWorkspace} from "../../components/PrivateTools";
import {confirmDialog} from "../../lib/confirmDialog";
import {PageHeader} from "../../components/WorkspaceNavigation";
import {getSupabase} from "../../infrastructure/supabase/client";
import {validItems,type CredentialItem} from "./model";

type Snapshot={revision:number;items:CredentialItem[]};
export default function RecordsWorkspace({owner,registerSave}:{owner:string|null;registerSave?:(flush:()=>Promise<void>)=>()=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[active,setActive]=useState<string|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const current=useRef<Snapshot|null>(null),writing=useRef<Promise<void>|null>(null),desired=useRef<CredentialItem[]|null>(null),life=useRef<AbortController|null>(null);
 async function clientForOwner(verify=false){
  const client=getSupabase();if(!client||!owner)throw Error("請先登入 Nexus。");
  const {data,error}=await client.auth.getSession();if(error||data.session?.user.id!==owner||data.session.user.is_anonymous)throw Error("請先登入 Nexus。");
  if(verify){const result=await client.auth.getUser();if(result.error||result.data.user?.id!==owner||result.data.user.is_anonymous)throw Error("請先登入 Nexus。");}
  return client;
 }
 async function load(controller:AbortController){
  setError("");setBusy(true);
  try{
   const client=await clientForOwner(true);if(controller.signal.aborted)return;
   const {data,error}=await client.from("nexus_private_records").select("revision,items").eq("owner_id",owner!).abortSignal(controller.signal).maybeSingle();
   if(error)throw Error("無法讀取資料簿，請確認資料庫已完成設定。");
   const next={revision:data?.revision??0,items:data?.items??[]};
   if(!validItems(next.items)||!Number.isSafeInteger(next.revision))throw Error("資料格式錯誤。");
   if(!controller.signal.aborted){current.current=next;setSnapshot(next);setActive(null);}
  }catch(e){if(!controller.signal.aborted){current.current=null;setSnapshot(null);setError(e instanceof Error?e.message:"無法讀取資料簿。");}}
  finally{if(!controller.signal.aborted)setBusy(false);}
 }
 useEffect(()=>{
  const controller=new AbortController();life.current=controller;current.current=null;desired.current=null;writing.current=null;setSnapshot(null);setActive(null);void load(controller);
  const sub=getSupabase()?.auth.onAuthStateChange((_event,session)=>{if(!session||session.user.id!==owner){controller.abort();current.current=null;desired.current=null;setSnapshot(null);setActive(null);setError("請先登入 Nexus。");setBusy(false);}});
  return()=>{controller.abort();current.current=null;desired.current=null;sub?.data.subscription.unsubscribe();};
 // Owner is the component lifetime boundary.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner]);
 function flush():Promise<void>{
  if(writing.current)return writing.current;
  if(!desired.current)return Promise.resolve();
  const controller=life.current;
  if(!controller||controller.signal.aborted)return Promise.reject(Error("登入狀態已變更。"));
  setBusy(true);setError("");
  const task=(async()=>{
   try{
    const client=await clientForOwner();
    while(desired.current&&current.current&&!controller.signal.aborted){
     const previous=current.current,items=desired.current,revision=previous.revision+1;
     const result=previous.revision===0
      ?await client.from("nexus_private_records").insert({owner_id:owner!,revision,items}).select("revision").abortSignal(controller.signal).maybeSingle()
      :await client.from("nexus_private_records").update({revision,items}).eq("owner_id",owner!).eq("revision",previous.revision).select("revision").abortSignal(controller.signal).maybeSingle();
     if(controller.signal.aborted)throw Error("登入狀態已變更。");
     if(result.error||result.data?.revision!==revision)throw Error("儲存失敗或其他裝置已更新資料，請重試或重新載入。");
     current.current={revision,items};
     if(desired.current===items)desired.current=null;
     setSnapshot({revision,items:desired.current??items});
    }
   }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"儲存失敗。");throw e;}
   finally{if(!controller.signal.aborted){writing.current=null;setBusy(false);}}
  })();
  writing.current=task;return task;
 }
 useEffect(()=>registerSave?.(flush),[registerSave,owner]);
 useEffect(()=>{const prevent=(e:BeforeUnloadEvent)=>{if(desired.current||writing.current){e.preventDefault();e.returnValue="";}};window.addEventListener("beforeunload",prevent);return()=>window.removeEventListener("beforeunload",prevent);},[]);
 async function mutate(change:(items:CredentialItem[])=>CredentialItem[]){
  const previous=current.current;
  if(!previous||!life.current||life.current.signal.aborted)throw Error("資料簿目前無法儲存。");
  const items=change(desired.current??previous.items);
  if(!validItems(items)){setError("資料超出限制或格式不符。");throw Error("資料格式不符。");}
  desired.current=items;setSnapshot({...previous,items});return flush();
 }
 if(!snapshot)return <main className="flex h-full min-h-0 min-w-0 w-full flex-1 flex-col"><PageHeader title="資料簿"/><section className="w-full flex-1 px-4 py-4 sm:px-6 lg:px-8" aria-busy={!error}><div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-[var(--color-text)]"><p role={error?"alert":"status"} className="opacity-70">{error||"正在載入資料簿…"}</p>{error&&<button type="button" className="rounded-lg border border-[var(--color-border)] px-4 py-2 disabled:opacity-50" disabled={busy||!owner} onClick={()=>{if(life.current&&!life.current.signal.aborted)void load(life.current);}}>重新載入</button>}</div></section></main>;
 return <div className="flex min-h-0 min-w-0 flex-1 flex-col">
 {error&&<div role="alert" className="px-4 py-2 text-sm text-red-600">{error}<button disabled={busy} className="ml-2 underline" onClick={()=>void flush().catch(()=>{})}>重試儲存</button><button disabled={busy} className="ml-2 underline" onClick={async()=>{const controller=life.current;if(controller&&!controller.signal.aborted&&await confirmDialog("捨棄未儲存修改並重新載入？")&&life.current===controller&&!controller.signal.aborted&&!writing.current){desired.current=null;void load(controller);}}}>重新載入</button></div>}
 <fieldset disabled={!!error} className="m-0 flex w-full min-h-0 min-w-0 flex-1 border-0 p-0">
 <CredentialWorkspace pages={snapshot.items} page={snapshot.items.find(x=>x.id===active)} onOpen={setActive} onBack={()=>setActive(null)}
 onCreate={()=>{const id=crypto.randomUUID();const names=new Set(snapshot.items.map(x=>x.title));let title="未命名資料",i=1;while(names.has(title))title="未命名資料（"+i+++"）";void mutate(items=>[...items,{id,title,content_json:{fields:[{id:crypto.randomUUID(),label:"未命名欄位",value:""}]}}]).catch(()=>{});setActive(id);}}
 onUpdate={patch=>{if(active)void mutate(items=>items.map(x=>x.id===active?{...x,...(typeof patch==="function"?patch(x):patch)}:x)).catch(()=>{});}}
 onReorder={(from,to)=>{if(from===to)return;void mutate(items=>{const a=items.findIndex(x=>x.id===from),b=items.findIndex(x=>x.id===to);if(a<0||b<0)return items;const next=[...items];const [item]=next.splice(a,1);next.splice(b,0,item);return next;}).catch(()=>{});}}
 onRename={async(id,title)=>mutate(items=>items.map(x=>x.id===id?{...x,title}:x))}
 onDelete={async id=>{const saving=mutate(items=>items.filter(x=>x.id!==id));if(active===id)setActive(null);await saving;}}/>
 </fieldset></div>;
}
