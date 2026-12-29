import { FinanceKeypad, FinanceNumericField } from "./FinanceKeypad";
import { WalletIconPicker, walletIcon } from "./WalletIcons";
import { localDateInput } from "../../../lib/todoCalendar";
import { ArrowLeft, ChevronDown, ChevronRight, Check, Folder, FolderOpen, MoreHorizontal, Search, Link, RefreshCw } from "lucide-react";
import CategoryPicker from "./CategoryPicker";
import { isSharedBilling } from "./sharedBalance";
import { SharedPlanEditor, SharedPlanDetail } from "./SharedPlanDialogs";
import {PlanSelectors,RecurringCycleFields,CustomDatePreview} from "./RecurringPlanFields";
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { OutlinedField, OutlinedFieldGroup } from "../../../components/OutlinedField";
import {planAmount,scheduledDates} from "./recurringWorkspace";
import { sharedAmounts, type SplitMethod } from "./sharedAmounts";
import {currencyDigits, decimalText, minorUnits, money, currencies, decimalUnits, roundRatio} from "./money";
import { useId, useRef, useState } from "react";
import { FinancePanel, FinancePanelActions } from "./FinancePanels";
import { confirmDialog } from "../../../lib/confirmDialog";
import type { LifeRepository } from "../LifeRepository";
import { useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import { control } from "../dashboard/styles";
import { draftPeople, encodeDraft, fieldsFor, initialDraft, kindLabels, populateDraft, type EditableKind } from "./financeFields";
import { accountBalances, recurringTerms, subscriptionNext, walletReferences } from "./ledger";
import { budgetHistory, budgetMode, financeRow, financeRows, type FinanceCategory, type FinanceRecord, type FinancePayloads } from "./model";

export type FinanceEdit = { kind: EditableKind; row?: FinanceRecord; preset?: Record<string, string>; occurrence?: string; quick?: boolean; priceOnly?:boolean };

type OfficialQuote = {symbol:string; name:string; price:string; date:string; market:"TWSE"|"TPEx"};

type EditScope = "single" | "future" | "later" | "all";

export default function FinanceEditor({ editor, records, base, categories, categorySettings, categoryFolders, date, repository, owner, close, upload, download, hideAmounts, saveLinked, onSaved }: {
  editor: FinanceEdit; records: FinanceRecord[]; base: string; categories: string[]; categorySettings?: FinanceCategory[]; categoryFolders?: FinancePayloads["preferences"]["categoryFolders"]; date: Date;
  repository: LifeRepository; owner: string | null; saveLinked?:(row:FinanceRecord)=>Promise<void>; close: () => void; hideAmounts?: boolean; onSaved?:()=>void;
  upload?: (file: File) => Promise<string>; download?: (id: string) => Promise<void>;
}) {
  const { kind, row, preset, occurrence, quick, priceOnly } = editor;
  const settlement = row?.kind==="transaction" ? row.payload.settlement : undefined;
  const draftKey = saveLinked ? undefined : workspaceKey(owner, "finance.editor", kind, row?.id, row?.revision, occurrence, preset, quick);
  const [temporary] = useState(() => readWorkspaceDraft<{ fields: Record<string, string>; scenario: string; scope: EditScope }>(draftKey));
  const [scope, setScope] = useState<EditScope>(temporary?.scope ?? (occurrence ? "single" : "all"));
  const [recentTransactions] = useState(() => financeRows(records, "transaction")
    .sort((a, b) => b.created_at - a.created_at).slice(0, 50));
  const [baseline] = useState(() => row ? populateDraft(row.kind === "subscription" && occurrence ? { ...row, payload: { ...row.payload, memberAmounts: undefined, split: undefined, ...recurringTerms(row.payload, occurrence), originalExpense: row.payload.expenseByPeriod?.[occurrence] ?? row.payload.originalExpense, next: occurrence } } : row, base, date, records, categories)
    : { ...initialDraft(kind, base, date),
      ...(quick && { account: recentTransactions.find(item => financeRows(records, "account").some(account =>
        account.id === item.payload.account && !account.payload.archived))?.payload.account ?? "" }),
      ...preset });
  const isRecurring = kind==="subscription";
  const recurringRow = row?.kind === "subscription" ? row : undefined;
  const canSwitch = !!recurringRow && !occurrence && ["shared","expense","subscription",undefined].includes(recurringRow.payload.scenario)
    && (isSharedBilling(recurringRow.payload) || recurringRow.payload.participants?.length || (recurringRow.payload.type??"expense")==="expense");
  const formId = useId();
  const [scenario,setScenario] = useState(() => temporary?.scenario ?? (row?.kind==="subscription" ? row.payload.scenario ??
    (row.payload.participants?.length?"shared":row.payload.trial||row.payload.url?"subscription":row.payload.type??"expense")
    : preset?.scenario??preset?.type??"expense"));
  const [initial] = useState(() => {
    if(row?.kind==="budget"){const month=localDateInput(new Date()).slice(0,7);return {...baseline,month,mode:budgetMode(row.payload,month)};}
    if (row?.kind!=="subscription" || !row.payload.participants?.length) return baseline;
    const terms=recurringTerms(row.payload,occurrence??row.payload.next);
    const names=terms.participants??row.payload.participants;
    const format=(amount:bigint)=>decimalText(amount,currencyDigits(terms.currency));
    const split=terms.split;
    const shares=split ? sharedAmounts(BigInt(split.total),split.method,split.inputs.map(BigInt)) : undefined;
    return {...baseline,allocation:"fixed",
      ...(split && shares ? {sharedTotal:format(BigInt(split.total)),selfShare:format(shares[0])}:{}),
      ...Object.fromEntries(names.map((name,index)=>["member:"+name,format(shares?.[index+1]??BigInt(terms.memberAmounts?.[name]??terms.amount))]))};
  });
  const [draft, setDraft] = useState(() => temporary?.fields ?? (isRecurring?{...initial,scenario:initial.scenario||"expense"}:initial));
  const [picker,setPicker]=useState<string>();
  const [expandedFolders,setExpandedFolders]=useState<string[]>([]);
  const [iconPicker, setIconPicker] = useState(false);
  const names=draftPeople(draft.participants);
  const reusableMembers = (scenario === "shared" ? records : []).flatMap(source => {
    if (source.kind !== "subscription" || source.id === row?.id || source.payload.deleted ||
      !(source.payload.scenario === "shared" || source.payload.participants?.length)) return [];
    const terms = recurringTerms(source.payload, source.payload.next);
    const members = terms.participants ?? source.payload.participants ?? [];
    const split = terms.split;
    const shares = split ? sharedAmounts(BigInt(split.total), split.method, split.inputs.map(BigInt)) : undefined;
    return members.map((name, index) => {
      const amount = shares?.[index + 1] ?? BigInt(terms.memberAmounts?.[name] ?? terms.amount);
      return {
        key: source.id + ":" + (terms.participantIds?.[name] ?? name),
        name,
        amount: decimalText(amount, currencyDigits(terms.currency)),
        currency: terms.currency,
        source: terms.title,
      };
    }).filter(member => member.name.trim());
  });
  const [reuseMember, setReuseMember] = useState("");
  function chooseScenario(value: string) {
    setScenario(value);
    const accounts=financeRows(records,"account").filter(item=>!item.payload.archived && item.payload.currency===base);
    setDraft(current=>({...current,scenario:value,type:value==="income"||value==="shared"?"income":"expense",
      participants:value==="shared"?'[""]':"",allocation:value==="shared"?"fixed":"",
      account:current.account || (accounts.length===1?accounts[0].id:"")}));
  }
  function updateMember(index:number, name:string|null) {
    setDraft(current=>{
      const members=draftPeople(current.participants);
      const old=members[index];
      if (name===null) members.splice(index,1);
      else members[index]=name;
      let ids:Record<string,string>={};
      try { ids=JSON.parse(current.participantIds||"{}") as Record<string,string>; } catch {}
      const id=old?ids[old]:undefined;
      if(old) delete ids[old];
      if(name!==null) ids[name.trim()]=id??crypto.randomUUID();
      return {...current,participants:JSON.stringify(members),participantIds:JSON.stringify(ids),
        ...(name!==null ? {["member:"+name.trim()]:current["member:"+old?.trim()]??""}:{}),
        ...(old && current.payer===old ? {payer:name?.trim()??""}:{})};
    });
  }
  const [newId] = useState(() => row ? row.id : crypto.randomUUID());
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [showReferences,setShowReferences]=useState(false);
  const [referenceEditor,setReferenceEditor]=useState<FinanceRecord>();
  const {blocking:accountReferences,history:historicalReferences}=row?.kind==="account"?walletReferences(records,row):{blocking:[],history:[]};
  const selectedReference=referenceEditor&&records.find(item=>item.id===referenceEditor.id&&item.deleted_at==null);
  const sharedReference=selectedReference?.kind==="shared_event"?selectedReference:undefined;
  const sharedReferencePlan=sharedReference&&financeRows(records,"subscription").find(plan=>plan.id===sharedReference.payload.plan&&plan.payload.sharedBalance);
  function referenceLabel(item:FinanceRecord) {
    if(item.kind==="shared_event"){
      const event=item.payload.event;
      const plan=financeRows(records,"subscription").find(p=>p.id===item.payload.plan);
      const amount="amount" in event?event.amount:event.kind==="charge"?event.cash?.delta:undefined;
      const label=({charge:"計費",receipt:"收款",payment:"付款",adjustment:"餘額調整",reverse:"撤銷"})[event.kind];
      const posting=financeRows(records,"transaction").find(t=>t.payload.source===item.payload.plan+"|shared|"+item.id);
      return {title:plan?.payload.title??"共同分攤",detail:[label,"name" in event?event.name:undefined,event.date,amount&&plan?(hideAmounts?"••••":money(BigInt(amount)<BigInt(0)?-BigInt(amount):BigInt(amount),plan.payload.currency)):undefined,posting?"目前入帳："+(financeRows(records,"account").find(a=>a.id===posting.payload.account)?.payload.title??"未知帳戶"):"無現存入帳"].filter(Boolean).join(" · ")};
    }
    const p=item.payload;
    const label=item.kind==="subscription"?(item.payload.deleted?"已刪除方案":item.payload.scenario==="shared"?"共同分攤":"週期交易"):item.kind==="preferences"?"設定":kindLabels[item.kind as EditableKind];
    return {title:"title" in p?p.title:"財務設定",detail:[label,"date" in p?p.date:undefined].filter(Boolean).join(" · ")};
  }
  function referenceList(items:FinanceRecord[]) {return <ul className="divide-y divide-[var(--color-border)]">{items.map(item=>{
    const label=referenceLabel(item);
    const editable=item.kind!=="preferences"&&(item.kind!=="subscription"||!item.payload.deleted||!!item.payload.sharedBalance);
    return <li key={item.id}><button type="button" disabled={!editable||busy} className="flex min-h-12 w-full items-center gap-2 py-2 text-left" onClick={()=>setReferenceEditor(item)}><span className="min-w-0 flex-1"><strong className="block break-words">{label.title}</strong><span className="block text-xs opacity-70">{label.detail}</span></span>{editable&&<ChevronRight size={16}/>}</button></li>;
  })}</ul>;}
  const [manualQuote,setManualQuote]=useState(!draft.quoteSymbol);
  const [quoteResults,setQuoteResults]=useState<OfficialQuote[]>([]);
  const [quoteBusy,setQuoteBusy]=useState(false);
  const [quoteNotice,setQuoteNotice]=useState("");
  async function searchQuotes(refresh=false) {
    if(quoteBusy||busy)return;
    const query=(refresh?draft.quoteSymbol:draft.title)?.trim();
    if(!query)return;
    setQuoteBusy(true);setQuoteNotice("");setQuoteResults([]);
    try {
      const res=await fetch("/api/finance-quotes?q="+encodeURIComponent(query));
      if(!res.ok)throw Error("目前無法取得官方行情，請稍後再試");
      const data=await res.json() as {quotes:OfficialQuote[]};
      if(refresh) {
        const match=data.quotes.find(q=>q.symbol===draft.quoteSymbol&&q.market===draft.quoteMarket);
        if(!match)throw Error("找不到已連結商品的有效行情");
        if(match.date<draft.priceDate){setQuoteNotice("官方行情早於目前估值，已保留原有價格。");return;}
        applyQuote(match);
      } else {
        setQuoteResults(data.quotes);
        if(!data.quotes.length)setQuoteNotice("找不到商品，可繼續使用手動估值。");
      }
    } catch(error) {setQuoteNotice(error instanceof Error?error.message:"行情更新失敗");}
    finally{setQuoteBusy(false);}
  }
  function applyQuote(q:OfficialQuote) {
    if(row?.kind==="instrument"&&row.payload.currency!=="TWD"){setQuoteNotice("既有商品幣別非新臺幣，無法連結台股行情。");return;}
    setDraft(current=>({...current,quoteSymbol:q.symbol,quoteMarket:q.market,currency:"TWD",title:q.name,quoteName:q.name,type:/^00\d/.test(q.symbol)?"etf":"stock",price:q.price,priceDate:q.date}));
    setManualQuote(false);setQuoteResults([]);setQuoteNotice("已取得 "+q.date+" 官方收盤價，儲存後生效。");
  }
  const dirty = scope !== (occurrence ? "single" : "all") || JSON.stringify(initial) !== JSON.stringify(draft);
  const stashDraft = draftKey && !saveLinked
    ? () => stashWorkspaceDraft(draftKey, { fields: draft, scenario, scope })
    : undefined;
  useUnsavedDraft(dirty, busy, undefined, stashDraft);
  const categoryType = kind!=="budget"&&draft.type === "income" ? "income" : "expense";
  const options = categorySettings?.filter(item => (!item.archived && item.type === categoryType) || item.id === draft.category);
  const preferred = new Map<string, number>();
  if (quick) for (const [index, item] of recentTransactions.entries()) {
    const id = item.payload.category;
    if (item.payload.type === categoryType && id) preferred.set(id, (preferred.get(id) ?? 0) + 50 - index);
  }
  options?.sort((a, b) => (preferred.get(b.id) ?? 0) - (preferred.get(a.id) ?? 0));
  const fields = fieldsFor(kind, draft, records, options?.map(item => item.id) ?? categories, !!row)
    .map(field => field.key === "category" && options ? { ...field, options: field.options?.map(([id, label]): [string, string] => {
      const item = options.find(option => option.id === id);
      return [id, item ? item.name : label];
    }) } : field);

  const displayFields = kind==="transaction" ? [
    ...["type","amount","title","date","category","account","target","targetAmount","interest"].flatMap(key=>fields.filter(field=>field.key===key).slice(0,1)),
    ...fields.filter(field=>!["type","date","amount","title","category","account","target","targetAmount","interest"].includes(field.key)),
  ] : quick ? [
    ...["type", "amount", "category", "account", "target", "targetAmount"].flatMap(key => fields.filter(field => field.key === key)),
    ...fields.filter(field => !["type", "amount", "category", "account", "target", "targetAmount"].includes(field.key)),
  ] : fields;

  async function submit(remove = false) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem("");
    try {
      if (remove && row) await repository.saveFinance(row, true);
      else {
        const previousNext = row?.kind === "subscription" ? (scope === "all" ? row.payload.next : occurrence ?? row.payload.next) : undefined;
        const namedDraft = quick && !draft.title.trim()
          ? { ...draft, title: options?.find(item => item.id === draft.category)?.name ?? (draft.type === "transfer" ? "轉帳" : draft.type === "income" ? "收入" : "支出") }
          : draft;
        const payload = encodeDraft(kind, namedDraft, fields, { previousNext });
        if (kind === "subscription" && payload.billingMode === "automatic" && !financeRows(records,"account").some(account=>
          account.id===payload.account && !account.payload.archived && account.payload.currency===payload.currency)) {
          throw Error("請為自動續費選擇有效的入帳帳戶");
        }
        if(kind==="budget") {
          if(BigInt(payload.amount)<=BigInt(0))throw Error("預算金額須大於零");
          if(row?.kind==="budget")Object.assign(payload,{history:budgetHistory(row.payload,String(payload.month))});
        }
        if (kind === "instrument") {
          if(draft.quoteSymbol&&draft.quoteMarket)Object.assign(payload,{quoteSymbol:draft.quoteSymbol,quoteMarket:draft.quoteMarket,quoteName:draft.quoteName||draft.title});
          const date = String(payload.priceDate);
          delete payload.priceDate;
          const history={...(row?.kind==="instrument"?row.payload.prices:{})};
          if(payload.price)history[date]=String(payload.price);
          else delete history[date];
          Object.assign(payload,{prices:history,price:history[Object.keys(history).sort().at(-1)??""]??""});
        }
        if(row?.kind==="transaction"&&row.payload.taskOccurrence)Object.assign(payload,{
          task:row.payload.task,taskOccurrence:row.payload.taskOccurrence,taskRunOnce:row.payload.taskRunOnce,
        });
        if(settlement)Object.assign(payload,{settlement});
        if (row?.kind === "account" && "icon" in row.payload) Object.assign(payload, { icon: row.payload.icon });
        const next = row ? { ...row, payload } as FinanceRecord
          : financeRow(owner, kind, payload as never,
            newId);
        if (row?.kind === "subscription" && next.kind === "subscription") {
          if (scope === "all" && !next.payload.participants?.length && (isSharedBilling(row.payload) || row.payload.participants?.length)) {
            await repository.saveSharedPlan(row,next.payload);
          } else await repository.editRecurringFinance(row, next.payload, scope === "all" ? row.payload.next : occurrence ?? row.payload.next, scope);
        } else if(saveLinked)await saveLinked(next);
        else await repository.saveFinance(next);
      }
      discardWorkspaceDraft(draftKey);
      onSaved?.();
      close();
    } catch (error) { setProblem(error instanceof Error ? error.message : "儲存失敗"); }
    finally { saving.current = false; setBusy(false); }
  }

  const accountEditor = kind === "account";
  const walletType = draft.type as FinancePayloads["account"]["type"];
  const WalletIcon = walletIcon(walletType, draft.walletIcon);
  const title = priceOnly?"更新價格":(row ? "編輯" : "新增") + (row && accountEditor ? "錢包" : isRecurring&&!occurrence?"方案":kindLabels[kind]);
  const dismiss = async () => {
    if (busy || (dirty && !await confirmDialog({ title: "捨棄修改", message: "要捨棄表單中的變更嗎？" }))) return;
    discardWorkspaceDraft(draftKey);
    close();
  };
  const visibleFields = displayFields.filter(item => !priceOnly||["price","priceDate"].includes(item.key)).filter(item => !occurrence || (row?.kind === "subscription" && row.payload.participants?.length ?
    !(item.key === "originalExpense" && scope !== "single") && !["cycle","interval","next","until","trial","url","state","icon","account","type","currency"].includes(item.key) : scope !== "single" ||
    !["cycle", "interval", "next", "until", "trial", "url", "state", "icon", "originalExpense"].includes(item.key)));
  const basicKeys=["title","amount","cycle","interval","next"];
  const shareKeys=["participants","sharedTotal","selfShare","payer"];
  const groups = isRecurring&&!occurrence&&scenario!=="shared" ? [{title:"",fields:["title","amount","currency","next","account","target","targetAmount","category","until","trial","url","notes"].flatMap(key=>visibleFields.filter(field=>field.key===key))}] : isRecurring ? [
    {title:"基本資料",fields:visibleFields.filter(field=>basicKeys.includes(field.key))},
    {title:"成員與分攤",fields:visibleFields.filter(field=>shareKeys.includes(field.key))},
    {title:"其他設定",fields:visibleFields.filter(field=>!basicKeys.includes(field.key) && !shareKeys.includes(field.key)
      && !field.key.startsWith("member:") && !["type","allocation","state"].includes(field.key)
      && (scenario==="subscription" || !["trial","url"].includes(field.key)))},
  ].filter(group=>group.fields.length && (group.title!=="成員與分攤" || scenario==="shared" && (!row||!!occurrence))) : kind==="transaction" ? [{title:"",fields:visibleFields.filter(f=>f.key==="type")},{title:"",fields:visibleFields.filter(f=>f.key==="amount")},{title:"交易資訊",fields:visibleFields.filter(f=>!["type","amount","notes"].includes(f.key))},{title:"附加資訊",fields:visibleFields.filter(f=>f.key==="notes")}].filter(g=>g.fields.length) : [{title:"",fields:visibleFields}];
  const datePreview = isRecurring ? scheduledDates({next:draft.next,cycle:draft.cycle as FinancePayloads["subscription"]["cycle"],
    interval:Number(draft.interval),until:draft.until,anchorDay:row?.kind==="subscription" && draft.next===(occurrence??row.payload.next)
      ? row.payload.anchorDay : Number(draft.next.slice(8,10))},3) : [];
  let sharePreview = "";
  if (isRecurring && draft.allocation && draft.type !== "transfer" && names.some(name=>name.trim())) {
    try {
      const result = encodeDraft(kind,draft,fields) as unknown as {memberAmounts:Record<string,string>;split?:{total:string;method:SplitMethod;inputs:string[]}};
      let rows = Object.entries(result.memberAmounts);
      if (result.split) {
        const amounts = sharedAmounts(BigInt(result.split.total),result.split.method,result.split.inputs.map(BigInt));
        rows = ["本人", ...draftPeople(draft.participants).map(name=>name.trim()).filter(Boolean)].map((name,index) => [name,String(amounts[index])]);
      }
      sharePreview = rows.map(([name,value]) => name + " " + money(BigInt(value),draft.currency)).join(" ・ ");
    } catch { sharePreview = "請確認各人負擔及金額合計"; }
  }
  let impact = "";
  if (occurrence && row?.kind === "subscription" && row.payload.participants?.length) {
    const start = scope === "later" ? subscriptionNext({...row.payload,next:occurrence}) : occurrence;
    const old = recurringTerms(row.payload,start);
    const names = draftPeople(draft.participants).map(name=>name.trim()).filter(Boolean);
    const oldNames = old.participants ?? row.payload.participants;
    const removed = oldNames.filter(name => !names.includes(name));
    const added = names.filter(name => !oldNames.includes(name));
    impact = (scope === "single" ? "僅套用至 " : "自此期起套用 ") + start + "。";
    if (removed.length) impact += "移除 " + removed.join("、") + "。";
    if (added.length) impact += "新增 " + added.join("、") + "。";
    if (!hideAmounts) {
      const before = old.memberAmounts ? Object.values(old.memberAmounts).reduce((sum, v) => sum+BigInt(v),BigInt(0)) : BigInt(old.amount)*BigInt(oldNames.length);
      try {
        const proposed = encodeDraft(kind,draft,fields) as unknown as {memberAmounts?:Record<string,string>;amount:string};
        const after = proposed.memberAmounts ? Object.values(proposed.memberAmounts).reduce((sum,v) => sum+BigInt(v),BigInt(0)) : BigInt(proposed.amount)*BigInt(names.length);
        impact += "期別應結算合計 " + money(before,old.currency) + " → " + money(after,draft.currency) + "。";
      } catch { impact += "請填妥金額以預覽影響。"; }
    }
    impact += "已有結算紀錄的期別保留原條件。";
  }
  if(recurringRow?.payload.deleted) return <FinancePanel aria-label="已刪除方案" onDismiss={close}><div className="p-4 space-y-3"><h2 className="font-semibold">{recurringRow.payload.title}</h2><p>此方案已刪除，僅保留歷史紀錄，無法編輯。</p><button type="button" className={control} onClick={close}>關閉</button></div></FinancePanel>;
  if(isRecurring&&scenario==="shared"&&!occurrence) return <SharedPlanEditor row={recurringRow} records={records} repository={repository} close={close} owner={owner} base={base} hide={hideAmounts}
    seed={draft} onPersonal={(!recurringRow||canSwitch)?(values)=>{
      const shared=recurringRow?.payload.sharedBalance;
      chooseScenario("subscription");
      setDraft(current=>({...current,...values,scenario:"expense",type:"expense",participants:"",allocation:"",amount:values?.amount??(shared?decimalText(BigInt(shared.total),currencyDigits(current.currency)):current.amount),
        account:values?.account??(current.account||shared?.debitAccount||""),billingMode:values?.billingMode??shared?.mode??current.billingMode}));
    }:undefined}/>;
  const pickerField=fields.find(item=>item.key===picker);
  const pickerFolders=(categoryFolders??[]).filter(f=>f.type===categoryType);
  const pickerAccounts=financeRows(records,"account");
  const pickerBalances=picker==="account"||picker==="target"?accountBalances(records,localDateInput(new Date())):undefined;
  const choosePicker=(key:string,value:string)=>{setDraft(current=>({...current,[key]:value,...(key==="type"?{category:current.type===value?current.category:""}:{})}));setPicker(undefined);};
  const categoryTree=(parent:string,depth:number):React.ReactNode=><div className={depth?"ml-4 border-l border-[var(--color-border)] pl-2":""}>
    {pickerFolders.filter(f=>(f.parent??"")===parent).map(f=><div key={f.id}><button type="button" className="flex min-h-11 w-full items-center gap-2 text-left" aria-expanded={expandedFolders.includes(f.id)} onClick={()=>setExpandedFolders(old=>old.includes(f.id)?old.filter(id=>id!==f.id):[...old,f.id])}>{expandedFolders.includes(f.id)?<FolderOpen size={19} style={{color:f.color}}/>:<Folder size={19} style={{color:f.color}}/>}<span className="flex-1">{f.name}</span>{expandedFolders.includes(f.id)?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>{expandedFolders.includes(f.id)&&categoryTree(f.id,depth+1)}</div>)}
    {(options??[]).filter(c=>(c.folder??"")===parent).map(c=><button type="button" key={c.id} className="flex min-h-11 w-full items-center gap-3 text-left" onClick={()=>choosePicker("category",c.id)}><span className="size-3 rounded-full" style={{background:c.color}}/><span className="flex-1">{c.name}</span>{draft.category===c.id&&<Check size={17}/>}</button>)}
  </div>;
  if(kind==="transaction"&&picker&&picker!=="amount"&&pickerField) return <FinancePanel size="standard" aria-label={pickerField.label} dismissOnBackdrop busy={busy} onDismiss={()=>setPicker(undefined)}>
    <header className="flex items-center gap-3 border-b border-[var(--color-border)] p-4"><button type="button" aria-label="返回" onClick={()=>setPicker(undefined)}><ArrowLeft size={20}/></button><h2 className="font-semibold">{picker==="type"?"其他交易類型":picker==="category"?"選擇分類":pickerField.label}</h2></header>
    <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-4">
    {picker==="category"&&options?<><button type="button" className="min-h-11 w-full text-left text-sm opacity-70" onClick={()=>choosePicker("category","")}>未指定分類</button>{categoryTree("",0)}</>:<div className="divide-y divide-[var(--color-border)]">{pickerField.options?.filter(([id])=>picker!=="type"||!["income","expense","transfer"].includes(id)).map(([id,label])=>{const account=pickerAccounts.find(a=>a.id===id);return <button key={id} type="button" className="flex min-h-12 w-full items-center gap-2 py-2 text-left" onClick={()=>choosePicker(picker,id)}><span className="flex-1">{label}{account&&pickerBalances&&<span className="block text-xs opacity-70">{hideAmounts?"••••":money(pickerBalances.get(id)??BigInt(0),account.payload.currency)}</span>}</span>{draft[picker]===id&&<Check size={17}/>}</button>})}</div>}
    </div>
  </FinancePanel>;
  return <FinancePanel dismissOnBackdrop={!isRecurring} aria-label={title} busy={busy} onDismiss={() => void dismiss()}
    size={isRecurring?"editor":kind==="transaction"||accountEditor?"standard":"wide"}>
    <header className="shrink-0 border-b border-[var(--color-border)] p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="flex items-center gap-2">
        {accountEditor && <button type="button" aria-label="返回" className="grid size-10 place-items-center" onClick={() => void dismiss()}><ArrowLeft size={20}/></button>}
        <h2 className="flex-1 text-xl font-semibold">{title}</h2>
        {kind==="transaction" && <button type="button" className="grid size-10 place-items-center" aria-label="其他交易類型" onClick={()=>setPicker("type")}><MoreHorizontal size={20}/></button>}
        {(kind==="transaction" || accountEditor) && <button type="submit" form={formId} disabled={busy} className={kind==="transaction"?"theme-primary min-h-10 rounded-md px-4 font-medium":"min-h-10 px-2 font-medium"}>儲存</button>}
      </div>
    </header>
    <form id={formId} onSubmit={event=>{
      event.preventDefault();
      if (isRecurring && !row) {
        try {
          const payload=encodeDraft(kind,draft,fields) as unknown as FinancePayloads["subscription"];
          if (!payload.title || !datePreview.length || planAmount(payload,payload.next)<=BigInt(0)) throw Error("請確認名稱、金額及預定日期");
        } catch(error) {
          setProblem(error instanceof Error?error.message:"請確認方案資料");
          return;
        }
      }
      void submit();
    }} className={"min-h-0 flex-1 space-y-4 overflow-y-auto p-4 "+(kind==="transaction"?"nexus-transaction-editor":"")}>
    {isRecurring&&!occurrence&&<PlanSelectors shared={false} type={draft.type||"expense"} canSwitch={!recurringRow||!!canSwitch} onPlan={value=>{if(value==="shared")chooseScenario("shared");}} onType={value=>{setScenario(value==="income"?"income":"expense");setDraft(current=>({...current,type:value,scenario:value==="income"?"income":"expense",category:current.type===value?current.category:"",billingMode:value==="expense"?current.billingMode:"manual"}));}}/>}
    {kind==="instrument"&&<fieldset disabled={busy||quoteBusy} className="min-w-0 space-y-4">
      {!priceOnly&&<><div className="space-y-2">
        <label className="block text-sm opacity-75" htmlFor={formId+"-product"}>商品名稱或代號</label>
        <div className="flex gap-2"><input id={formId+"-product"} aria-label="名稱" required className={control+" min-w-0 flex-1"} value={draft.title} onChange={e=>{setDraft(current=>({...current,title:e.target.value}));setQuoteResults([]);}}/><button type="button" aria-label="搜尋商品" className={control+" grid place-items-center"} disabled={!draft.title.trim()} onClick={()=>void searchQuotes()}><Search size={20}/></button></div>
        {quoteResults.map(q=><button type="button" key={q.market+q.symbol} className="block w-full rounded-lg border border-[var(--color-border)] p-3 text-left" onClick={()=>applyQuote(q)}><strong>{q.symbol} {q.name}</strong><span className="block text-xs opacity-70">{q.market==="TWSE"?"臺灣證券交易所":"櫃買中心"} · TWD</span></button>)}
        {draft.quoteSymbol&&<p className="flex items-center gap-1 text-sm text-[#4387CC]"><Link size={15}/>已連結公開行情 · {draft.quoteSymbol}</p>}
      </div><div className="grid grid-cols-2 gap-3"><label className="grid gap-1 text-sm">類型<select aria-label="類型" className={control+" w-full"} value={draft.type} onChange={e=>setDraft(old=>({...old,type:e.target.value}))}>{[["stock","股票"],["etf","ETF"],["fund","基金"],["other","其他"]].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label className="grid gap-1 text-sm">幣別<select aria-label="幣別" className={control+" w-full"} disabled={!!row||!!draft.quoteSymbol} value={draft.currency} onChange={e=>setDraft(old=>({...old,currency:e.target.value}))}>{currencies.map(code=><option key={code}>{code}</option>)}</select></label></div></>}
      <div className="border-t border-[var(--color-border)] pt-4 flex items-center gap-3"><div className="min-w-0 flex-1"><p className="text-sm opacity-70">目前估值 · {draft.currency}</p><p className="text-3xl font-semibold tabular-nums">{hideAmounts?"••••":draft.price||"未估值"}</p><p className="text-sm opacity-70">{draft.quoteSymbol?"收盤行情":"手動估值"} · {draft.priceDate}</p></div>{draft.quoteSymbol&&<button type="button" className={control+" flex items-center gap-2"} onClick={()=>void searchQuotes(true)}><RefreshCw size={16}/>更新</button>}</div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={manualQuote} onChange={e=>{if(e.target.checked){setManualQuote(true);setDraft(old=>({...old,quoteSymbol:"",quoteMarket:"",quoteName:""}));}else{if(!draft.quoteSymbol){void searchQuotes();setQuoteNotice("請選取搜尋結果以連結行情。");}else setManualQuote(false);}}}/>使用手動估值</label>
      {manualQuote&&<div className="grid grid-cols-2 gap-3"><label className="grid gap-1 text-sm">單價<FinanceNumericField aria-label={"目前單價（手動估值）（"+draft.currency+"）"} className={control+" w-full"} digits={currencyDigits(draft.currency)} hidden={hideAmounts} value={draft.price} onValueChange={value=>setDraft(old=>({...old,price:value}))}/></label><label className="grid gap-1 text-sm">估值日期<input aria-label="估值日期" className={control+" w-full"} type="date" required value={draft.priceDate} onChange={e=>setDraft(old=>({...old,priceDate:e.target.value}))}/></label></div>}
      {quoteNotice&&<p role="status" className="text-sm opacity-75">{quoteNotice}</p>}
    </fieldset>}
    {kind!=="instrument"&&(!isRecurring || scenario) &&
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        {row?.kind === "subscription" && occurrence && <OutlinedField label="套用範圍">
          <select className={control} value={scope} onChange={event => {
            const value = event.target.value as typeof scope;
            setScope(value);
            setDraft(current => ({ ...current, next: value === "all" ? row.payload.next : occurrence }));
          }}><option value="single">僅本次</option><option value="future">本次及後續</option>{row.payload.participants?.length ? <option value="later">僅未來期別</option> : <option value="all">整個系列</option>}</select>
        </OutlinedField>}
        {impact && <p aria-live="polite">{impact}</p>}
        {groups.map(group=>{
          const content=<div className={"grid min-w-0 "+(kind==="transaction"&&group.title?"gap-0 divide-y divide-[var(--color-border)]":"gap-3")+" "+(kind==="transaction"?"":accountEditor||isRecurring&&!occurrence?"grid-cols-2":"sm:grid-cols-2")}>
        {group.fields.map(item => {
          const simple=isRecurring&&!occurrence&&scenario!=="shared";
          if(simple&&draft.type==="transfer"&&["category","trial","url"].includes(item.key))return null;
          const update = (value: string) => setDraft(current => ({
            ...current, [item.key]: value,
            ...(isRecurring && item.key==="currency" && current.currency!==value?{account:"",target:"",originalExpense:""}:{}),
            ...(item.key === "type" && categorySettings?.some(category => category.id === current.category &&
              category.type !== (value === "income" ? "income" : "expense")) ? { category: "" } : {}),
          }));
          const action=draft.type==="income"?"收款":"付款";
          const fieldLabel=accountEditor && row && item.key==="opening"?"初始餘額":isRecurring&&!occurrence?(item.key==="title"?"方案名稱":item.key==="amount"?"每期金額":item.key==="next"?"下次日期":item.key==="account"?(draft.type==="income"?"預設收款帳戶":draft.type==="transfer"?"轉出帳戶":"預設付款帳戶"):item.label):isRecurring && item.key==="amount"?"每次"+action+"金額":isRecurring && item.key==="next"?
            row?"預定日期":"首次預定"+action+"日期":item.label;
          const label=fieldLabel+(item.currency?`（${item.currency}）`:"");
          if (item.key==="cycle") return <OutlinedField key={item.key} label="週期">
            <select aria-label="週期" className={control} value={draft.cycle} onChange={event=>setDraft(current=>({...current,cycle:event.target.value,interval:"1"}))}>
              <option value="week">每週</option><option value="month">每月</option><option value="quarter">每季</option><option value="year">每年</option><option value="custom">自訂</option>
            </select>
          </OutlinedField>;
          if (scenario==="shared" && item.key==="selfShare") return null;
          if (scenario==="shared" && item.key==="sharedTotal") return null;
          if (item.key==="interval") return draft.cycle==="custom" ? <OutlinedField key={item.key} label="間隔天數">
            <div className="flex min-w-0 items-center gap-2"><FinanceNumericField aria-label="間隔天數" className={control+" min-w-0 flex-1"} digits={0} min={1} max={3650} required value={draft.interval} onValueChange={update}/><span>天</span></div>
          </OutlinedField> : null;
          if (item.key==="participants") return <div key={item.key} className="grid min-w-0 gap-2 sm:col-span-2">
            {scenario==="shared" && <div className="flex min-w-0 items-end gap-2 rounded-lg border border-[var(--color-border)] p-2">
              <span className="min-w-0 flex-1">本人 <span className="block text-xs opacity-70">固定成員</span></span>
              <OutlinedField className="grid min-w-0 flex-1 gap-1" label={<>每期負擔（{draft.currency}）</>}><FinanceNumericField className={control+" w-full"} required digits={currencyDigits(draft.currency)} hidden={hideAmounts}
                value={draft.selfShare??""} onValueChange={value=>setDraft(current=>({...current,selfShare:value}))}/></OutlinedField>
            </div>}
            {names.map((name,index)=><div key={index} className="flex min-w-0 items-end gap-2">
              <OutlinedField className="grid min-w-0 flex-1 gap-1" label={"成員名稱"}><input className={control+" w-full"} required maxLength={80} value={name}
                onChange={event=>updateMember(index,event.target.value)}/></OutlinedField>
              <OutlinedField className="grid min-w-0 flex-1 gap-1" label={<>每期負擔（{draft.currency}）</>}><FinanceNumericField className={control+" w-full"} required digits={currencyDigits(draft.currency)} hidden={hideAmounts}
                value={draft["member:"+name.trim()]??""} onValueChange={value=>setDraft(current=>({...current,["member:"+name.trim()]:value}))}/></OutlinedField>
              <button className={control} type="button" aria-label={"刪除成員 "+(name||index+1)} onClick={()=>updateMember(index,null)}>刪除</button>
            </div>)}
            <button className={control+" justify-self-start"} type="button" disabled={names.length>=30} onClick={()=>updateMember(names.length,"")}>＋ 新增成員</button>
            {reusableMembers.filter(member => !names.some(name => name.trim() === member.name.trim())).length > 0 &&
              <div className="grid min-w-0 gap-2 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                <OutlinedField className="grid min-w-0 gap-1" label={"從既有方案加入成員"}><select className={control+" w-full"} value={reuseMember} onChange={event=>setReuseMember(event.target.value)}>
                    <option value="">選擇成員</option>
                    {reusableMembers.filter(member => !names.some(name => name.trim() === member.name.trim())).map(member=>
                      <option key={member.key} value={member.key}>{member.name} · {member.source}{hideAmounts ? "" : ` · ${member.amount} ${member.currency}`}</option>)}
                  </select>
                </OutlinedField>
                <button className={control} type="button" disabled={!reuseMember || names.length>=30} onClick={()=>{
                  const member=reusableMembers.find(item=>item.key===reuseMember);
                  if(!member)return;
                  const name=member.name.trim();
                  setDraft(current=>{
                    const currentNames=draftPeople(current.participants);
                    if(currentNames.some(value=>value.trim()===name))return current;
                    let ids:Record<string,string>={};
                    try {ids=JSON.parse(current.participantIds||"{}") as Record<string,string>;} catch {}
                    ids[name]=crypto.randomUUID();
                    return {...current,participants:JSON.stringify([...currentNames,name]),participantIds:JSON.stringify(ids),
                      ["member:"+name]:member.currency===current.currency?member.amount:""};
                  });
                  setReuseMember("");
                }}>加入</button>
              </div>}
          </div>;
          if (settlement && (item.key==="type" || item.key==="amount")) {
            const value=item.key==="type" ? item.options?.find(([id])=>id===draft.type)?.[1] : draft.amount;
            return <OutlinedFieldGroup key={item.key} label={label}><p className="min-h-10 px-2 py-2">{value}</p></OutlinedFieldGroup>;
          }
          if (kind==="transaction" && item.key==="type" && item.options) return <div key={item.key} className="space-y-2"><div className="transaction-type-switch grid grid-cols-3 gap-1 rounded-full bg-zinc-500/15 p-1" role="group" aria-label="交易類型">{item.options.filter(([id])=>["income","expense","transfer"].includes(id)).map(([id,label])=><button key={id} type="button" aria-pressed={draft.type===id} className={"min-h-11 min-w-0 rounded-full px-2 py-2 text-sm "+(draft.type===id?"theme-primary font-semibold":"bg-transparent opacity-75 hover:opacity-100")} onClick={()=>update(id)}>{label}</button>)}</div>{!["income","expense","transfer"].includes(draft.type)&&<p className="text-sm font-medium">{item.options.find(([id])=>id===draft.type)?.[1]}</p>}</div>;
          if(kind==="budget"&&item.key==="mode")return <OutlinedFieldGroup key={item.key} label="預算週期"><div className="grid grid-cols-3 gap-1">{item.options?.map(([id,name])=><button key={id} type="button" aria-pressed={draft.mode===id} className={control+" "+(draft.mode===id?"bg-zinc-500/15 font-semibold":"")} onClick={()=>update(id)}>{name}</button>)}</div><p className="mt-2 text-xs opacity-70">{draft.mode==="repeat"?"每月延續相同設定":draft.mode==="once"?"月底自動關閉":"停止總覽顯示"}</p></OutlinedFieldGroup>;
          if(kind==="budget"&&item.key==="category")return <OutlinedField key={item.key} label="預算範圍"><select aria-label="預算範圍" className={control} value={draft.folder?"folder:"+draft.folder:draft.category} onChange={event=>{const v=event.target.value;setDraft(old=>({...old,folder:v.startsWith("folder:")?v.slice(7):"",category:v.startsWith("folder:")?"":v}))}}><option value="">整體支出</option>{(categoryFolders??[]).filter(f=>f.type==="expense").map(f=><option key={f.id} value={"folder:"+f.id}>資料夾 · {f.name}</option>)}{options?.map(c=><option key={c.id} value={c.id}>分類 · {c.name}</option>)}</select></OutlinedField>;
          if(kind==="transaction"&&["category","account","target"].includes(item.key))return <div key={item.key} className="flex min-w-0 items-center gap-3 px-3 py-2"><span className="shrink-0 text-sm opacity-75">{label}</span><button type="button" aria-label={label} aria-haspopup="dialog" className="flex min-h-10 min-w-0 flex-1 items-center justify-end gap-2 text-right" onClick={()=>setPicker(item.key)}><span className="min-w-0 break-words">{item.options?.find(([id])=>id===draft[item.key])?.[1]||"請選擇"}</span><ChevronDown size={16} className="shrink-0 opacity-60"/></button></div>;
          if(kind==="transaction"&&item.key==="amount")return <OutlinedFieldGroup key={item.key} label={item.key==="amount"?"交易金額":label} className={item.key==="amount"?"transaction-amount":""}><button type="button" aria-label={label} aria-haspopup="dialog" className="flex min-h-12 w-full items-center gap-2 rounded-lg bg-zinc-500/[0.07] px-3 py-2 text-left" onClick={()=>setPicker(item.key)}><span className={"min-w-0 flex-1 "+(item.key==="amount"?"text-xl font-semibold":"")}>{item.key==="amount"?(hideAmounts?"••••":<span className="flex items-baseline justify-between gap-3"><span className="transaction-amount-number">{draft.amount||"0"}</span><span className="text-sm font-medium">{item.currency??base}</span></span>):item.options?.find(([id])=>id===draft[item.key])?.[1]||"請選擇"}</span><ChevronDown size={16} className="shrink-0 opacity-60"/></button></OutlinedFieldGroup>;
          if (item.key === "category" && options && !isRecurring) return <CategoryPicker key={item.key} categories={options} folders={(categoryFolders??[]).filter(f=>f.type===categoryType)} value={draft.category} onChange={update}/>;

          if (accountEditor && item.key === "walletIcon") return <OutlinedFieldGroup key={item.key} label="圖示">
            <button type="button" aria-label="選擇圖示" aria-haspopup="dialog" className="grid min-h-11 w-full place-items-center" onClick={() => setIconPicker(true)}><WalletIcon size={23}/></button>
          </OutlinedFieldGroup>;
          if (accountEditor && item.key === "excludedFromNet") return <label key={item.key} className="col-span-2 flex items-center justify-between gap-3 border-y border-[var(--color-border)] py-3">
            <span><strong className="block font-medium">排除</strong><span className="text-sm opacity-70">此錢包的餘額不計入淨資產</span></span>
            <span className="relative inline-flex h-6 w-11 shrink-0">
              <input type="checkbox" role="switch" aria-label="排除" className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
                checked={!!draft[item.key]} onChange={event => update(event.target.checked ? "1" : "")}/>
              <span aria-hidden="true" className="absolute inset-0 rounded-full bg-zinc-500/50 peer-checked:bg-[var(--theme-accent)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2"/>
              <span aria-hidden="true" className="absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5"/>
            </span>
          </label>;
          if (item.type === "check") return <label key={item.key} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!draft[item.key]} onChange={event => update(event.target.checked ? "1" : "")}/>{item.label}</label>;
          const fullWidth = accountEditor && !["color", "walletIcon"].includes(item.key)
            || simple && ["title","next","account","category","until","trial","url","notes","target"].includes(item.key);
          const ratio = draft.allocation === "ratio" && item.key.startsWith("member:");
          const numeric = item.type === "money" || item.type === "quantity" || item.type === "number" || ratio;
          if(kind==="transaction"&&["title","date"].includes(item.key))return <label key={item.key} className="flex min-w-0 items-center gap-3 px-3 py-2"><span className="shrink-0 text-sm opacity-75">{label}</span><input aria-label={label} className="min-h-10 min-w-0 flex-1 bg-transparent text-right outline-none" type={item.type??"text"} placeholder={item.key==="title"?"輸入交易名稱":undefined} required={item.required&&!(quick&&item.key==="title")} value={draft[item.key]} onChange={event=>update(event.target.value)}/></label>;
          const field=<OutlinedField key={item.key} label={label} className={fullWidth?"col-span-2":undefined}>
              {item.options ? <select aria-label={label} className={control} value={draft[item.key]} required={item.required} disabled={item.lock}
                onChange={event => update(event.target.value)}>{item.options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                : item.type === "textarea" ? <textarea aria-label={label} className={control} autoCorrect="on" spellCheck placeholder=" " rows={2} maxLength={4000} value={draft[item.key]} onChange={event => update(event.target.value)}/>
                  : numeric ? <FinanceNumericField aria-label={label} className={control} placeholder=" "
                    keypadTitle={item.type === "money" ? undefined : "輸入數值"}
                    digits={item.type === "money" ? currencyDigits(item.currency ?? base) : item.type === "quantity" ? 6 : 0}
                    maxWholeDigits={ratio ? 24 : undefined}
                    min={accountEditor && item.type === "number" ? 1 : undefined}
                    max={accountEditor && item.type === "number" ? 31 : undefined}
                    hidden={hideAmounts && (item.type === "money" || item.type === "quantity")}
                    required={item.required} value={draft[item.key] ?? ""} onValueChange={update}/>
                  : <input aria-label={label} className={control} type={item.type ?? "text"}
                    autoCorrect={item.type === undefined ? "on" : "off"} spellCheck={item.type === undefined}
                    placeholder=" " required={item.required && !(quick && item.key === "title")}
                    value={draft[item.key]} onChange={event => update(event.target.value)}/>}
          </OutlinedField>;
          if(simple&&item.key==="next")return <div key={item.key} className="grid min-w-0 gap-3 col-span-2"><RecurringCycleFields cycle={draft.cycle as FinancePayloads["subscription"]["cycle"]} interval={draft.interval} mode={draft.billingMode||"manual"} modeEnabled={draft.type==="expense"} onCycle={(cycle,interval)=>setDraft(current=>({...current,cycle,interval}))} onMode={billingMode=>setDraft(current=>({...current,billingMode}))}/>{field}<CustomDatePreview cycle={draft.cycle as FinancePayloads["subscription"]["cycle"]} interval={draft.interval} next={draft.next} until={draft.until} anchorDay={row?.kind==="subscription"&&draft.next===row.payload.next?row.payload.anchorDay:Number(draft.next.slice(8,10))}/></div>;
          return field;
        })}
        {kind==="trade"&&group.fields.some(item=>item.key==="price")&&draft.price&&<div className="col-span-2 space-y-1" aria-live="polite">{(()=>{try{const currency=fields.find(item=>item.key==="price")?.currency??base;const gross=roundRatio(minorUnits(draft.price,currency)*decimalUnits(draft.quantity,6),BigInt(1000000));const fee=minorUnits(draft.fee||"0",currency);const net=draft.type==="buy"?gross+fee:gross-fee;return <><p>成交金額：{hideAmounts?"••••":money(gross,currency)}</p><p className="font-semibold">{draft.type==="buy"?"實際扣款":"實際入帳"}：{hideAmounts?"••••":money(net,currency)}</p></>;}catch{return null;}})()}</div>}
        {group.title==="基本資料" && !!datePreview.length && <details className="sm:col-span-2"><summary className="min-h-11 cursor-pointer">預覽接下來三期</summary><p>{datePreview.join("、")}</p></details>}
        {group.title==="成員與分攤" && <>
          {sharePreview && <p aria-live="polite" className="sm:col-span-2">{sharePreview}</p>}
          {scenario==="shared" && <p className="sm:col-span-2" aria-live="polite">{(()=>{
            try {
              const own=draft.selfShare?minorUnits(draft.selfShare,draft.currency):BigInt(0);
              const others=names.map(name=>draft["member:"+name.trim()]?minorUnits(draft["member:"+name.trim()],draft.currency):BigInt(0));
              const total=others.reduce((sum,value)=>sum+value,own);
              const payable=draft.payer?own:BigInt(0);
              const receivable=draft.payer?BigInt(0):total-own;
              return "每期總金額 "+money(total,draft.currency)+" · 本人負擔 "+money(own,draft.currency)+(draft.payer
                ? " · 本人應付 "+money(payable,draft.currency)
                : " · 本人代墊應收 "+money(receivable,draft.currency));
            } catch {return "請確認金額格式";}
          })()}</p>}
        </>}
          </div>;
          return group.title==="其他設定" ? <details key={group.title}>
            <summary className="min-h-11 cursor-pointer font-semibold">{group.title}</summary>{content}
          </details> : kind==="transaction"&&group.title ? <section key={group.title} className="grid min-w-0 gap-2"><h3 className="px-1 text-sm font-medium opacity-80">{group.title}</h3><div className="transaction-info-group min-w-0">{content}</div></section> : <fieldset key={group.title} className={"min-w-0 "+(kind==="transaction"&&group.title?"transaction-info-group":"")}>
            {group.title && <legend className="mb-2 font-semibold">{group.title}</legend>}{content}
          </fieldset>;
        })}
        {kind === "transaction" && upload && <label className="transaction-attachment flex min-w-0 cursor-pointer items-center justify-between gap-3"><span>交易附件</span><span className="text-sm">＋ 新增</span><input aria-label="交易附件" className="sr-only" type="file" onChange={async event => {
          const file = event.target.files?.[0];
          if (!file) return;
          setProblem("");
          setBusy(true);
          try {
            const id = await upload(file);
            setDraft(current => ({ ...current, attachment: id }));
          } catch (error) { setProblem(error instanceof Error ? error.message : "附件上傳失敗"); }
          finally { setBusy(false); }
        }}/></label>}
      </fieldset>}
      {kind === "transaction" && draft.attachment && <div className="flex gap-2">
        {download && <button type="button" className={control} onClick={() => void download(draft.attachment).catch(error => setProblem(String(error.message)))}>下載附件</button>}
        <button type="button" className={control} onClick={() => { setDraft(current => ({ ...current, attachment: "" })); }}>解除附件連結</button>
      </div>}
      {accountEditor && row?.kind==="account" && <div className="border-t border-[var(--color-border)] pt-3">
        <button type="button" className="min-h-11 w-full rounded-lg border border-red-600/30 px-3 text-red-600" disabled={busy} onClick={async()=>{
          if(accountReferences.length){setProblem("");setShowReferences(true);return;}
          if(await confirmDialog({title:"刪除錢包",message:"確定刪除「"+row.payload.title+"」？",confirmLabel:"刪除錢包",danger:true})) await submit(true);
        }}>刪除錢包</button>
        {historicalReferences.length>0&&!showReferences&&<button type="button" className={control+" mt-2 w-full"} onClick={()=>setShowReferences(true)}>查看關聯歷史</button>}
        {showReferences&&<section className="mt-3 space-y-2" aria-live="polite"><p className="font-medium">{accountReferences.length?`無法刪除：仍有 ${accountReferences.length} 筆有效關聯`:"已無有效關聯，可刪除錢包。"}</p>{referenceList(accountReferences)}
          {historicalReferences.length>0&&<><p className="font-medium">保留的歷史紀錄（不影響刪除）</p>{referenceList(historicalReferences)}</>}
        </section>}
      </div>}
      {problem && <p role="alert">{problem}</p>}
      {accountEditor && dirty && stashDraft && <button type="button" className={control+" justify-self-end"} disabled={busy} onClick={()=>{
        stashDraft();
        close();
      }}>暫存並關閉</button>}
    </form>
    {kind!=="transaction"&&!accountEditor&&<FinancePanelActions>
      {row && row.kind !== "account" && row.kind !== "subscription" && !priceOnly && <button type="button" className={control+(kind==="instrument"?" mr-auto text-red-600 border-transparent":"")} disabled={busy} onClick={async () => {
        if (await confirmDialog({ title: "刪除財務紀錄", message: `確定刪除「${"title" in row.payload ? row.payload.title : ""}」？`, danger: true })) await submit(true);
      }}>刪除</button>}
      {recurringRow&&!occurrence&&<button type="button" className={control+" text-red-600 mr-auto"} disabled={busy} onClick={async()=>{
        if(!await confirmDialog({title:"刪除方案",message:"停止計費，保留既有實際交易與結算紀錄。",confirmLabel:"刪除方案",danger:true}))return;
        setBusy(true);try{await repository.deleteRecurringPlan(recurringRow);discardWorkspaceDraft(draftKey);onSaved?.();close();}catch(error){setProblem(error instanceof Error?error.message:"無法刪除方案");}finally{setBusy(false);}
      }}>刪除方案</button>}
      <button type="button" className={control} disabled={busy} onClick={()=>void dismiss()}>取消</button>
      {dirty && stashDraft && <button type="button" className={control} disabled={busy} onClick={()=>{
        stashDraft();
        close();
      }}>暫存並關閉</button>}
     {(!isRecurring || scenario) && <button type="submit" className={control} form={formId} disabled={busy||quoteBusy}>儲存</button>}
    </FinancePanelActions>}
    {picker === "amount" && pickerField && <FinanceKeypad
      initial={hideAmounts ? "" : draft.amount} digits={currencyDigits(pickerField.currency ?? base)} required
      onDismiss={() => setPicker(undefined)} onConfirm={value => choosePicker("amount", value)}/>}
    {accountEditor && iconPicker && <WalletIconPicker type={walletType} value={draft.walletIcon} onDismiss={() => setIconPicker(false)}
      onConfirm={walletIcon => { setDraft(current => ({...current, walletIcon})); setIconPicker(false); }}/>}
    {sharedReferencePlan&&<SharedPlanDetail key={sharedReference!.id} row={sharedReferencePlan} records={records} repository={repository} close={()=>setReferenceEditor(undefined)} hide={!!hideAmounts} initialView="history" initialEventId={sharedReference!.id} editPosting={setReferenceEditor}/>}
    {selectedReference?.kind==="subscription"&&selectedReference.payload.deleted&&selectedReference.payload.sharedBalance&&<SharedPlanDetail key={selectedReference.id} row={selectedReference} records={records} repository={repository} close={()=>setReferenceEditor(undefined)} hide={!!hideAmounts} initialView="history" editPosting={setReferenceEditor}/>}
    {selectedReference&&selectedReference.kind!=="preferences"&&selectedReference.kind!=="shared_event"&&!(selectedReference.kind==="subscription"&&selectedReference.payload.deleted)&&<FinanceEditor key={selectedReference.id} editor={{kind:selectedReference.kind,row:selectedReference}} records={records} base={base} categories={categories} categorySettings={categorySettings} categoryFolders={categoryFolders} date={date} repository={repository} owner={owner} close={()=>setReferenceEditor(undefined)} upload={upload} download={download} hideAmounts={hideAmounts}/>}
  </FinancePanel>;
}
