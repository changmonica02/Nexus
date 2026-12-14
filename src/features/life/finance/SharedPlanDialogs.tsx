import {useRef,useState} from "react";
import {FinancePanel,FinancePanelActions} from "./FinancePanels";
import {control} from "../dashboard/styles";
import {financeRows,financeRow,type FinanceRecord} from "./model";
import {decodeSharedEvent,sharedBalances,type StoredSharedSettings} from "./sharedBalance";
import {money,minorUnits,decimalText,currencyDigits} from "./money";
import {localDateInput} from "../../../lib/todoCalendar";
import {confirmDialog} from "../../../lib/confirmDialog";
import type {LifeRepository} from "../LifeRepository";

type Plan=FinanceRecord<"subscription">;
type Common={records:FinanceRecord[];repository:LifeRepository;close:()=>void};
const zero=BigInt(0);
export function sharedPlanEvents(row:Plan,records:FinanceRecord[]){
  return financeRows(records,"shared_event").filter(e=>e.payload.plan===row.id).sort((a,b)=>a.payload.sequence-b.payload.sequence);
}
export function sharedPlanBalance(row:Plan,records:FinanceRecord[]){
  return sharedBalances(sharedPlanEvents(row,records).map(e=>decodeSharedEvent(e.payload.event)));
}
export function SharedPlanEditor({row,records,repository,close,owner,base}:Common&{row?:Plan;owner:string|null;base:string}){
  const old=row?.payload.sharedBalance;
  const [title,setTitle]=useState(row?.payload.title??"");
  const [currency,setCurrency]=useState(row?.payload.currency??base);
  const [mode,setMode]=useState<StoredSharedSettings["mode"]>(old?.mode??"manual");
  const [pay,setPay]=useState(old?.payTotal??true);
  const [account,setAccount]=useState(old?.debitAccount??row?.payload.account??"");
  const [cycle,setCycle]=useState<Plan["payload"]["cycle"]>(row?.payload.cycle??"month");
  const [interval,setInterval]=useState(String(row?.payload.interval??1));
  const [next,setNext]=useState(row?.payload.next??localDateInput(new Date()));
  const fmt=(value:string)=>decimalText(BigInt(value),currencyDigits(currency));
  const [self,setSelf]=useState(old?BigInt(old.selfShare)>zero:true);
  const [selfAmount,setSelfAmount]=useState(fmt(old?.selfShare??"0"));
  const [members,setMembers]=useState(()=>old?.members.map(m=>({...m,amount:fmt(m.amount)}))??[{id:crypto.randomUUID(),name:"",amount:""}]);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const lock=useRef(false);
  const accounts=financeRows(records,"account").filter(a=>!a.payload.archived&&a.payload.currency===currency);
  let total=zero;
  try{total=members.reduce((sum,m)=>sum+minorUnits(m.amount||"0",currency),self?minorUnits(selfAmount||"0",currency):zero);}catch{}
  async function save(){
    if(lock.current)return;lock.current=true;setBusy(true);setError("");
    try{
      const settings:StoredSharedSettings={mode,payTotal:pay,debitAccount:pay?account:"",total:total.toString(),selfShare:self?minorUnits(selfAmount||"0",currency).toString():"0",
        members:members.map(m=>({...m,name:m.name.trim(),amount:minorUnits(m.amount||"0",currency).toString()}))};
      const payload:Plan["payload"]={title:title.trim(),notes:row?.payload.notes??"",currency,amount:"0",account:"",category:"",type:"income",scenario:"shared",cycle,interval:Number(interval),anchorDay:row&&next===row.payload.next?row.payload.anchorDay:Number(next.slice(8,10)),next,state:row?.payload.state??"active",trial:"",url:"",until:row?.payload.until,skipped:row?.payload.skipped,sharedBalance:settings,sharedSequence:row?.payload.sharedSequence??0};
      if(row?.payload.sharedBalance&&currency!==row.payload.currency)throw Error("既有方案不可變更幣別");
      if(pay&&!accounts.some(a=>a.id===account))throw Error("請選擇扣款帳戶");
      if(row)await repository.saveFinance({...row,payload});
      else await repository.saveFinance(financeRow(owner,"subscription",payload));
      close();
    }catch(e){setError(e instanceof Error?e.message:"儲存失敗");}finally{lock.current=false;setBusy(false);}
  }
  return <FinancePanel aria-label="共同分攤設定" busy={busy} onDismiss={close}>
    <header className="shrink-0 border-b border-[var(--color-border)] p-4 font-semibold">共同分攤設定</header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      <label className="grid gap-1">方案名稱<input className={control} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label className="grid gap-1">幣別<input className={control} value={currency} disabled={!!row} onChange={e=>{setCurrency(e.target.value.toUpperCase());setAccount("");}}/></label>
      <label className="grid gap-1">扣款方式<select className={control} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="manual">手動</option><option value="automatic">自動記帳</option></select></label>
      <div className="grid grid-cols-2 gap-2"><label>週期<select className={control+" w-full"} value={cycle} onChange={e=>setCycle(e.target.value as typeof cycle)}><option value="week">週</option><option value="month">月</option><option value="quarter">季</option><option value="year">年</option><option value="custom">天</option></select></label><label>間隔<input className={control+" w-full"} type="number" min="1" value={interval} onChange={e=>setInterval(e.target.value)}/></label></div>
      <label className="grid gap-1">下次扣款日期<input type="date" className={control} value={next} onChange={e=>setNext(e.target.value)}/></label>
      <label className="flex justify-between">由我支付總費用<input type="checkbox" checked={pay} onChange={e=>setPay(e.target.checked)}/></label>
      {pay&&<label className="grid gap-1">扣款帳戶<select className={control} value={account} onChange={e=>setAccount(e.target.value)}><option value="">選擇帳戶</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.payload.title}</option>)}</select></label>}
      <label className="flex justify-between">本人參與分攤<input type="checkbox" checked={self} onChange={e=>setSelf(e.target.checked)}/></label>
      {self&&<label className="grid gap-1">本人分攤金額<input className={control} inputMode="decimal" value={selfAmount} onChange={e=>setSelfAmount(e.target.value)}/></label>}
      <h3 className="font-semibold">成員與應繳金額</h3>
      {members.map((m,i)=><div key={m.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2"><input aria-label="成員名稱" className={control+" min-w-0"} value={m.name} onChange={e=>setMembers(current=>current.map(x=>x.id===m.id?{...x,name:e.target.value}:x))}/><input aria-label="應繳金額" className={control+" min-w-0"} inputMode="decimal" value={m.amount} onChange={e=>setMembers(current=>current.map(x=>x.id===m.id?{...x,amount:e.target.value}:x))}/><button type="button" className={control} disabled={members.length===1||!!row&&sharedPlanEvents(row,records).some(e=>e.payload.event.kind==="charge"&&e.payload.event.shares.some(s=>s.id===m.id)||e.payload.event.kind==="receipt"&&e.payload.event.member===m.id)} onClick={()=>setMembers(current=>current.filter((_,j)=>j!==i))}>移除</button></div>)}
      <button type="button" className={control} onClick={()=>setMembers(current=>[...current,{id:crypto.randomUUID(),name:"",amount:""}])}>新增成員</button>
      <p>每期總費用：{money(total,currency)}</p>{error&&<p role="alert">{error}</p>}
    </div>
    <FinancePanelActions><button className={control} disabled={busy} onClick={close}>取消</button><button className={control} disabled={busy} onClick={()=>void save()}>儲存</button></FinancePanelActions>
  </FinancePanel>;
}
export function SharedPlanDetail({row,records,repository,close,hide}:Common&{row:Plan;hide:boolean}){
  const settings=row.payload.sharedBalance!;
  const [view,setView]=useState<"main"|"settings"|"receipt"|"history"|"adjust">("main");
  const [member,setMember]=useState("");
  const [amount,setAmount]=useState("");
  const [account,setAccount]=useState("");
  const [date,setDate]=useState(localDateInput(new Date()));
  const [notes,setNotes]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const lock=useRef(false);
  const balance=sharedPlanBalance(row,records);
  const events=sharedPlanEvents(row,records);
  const accounts=financeRows(records,"account").filter(a=>!a.payload.archived&&a.payload.currency===row.payload.currency);
  const display=(v:bigint)=>hide?"••••":money(v,row.payload.currency);
  const signed=(v:bigint)=>hide?"••••":(v>zero?"+":v<zero?"−":"")+money(v<zero?-v:v,row.payload.currency);
  const memberBalance=(v:bigint)=>v<zero?"待收 "+display(-v):v>zero?"已預繳 "+display(v):"已結清";
  async function run(fn:()=>Promise<void>,after?:()=>void){if(lock.current)return;lock.current=true;setBusy(true);setError("");try{await fn();after?.();}catch(e){setError(e instanceof Error?e.message:"操作失敗");}finally{lock.current=false;setBusy(false);}}
  function openReceipt(id:string){
    setMember(id);const v=balance.members.get(id)??zero;
    setAmount(decimalText(v<zero?-v:BigInt(settings.members.find(m=>m.id===id)?.amount??"0"),currencyDigits(row.payload.currency)));
    setAccount(accounts.find(a=>a.id===account)?.id??accounts[0]?.id??"");setDate(localDateInput(new Date()));setNotes("");setError("");setView("receipt");
  }
  if(view==="settings")return <SharedPlanEditor row={row} records={records} repository={repository} close={()=>setView("main")} owner={row.workspace_owner_id} base={row.payload.currency}/>;
  let projected=balance.members.get(member)??zero;try{projected+=minorUnits(amount||"0",row.payload.currency);}catch{}
  return <FinancePanel aria-label={row.payload.title} busy={busy} onDismiss={()=>view==="main"?close():setView("main")}>
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--color-border)] p-4"><h2 className="font-semibold">{(view==="receipt"||view==="adjust")?(view==="adjust"?"調整餘額 · ":"收款 · ")+settings.members.find(m=>m.id===member)?.name:view==="history"?"歷史紀錄":row.payload.title}</h2><button className={control} disabled={busy} onClick={()=>view==="main"?close():setView("main")}>關閉</button></header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
    {view==="main"?<>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm opacity-70">共同分攤 · {settings.mode==="automatic"?"自動續費":"手動計費"} · 下次計費 {row.payload.next}</p><button className={control} onClick={()=>setView("settings")}>管理</button></div>
      <div className="grid grid-cols-2 gap-4 border-b border-[var(--color-border)] pb-4"><div><span className="text-sm opacity-70">每期總費用</span><strong className="block text-2xl tabular-nums">{display(BigInt(settings.total))}</strong></div><div><span className="text-sm opacity-70">本人分攤</span><strong className="block text-2xl tabular-nums">{display(BigInt(settings.selfShare))}</strong></div><div><span className="text-sm opacity-70">未收款</span><strong className="block text-2xl tabular-nums text-green-700 dark:text-green-300">{display(balance.outstanding)}</strong></div><div><span className="text-sm opacity-70">已預繳</span><strong className="block text-2xl tabular-nums">{display(balance.prepaid)}</strong></div></div>
      {settings.mode==="manual"&&<button className={control+" w-full"} disabled={busy||row.payload.state!=="active"||!!row.payload.until&&row.payload.next>row.payload.until} onClick={()=>void run(async()=>{if(await confirmDialog({title:"確認扣款",message:"記錄一次購買，並扣除所有成員的應繳金額？"}))await repository.chargeSharedBalance(row,localDateInput(new Date()));})}>確認扣款 {settings.payTotal?display(BigInt(settings.total)):"（不扣本人帳戶）"}</button>}
      <h3 className="font-semibold">成員</h3>
      {settings.members.map(m=><div key={m.id} className="flex items-center gap-2 border-b border-[var(--color-border)] py-2"><span className="min-w-0 flex-1 break-words">{m.name}</span><strong className="text-sm tabular-nums">{memberBalance(balance.members.get(m.id)??zero)}</strong><button className={control} disabled={busy} onClick={()=>openReceipt(m.id)}>收款</button><button className={control} disabled={busy} onClick={()=>{openReceipt(m.id);setAmount("");setView("adjust");}}>調整</button></div>)}
      <p>扣款帳戶 {settings.payTotal?accounts.find(a=>a.id===settings.debitAccount)?.payload.title??"未指定":"不扣款"}</p>
      <button className={control} onClick={()=>setView("history")}>歷史紀錄</button> {row.payload.state!=="cancelled"&&<button className={control} disabled={busy} onClick={()=>void run(()=>repository.saveFinance({...row,payload:{...row.payload,state:row.payload.state==="paused"?"active":"paused"}}))}>{row.payload.state==="paused"?"恢復方案":"暫停方案"}</button>}
    </>:view==="adjust"?<>
      <p>目前餘額 {signed(balance.members.get(member)??zero)}</p>
      <label className="grid gap-1">異動金額（正數增加、負數扣除）<input className={control} inputMode="text" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <p>調整後餘額 {signed(projected)}；不影響財務帳戶。</p>
      <button className={control+" w-full"} disabled={busy} onClick={()=>void run(()=>repository.adjustSharedBalance(row,member,minorUnits(amount,row.payload.currency),date),()=>setView("main"))}>確認調整</button>
    </>:view==="receipt"?<>
      <p>目前餘額 {signed(balance.members.get(member)??zero)}</p>
      <label className="grid gap-1">收款金額<input className={control} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label className="grid gap-1">收款帳戶<select className={control} value={account} onChange={e=>setAccount(e.target.value)}><option value="">選擇帳戶</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.payload.title}</option>)}</select></label>
      <label className="grid gap-1">日期<input type="date" className={control} max={localDateInput(new Date())} value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label className="grid gap-1">備註（選填）<input className={control} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      <p>收款後餘額 {signed(projected)}</p>
      <button className={control+" w-full"} disabled={busy} onClick={()=>void run(()=>repository.receiveSharedBalance(row,member,minorUnits(amount,row.payload.currency),account,date,notes),()=>setView("main"))}>確認收款</button>
    </>:events.slice().reverse().map(item=>{const e=item.payload.event;const reversed=events.some(v=>v.payload.event.kind==="reverse"&&v.payload.event.target===e.id);return <div className="border-b border-[var(--color-border)] py-2" key={item.id}><p>{e.date} · {e.kind==="charge"?"扣款":e.kind==="receipt"?"收款 · "+(settings.members.find(m=>m.id===e.member)?.name??e.member):e.kind==="adjustment"?"調整":"撤銷"} {e.kind==="receipt"?display(BigInt(e.amount)):e.kind==="adjustment"?signed(BigInt(e.delta)):e.kind==="charge"&&e.cash?display(-BigInt(e.cash.delta)):""} {reversed?" · 已撤銷":""}</p>{!reversed&&e.kind!=="reverse"&&<button className={control} disabled={busy} onClick={()=>void run(async()=>{if(await confirmDialog({title:"撤銷異動",message:"恢復相關成員餘額及帳戶？"}))await repository.reverseSharedBalance(row,e.id,localDateInput(new Date()));})}>撤銷</button>}</div>;})}
    {error&&<p role="alert">{error}</p>}
    </div>
  </FinancePanel>;
}
