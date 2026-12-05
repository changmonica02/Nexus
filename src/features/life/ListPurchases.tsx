"use client";
import { OutlinedField } from "../../components/OutlinedField";
import { confirmDialog } from "../../lib/confirmDialog";
import { useRef, useState, type FormEvent } from "react";
import type { LifeItem, LifeList } from "./lists";
import type { LifeRepository } from "./LifeRepository";
import type { StockPosition } from "./inventory";
import { purchasedCount } from "./replenishment";

const control="min-h-11 min-w-0 max-w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-editor-bg)] px-2";
const today=()=>new Date().toLocaleDateString("sv-SE");
function usePurchaseWrite(refresh:()=>Promise<void>){
 const pending=useRef(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function run(write:()=>Promise<void>){
  if(pending.current)return false;
  pending.current=true;setBusy(true);setError("");
  try{await write();await refresh();return true;}
  catch(e){setError(e instanceof Error?e.message:String(e));return false;}
  finally{pending.current=false;setBusy(false);}
 }
 return {busy,error,run};
}
export function AddReplenishment({source,lists,repo,refresh}:{source:LifeItem;lists:LifeList[];repo:LifeRepository;refresh:()=>Promise<void>}){
 const [open,setOpen]=useState(false),{busy,error,run}=usePurchaseWrite(refresh);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const data=new FormData(event.currentTarget);
  const target=lists.find(row=>row.id===data.get("list"));if(!target)return;
  const price=String(data.get("price")??"")||null;
  if(await run(()=>repo.requestRestock(source,target,{planned:Number(data.get("quantity")),unit:String(data.get("unit")),price,currency:price?String(data.get("currency")).toUpperCase():null,note:String(data.get("note")??"")})))setOpen(false);
 }
 return <div className="space-y-2"><button className={control} onClick={()=>setOpen(!open)}>加入購物清單</button>
  {open&&<form className="grid gap-2 sm:grid-cols-2" onSubmit={submit}>
   <OutlinedField className="grid" label={"購物清單"}><select aria-label="購物清單" className={control} name="list" required defaultValue=""><option value="">選擇清單</option>{lists.filter(row=>row.id!==source.list_id).map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></OutlinedField>
   <OutlinedField className="grid" label={"預計購入數量"}><input className={control} type="number" min="1" max="100000" required name="quantity" defaultValue="1"/></OutlinedField>
   <OutlinedField className="grid" label={"購入單位"}><input className={control} name="unit" defaultValue="件" required maxLength={20}/></OutlinedField>
   <OutlinedField className="grid" label={"預計單價"}><input className={control} type="number" name="price" min="0" step=".0001"/></OutlinedField>
   <OutlinedField className="grid" label={"幣別"}><input className={control} name="currency" defaultValue="TWD" maxLength={3}/></OutlinedField>
   <OutlinedField className="grid" label={"品牌、規格及備註"}><input className={control} name="note" maxLength={1000}/></OutlinedField>
   <button className={control} disabled={busy}>建立補貨需求</button>
  </form>}{error&&<p role="alert">{error}</p>}</div>;
}
export function PurchaseItem({item,source,positions,repo,refresh}:{item:LifeItem;source?:LifeItem;positions:StockPosition[];repo:LifeRepository;refresh:()=>Promise<void>}){
 const [open,setOpen]=useState(false),{busy,error,run}=usePurchaseWrite(refresh);
 const request=item.replenishment;if(!request)return null;
 const bought=purchasedCount(request),remaining=request.planned-bought;
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!source)return;
  const data=new FormData(event.currentTarget),price=String(data.get("price")??"")||null;
  const receipt={id:crypto.randomUUID(),quantity:Number(data.get("quantity")),date:String(data.get("date")),price,currency:price?String(data.get("currency")).toUpperCase():null,stocked:data.has("stocked")};
  if(await run(()=>repo.confirmPurchase(item,source,receipt,{capacity:Number(data.get("capacity")),unit:String(data.get("unit")),expiry:String(data.get("expiry")??"")||null,position_id:String(data.get("position")??"")||null})))setOpen(false);
 }
 return <section className="space-y-2 border-b border-[var(--color-border)] py-2">
  <h3 className="font-semibold">{item.title} · {request.cancelled?"已取消":remaining===0?"已購齊":bought?"部分購入":"待購入"}</h3>
  <p>預計 {request.planned} {request.unit} · 已購入 {bought} · 尚待購入 {request.cancelled?0:remaining}</p>
  {request.note&&<p>{request.note}</p>}
  {!request.cancelled&&remaining>0&&<div className="flex flex-wrap gap-2">
   <button className={control} disabled={busy||!source} onClick={()=>setOpen(!open)}>確認購入</button>
   <button className={control} disabled={busy} onClick={async()=>{if(await confirmDialog({title:"取消剩餘需求",message:"取消尚待購入的數量？",confirmLabel:"取消需求",danger:true}))void run(()=>repo.save("life_items",{...item,replenishment:{...request,cancelled:true}}));}}>取消剩餘需求</button>
  </div>}
  {!request.cancelled&&<details><summary>調整待購入數量</summary><form className="flex gap-2" onSubmit={event=>{
   event.preventDefault();const quantity=Number(new FormData(event.currentTarget).get("remaining"));
   void run(()=>repo.save("life_items",{...item,replenishment:{...request,planned:bought+quantity}}));
  }}><OutlinedField label="新的待購入數量"><input className={control} aria-label="新的待購入數量" key={remaining} name="remaining" defaultValue={remaining} type="number" min={bought?0:1} max={100000-bought} required/></OutlinedField><button className={control} disabled={busy}>儲存數量</button></form></details>}
  {open&&!request.cancelled&&remaining>0&&<form onSubmit={submit} className="grid gap-2 sm:grid-cols-2">
   <OutlinedField className="grid" label={"本次購入數量"}><input className={control} name="quantity" type="number" min="1" max={Math.min(100,remaining)} defaultValue="1" required/></OutlinedField>
   <OutlinedField className="grid" label={"購入日期"}><input className={control} name="date" type="date" defaultValue={today()} required/></OutlinedField>
   <OutlinedField className="grid" label={"實際單價"}><input className={control} name="price" type="number" min="0" step=".0001" defaultValue={request.price??""}/></OutlinedField>
   <OutlinedField className="grid" label={"幣別"}><input className={control} name="currency" maxLength={3} defaultValue={request.currency??"TWD"}/></OutlinedField>
   <label><input type="checkbox" name="stocked" defaultChecked/> 加入來源物品庫存</label>
   <OutlinedField className="grid" label={"每件容量"}><input className={control} name="capacity" type="number" min=".000001" step=".000001" defaultValue="1" required/></OutlinedField>
   <OutlinedField className="grid" label={"容量單位"}><input className={control} name="unit" maxLength={20} defaultValue={request.unit} required/></OutlinedField>
   <OutlinedField className="grid" label={"保存期限"}><input className={control} name="expiry" type="date"/></OutlinedField>
   <OutlinedField className="grid" label={"存放位置"}><select name="position" className={control}><option value="">未指定</option>{positions.filter(row=>!row.deleted_at).map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></OutlinedField>
   <button className={control} disabled={busy}>儲存購入</button>
  </form>}
  {request.receipts.map(row=><div key={row.id} className="flex flex-wrap items-center gap-2 text-sm">
   <span>{row.date} · {row.quantity} {request.unit}{row.price!==null&&" · "+row.price+" "+row.currency}{request.reversals?.includes(row.id)?" · 已撤銷":row.stocked?" · 已入庫":" · 已購入"}</span>
   {!request.reversals?.includes(row.id)&&<button className={control} disabled={busy} onClick={async()=>{if(await confirmDialog({title:"撤銷購入",message:"撤銷這筆購入？已開封、使用或移動的批次須由容器盤點修正。",confirmLabel:"撤銷購入",danger:true}))void run(()=>repo.reversePurchase(item,row));}}>撤銷購入</button>}
  </div>)}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
