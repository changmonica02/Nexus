import {useEffect,useRef,useState} from "react";
import {MoreHorizontal,ArrowLeftRight,Pencil,SkipForward,Pause,Play,Trash2} from "lucide-react";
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
  const [menu,setMenu]=useState(false);
  const menuRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!menu)return;const outside=(e:PointerEvent)=>{if(!menuRef.current?.contains(e.target as Node))setMenu(false);};const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenu(false);};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};},[menu]);
  const [member,setMember]=useState("");
  const [payable,setPayable]=useState(false);
  const [amount,setAmount]=useState("");
  const [account,setAccount]=useState("");
  const [date,setDate]=useState(localDateInput(new Date()));
  const [target,setTarget]=useState<"due"|"advance"|"settled">("due");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const lock=useRef(false);
  const balance=sharedPlanBalance(row,records);
  const events=sharedPlanEvents(row,records);
  const accounts=financeRows(records,"account").filter(a=>!a.payload.archived&&a.payload.currency===row.payload.currency);
  const display=(v:bigint)=>hide?"••••":money(v,row.payload.currency);
  const signed=(v:bigint)=>hide?"••••":(v>zero?"+":v<zero?"−":"")+money(v<zero?-v:v,row.payload.currency);
  const balanceText=(v:bigint, pay:boolean)=>v<zero?(pay?(settings.payer?"代付 ":"待付 "):(settings.payer?"代收 ":"待收 "))+display(-v):v>zero?(pay?"預付 ":"預收 ")+display(v):"已結清";
  const current=(payable?balance.payables:balance.members).get(member)??zero;
  const action=payable?"付款":"收款";
  const returnToMain=()=>active||initialView==="main"?setView("main"):close();
  const goBack=()=>view==="receipt"||view==="adjust"?returnToMain():close();
  async function run(fn:()=>Promise<void>,after?:()=>void){
    if(lock.current)return;
    lock.current=true;
    setBusy(true);
    setError("");
    try{await fn();after?.();}
    catch(e){setError(e instanceof Error?e.message:"操作失敗");}
    finally{lock.current=false;setBusy(false);}
  }
  function openMember(id:string,pay:boolean){
    const v=(pay?balance.payables:balance.members).get(id)??zero;
    setMember(id);
    setPayable(pay);
    setAmount(decimalText(v<zero?-v:zero,currencyDigits(row.payload.currency)));
    setAccount(accounts.find(a=>a.id===account)?.id??accounts[0]?.id??"");
    setDate(localDateInput(new Date()));
    setTarget(v<zero?"due":v>zero?"advance":"settled");
    setError("");
    setView("receipt");
  }
  let projected=current,valid=false;
  try{
    const value=view==="adjust"&&target==="settled"?zero:minorUnits(amount||"0",row.payload.currency);
    projected=view==="adjust"?(target==="settled"?zero:target==="due"?-value:value):current+value;
    valid=view==="adjust"?(target==="settled"||value>zero)&&projected!==current:value>zero&&!!account;
  }catch{}
  function changeMode(next:"receipt"|"adjust"){
    setView(next);
    setTarget(current<zero?"due":current>zero?"advance":"settled");
    setAmount(decimalText(next==="adjust"?(current<zero?-current:current):current<zero?-current:zero,currencyDigits(row.payload.currency)));
    setError("");
  }
  const memberName=(id:string)=>settings.members.find(m=>m.id===id)?.name??"舊成員";
  // Display the current payer immediately after self, without mutating saved member order.
  const orderedMembers=[...settings.members].sort((a,b)=>Number(b.id===settings.payer)-Number(a.id===settings.payer));
  const memberRows=orderedMembers.flatMap(m=>[false,true].flatMap(pay=>{
    const value=(pay?balance.payables:balance.members).get(m.id)??zero;
    const currentDirection=active&&!m.archived&&(pay?settings.payer===m.id:settings.payer!==m.id);
    return currentDirection||value!==zero?[{...m,pay,value}]:[];
  }));
  const historyLabel={charge:"計費",receipt:"收款",payment:"付款",adjustment:"餘額調整",reverse:"撤銷"};
  const available=row.payload.state==="active"&&(!row.payload.until||row.payload.next<=row.payload.until);
  return <FinancePanel aria-label={row.payload.title} busy={busy} dismissOnBackdrop onDismiss={goBack}>
    <header className="flex shrink-0 items-center justify-between p-4">
      <h2 className="text-xl font-semibold">{view==="receipt"||view==="adjust"?"金額往來 · "+memberName(member):row.payload.title}</h2>
      <div className="flex items-center gap-2">
      {active&&(view==="main"||view==="history")&&<div className="relative" ref={menuRef}>
        <button type="button" aria-label="更多操作" aria-expanded={menu} className="grid size-10 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10" onClick={()=>setMenu(!menu)}><MoreHorizontal size={20}/></button>
        {menu&&<div className="absolute right-0 top-full z-30 mt-1 grid min-w-40 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-2 shadow-lg" role="menu">
          {edit&&<button role="menuitem" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10" onClick={()=>{setMenu(false);edit();}}><Pencil size={16}/>編輯方案</button>}
          {settings.mode==="automatic"&&available&&<button role="menuitem" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10" onClick={()=>{setMenu(false);void run(async()=>{if(await confirmDialog({title:"跳過本期",message:"跳過 "+row.payload.next+" 的計費？"}))await repository.skipRecurringFinance(row,row.payload.next);});}}><SkipForward size={16}/>跳過本期</button>}
          {settings.mode==="automatic"&&row.payload.state!=="cancelled"&&<button role="menuitem" className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-black/5 dark:hover:bg-white/10" onClick={()=>{setMenu(false);void run(async()=>{const resume=row.payload.state==="paused";const catchUp=resume&&!!row.payload.billingPausedOn&&await confirmDialog({title:"恢復方案",message:"恢復時是否保留暫停期間的期別？",confirmLabel:"保留並恢復",cancelLabel:"跳過並恢復"});await repository.setRecurringBillingState(row,resume?"active":"paused",catchUp);});}}>{row.payload.state==="paused"?<Play size={16}/>:<Pause size={16}/>} {row.payload.state==="paused"?"恢復方案":"暫停方案"}</button>}
          {!row.payload.deleted&&<button role="menuitem" className="mt-1 flex min-h-11 items-center gap-3 border-t border-[var(--color-border)] px-3 py-2 text-left text-red-600 hover:bg-black/5 dark:hover:bg-white/10" onClick={()=>{setMenu(false);void run(async()=>{if(await confirmDialog({title:"刪除方案",message:"停止計費並移除方案，保留既有交易與餘額。",confirmLabel:"刪除方案",danger:true})){await repository.deleteRecurringPlan(row);close();}});}}><Trash2 size={16}/>刪除方案</button>}
        </div>}
      </div>}
      {(view==="receipt"||view==="adjust")&&<button className="rounded-full px-3 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10" disabled={busy} onClick={goBack}>返回</button>}
      </div>
    </header>
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
    {(view==="main"||view==="history")&&<>
      {active&&<>
        <p className="text-sm opacity-70">共同分攤 · {row.payload.interval===1?"每":"每 "+row.payload.interval+" "}{({week:"週",month:"月",quarter:"季",year:"年",custom:"天"} as const)[row.payload.cycle]} · {settings.payer?memberName(settings.payer)+" 代墊":"本人代墊"}</p>
        <div className="grid grid-cols-3 gap-2">
          <div className="min-w-0"><p className="text-xs opacity-70">每期總費用</p><strong className="block break-words text-xl tabular-nums">{display(BigInt(settings.total))}</strong></div>
          <div className="min-w-0"><p className="text-xs opacity-70">累計待付</p><strong className="block break-words text-xl text-red-600 tabular-nums">{display(balance.payable)}</strong></div>
          <div className="min-w-0"><p className="text-xs opacity-70">{settings.payer?"累計代收":"累計待收"}</p><strong className="block break-words text-xl text-green-700 dark:text-green-400 tabular-nums">{display(balance.outstanding)}</strong></div>
        </div>
        <div className="flex justify-between gap-2"><span className="text-sm opacity-70">下次扣款日期</span><strong>{available?row.payload.next:row.payload.state==="paused"?"已暫停":"已停止"}</strong></div>
        {settings.mode==="manual"&&available&&<button className="w-full rounded-full bg-neutral-900 px-4 py-3 font-medium text-white dark:bg-neutral-100 dark:text-black" disabled={busy} onClick={()=>void run(async()=>{if(await confirmDialog({title:"確認扣款",message:"記錄 "+row.payload.next+" 期，共 "+display(BigInt(settings.total))+"？"}))await repository.chargeSharedBalance(row,localDateInput(new Date()));})}>確認扣款</button>}
      </>}
      <nav className="flex gap-2 border-t border-[var(--color-border)] pt-3"><button className={"rounded-full px-4 py-2 text-sm "+(view==="main"?"bg-black/10 font-semibold dark:bg-white/15":"opacity-60")} onClick={()=>{setView("main");}}>分攤成員</button><button className={"rounded-full px-4 py-2 text-sm "+(view==="history"?"bg-black/10 font-semibold dark:bg-white/15":"opacity-60")} onClick={()=>{setView("history");}}>歷史紀錄</button></nav>
    </>}
    {view==="main"?<>
      {active&&<div className="flex items-center justify-between border-b border-[var(--color-border)] py-3"><div><strong>本人</strong><p className="text-sm opacity-70">每期 {display(BigInt(settings.selfShare))}</p></div><span className="pr-10 opacity-60">—</span></div>}
      {memberRows.map(m=><div key={m.id+String(m.pay)} className="flex items-center gap-3 border-b border-[var(--color-border)] py-3">
        <div className="min-w-0 flex-1 break-words"><strong>{m.name}</strong>{settings.payer===m.id&&<span className="ml-2 text-xs opacity-70">· 代墊者</span>}<p className="text-sm opacity-70">{m.archived?"已離開 · ":""}每期 {display(BigInt(m.amount))}</p></div>
        <strong className={"text-sm tabular-nums "+(m.value===zero?"opacity-60":m.pay?"text-red-600":"text-green-700 dark:text-green-400")}>{balanceText(m.value,m.pay)}</strong>
        <button className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10" aria-label={m.name+" 金額往來"} disabled={busy} onClick={()=>openMember(m.id,m.pay)}><ArrowLeftRight size={16}/></button>
      </div>)}
    </>:view==="adjust"||view==="receipt"?<>
      <div className="rounded-xl bg-zinc-500/10 p-3"><p className="text-sm opacity-70">目前餘額</p><strong className={"text-2xl tabular-nums "+(current===zero?"":payable?"text-red-600":"text-green-700 dark:text-green-400")}>{balanceText(current,payable)}</strong></div>
      <nav className="flex gap-2">{(["receipt","adjust"] as const).map(mode=><button key={mode} type="button" className={"rounded-full px-4 py-2 text-sm "+(view===mode?"bg-black/10 font-semibold dark:bg-white/15":"opacity-60")} onClick={()=>changeMode(mode)}>{mode==="receipt"?"收付款":"餘額調整"}</button>)}</nav>
      {view==="adjust"&&<><p className="text-sm">調整後狀態</p><nav className="flex flex-wrap gap-2">{(["due","advance","settled"] as const).map(t=><button type="button" key={t} className={"rounded-full px-3 py-2 text-sm "+(target===t?"bg-black/10 font-semibold dark:bg-white/15":"opacity-60")} onClick={()=>setTarget(t)}>{t==="settled"?"已結清":t==="advance"?(payable?"預付":"預收"):(payable?(settings.payer?"代付":"待付"):(settings.payer?"代收":"待收"))}</button>)}</nav></>}
      {(view==="receipt"||target!=="settled")&&<div className="flex items-end gap-2"><label className="grid min-w-0 flex-1 gap-1">{view==="adjust"?"調整後餘額":"實際"+action+"金額"}<input className={control+" min-w-0"} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      {view==="receipt"&&<button className={control} disabled={current>=zero} onClick={()=>setAmount(decimalText(-current,currencyDigits(row.payload.currency)))}>全部結清</button>}</div>}
      {view==="receipt"?<label className="grid gap-1">帳戶<select aria-label="帳戶" className={control} value={account} onChange={e=>setAccount(e.target.value)}><option value="">選擇帳戶</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.payload.title}</option>)}</select></label>:<p className="text-sm opacity-70">直接設定目前餘額，不影響每期分攤金額及資金帳戶。</p>}
      <label className="grid gap-1">日期<input type="date" className={control} value={date} max={localDateInput(new Date())} onChange={e=>setDate(e.target.value)}/></label>
      <div className="flex justify-between border-t border-[var(--color-border)] pt-3"><span className="opacity-70">操作後餘額</span><strong>{balanceText(projected,payable)}</strong></div>
      <button className="w-full rounded-full bg-neutral-900 px-4 py-3 font-medium text-white disabled:opacity-40 dark:bg-neutral-100 dark:text-black" disabled={busy||!valid||!date||date>localDateInput(new Date())} onClick={()=>void run(()=>view==="adjust"?repository.adjustSharedBalance(row,member,projected-current,date,payable):repository.receiveSharedBalance(row,member,minorUnits(amount,row.payload.currency),account,date,"",payable),returnToMain)}>{view==="adjust"?"確認調整":"確認"+action}</button>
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
  </FinancePanel>;
}
