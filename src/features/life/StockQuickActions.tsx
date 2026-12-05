"use client";
import { OutlinedField } from "../../components/OutlinedField";
import { useRef, useState } from "react";
import { Pencil } from "lucide-react";
import ModalDialog from "../../components/ModalDialog";
import type { LifeRepository } from "./LifeRepository";
import type { LifeItem } from "./lists";
import type { StockEvent } from "./inventory";
import { emptyStockPreferences, type StockPreferences, type StockShortcut } from "./stockPreferences";

const control="min-h-11 rounded-lg border border-[var(--color-border)] bg-[var(--color-editor-bg)] px-3";
const dialogClass="m-auto w-[min(94vw,32rem)] max-h-[85dvh] overflow-auto rounded-xl bg-[var(--color-bg)] p-4 text-[var(--color-text)]";
const localTime=()=>{const now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,16);};

export function StockQuickActions({item,containers,repo,refresh,savePreferences,openHistory}:{
 item:LifeItem;containers:StockEvent[];repo:LifeRepository;refresh:()=>Promise<void>;
 savePreferences:(prefs:StockPreferences)=>Promise<void>;openHistory:()=>void;
}){
 const prefs=item.stock_preferences??emptyStockPreferences();
 const opened=containers.filter(row=>row.state==="open");
 const defaultContainer=opened.find(row=>row.container_id===prefs.container)??(opened.length===1?opened[0]:undefined);
 const [panel,setPanel]=useState<"manual"|"settings"|null>(null);
 const [container,setContainer]=useState("");
 const [amount,setAmount]=useState("");
 const [time,setTime]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const locked=useRef(false);
 const [unitFilter,setUnitFilter]=useState("");
 const [notice,setNotice]=useState("");
 const current=opened.find(row=>row.container_id===container);
 function manual(shortcut?:StockShortcut){
  setAmount(shortcut?String(shortcut.amount):"");setTime(localTime());setUnitFilter(shortcut?.unit??"");
  setContainer(defaultContainer&&(!shortcut||defaultContainer.unit===shortcut.unit)?defaultContainer.container_id:"");setPanel("manual");
 }
 async function write(action:()=>Promise<void>){
  if(locked.current)return;
  locked.current=true;setBusy(true);setError("");setNotice("");
  try{await action();setPanel(null);}
  catch(e){setError(e instanceof Error?e.message:String(e));}
  finally{locked.current=false;setBusy(false);}
 }
 async function consume(row:StockEvent,quantity:number,at:number){
  await repo.consumeStock(row,quantity,row.unit,at);
  await refresh();setNotice("已記錄消耗");
 }
 function shortcut(slot:StockShortcut|null){
  setError("");
  if(!slot){setPanel("settings");return;}
  if(!defaultContainer||defaultContainer.unit!==slot.unit||defaultContainer.remaining<slot.amount){
   manual(slot);setError("請選擇有足夠剩餘量且單位相符的使用中容器");return;
  }
  void write(()=>consume(defaultContainer,slot.amount,Date.now()));
 }
 const caption=(row:StockEvent)=>row.container_id.slice(-8)+" · "+row.remaining+" "+row.unit+" · "+row.purchased_on;
 return <section aria-label="快速消耗" className="space-y-1">
  <div className="flex flex-wrap items-center gap-1">
   <button className={control} disabled={busy||!opened.length} aria-label="手動消耗" onClick={()=>{setError("");manual();}}>－</button>
   {prefs.shortcuts.map((slot,index)=><button key={index} className={control} disabled={busy} aria-label={slot?`消耗 ${slot.amount} ${slot.unit}`:`設定快捷用量 ${index+1}`} onClick={()=>shortcut(slot)}>{slot?`－${slot.amount} ${slot.unit}`:"－自訂"}</button>)}
   <button className={control} aria-label="消耗管理" onClick={()=>{setError("");setPanel("settings");}}><Pencil size={16}/></button>
  </div>
  {notice&&<p role="status" className="text-sm">{notice}</p>}
  {!panel&&error&&<p role="alert">{error}</p>}
  {panel&&<ModalDialog className={dialogClass} aria-label={panel==="manual"?"本次消耗":"消耗管理"} busy={busy} onDismiss={()=>setPanel(null)}>
   <h3 className="mb-3 font-semibold">{panel==="manual"?"本次消耗":"消耗管理"} · {item.title}</h3>
   {panel==="manual"?<form className="grid gap-2" onSubmit={event=>{
    event.preventDefault();if(current)void write(()=>consume(current,Number(amount),new Date(time).getTime()));
   }}>
    <OutlinedField className="grid" label={"使用中容器"}><select className={control} required value={container} onChange={event=>setContainer(event.target.value)}>
     <option value="">選擇容器</option>{opened.filter(row=>!unitFilter||row.unit===unitFilter).map(row=><option key={row.id} value={row.container_id}>{caption(row)}</option>)}
    </select></OutlinedField>
    <OutlinedField className="grid" label={<>本次消耗量 {current?.unit??unitFilter}</>}><input className={control} required type="number" min="0.000001" step="0.000001" max={current?.remaining} value={amount} onChange={event=>setAmount(event.target.value)}/></OutlinedField>
    <OutlinedField className="grid" label={"使用時間"}><input className={control} type="datetime-local" value={time} required onChange={event=>setTime(event.target.value)}/></OutlinedField>
    <button className={control} disabled={busy||!current}>儲存消耗</button>
   </form>:<form className="grid gap-3" onSubmit={event=>{
    event.preventDefault();const data=new FormData(event.currentTarget);
    const slot=(i:number):StockShortcut|null=>{const raw=String(data.get("amount"+i)??"").trim();return raw?{amount:Number(raw),unit:String(data.get("unit"+i)??"").trim()}:null;};
    const optional=(key:string)=>{const raw=String(data.get(key)??"");return raw?Number(raw):undefined;};
    const next={container:String(data.get("container")??"")||null,shortcuts:[slot(0),slot(1)] as StockPreferences["shortcuts"],afterOpeningDays:optional("days"),minimumContainers:optional("minimum")};
    void write(async()=>{await savePreferences(next);setNotice("已儲存消耗設定");});
   }}>
    {[0,1].map(i=><div className="grid grid-cols-[2fr_1fr] gap-2" key={i}>
     <OutlinedField className="grid" label={<>快捷用量 {i+1}</>}><input className={control+" min-w-0"} type="number" min="0.000001" step="0.000001" name={"amount"+i} defaultValue={prefs.shortcuts[i]?.amount} placeholder="留空可清除"/></OutlinedField>
     <OutlinedField className="grid" label={<>單位 {i+1}</>}><input className={control+" min-w-0"} maxLength={20} name={"unit"+i} defaultValue={prefs.shortcuts[i]?.unit??defaultContainer?.unit??""}/></OutlinedField>
    </div>)}
    <OutlinedField className="grid" label={"預設容器"}><select className={control} name="container" defaultValue={prefs.container??""}><option value="">未指定</option>{opened.map(row=><option key={row.id} value={row.container_id}>{caption(row)}</option>)}</select></OutlinedField>
    <OutlinedField className="grid" label={"開封後有效天數"}><input className={control} name="days" type="number" min="0" max="100000" defaultValue={prefs.afterOpeningDays}/></OutlinedField>
    <OutlinedField className="grid" label={"補貨提醒件數"}><input className={control} name="minimum" type="number" min="0" max="100000" defaultValue={prefs.minimumContainers}/></OutlinedField>
    <button className={control} disabled={busy}>儲存設定</button>
    <button type="button" className={control} onClick={()=>{setPanel(null);openHistory();}}>盤點、修正與異動歷史</button>
   </form>}
   {error&&<p role="alert" className="my-2">{error}</p>}
   <button className={control+" mt-2"} disabled={busy} onClick={()=>setPanel(null)}>取消</button>
  </ModalDialog>}
 </section>;
}
