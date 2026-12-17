"use client";
import {useEffect,useRef,useState} from "react";
import {CredentialWorkspace} from "../../components/PrivateTools";
import {PageHeader} from "../../components/WorkspaceNavigation";
import {getSupabase} from "../../infrastructure/supabase/client";
import {validItems,type CredentialItem} from "./model";

type Snapshot={revision:number;items:CredentialItem[]};
export default function RecordsWorkspace({owner}:{owner:string|null}){
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[active,setActive]=useState<string|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const current=useRef<Snapshot|null>(null),writing=useRef(false),life=useRef<AbortController|null>(null);
 async function clientForOwner(){
  const client=getSupabase();if(!client||!owner)throw Error("請先登入 Nexus。");
  const {data,error}=await client.auth.getUser();if(error||data.user?.id!==owner||data.user.is_anonymous)throw Error("請先登入 Nexus。");
  return client;
 }
 async function load(controller:AbortController){
  setError("");setBusy(true);
  try{
   const client=await clientForOwner();if(controller.signal.aborted)return;
   const {data,error}=await client.from("nexus_private_records").select("revision,items").eq("owner_id",owner!).abortSignal(controller.signal).maybeSingle();
   if(error)throw Error("無法讀取資料簿，請確認資料庫已完成設定。");
   const next={revision:data?.revision??0,items:data?.items??[]};
   if(!validItems(next.items)||!Number.isSafeInteger(next.revision))throw Error("資料格式錯誤。");
   if(!controller.signal.aborted){current.current=next;setSnapshot(next);setActive(null);}
  }catch(e){if(!controller.signal.aborted){current.current=null;setSnapshot(null);setError(e instanceof Error?e.message:"無法讀取資料簿。");}}
  finally{if(!controller.signal.aborted)setBusy(false);}
 }
 useEffect(()=>{
  const controller=new AbortController();life.current=controller;current.current=null;setSnapshot(null);setActive(null);void load(controller);
  const sub=getSupabase()?.auth.onAuthStateChange((_event,session)=>{if(!session||session.user.id!==owner){controller.abort();current.current=null;setSnapshot(null);setActive(null);setError("請先登入 Nexus。");setBusy(false);}});
  return()=>{controller.abort();current.current=null;sub?.data.subscription.unsubscribe();};
 // Owner is the component lifetime boundary.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner]);
 async function mutate(change:(items:CredentialItem[])=>CredentialItem[]){
  const previous=current.current,controller=life.current;
  if(!previous||!controller||controller.signal.aborted||writing.current)throw Error("資料簿目前無法儲存。");
  const items=change(previous.items);if(!validItems(items)){setError("資料超出限制或格式不符。");throw Error("資料格式不符。");}
  writing.current=true;setBusy(true);setError("");
  try{
   const client=await clientForOwner();if(controller.signal.aborted)throw Error("登入狀態已變更。");
   const revision=previous.revision+1;
   const result=previous.revision===0
    ?await client.from("nexus_private_records").insert({owner_id:owner!,revision,items}).select("revision").abortSignal(controller.signal).maybeSingle()
    :await client.from("nexus_private_records").update({revision,items}).eq("owner_id",owner!).eq("revision",previous.revision).select("revision").abortSignal(controller.signal).maybeSingle();
   if(result.error||result.data?.revision!==revision)throw Error("儲存失敗或其他裝置已更新資料，請重新載入後再試。");
   if(!controller.signal.aborted){const next={revision,items};current.current=next;setSnapshot(next);}
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"儲存失敗。");throw e;}
  finally{writing.current=false;if(!controller.signal.aborted)setBusy(false);}
 }
 if(!snapshot)return <main className="p-4"><PageHeader title="資料簿"/><p role="status">{error||"正在載入資料簿…"}</p><button disabled={busy||!owner} onClick={()=>{if(life.current&&!life.current.signal.aborted)void load(life.current);}}>重新載入</button></main>;
 return <div className="flex min-h-0 flex-1 flex-col">
 {(error||busy)&&<div role="status" className="px-4 py-2 text-sm">{error||"正在儲存…"}{error&&<button disabled={busy} className="ml-2 underline" onClick={()=>{if(life.current)void load(life.current);}}>重新載入</button>}</div>}
 <fieldset disabled={busy||!!error} className="flex min-h-0 min-w-0 flex-1 border-0 p-0">
 <CredentialWorkspace pages={snapshot.items} page={snapshot.items.find(x=>x.id===active)} onOpen={setActive} onBack={()=>setActive(null)}
 onCreate={()=>{const id=crypto.randomUUID();const names=new Set(snapshot.items.map(x=>x.title));let title="未命名資料",i=1;while(names.has(title))title="未命名資料（"+i+++"）";void mutate(items=>[...items,{id,title,content_json:{fields:[{id:crypto.randomUUID(),label:"未命名欄位",value:""}]}}]).then(()=>setActive(id)).catch(()=>{});}}
 onUpdate={patch=>{if(active)void mutate(items=>items.map(x=>x.id===active?{...x,...(typeof patch==="function"?patch(x):patch)}:x)).catch(()=>{});}}
 onRename={async(id,title)=>mutate(items=>items.map(x=>x.id===id?{...x,title}:x))}
 onDelete={async id=>{await mutate(items=>items.filter(x=>x.id!==id));if(active===id)setActive(null);}}/>
 </fieldset></div>;
}
