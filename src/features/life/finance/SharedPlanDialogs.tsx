import {useRef,useState} from "react";
import {FinancePanel,FinancePanelActions} from "./FinancePanels";
import {control} from "../dashboard/styles";
import {financeRows,financeRow,type FinanceRecord} from "./model";
import {decodeSharedEvent,isSharedBilling,sharedBalances,type StoredSharedSettings} from "./sharedBalance";
import { recurringTerms } from "./ledger";
import { sharedAmounts } from "./sharedAmounts";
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
export function SharedPlanEditor({row,records,repository,close,owner,base,onPersonal,hide}:Common&{row?:Plan;owner:string|null;base:string;onPersonal?:()=>void;hide?:boolean}){
  const old=row?.payload.sharedBalance;
  const [title,setTitle]=useState(row?.payload.title??"");
  const [currency,setCurrency]=useState(row?.payload.currency??base);
  const [mode,setMode]=useState<StoredSharedSettings["mode"]>(isSharedBilling(row?.payload??{})?old!.mode:row?.payload.billingMode??"manual");
  const legacy = row?.payload.participants?.length ? recurringTerms(row.payload,row.payload.next) : undefined;
  const legacyAmounts = legacy?.split ? sharedAmounts(BigInt(legacy.split.total),legacy.split.method,legacy.split.inputs.map(BigInt)) : undefined;
  const [payer,setPayer]=useState(old ? old.payTotal ? "self" : old.payer ?? "none" : legacy?.split?.payer ? "legacy" : "self");
  const pay = payer === "self";
  const [account,setAccount]=useState((isSharedBilling(row?.payload??{})?old?.debitAccount:row?.payload.account)??"");
  const [cycle,setCycle]=useState<Plan["payload"]["cycle"]>(row?.payload.cycle??"month");
  const [interval,setInterval]=useState(String(row?.payload.interval??1));
  const [next,setNext]=useState(row?.payload.next??localDateInput(new Date()));
  const fmt=(value:string)=>decimalText(BigInt(value),currencyDigits(currency));
  const [self,setSelf]=useState(old?BigInt(old.selfShare)>zero:true);
  const [selfAmount,setSelfAmount]=useState(fmt(old?.selfShare??legacyAmounts?.[0]?.toString()??row?.payload.amount??"0"));
  const [members,setMembers]=useState<(StoredSharedSettings["members"][number])[]>(()=>old?.members.map(m=>({...m,amount:fmt(m.amount)}))
    ?? legacy?.participants?.map((name,index)=>({id:legacy.participantIds?.[name]??crypto.randomUUID(),name,amount:fmt(legacyAmounts?.[index+1]?.toString()??legacy.memberAmounts?.[name]??legacy.amount)}))
    ?? [{id:crypto.randomUUID(),name:"",amount:""}]);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const lock=useRef(false);
  const accounts=financeRows(records,"account").filter(a=>!a.payload.archived&&a.payload.currency===currency);
  const currentMembers=members.filter(member=>!member.archived);
  let total=zero;
  try{total=currentMembers.reduce((sum,m)=>sum+minorUnits(m.amount||"0",currency),self?minorUnits(selfAmount||"0",currency):zero);}catch{}
  async function save(){
    if(lock.current)return;lock.current=true;setBusy(true);setError("");
    try{
      const payerId=payer==="legacy"?members.find(m=>m.name.trim()===legacy?.split?.payer)?.id:payer;
      if(total<=zero || !pay && !currentMembers.some(m=>m.id===payerId) && !(payer==="none" && old && !old.payTotal && !old.payer)) throw Error("請確認金額及代墊者");
      const settings:StoredSharedSettings={mode,payTotal:pay,debitAccount:pay?account:"",
        ...(pay || payer==="none"?{}:{payer:payerId}),category:old?.category??row?.payload.category,total:total.toString(),selfShare:self?minorUnits(selfAmount||"0",currency).toString():"0",
        members:members.map(m=>({...m,name:m.name.trim(),amount:minorUnits(m.amount||"0",currency).toString()}))};
      const payload:Plan["payload"]={...row?.payload,title:title.trim(),notes:row?.payload.notes??"",currency,
        amount:row?.payload.amount??"0",account:row?.payload.account??"",category:row?.payload.category??"",
        type:"expense",scenario:"shared",cycle,interval:Number(interval),
        anchorDay:row&&next===row.payload.next?row.payload.anchorDay:Number(next.slice(8,10)),next,
        state:row?.payload.state??"active",trial:row?.payload.trial??"",url:row?.payload.url??"",
        sharedBalance:settings,sharedSequence:row?.payload.sharedSequence??0};
      if(row&&currency!==row.payload.currency)throw Error("既有方案不可變更幣別");
      if(pay&&!accounts.some(a=>a.id===account))throw Error("請選擇扣款帳戶");
      if(row)await repository.saveSharedPlan(row,payload);
      else await repository.saveFinance(financeRow(owner,"subscription",payload));
      close();
    }catch(e){setError(e instanceof Error?e.message:"儲存失敗");}finally{lock.current=false;setBusy(false);}
  }
  return <FinancePanel aria-label="共同分攤設定" busy={busy} onDismiss={close}>
    <header className="shrink-0 border-b border-[var(--color-border)] p-4 font-semibold">共同分攤設定</header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
      {onPersonal&&<label className="grid gap-1">負擔方式<select aria-label="負擔方式" className={control} value="shared" onChange={onPersonal}><option value="shared">共同分攤</option><option value="personal">個人負擔</option></select></label>}
      <label className="grid gap-1">方案名稱<input className={control} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label className="grid gap-1">幣別<input className={control} value={currency} disabled={!!row} onChange={e=>{setCurrency(e.target.value.toUpperCase());setAccount("");}}/></label>
      <label className="grid gap-1">扣款方式<select aria-label="扣款方式" className={control} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="manual">手動</option><option value="automatic">自動記帳</option></select></label>
      <div className="grid grid-cols-2 gap-2"><label>週期<select className={control+" w-full"} value={cycle} onChange={e=>setCycle(e.target.value as typeof cycle)}><option value="week">週</option><option value="month">月</option><option value="quarter">季</option><option value="year">年</option><option value="custom">天</option></select></label><label>間隔<input className={control+" w-full"} type="number" min="1" value={interval} onChange={e=>setInterval(e.target.value)}/></label></div>
      <label className="grid gap-1">下次扣款日期<input type="date" className={control} value={next} onChange={e=>setNext(e.target.value)}/></label>
      <label className="grid gap-1">實際支付總費用的人<select aria-label="實際支付總費用的人" className={control} value={payer} onChange={e=>setPayer(e.target.value)}>
        <option value="self">本人代墊</option>
        {payer==="none"&&<option value="none">沿用舊設定</option>}
        {payer==="legacy"&&<option value="legacy">{legacy?.split?.payer} 代墊</option>}
        {currentMembers.map((m,index)=><option key={m.id} value={m.id}>{m.name.trim()||"成員 "+(index+1)} 代墊</option>)}
      </select></label>
      {pay&&<label className="grid gap-1">扣款帳戶<select aria-label="扣款帳戶" className={control} value={account} onChange={e=>setAccount(e.target.value)}><option value="">選擇帳戶</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.payload.title}</option>)}</select></label>}
      <label className="flex justify-between">本人參與分攤<input type="checkbox" checked={self} onChange={e=>setSelf(e.target.checked)}/></label>
      {self&&<label className="grid gap-1">本人分攤金額<input className={control} inputMode="decimal" value={selfAmount} onChange={e=>setSelfAmount(e.target.value)}/></label>}
      <h3 className="font-semibold">成員與應繳金額</h3>
      {currentMembers.map(m=><div key={m.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
        <input aria-label="成員名稱" className={control+" min-w-0"} value={m.name} onChange={e=>setMembers(current=>current.map(x=>x.id===m.id?{...x,name:e.target.value}:x))}/>
        <input aria-label="應繳金額" className={control+" min-w-0"} inputMode="decimal" value={m.amount} onChange={e=>setMembers(current=>current.map(x=>x.id===m.id?{...x,amount:e.target.value}:x))}/>
        <button type="button" className={control} disabled={currentMembers.length===1} onClick={()=>{
          const hasHistory=row&&sharedPlanEvents(row,records).some(({payload:{event}})=>
            event.kind==="charge"?(event.payable?.id===m.id||event.shares.some(share=>share.id===m.id)):"member" in event&&event.member===m.id);
          setMembers(current=>hasHistory?current.map(x=>x.id===m.id?{...x,archived:true}:x):current.filter(x=>x.id!==m.id));
          if(payer===m.id)setPayer("self");
        }}>移除</button>
      </div>)}
      <button type="button" disabled={members.length>=30} className={control} onClick={()=>setMembers(current=>[...current,{id:crypto.randomUUID(),name:"",amount:""}])}>新增成員</button>
      {members.some(member=>member.archived)&&<details><summary>已離開成員</summary>
        {members.filter(member=>member.archived).map(member=><button type="button" className={control} key={member.id}
          onClick={()=>setMembers(current=>current.map(m=>m.id===member.id?{...m,archived:false}:m))}>重新加入 {member.name}</button>)}
      </details>}
      <p>每期總費用：{hide?"••••":money(total,currency)}</p>{error&&<p role="alert">{error}</p>}
    </div>
    <FinancePanelActions><button className={control} disabled={busy} onClick={close}>取消</button><button className={control} disabled={busy} onClick={()=>void save()}>儲存</button></FinancePanelActions>
  </FinancePanel>;
}
export function SharedPlanDetail({row,records,repository,close,hide,edit,initialView="main"}:Common&{
  row:Plan;hide:boolean;edit?:()=>void;initialView?:"main"|"history";
}){
  const settings=row.payload.sharedBalance!;
  const active=isSharedBilling(row.payload);
  const [view,setView]=useState<"main"|"receipt"|"history"|"adjust">(initialView);
  const [member,setMember]=useState("");
  const [payable,setPayable]=useState(false);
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
  const balanceText=(v:bigint, pay:boolean)=>v<zero?(pay?"待付 ":"待收 ")+display(-v):v>zero?(pay?"預付 ":"預收 ")+display(v):"已結清";
  const current=(payable?balance.payables:balance.members).get(member)??zero;
  const action=payable?"付款":"收款";
  const returnToMain=()=>active||initialView==="main"?setView("main"):close();
  const goBack=()=>view==="main"||view===initialView?close():returnToMain();
  async function run(fn:()=>Promise<void>,after?:()=>void){
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setError("");
    try{await fn();after?.();}
    catch(e){setError(e instanceof Error?e.message:"操作失敗");}
    finally{lock.current=false;setBusy(false);}
  }
  function openMember(id:string,pay:boolean,adjust:boolean){
    const v=(pay?balance.payables:balance.members).get(id)??zero;
    setMember(id);
    setPayable(pay);
    setAmount(adjust?"":decimalText(v<zero?-v:zero,currencyDigits(row.payload.currency)));
    setAccount(accounts.find(a=>a.id===account)?.id??accounts[0]?.id??"");
    setDate(localDateInput(new Date()));
    setNotes("");
    setError("");
    setView(adjust?"adjust":"receipt");
  }
  let projected=current;
  try{projected+=minorUnits(amount||"0",row.payload.currency);}catch{}
  const memberName=(id:string)=>settings.members.find(m=>m.id===id)?.name??"舊成員";
  const memberRows=settings.members.flatMap(m=>[false,true].flatMap(pay=>{
    const value=(pay?balance.payables:balance.members).get(m.id)??zero;
    const currentDirection=active&&!m.archived&&(pay?settings.payer===m.id:!settings.payer);
    return currentDirection||value!==zero?[{...m,pay,value}]:[];
  }));
  const historyLabel={charge:"計費",receipt:"收款",payment:"付款",adjustment:"餘額調整",reverse:"撤銷"};
  const available=row.payload.state==="active"&&(!row.payload.until||row.payload.next<=row.payload.until);
  return <FinancePanel aria-label={row.payload.title} busy={busy} onDismiss={goBack}>
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--color-border)] p-4">
      <h2 className="font-semibold">{view==="receipt"||view==="adjust"?(view==="adjust"?"調整餘額 · ":action+" · ")+memberName(member):view==="history"?"分攤歷史紀錄":row.payload.title}</h2>
      <button className={control} disabled={busy} onClick={goBack}>{view==="main"||view===initialView?"關閉":"返回"}</button>
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
    {view==="main"?<>
      {active&&<>
        <p className="text-sm opacity-70">共同分攤 · {settings.mode==="automatic"?"自動續費":"手動計費"}{available&&" · 下次計費 "+row.payload.next}</p>
        <div className="grid grid-cols-2 gap-4 border-b border-[var(--color-border)] pb-4">
          <div>每期總費用<strong className="block text-2xl tabular-nums">{display(BigInt(settings.total))}</strong></div>
          <div>本人負擔<strong className="block text-2xl tabular-nums">{display(BigInt(settings.selfShare))}</strong></div>
        </div>
        <p>{settings.payTotal?"扣款帳戶 "+(accounts.find(a=>a.id===settings.debitAccount)?.payload.title??"未指定"):settings.payer?memberName(settings.payer)+" 代墊":"本人帳戶未扣款"}</p>
      </>}
      {memberRows.length>0&&<section>
        <h3 className="font-semibold">{active?"成員":"舊分攤款項"}</h3>
        <div className="flex flex-wrap gap-3 text-sm">
          {balance.outstanding!==zero&&<span>待收 {display(balance.outstanding)}</span>}
          {balance.payable!==zero&&<span>待付 {display(balance.payable)}</span>}
          {balance.prepaid!==zero&&<span>預收 {display(balance.prepaid)}</span>}
          {balance.advanced!==zero&&<span>預付 {display(balance.advanced)}</span>}
        </div>
        {memberRows.map(m=><div key={m.id+String(m.pay)} className="flex flex-wrap items-center gap-2 border-b border-[var(--color-border)] py-2">
          <span className="min-w-0 flex-1 break-words">{m.name}</span><strong className="text-sm tabular-nums">{balanceText(m.value,m.pay)}</strong>
          <button className={control} disabled={busy} onClick={()=>openMember(m.id,m.pay,false)}>{m.pay?"付款":"收款"}</button>
          <button className={control} disabled={busy} onClick={()=>openMember(m.id,m.pay,true)}>調整</button>
        </div>)}
      </section>}
      <div className="flex flex-wrap gap-2">
        <button className={control} onClick={()=>setView("history")}>歷史紀錄</button>
        {active&&<details><summary className={control+" cursor-pointer"}>管理</summary>
          <div className="flex flex-wrap gap-2 py-2">
            {edit&&<button className={control} onClick={edit}>編輯方案</button>}
            {available&&<button className={control} disabled={busy} onClick={()=>void run(async()=>{
              if(await confirmDialog({title:"跳過本期",message:"跳過 "+row.payload.next+" 的計費？"})) await repository.skipRecurringFinance(row,row.payload.next);
            })}>跳過本期</button>}
            {row.payload.state!=="cancelled"&&<>
              <button className={control} disabled={busy} onClick={()=>void run(async()=>{
                const resume=row.payload.state==="paused";
                const catchUp=resume&&!!row.payload.billingPausedOn&&await confirmDialog({
                  title:"恢復方案",message:"恢復時是否保留暫停期間的期別？",confirmLabel:"保留並恢復",cancelLabel:"跳過並恢復",
                });
                await repository.setRecurringBillingState(row,resume?"active":"paused",catchUp);
              })}>{row.payload.state==="paused"?"恢復方案":"暫停方案"}</button>
              <button className={control} disabled={busy} onClick={()=>void run(async()=>{
                if(await confirmDialog({title:"終止方案",message:"終止後停止計費，保留歷史紀錄與成員餘額。"})) await repository.saveFinance({...row,payload:{...row.payload,state:"cancelled"}});
              })}>終止方案</button>
            </>}
          </div>
        </details>}
      </div>
    </>:view==="adjust"||view==="receipt"?<>
      <p>目前餘額 {balanceText(current,payable)}</p>
      <label className="grid gap-1">{view==="adjust"?"調整金額（可輸入正數或負數）":"實際"+action+"金額"}
        <input className={control} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/>
      </label>
      {view==="receipt"&&<>
        <label className="grid gap-1">帳戶<select aria-label="帳戶" className={control} value={account} onChange={e=>setAccount(e.target.value)}><option value="">選擇帳戶</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.payload.title}</option>)}</select></label>
        <label className="grid gap-1">備註<input className={control} value={notes} onChange={e=>setNotes(e.target.value)} maxLength={4000}/></label>
      </>}
      <label className="grid gap-1">日期<input type="date" className={control} value={date} max={localDateInput(new Date())} onChange={e=>setDate(e.target.value)}/></label>
      <p>操作後 {balanceText(projected,payable)}{view==="adjust"&&" · 異動只會調整成員餘額"}</p>
      <FinancePanelActions><button className={control} disabled={busy} onClick={()=>void run(()=>{
        const value=minorUnits(amount,row.payload.currency);
        return view==="adjust"?repository.adjustSharedBalance(row,member,value,date,payable):repository.receiveSharedBalance(row,member,value,account,date,notes,payable);
      },returnToMain)}>{view==="adjust"?"確認調整":"確認"+action}</button></FinancePanelActions>
    </>:events.length===0?<p>尚無分攤紀錄。</p>:events.slice().reverse().map(item=>{
      const e=item.payload.event;
      const reversed=balance.reversed.has(e.id);
      return <div key={e.id} className="space-y-1 border-b border-[var(--color-border)] py-2">
        <p>{e.date} · {historyLabel[e.kind]}{"member" in e&&" · "+(e.name??memberName(e.member))}{reversed&&" · 已撤銷"}</p>
        {e.kind==="charge"&&<>
          <p>期別 {e.occurrence}{e.snapshot&&" · 總費用 "+display(BigInt(e.snapshot.total))+" · 本人負擔 "+display(BigInt(e.snapshot.selfShare))}</p>
          {e.payable&&<p>應付 {e.payable.name??memberName(e.payable.id)} · {display(BigInt(e.payable.amount))}</p>}
          {e.shares.length>0&&<details><summary>成員分攤</summary>{e.shares.map(share=><p key={share.id}>{share.name??memberName(share.id)} · {display(BigInt(share.amount))}</p>)}</details>}
        </>}
        {"amount" in e&&<p>{display(BigInt(e.amount))}{e.notes&&" · "+e.notes}</p>}
        {e.kind==="adjustment"&&<p>{e.payable?"應付":"應收"} · {signed(BigInt(e.delta))}</p>}
        {e.kind!=="reverse"&&!reversed&&<button className={control} disabled={busy} onClick={()=>void run(async()=>{
          if(await confirmDialog({title:"撤銷異動",message:"確認撤銷此筆異動並更新餘額？"}))await repository.reverseSharedBalance(row,e.id,localDateInput(new Date()));
        })}>撤銷</button>}
      </div>;
    })}
    {error&&<p role="alert">{error}</p>}
    </div>
    {view==="main"&&active&&settings.mode==="manual"&&available&&<FinancePanelActions><button className={control} disabled={busy} onClick={()=>void run(async()=>{
      if(await confirmDialog({title:"確認扣款",message:"記錄本期共同費用並更新成員餘額？"}))await repository.chargeSharedBalance(row,localDateInput(new Date()));
    })}>確認扣款</button></FinancePanelActions>}
  </FinancePanel>;
}
