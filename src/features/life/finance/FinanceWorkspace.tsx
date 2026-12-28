import { FinanceKeypad, FinanceNumericField, financePrimary } from "./FinanceKeypad";
import { walletIcon, categoryIcon } from "./WalletIcons";
import {RecurringDetailLayout,RecurringDetailSummary,RecurringDetailTabs,recurringHistoryClass,type RecurringAction} from "./RecurringDetailLayout";
import { SharedPlanDetail, sharedPlanBalance, sharedPlanEvents } from "./SharedPlanDialogs";
import { navigateDictionary, useUnsavedDraft } from "../../dictionary/useUnsavedDraft";
import { discardWorkspaceDraft, readWorkspaceDraft, stashWorkspaceDraft, workspaceKey } from "../workspaceSession";
import { OutlinedField } from "../../../components/OutlinedField";
import { useLifeViewPreference } from "../useLifeViewPreference";
import { automaticBilling, billingDue, estimateRecurring, planAmount, personalShare, recurringOverviewGroup, recurringPeriods, scheduledDates } from "./recurringWorkspace";
import RecurringPaymentDialog from "./RecurringPaymentDialog";
import { isSharedBilling } from "./sharedBalance";
import SettlementDialog from "./SettlementDialog";
import { planSettlementSummary } from "./settlement";
import CategoryManager from "./CategoryManager";
import { financeCalendarEvents } from "./financeCalendar";
import { financeCategories, categoryBreakdown, categoryPath } from "./categories";
import { confirmDialog, notifyDialog } from "../../../lib/confirmDialog";
import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FinancePanel, FinancePanelActions, ResponsiveFinanceFilters } from "./FinancePanels";
import { Eye, EyeOff, Settings, ChevronLeft, ChevronRight, CalendarClock, Receipt, ArrowLeftRight, Plus, ArrowLeft, Copy, Pencil, Trash2, Link, RefreshCw, LayoutDashboard, Wallet, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { localDateInput } from "../../../lib/todoCalendar";
import { civilAdvance } from "../civilPeriods";
import type { LifeRepository } from "../LifeRepository";
import { control, surface } from "../dashboard/styles";
import FinanceEditor, { type FinanceEdit } from "./FinanceEditor";
import { populateDraft } from "./financeFields";
import { budgetAt, budgetMode, budgetSpent, defaultPreferences, financeDate, financeRow, financeRows, settlementPlan, preferencesId, optionalFinanceSections, overviewSections, type OverviewSection, accountKinds, isDebt, isTransfer, transactionKinds, type FinancePayloads, type FinanceRecord } from "./model";
import { convertFinance, financeConverter, financeTotals, goalProgress, hasHistoricalNet, latestAssetValues, recurringTerms, reversedSharedSources } from "./ledger";
import { minorUnits, currencies, displayDecimal, money, roundRatio, decimalText, currencyDigits } from "./money";

import { financeSurface, financeSoft, financeNet, moneyValue, incomeColor, expenseColor, financeLink, FinanceEmpty, FinanceMetric, financeTabClass } from "./FinancePresentation";
import {financeSyncNotice,type FinanceSyncStatus} from "./financeSyncStatus";

import {tabs, type FinanceTab, financeTabFromUrl} from "../navigation";
export {type FinanceTab, financeTabFromUrl} from "../navigation";
const navigation = [
  { title: "總覽", views: ["overview"] },
  { title: "收支", views: ["transaction"] },
  { title: "週期款項", views: ["subscription"] },
  { title: "資產", views: ["assetOverview", "account", "instrument", "debt", "analysis"] },
] as const;

const recurringCycle = { week: "每週", month: "每月", quarter: "每季", year: "每年", custom: "自訂週期" } as const;
function cycleText({cycle,interval}:FinancePayloads["subscription"]) {
  return cycle==="custom" && interval===1 ? "每日" : interval===1 ? recurringCycle[cycle] :
    "每"+interval+({custom:"天",week:"週",month:"個月",quarter:"季",year:"年"})[cycle];
}
const recurringType = { subscription:"固定收支 · 支出", expense:"固定收支 · 支出", shared:"共同分攤", income:"固定收支 · 收入", transfer:"固定收支 · 轉帳" } as const;
function planType(payload: FinancePayloads["subscription"]) {
  return isSharedBilling(payload)||payload.participants?.length?"shared":payload.type??"expense";
}
const status = { active: "使用中", paused: "暫停", cancelled: "已終止" };

function Progress({ value, max, hidden }: { value: bigint; max: bigint; hidden?: boolean }) {
  if (hidden) return null;
  const ratio = max > BigInt(0) ? value * BigInt(100) / max : BigInt(0);
  const bounded = Number(ratio < BigInt(0) ? BigInt(0) : ratio > BigInt(100) ? BigInt(100) : ratio);
  return <div>
    <progress className="nexus-progress" style={{color:ratio >= BigInt(100) ? "#b47c7e" : ratio >= BigInt(80) ? "#c8ac83" : "#79988b"}} max={100} value={bounded}/>
    <p className="text-sm opacity-75">{ratio.toString()}%{ratio > BigInt(100) ? " · 已超出" : ratio >= BigInt(80) ? " · 接近上限" : ""}</p>
  </div>;
}

const orderedOverview = (prefs: FinancePayloads["preferences"]) => [
  ...(prefs.overview ?? []),
  ...(Object.keys(overviewSections) as OverviewSection[]).filter(id => !prefs.overview?.some(section => section.id === id)).map(id => ({ id, hidden: false })),
];

type SettingsPage="home"|"accounts"|"products"|"categories"|"overview"|"features"|"currency"|"calendar";
const settingsTitles={home:"財務設定",accounts:"帳戶管理",products:"投資商品",categories:"分類管理",overview:"總覽配置",features:"功能顯示",currency:"幣別與匯率",calendar:"日曆整合"} as const;
type PreferencePage="overview"|"features"|"currency"|"calendar";
function PreferenceEditor({ prefs, row, owner, repository, page, usedCurrencies, hidden, onClose }: {
  prefs: FinancePayloads["preferences"]; row?: FinanceRecord<"preferences">; owner: string | null; repository: LifeRepository; page: PreferencePage; usedCurrencies: string[]; hidden: boolean; onClose: () => void;
}) {
  const key = workspaceKey(owner, "finance.preferences", page, row?.revision);
  const [temporary] = useState(() => readWorkspaceDraft<{
    draft: FinancePayloads["preferences"]; extraCurrencies: string[]; historyDate: string; historyCurrency: string; historyRate: string;
  }>(key));
  const [draft, setDraft] = useState(temporary?.draft ?? prefs);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [extraCurrencies, setExtraCurrencies] = useState<string[]>(temporary?.extraCurrencies ?? []);
  const visibleCurrencies = [...new Set([...usedCurrencies, ...Object.keys(draft.rates), ...extraCurrencies])]
    .filter(code => code !== draft.currency).sort();
  const [historyDate,setHistoryDate]=useState(temporary?.historyDate ?? "");
  const [historyCurrency,setHistoryCurrency]=useState(temporary?.historyCurrency ?? "");
  const [historyRate,setHistoryRate]=useState(temporary?.historyRate ?? "");
  const dirty = JSON.stringify(draft) !== JSON.stringify(prefs) || !!(extraCurrencies.length || historyDate || historyCurrency || historyRate);
  useUnsavedDraft(dirty, busy, undefined, key ? () => stashWorkspaceDraft(key, { draft, extraCurrencies, historyDate, historyCurrency, historyRate }) : undefined);
  return <form aria-label={settingsTitles[page]} className="flex min-w-0 flex-col gap-3" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const payload = { ...draft, rates: Object.fromEntries(Object.entries(draft.rates).filter(([, rate]) => !!rate.trim())) };
      await repository.saveFinance(row ? { ...row, payload } : financeRow(owner, "preferences", payload, preferencesId(owner)));
      discardWorkspaceDraft(key);
      onClose();
    } catch (error) { setMessage(error instanceof Error ? error.message : "儲存失敗"); }
    finally { setBusy(false); }
  }}>
    <div className="min-w-0 space-y-4">
    {page==="overview"&&<fieldset className="space-y-1" disabled={busy}>
      {orderedOverview(draft).map((section, index) => <div key={section.id} className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 flex-1 items-center gap-2"><input type="checkbox" checked={!section.hidden}
          onChange={event => setDraft({ ...draft, overview: orderedOverview(draft).map(item =>
            item.id === section.id ? { ...item, hidden: !event.target.checked } : item) })}/>{overviewSections[section.id]}</label>
        <button type="button" className={control} disabled={index === 0} aria-label={"上移 " + overviewSections[section.id]}
          onClick={() => {
            const order = orderedOverview(draft);
            [order[index - 1], order[index]] = [order[index], order[index - 1]];
            setDraft({ ...draft, overview: order });
          }}>↑</button>
      </div>)}
    </fieldset>}
    {page==="currency"&&<fieldset className="min-w-0 space-y-3" disabled={busy}>
    <OutlinedField className="grid gap-1" label={"基準幣別"}><select className={control} value={draft.currency}
      onChange={event => setDraft({ ...draft, currency: event.target.value, rates: {} })}>
      {currencies.map(code => <option key={code}>{code}</option>)}</select></OutlinedField>
    <p className="text-sm opacity-75">每 1 單位外幣可換算的 {draft.currency} 金額。切換基準幣別後，請重新填寫所需匯率。</p>
    <OutlinedField className="grid gap-1" label={"新增匯率幣別"}><select className={control} value="" onChange={event => {
      if (event.target.value) setExtraCurrencies([...extraCurrencies, event.target.value]);
    }}><option value="">選擇幣別</option>{currencies.filter(code => code !== draft.currency && !visibleCurrencies.includes(code))
      .map(code => <option key={code}>{code}</option>)}</select></OutlinedField>
    <div className="grid gap-2 sm:grid-cols-3">{visibleCurrencies.map(code =>
      <OutlinedField key={code} label={code + " 匯率"}><FinanceNumericField className={control} digits={8} hidden={hidden} keypadTitle="輸入匯率" placeholder="未設定" value={draft.rates[code] ?? ""}
        onValueChange={value => setDraft(current => ({ ...current, rates: { ...current.rates, [code]: value } }))}/></OutlinedField>)}</div>
    <details><summary>歷史匯率</summary>
      <p className="my-2 text-sm">同一幣別有歷史匯率時，報表依交易日或結算日採用當日以前最近的一筆。</p>
      <div className="flex flex-wrap items-end gap-2">
        <OutlinedField className="grid gap-1" label={"生效日期"}><input className={control} type="date" value={historyDate} onChange={event=>setHistoryDate(event.target.value)}/></OutlinedField>
        <OutlinedField className="grid gap-1" label={"外幣"}><select className={control} value={historyCurrency} onChange={event=>setHistoryCurrency(event.target.value)}>
          <option value="">請選擇</option>{currencies.filter(code=>code!==draft.currency).map(code=><option key={code}>{code}</option>)}
        </select></OutlinedField>
        <OutlinedField className="grid gap-1" label={"歷史匯率"}><FinanceNumericField className={control} digits={8} hidden={hidden} keypadTitle="輸入匯率" value={historyRate} onValueChange={setHistoryRate}/></OutlinedField>
        <button type="button" className={control} disabled={!historyDate||!historyCurrency||historyCurrency===draft.currency||!historyRate.trim()} onClick={()=>{
          const next={base:draft.currency,currency:historyCurrency,date:historyDate,rate:historyRate.trim()};
          const history=(draft.rateHistory??[]).filter(rate=>rate.base!==next.base||rate.currency!==next.currency||rate.date!==next.date);
          setDraft({...draft,rateHistory:[...history,next]});setHistoryRate("");
        }}>加入或更新匯率</button>
      </div>
      <ul className="my-2 space-y-1">{(draft.rateHistory??[]).map((rate,index)=><li key={rate.base+":"+rate.currency+":"+rate.date} className="flex flex-wrap items-center gap-2">
        <span>{rate.date} · 1 {rate.currency} = {rate.rate} {rate.base}</span>
        <button type="button" className={control} onClick={()=>setDraft({...draft,rateHistory:draft.rateHistory?.filter((_,i)=>i!==index)})}>移除匯率</button>
      </li>)}</ul>
    </details>
    </fieldset>}
    {page==="features"&&<fieldset className="space-y-1" disabled={busy}>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={draft.showQuickTransactionConfirmation!==false} onChange={event=>setDraft({...draft,showQuickTransactionConfirmation:event.target.checked})}/>首頁交易完成提示</label>
      {(Object.keys(optionalFinanceSections) as (keyof typeof optionalFinanceSections)[]).map(key=><label key={key} className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={!draft.hiddenSections?.includes(key)} onChange={event=>setDraft({
          ...draft,hiddenSections:event.target.checked?(draft.hiddenSections??[]).filter(section=>section!==key):[...(draft.hiddenSections??[]),key],
        })}/>{optionalFinanceSections[key]}</label>)}
    </fieldset>}
    {page==="calendar"&&<label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={busy} checked={!!draft.showCalendarTransactions}
      onChange={event => setDraft({ ...draft, showCalendarTransactions: event.target.checked })}/>在日曆顯示一般已入帳交易</label>}
    {message && <p role="status">{message}</p>}
    </div>
    <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--color-border)] py-3">
      {dirty && <button type="button" className={control} disabled={busy} onClick={() => {
        discardWorkspaceDraft(key);
        setDraft(prefs); setExtraCurrencies([]); setHistoryDate(""); setHistoryCurrency(""); setHistoryRate(""); setMessage("");
      }}>捨棄修改</button>}
      <button className={control} disabled={busy}>儲存設定</button>
    </div>
  </form>;
}

function BalanceAdjustment({account,balance,repository,hidden}:{
  account:FinanceRecord<"account">; balance:bigint; repository:LifeRepository; hidden:boolean;
}) {
  const [open, setOpen] = useState(false);
  const currency = account.payload.currency;
  return <>
    <button type="button" className={"mx-auto min-h-12 w-full max-w-sm rounded-full px-4 font-medium " + financePrimary}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>調整餘額</button>
    {open && <FinanceKeypad title="調整餘額" initial={hidden ? "" : decimalText(balance, currencyDigits(currency))}
      digits={currencyDigits(currency)} required onDismiss={() => setOpen(false)}
      onConfirm={async value => {
        const target = minorUnits(value, currency);
        const delta = target - balance;
        if (delta === BigInt(0)) { setOpen(false); return; }
        if (!await confirmDialog({title:"確認調整餘額",message:`目前餘額：${decimalText(balance, currencyDigits(currency))} ${currency}\n調整後：${decimalText(target, currencyDigits(currency))} ${currency}\n差額：${delta>BigInt(0)?"+":""}${decimalText(delta, currencyDigits(currency))} ${currency}`,confirmLabel:"確認調整"})) return;
        await repository.adjustAccountBalance(account, balance, target);
        setOpen(false);
      }}/>}
  </>;
}

export type FinanceHeaderSlots = { title: HTMLElement | null; actions: HTMLElement | null; overview?: {current:(()=>void)|null} };

export default function FinanceWorkspace({ header, records, repository, owner, anchor, upload, download, requested, focusId, selectedMonth, hideAmounts, onHideChange, localReady=true, localError="", cloudStatus, onRetry }: {
  header?: FinanceHeaderSlots; localReady?:boolean; localError?:string; cloudStatus?:FinanceSyncStatus; onRetry?:()=>void;
  selectedMonth?: string; onMonthChange?: (month:string)=>void; hideAmounts?:boolean; onHideChange?:(hide:boolean)=>void;
  records: FinanceRecord[]; repository: LifeRepository; owner: string | null; anchor: Date;
  upload?: (file: File) => Promise<string>; download?: (id: string) => Promise<void>; requested?: FinanceTab; focusId?: string; focusDate?: string;
}) {
  const [selectedTab, setTab] = useLifeViewPreference<FinanceTab>(owner, "finance.tab", requested ?? (typeof window !== "undefined" ? financeTabFromUrl() : undefined) ?? "overview", !!requested || (typeof window !== "undefined" && !!financeTabFromUrl()));
  const workspace = useRef<HTMLElement>(null);
  const pendingScroll = useRef<number | undefined>(undefined);
  const [positions, rememberPositions] = useLifeViewPreference<Partial<Record<FinanceTab, number>>>(owner, "finance.scroll", {});
  const switchTab = (next: FinanceTab) => {
    if (next === selectedTab) return;
    const container = workspace.current?.closest("#life-content");
    if (container) rememberPositions({...positions, [selectedTab]: container.scrollTop});
    pendingScroll.current = positions[next] ?? 0;
    setTab(next);
  };
  useLayoutEffect(() => {
    const container = workspace.current?.closest("#life-content");
    if (container && pendingScroll.current !== undefined) container.scrollTop = pendingScroll.current;
    pendingScroll.current = undefined;
  }, [selectedTab]);
  useEffect(() => {
    const update = () => switchTab(financeTabFromUrl() ?? "overview");
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  });
  const navigate = (next: FinanceTab) => navigateDictionary(() => {
    if (next === selectedTab) return;
    const url = new URL(window.location.href);
    url.searchParams.set("finance", next);
    window.history.pushState(null, "", url);
    switchTab(next);
  });
  useEffect(()=>{
    const target=header?.overview;
    if(!target)return;
    target.current=()=>navigate("overview");
    return ()=>{target.current=null;};
  });
  const [localMonth] = useState(()=>localDateInput(new Date()).slice(0, 7));
  const month=(selectedTab==="overview"||selectedTab==="budget")?localDateInput(new Date()).slice(0,7):(selectedMonth??localMonth);

  const [localHide, setLocalHide] = useState(false);
  const hide=hideAmounts??localHide;
  const setHide=(next:boolean)=>{setLocalHide(next);onHideChange?.(next);};
  const [payment, setPayment] = useState<FinanceRecord<"subscription">>();
  const [legacyPayment,setLegacyPayment] = useState<string>();
  const [sharedDetail,setSharedDetail] = useState<{id:string;history?:boolean}>();

  const [recurringDetail, setRecurringDetail] = useLifeViewPreference(owner, "finance.recurringDetail", "");
  const [analysisRange, setAnalysisRange] = useLifeViewPreference(owner, "finance.analysisRange", "6");
  const [analysisFrom, setAnalysisFrom] = useLifeViewPreference(owner, "finance.analysisFrom", "");
  const [analysisTo, setAnalysisTo] = useLifeViewPreference(owner, "finance.analysisTo", "");
  const [settingsPage,setSettingsPage]=useState<SettingsPage>("home");
  const settingsOrigin=useRef<FinanceTab>("overview");
  const openSettings=(page:SettingsPage="home")=>navigateDictionary(()=>{
    if(selectedTab!=="settings")settingsOrigin.current=selectedTab;
    setSettingsPage(page);
    navigate("settings");
  });
  const backSettings=()=>navigateDictionary(()=>{
    if(settingsPage!=="home")setSettingsPage("home");
    else navigate(settingsOrigin.current);
  });
  const [budgetManage,setBudgetManage]=useState(false);
  const [visibleDays, setVisibleDays] = useLifeViewPreference(owner, "finance.visibleDays", 30);
  const [transactionMonth,setTransactionMonth]=useLifeViewPreference(owner,"finance.transactionMonth",localDateInput(new Date()).slice(0,7));
  const [structureOpen,setStructureOpen]=useState(false);
  const [overviewDirection,setOverviewDirection]=useLifeViewPreference<"expense"|"income">(owner,"finance.overviewDirection","expense");
  const [structureDirection,setStructureDirection]=useState<"expense"|"income">("expense");
  const [structureSelection,setStructureSelection]=useState<{id:string;label:string;direction:"expense"|"income"}>();
  const [structureMonth,setStructureMonth]=useState(localDateInput(new Date()).slice(0,7));
  const [editor, setEditor] = useState<FinanceEdit | undefined>(() => {
    const row=records.find(item=>item.id===focusId);
    return row&&row.kind!=="subscription"&&row.kind!=="preferences"&&row.kind!=="shared_event"&&!(row.kind==="asset"&&row.payload.type!=="liability")?{kind:row.kind,row,occurrence: undefined}:focusId==="new-transaction"?{kind:"transaction"}:undefined;
  });
  const openedFocus=useRef<string>(undefined);
  useEffect(()=>{
    if (focusId && openedFocus.current!==focusId && financeRows(records,"subscription").some(row=>row.id===focusId)) {
      openedFocus.current=focusId;
      setRecurringDetail(focusId);
    }
  },[focusId,records,setRecurringDetail]);
  const [recurringDetailView,setRecurringDetailView]=useState<"settle"|"history">("settle");
  useEffect(()=>{setRecurringDetailView("settle");},[recurringDetail]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [detailId, setDetailId] = useLifeViewPreference(owner, "finance.selectedRecord", "");
  const [detailOpen, setDetailOpen] = useState(false);
  const [assetMenu,setAssetMenu]=useState<"add"|"debt"|undefined>();
  const [assetHistory,setAssetHistory]=useState<"trades"|undefined>();
  const prefsRow = financeRows(records, "preferences")[0];
  const prefs = prefsRow?.payload ?? defaultPreferences;
  const convert = useMemo(() => financeConverter(prefs), [prefs]);
  const categories = useMemo(() => financeCategories(prefs, records), [prefs, records]);
  const [categoryLevel,setCategoryLevel]=useLifeViewPreference(owner,"finance.categoryLevel",1);
  const folders=prefs.categoryFolders??[];
  const categoryById = useMemo(() => new Map(categories.map(item => [item.id, item])), [categories]);
  const categoryLabel = (id: string) => {
    const item = categoryById.get(id);
    return item ? categoryPath(item,folders) : id;
  };
  const hidden = prefs.hiddenSections ?? [];
  const shown = (key:FinanceTab)=>!hidden.some(section=>(key === "debt" ? "asset" : key)===section);
  const tab=shown(selectedTab)?(selectedTab==="budget"?"overview":["account","instrument","debt"].includes(selectedTab)?"assetOverview":selectedTab):"overview";
  const activeGroup = navigation.find(group => group.views.some(view => view === tab));
  const [lastGroupView, rememberGroupView] = useLifeViewPreference<Partial<Record<string, FinanceTab>>>(owner, "finance.groupView", {});
  const today = localDateInput(new Date());
  const [quotesBusy,setQuotesBusy]=useState(false);
  const [quotesMessage,setQuotesMessage]=useState("");
  const quoteLock=useRef(false);
  const quoteAttempt=useRef(new Map<string,number>());
  const editingRef=useRef(false);
  useLayoutEffect(()=>{editingRef.current=!!editor;},[editor]);
  const quoteKey=useMemo(()=>financeRows(records,"instrument").filter(r=>r.payload.quoteSymbol&&r.payload.quoteMarket).map(r=>r.id+":"+r.payload.quoteMarket+":"+r.payload.quoteSymbol).sort().join(","),[records]);
  async function refreshQuotes(automatic=false) {
    if(quoteLock.current||editingRef.current||!localReady||localError)return;
    const linked=financeRows(records,"instrument").filter(r=>r.payload.quoteSymbol&&r.payload.quoteMarket);
    if(!linked.length)return;
    const key=String(owner)+":"+quoteKey;
    if(automatic&&(Date.now()-(quoteAttempt.current.get(key)??0)<300000))return;
    quoteAttempt.current.set(key,Date.now());
    quoteLock.current=true;setQuotesBusy(true);setQuotesMessage("");
    try {
      const symbols=[...new Set(linked.map(r=>r.payload.quoteMarket+":"+r.payload.quoteSymbol))].sort();
      const groups=Array.from({length:Math.ceil(symbols.length/100)},(_,i)=>symbols.slice(i*100,(i+1)*100));
      const results=await Promise.allSettled(groups.map(async group=>{
        const res=await fetch("/api/finance-quotes?symbols="+encodeURIComponent(group.join(",")),{signal:AbortSignal.timeout(10000)});
        if(!res.ok)throw Error("行情暫時無法使用");
        const data=await res.json() as {quotes:{symbol:string;market:string;price:string;date:string}[]};
        if(!Array.isArray(data.quotes))throw Error("行情格式異常");
        return data.quotes;
      }));
      if(editingRef.current){quoteAttempt.current.delete(key);return;}
      const quotes=results.flatMap(r=>r.status==="fulfilled"?r.value:[]);
      const {updated,failed,skipped}=await repository.saveInvestmentQuotes(linked,quotes,()=>editingRef.current);
      if(editingRef.current){quoteAttempt.current.delete(key);return;}
      if(!automatic||failed)setQuotesMessage(failed?`已更新 ${updated} 項，${failed} 項無法取得行情；保留原有估值。`:`已更新 ${updated} 項，${skipped} 項未變更。`);
    }catch(error){setQuotesMessage(error instanceof Error?error.message:"行情更新失敗，已保留原有估值。");}
    finally{quoteLock.current=false;setQuotesBusy(false);}
  }
  useEffect(()=>{
    if(!localReady||localError||editor||cloudStatus?.state==="loading"||!quoteKey)return;
    void refreshQuotes(true);
    // Recheck on navigation and after closing an editor, with a five-minute cooldown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[owner,quoteKey,localReady,localError,editor,tab,settingsPage,cloudStatus?.state]);
  const first = month + "-01";
  const last = civilAdvance(civilAdvance(first, "month", 1), "day", -1);
  const totals = useMemo(() => financeTotals(records, first, last), [records, first, last]);
  const current = useMemo(() => financeTotals(records, today, today), [records, today]);
  const isCurrentMonth = today.startsWith(month);
  const priorEnd = civilAdvance(today.slice(0, 7) + "-01", "day", -1);
  const prior = useMemo(() => tab === "overview" ? financeTotals(records, priorEnd, priorEnd) : undefined, [records, priorEnd, tab]);
  const priorAvailable = prior && hasHistoricalNet(records, priorEnd, prior);
  const accounts = useMemo(() => financeRows(records, "account"), [records]);
  const accountsById = useMemo(() => new Map(accounts.map(row => [row.id, row])), [accounts]);
  const subscriptions = financeRows(records, "subscription");
  const dueKey=localReady && !localError && cloudStatus?.state!=="loading" ?
    subscriptions.filter(row=>billingDue(row.payload,today)).map(row=>row.id+":"+row.revision).join(",") : "";
  useEffect(()=>{
    if(!dueKey)return;
    let active=true;
    void repository.catchUpSharedBalance(today).catch(error=>{
      if(active)setProblem(error instanceof Error?error.message:"自動記帳失敗");
    });
    return ()=>{active=false;};
  },[dueKey,repository,today]);
  const recurringMatches = tab === "subscription" ? subscriptions.filter(({payload}) => !payload.deleted) : [];
  async function updatePlanStatus(row: FinanceRecord<"subscription">, state: FinancePayloads["subscription"]["state"]) {
    if (busy || state==="cancelled" && !await confirmDialog({title:"終止方案",message:"終止後停止新增期別，保留歷史紀錄。"})) return;
    setBusy(true);setProblem("");
    try {
      const catchUp=state==="active"&&!!row.payload.billingPausedOn&&await confirmDialog({
        title:"恢復方案",message:"恢復時是否保留暫停期間的期別？",confirmLabel:"保留並恢復",cancelLabel:"跳過並恢復",
      });
      await repository.setRecurringBillingState(row,state,catchUp);
    } catch(error) {setProblem(error instanceof Error ? error.message : "無法更新方案");}
    finally {setBusy(false); }
  }
  async function deletePlan(row: FinanceRecord<"subscription">) {
    if (busy) return;
    setBusy(true);setProblem("");
    try {
      if (!await confirmDialog({title:"刪除整個週期方案",message:"方案會從清單移除並停止產生新期別；既有實際交易及結算紀錄會保留。",confirmLabel:"刪除方案",danger:true})) return;
      await repository.deleteRecurringPlan(row);
      setRecurringDetail("");
    } catch(error) {setProblem(error instanceof Error?error.message:"無法刪除週期方案");}
    finally {setBusy(false);}
  }
  async function deleteTransaction(row: FinanceRecord<"transaction">) {
    if (busy) return;
    setBusy(true);setProblem("");
    try {
      const message=row.payload.settlement
        ? "刪除後會依實際交易重算帳戶餘額，並把這筆分配恢復為待結算。"
        : "刪除後會依其餘交易重算帳戶餘額；已刪除的週期交易不會再次生成。";
      if (!await confirmDialog({title:"刪除已入帳交易",message,confirmLabel:"刪除交易",danger:true})) return;
      const series=row.payload.settlement
        ? financeRows(records, "subscription").find(item=>row.payload.source.startsWith(item.id+"|settlement|"))
        : undefined;
      if (series && row.payload.settlement) await repository.reverseRecurringSettlement(series,row);
      else await repository.saveFinance(row,true);
    } catch(error) {setProblem(error instanceof Error?error.message:"無法刪除交易");}
    finally {setBusy(false);}
  }
  const allBudgets=financeRows(records,"budget");
  const budgets=allBudgets.filter(row=>budgetMode(row.payload,month)!=="off");
  const [overviewBudgetId,setOverviewBudgetId]=useLifeViewPreference(owner,"finance.overviewBudgetId","");
  const overviewBudget=budgets.find(row=>row.id===overviewBudgetId)??budgets.find(row=>!row.payload.category&&!row.payload.folder)??budgets[0];
  const overviewBudgetSpent=overviewBudget?(budgetSpent(overviewBudget.payload,totals,categories,folders)):BigInt(0);
  const overviewBudgetLimit=overviewBudget?convertFinance(BigInt(overviewBudget.payload.amount),overviewBudget.payload.currency,prefs,last):null;
  const overviewBudgetRatio=overviewBudgetLimit!==null&&overviewBudgetLimit>BigInt(0)?roundRatio(overviewBudgetSpent*BigInt(10000),overviewBudgetLimit):null;
  const goals = financeRows(records, "goal");
  const overviewGoals = goals.filter(row => !row.payload.state || row.payload.state === "active");
  const contributions = financeRows(records, "contribution");
  const unavailable = records.length===0 && (!localReady || !!localError || (!!owner && cloudStatus!==undefined && cloudStatus.state!=="ready" && !cloudStatus.hydrated));
  const syncNotice=financeSyncNotice(localReady,localError,cloudStatus,records.length>0);
  const write = (value: bigint, currency = prefs.currency) => hide ? "••••" : unavailable ? "—" : money(value, currency);
  const text = (row: FinanceRecord) => "title" in row.payload ? row.payload.title : "";
  const edit = (row: FinanceRecord) => { if (row.kind !== "preferences" && row.kind !== "shared_event") setEditor({ kind: row.kind, row }); };
  const accountName = (id: string) => accountsById.get(id)?.payload.title ?? "未指定";
  const empty = (label: string) => <FinanceEmpty title={unavailable?"財務資料尚未就緒":"尚無"+label+"。"} description={unavailable&&syncNotice?"尚未取得完整財務資料。":undefined} loading={unavailable&&!syncNotice}/>;
  const button = (title: string, action: () => void) => <button type="button" className={control} onClick={action}>{title}</button>;
  const actualRows = useMemo(() => {
    const reversed=reversedSharedSources(records);
    return financeRows(records,"transaction").filter(row=>!reversed.has(row.payload.source));
  }, [records]);
  const transactionFrom=transactionMonth+"-01";
  const transactionTo=civilAdvance(civilAdvance(transactionFrom,"month",1),"day",-1);
  const recentRows = actualRows.filter(row => row.payload.date >= first && row.payload.date <= last).sort((a,b) => b.payload.date.localeCompare(a.payload.date));
  const matchesStructure=(row:FinanceRecord<"transaction">,direction:"income"|"expense",id?:string)=>{
    const p=row.payload;
    if(p.type!==direction&&!(direction==="expense"&&p.type==="repayment"&&BigInt(p.interest??"0")>BigInt(0)))return false;
    if(id===undefined)return true;
    if(id.startsWith("folder:")){
      const folder=id.slice(7),category=categoryById.get(p.category);
      return category?.folder===folder||folders.some(f=>f.id===category?.folder&&f.parent===folder);
    }
    return (p.category||(p.type==="repayment"?"貸款利息":"未分類"))===id;
  };
  const transactionGroups=useMemo(()=>{
    const groups=new Map<string,FinanceRecord<"transaction">[]>();
    if(tab!=="transaction")return groups;
    for(const row of actualRows.filter(r=>r.payload.date>=transactionFrom&&r.payload.date<=transactionTo&&(!structureSelection||matchesStructure(r,structureSelection.direction,structureSelection.id))).sort((a,b)=>b.payload.date.localeCompare(a.payload.date))){
      const day=groups.get(row.payload.date)??[];day.push(row);groups.set(row.payload.date,day);
    }
    return groups;
  },[tab,actualRows,transactionFrom,transactionTo,structureSelection,categories,folders]);
  const cashFlowSummary = (rows: FinanceRecord<"transaction">[]) => {
    const summary = { income: BigInt(0), expense: BigInt(0), reimbursements: BigInt(0) };
    let missingRates = false;
    for (const { payload } of rows) {
      const type = payload.type === "repayment" ? "expense" : payload.type;
      if (type !== "expense" && type !== "income") continue;
      const currency = accountsById.get(payload.account)?.payload.currency;
      const amount = BigInt(payload.type === "repayment" ? payload.interest ?? "0" : payload.amount);
      const converted = currency && amount !== BigInt(0) ? convert(amount, currency, payload.date) : BigInt(0);
      if (converted === null) missingRates = true;
      else if (payload.settlement?.originalExpense) {
        if (type === "income") summary.reimbursements += converted;
        else summary.expense += converted;
      } else summary[type] += converted;
    }
    return { ...summary, missingRates };
  };
  const transactionSummary = cashFlowSummary([...transactionGroups.values()].flat());
  const stepTransactionMonth=(offset:number)=>{setTransactionMonth(civilAdvance(transactionFrom,"month",offset).slice(0,7));};
  const openStructure=(direction:"income"|"expense",initialMonth:string)=>{setStructureDirection(direction);setStructureMonth(initialMonth);setStructureOpen(true);};
  const structureRows=structureOpen?actualRows.filter(row=>row.payload.date.startsWith(structureMonth)&&matchesStructure(row,structureDirection)):[];
  const structureTotals=useMemo(()=>structureOpen?financeTotals(records,structureMonth+"-01",civilAdvance(civilAdvance(structureMonth+"-01","month",1),"day",-1)):undefined,[records,structureMonth,structureOpen]);
  const structureValues=structureDirection==="expense"?structureTotals?.categories:structureTotals?.incomeCategories;
  const structureMissing=!!structureTotals?.missing.length;
  const structureBreakdown=categoryBreakdown(structureValues??new Map<string,bigint>(),categories,folders,categoryLevel);
  const structureTotal=structureDirection==="expense"?structureTotals?.expense??BigInt(0):structureTotals?.income??BigInt(0);
  const selectStructure=(id:string,label:string,direction:"income"|"expense",m:string)=>{setStructureSelection({id,label,direction});setTransactionMonth(m);setStructureOpen(false);navigate("transaction");};
  const transactionAmount = (row: FinanceRecord<"transaction">) => {
    const p = row.payload, currency = accountsById.get(p.account)?.payload.currency;
    const amount = BigInt(p.amount);
    const sign = p.type === "adjustment" ? (amount < BigInt(0) ? "−" : amount > BigInt(0) ? "+" : "") : p.type === "expense" ? "−" : p.type === "income" ? "+" : "";
    return (hide ? "" : sign) + write(p.type==="adjustment" && amount<BigInt(0)?-amount:amount, currency);
  };
  const duplicateTransaction = (row: FinanceRecord<"transaction">) => {
    const draft = populateDraft(row, prefs.currency, anchor, records, prefs.categories);
    setEditor({ kind: "transaction", preset: { ...draft, source: "", attachment: "" } });
  };
  const pending = useMemo(() => {
    if (tab !== "overview") return [];
    const byId = new Map(records.map(row => [row.id, row]));
    const days = Array.from({ length: 31 }, (_, offset) => new Date(civilAdvance(today, "day", offset) + "T00:00:00"));
    return financeCalendarEvents(records, days).flatMap(event => {
      const row = byId.get(event.sourceId);
      return !row || row.kind === "subscription" || row.kind === "transaction" || row.kind === "goal" || event.completed
        ? [] : [{ event, row }];
    }).sort((a, b) => a.event.date - b.event.date).slice(0, 6);
  }, [tab, records, today]);
  const upcoming = subscriptions.filter(row => !row.payload.deleted && row.payload.state === "active" && (!row.payload.until || row.payload.next <= row.payload.until)).sort((a,b) => a.payload.next.localeCompare(b.payload.next));
  const withheld = new Set([...totals.missing, ...(isCurrentMonth || tab === "account" || tab === "debt" || tab === "assetOverview" || tab === "instrument" ? current.missing : [])]);
  const periods = tab==="subscription"||tab==="overview" ? subscriptions.flatMap(row=>recurringPeriods(row,records)) : [];
  const pendingPeriods=periods.filter(item=>item.pending&&!item.row.payload.deleted&&!automaticBilling(item.row.payload)).sort((a,b)=>a.date.localeCompare(b.date));
  const recurringHistory=periods.filter(item=>item.skipped || item.receipts.some(receipt=>!receipt.payload.settlement)).sort((a,b)=>b.date.localeCompare(a.date));
  const legacyHistory=financeRows(records,"transaction").filter(receipt=>receipt.payload.settlement)
    .sort((a,b)=>b.payload.date.localeCompare(a.payload.date));
  const byCurrency = (values: {currency:string; amount:bigint}[]) => {
    const groups = new Map<string,bigint>();
    for (const {currency,amount} of values) if (amount) groups.set(currency,(groups.get(currency)??BigInt(0))+amount);
    return [...groups].map(([currency,amount])=>write(amount,currency)).join(" · ") || write(BigInt(0));
  };
  const forecast = (direction:"expense"|"income", annual = false) => byCurrency(upcoming.flatMap(({payload})=>{
    const next=scheduledDates(payload,1,today)[0];
    if (!next) return [];
    return [{currency:recurringTerms(payload,next).currency,amount:estimateRecurring(payload,next,direction,annual)}];
  }));
  const sharedPending=subscriptions.flatMap(row=>{
    if(!row.payload.sharedBalance)return [];
    const balance=sharedPlanBalance(row,records);
    return isSharedBilling(row.payload)&&!row.payload.deleted||balance.outstanding||balance.payable||balance.prepaid||balance.advanced?[{row,balance}]:[];
  });
  const legacyPending=subscriptions.filter(row=>!row.payload.deleted).flatMap(row=>{
    const legacy=settlementPlan(row);
    if(!legacy.payload.participants?.length)return [];
    const balance=planSettlementSummary(legacy,records,today);
    return balance.outstanding||balance.prepaid?[{row,legacy,balance}]:[];
  });
  const dueAmount = (direction:"expense"|"income") => byCurrency([
    ...pendingPeriods.filter(item=>item.date<=today && (item.terms.type??"expense")===direction).map(item=>({currency:item.terms.currency,amount:item.remaining})),
    ...sharedPending.map(({row,balance})=>({currency:row.payload.currency,amount:direction==="income"?balance.outstanding:balance.payable})),
    ...legacyPending.filter(({legacy})=>legacy.payload.type===direction).map(({legacy,balance})=>({currency:legacy.payload.currency,amount:balance.outstanding})),
  ]);
  const paymentLabel = (type?: string) => type==="income" ? "確認收款" : type==="transfer" ? "確認轉帳" : "確認扣款";
  const legacyHistoryEntry = (row: FinanceRecord<"transaction">) => {
    const {payload}=row;
    const currency=accountsById.get(payload.account)?.payload.currency;
    return <details key={row.id} className={recurringHistoryClass}>
      <summary className="min-h-11 cursor-pointer break-words">{payload.date} · {payload.title} · {write(BigInt(payload.amount),currency)}</summary>
      <p>{accountName(payload.account)}{payload.notes&&" · "+payload.notes}</p>
      <ul>{payload.settlement?.allocations.map(part=><li key={part.date}>{part.date} · {write(BigInt(part.amount),currency)}</li>)}</ul>
      <button className={control} disabled={busy} onClick={()=>void deleteTransaction(row)}>撤銷結算</button>
    </details>;
  };
  const historyEntry = (item: typeof recurringHistory[number]) => <details key={item.row.id+item.date} className={recurringHistoryClass}>
    <summary className="min-h-11 cursor-pointer break-words">{item.receipts[0]?.payload.title ?? item.terms.title} · {item.date} · {
      item.skipped ? "已跳過" : item.remaining>BigInt(0) ? "部分結算" : (item.receipts[0]?.payload.type??item.terms.type)==="income" ? "已收款" : "已付款"}</summary>
    {!item.skipped && (() => {
      const currency = !item.row.payload.participants?.length && item.receipts[0] ?
        accountsById.get(item.receipts[0].payload.account)?.payload.currency ?? item.terms.currency : item.terms.currency;
      return <p>應結算 {write(item.amount,currency)} · 已結算 {write(item.paid,currency)} · 未結算 {write(item.remaining,currency)}</p>;
    })()}
    <ul>{item.receipts.map(receipt=><li key={receipt.id}>{receipt.payload.date} · {receipt.payload.settlement?.person ?? accountName(receipt.payload.account)} · {
      write(BigInt(receipt.payload.settlement?.allocations.find(part=>part.date===item.date)?.amount??receipt.payload.amount),accountsById.get(receipt.payload.account)?.payload.currency ?? item.terms.currency)}
      {!receipt.payload.settlement && <button type="button" className={control} onClick={()=>edit(receipt)}>查看交易</button>}
    </li>)}</ul>
  </details>;
  const analysisMonth = today.slice(0, 7) + "-01";
  const reportFrom = analysisRange === "custom" ? analysisFrom : analysisRange === "year" ? today.slice(0, 4) + "-01-01"
    : civilAdvance(analysisMonth, "month", 1 - Number(analysisRange));
  const reportTo = analysisRange === "custom" ? analysisTo : today;
  const reportValid = tab === "analysis" && financeDate(reportFrom) && financeDate(reportTo) && reportFrom <= reportTo
    && Number(reportTo.slice(0, 4)) - Number(reportFrom.slice(0, 4)) <= 10;
  const report = useMemo(() => reportValid ? financeTotals(records, reportFrom, reportTo) : undefined,
    [records, reportFrom, reportTo, reportValid]);
  const history = useMemo(() => {
    if (!reportValid) return [];
    const months = [];
    for (let start = reportFrom.slice(0, 7) + "-01"; start <= reportTo; start = civilAdvance(start, "month", 1)) {
      const end = civilAdvance(civilAdvance(start, "month", 1), "day", -1);
      const value = financeTotals(records, start < reportFrom ? reportFrom : start, end > reportTo ? reportTo : end);
      const historyAvailable = end <= reportTo && end < today && hasHistoricalNet(records, end, value);
      months.push({ start, end, ...value, historyAvailable });
    }
    return months;
  }, [records, reportFrom, reportTo, reportValid, today]);
  const fixedReport = useMemo(() => reportValid
    ? financeTotals(records, reportFrom, reportTo, true)
    : undefined, [records, reportFrom, reportTo, reportValid]);
  const trendMax=history.flatMap(item=>[item.income,item.expense < BigInt(0) ? -item.expense : item.expense]).reduce((maximum,value)=>value>maximum?value:maximum,BigInt(1));
  const shareColors=["#6b8d75","#bb9d74","#809ab7","#a085ad","#9d9d78","#ba8275"];
  const overviewTotal=overviewDirection==="expense"?totals.expense:totals.income;
  const breakdown=categoryBreakdown(overviewDirection==="expense"?totals.categories:totals.incomeCategories,categories,folders,categoryLevel).map((item,index)=>({...item,color:item.color??shareColors[index%shareColors.length]}));
  const spending=breakdown.filter(item=>item.value>BigInt(0));
  const spendingTotal=spending.reduce((sum,item)=>sum+item.value,BigInt(0));
  const selectedRecord = records.find(row => row.id === detailId && row.deleted_at == null);
  const openRecord = (row: FinanceRecord) => {
    setDetailId(row.id);
    setDetailOpen(true);
  };
  const selectedPortfolio = current.portfolios.find(item => item.instrument.id === detailId);
  const rowList = (items: FinanceRecord[], details: (item: FinanceRecord) => React.ReactNode, label: string) => items.length
    ? <ul className="divide-y divide-[var(--color-border)]">{items.map(row => <li key={row.id} className="flex min-w-0 items-center gap-2">
      <button type="button" className="min-h-11 min-w-0 flex-1 break-words py-2 text-left" onClick={() => {
        if (row.kind === "account" || row.kind === "asset" || row.kind === "transaction") openRecord(row);
        else edit(row);
      }}>
        <strong>{text(row)}</strong><div className="text-sm opacity-80">{details(row)}</div>
      </button>
      {row.kind==="transaction" && <button type="button" className={control+" shrink-0"} disabled={busy}
        aria-label={"刪除交易 "+text(row)} onClick={()=>void deleteTransaction(row)}>刪除</button>}
    </li>)}</ul> : empty(label);
  const goalCards = goals.length ? <div className="grid gap-3 sm:grid-cols-2">{goals.map(row => {
    const p = row.payload, amount = goalProgress(records, row, today, current.balances);
    return <article key={row.id} className={surface + " space-y-2"}><button type="button" className="min-h-11 font-semibold" onClick={() => edit(row)}>
      {p.title}</button><p className="text-sm opacity-75">{({ active:"進行中", paused:"暫停", completed:"已完成", archived:"已封存" })[p.state ?? "active"]}</p><p>{write(amount, p.currency)} / {write(BigInt(p.amount), p.currency)}</p>
      <p className="text-sm opacity-75">尚差 {write(amount >= BigInt(p.amount) ? BigInt(0) : BigInt(p.amount) - amount, p.currency)}{p.due && " ・" + p.due}</p>
      <Progress value={amount} max={BigInt(p.amount)} hidden={hide}/>
      {tab === "goal" && <><button className={control} type="button" onClick={() => setEditor({kind:"contribution",preset:{goal:row.id,title:"資金異動"}})}>記錄資金異動</button>
        <ul>{contributions.filter(item => item.payload.goal === row.id).sort((a,b)=>b.payload.date.localeCompare(a.payload.date)).map(item =>
          <li key={item.id}><button className="min-h-11 w-full break-words text-left" onClick={() => edit(item)}>{item.payload.date} ・{item.payload.title} ・{write(BigInt(item.payload.amount),p.currency)}</button></li>)}</ul></>}
    </article>;
  })}</div> : empty("財務目標");

  const newTransaction = (type: "expense" | "income" | "transfer", quick = false) => setEditor({
    kind: "transaction", quick, preset: { type, date: today },
  });
  const includedAccounts = accounts.filter(row => !row.payload.excludedFromNet);
  const assetAllocation = [
    {label:"資金帳戶",color:"#79988b",value:includedAccounts.filter(row=>row.payload.type!=="cash"&&row.payload.type!=="wallet").reduce((sum,row)=>{const amount=convertFinance(current.balances.get(row.id)??BigInt(0),row.payload.currency,prefs,today);return sum+(amount!==null&&amount>BigInt(0)?amount:BigInt(0));},BigInt(0))},
    {label:"投資市值",color:"#af9cbf",value:current.portfolios.filter(item=>!item.instrument.payload.excludedFromNet).reduce((sum,item)=>{const amount=item.market===null?null:convertFinance(item.market,item.instrument.payload.currency,prefs,today);return sum+(amount!==null&&amount>BigInt(0)?amount:BigInt(0));},BigInt(0))},
    {label:"現金與電子錢包",color:"#c8ac83",value:includedAccounts.filter(row=>row.payload.type==="cash"||row.payload.type==="wallet").reduce((sum,row)=>{const amount=convertFinance(current.balances.get(row.id)??BigInt(0),row.payload.currency,prefs,today);return sum+(amount!==null&&amount>BigInt(0)?amount:BigInt(0));},BigInt(0))},
  ].filter(item=>item.value>BigInt(0));
  const allocationTotal=assetAllocation.reduce((sum,item)=>sum+item.value,BigInt(0));
  const showAllocation=!hide&&!unavailable&&allocationTotal>BigInt(0)&&allocationTotal===current.assets&&!current.netMissing.length&&!current.portfolios.some(item=>!item.instrument.payload.excludedFromNet&&item.market===null);
  const investmentValue=current.portfolios.reduce((sum,item)=>sum+(item.market===null?BigInt(0):convertFinance(item.market,item.instrument.payload.currency,prefs,today)??BigInt(0)),BigInt(0));
  const investmentIncomplete=current.portfolios.some(item=>item.market===null||item.market!==BigInt(0)&&convertFinance(item.market,item.instrument.payload.currency,prefs,today)===null);
  const fundsValue=includedAccounts.reduce((sum,row)=>{const v=current.balances.get(row.id)??BigInt(0);return sum+(v>BigInt(0)?convertFinance(v,row.payload.currency,prefs,today)??BigInt(0):BigInt(0));},BigInt(0));
  const gainColor=(v:bigint)=>v>BigInt(0)?expenseColor:v<BigInt(0)?incomeColor:"";
  const gain=(v:bigint,currency=prefs.currency)=>(!hide&&!unavailable&&v>BigInt(0)?"+":"")+write(v,currency);
  const netPanel = <section className={financeNet + " space-y-2"}>
    <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-sm opacity-75">目前淨資產 <span className="text-xs opacity-70">· {today}</span></p><p className={moneyValue + " mt-2 text-3xl sm:text-4xl"}>{write(current.net)}</p></div>{tab==="assetOverview"&&<button type="button" className="flex min-h-10 items-center gap-1 text-sm font-medium" onClick={()=>navigate("analysis")}>分析 <ChevronRight size={16}/></button>}</div>
    {priorAvailable && <p className="text-xs opacity-75">較上月底 {write(current.net - prior.net)}</p>}
    <dl className="grid grid-cols-2 gap-3 border-t border-[var(--color-border)] pt-3 [[data-theme=showa]_&]:!border-[color-mix(in_srgb,currentColor_75%,transparent)] [[data-theme=peach-soda]_&]:!border-[color-mix(in_srgb,currentColor_75%,transparent)]">
      <div className="min-w-0"><dt className="text-sm opacity-70">總資產</dt><dd className={moneyValue + " text-lg sm:text-xl"}>{write(current.assets)}</dd></div>
      <div className="min-w-0"><dt className="text-sm opacity-70">總負債</dt><dd className={moneyValue + " text-lg sm:text-xl"}>{write(current.debts)}</dd></div>
    </dl>
    {(["assetOverview","account","instrument","debt"].includes(tab))&&showAllocation&&<div className="space-y-2"><p className="text-xs opacity-75">總資產配置（不含負債）</p><div className="flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="資產配置比例">{assetAllocation.map(item=><span key={item.label} style={{background:item.color,flexGrow:Number(item.value*BigInt(10000)/allocationTotal),flexBasis:0}}/>)}</div><ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs">{assetAllocation.map(item=><li key={item.label} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{background:item.color}}/>{item.label} {displayDecimal(roundRatio(item.value*BigInt(10000),allocationTotal),2)}%</li>)}</ul></div>}
  </section>;
  const transactionLine = (row: FinanceRecord<"transaction">) => { const p = row.payload; const Icon = p.type==="adjustment" ? (BigInt(p.amount)>BigInt(0)?ArrowUpRight:ArrowDownRight) : isTransfer(p.type) ? ArrowLeftRight : categoryIcon(categoryById.get(p.category)?.icon);
    return <button type="button" className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 text-left" onClick={()=>openRecord(row)}>
      <span className={"grid size-10 shrink-0 place-items-center rounded-full "+(p.type==="income"||p.type==="adjustment"&&BigInt(p.amount)>BigInt(0)?"bg-[#79988b]/15 "+incomeColor:p.type==="expense"||p.type==="adjustment"&&BigInt(p.amount)<BigInt(0)?"bg-[#b47c7e]/10 "+expenseColor:"bg-zinc-500/10")} style={categoryById.get(p.type==="adjustment"?(BigInt(p.amount)>BigInt(0)?"income-adjustment":"調整"):p.category)?{background:categoryById.get(p.type==="adjustment"?(BigInt(p.amount)>BigInt(0)?"income-adjustment":"調整"):p.category)!.color,color:"white"}:undefined}><Icon size={19}/></span>
      <span className="min-w-0 flex-1"><strong className="block break-words">{p.title}</strong><span className="block break-words text-xs opacity-70">{p.source.includes("|shared|")?(p.type==="income"?"分攤收款":"分攤付款"):p.type==="income"&&p.settlement?.originalExpense?"返還款":transactionKinds[p.type]} · {accountName(p.account)}{p.target && " → " + accountName(p.target)}{p.category && " · " + categoryLabel(p.type==="adjustment" ? (BigInt(p.amount)>BigInt(0)?"income-adjustment":"調整") : p.category)}{p.interest && BigInt(p.interest)>BigInt(0) && " · 利息 " + write(BigInt(p.interest),accountsById.get(p.account)?.payload.currency)}</span></span>
      <span className={moneyValue+" max-w-[42%] shrink-0 text-right "+(p.type==="expense"||p.type==="adjustment"&&BigInt(p.amount)<BigInt(0)?expenseColor:p.type==="income"||p.type==="adjustment"&&BigInt(p.amount)>BigInt(0)?incomeColor:"")}>{transactionAmount(row)}</span>
    </button>;
  };
  const pageTitle = tab==="overview" ? "財務總覽" : tab==="transaction" ? "收支紀錄" : tab==="subscription" ? "週期收支"
    : tab==="assetOverview" ? "資產管理" : tab==="settings" ? settingsTitles[settingsPage] : tabs[tab];
  const visibilityLabel = hide ? "顯示金額" : "隱藏金額";
  const headerButton = "inline-flex h-10 min-w-10 shrink-0 items-center justify-center rounded-lg hover:bg-zinc-500/10";
  const headerActions = <>
    <button type="button" className={headerButton+" gap-2 md:px-2"} aria-pressed={hide} aria-label={visibilityLabel} title={visibilityLabel}
      onClick={()=>setHide(!hide)}>{hide ? <Eye size={18}/> : <EyeOff size={18}/>}<span className="hidden text-sm md:inline">{visibilityLabel}</span></button>
    <button type="button" className={headerButton} aria-label="財務設定" title="財務設定" aria-pressed={tab==="settings"}
      onClick={()=>tab==="settings"?backSettings():openSettings()}><Settings size={20}/></button>
  </>;
  return <section ref={workspace} aria-label="財務" className={"mx-auto w-full min-w-0 max-w-6xl space-y-4 "+(["overview","transaction","subscription","assetOverview","goal"].includes(tab)?"pb-16":"")}>
    {["overview","transaction","subscription","assetOverview","goal"].includes(tab)&&!editor&&!detailOpen&&!structureOpen&&!assetMenu&&!budgetManage&&!assetHistory&&!payment&&!sharedDetail&&!legacyPayment&&!(tab==="subscription"&&recurringDetail)&&<button type="button" className="finance-quick-add grid size-14 place-items-center rounded-full theme-primary shadow-lg" style={{borderRadius:"50%"}} aria-label="新增" title="新增" onClick={()=>{if(tab==="overview"||tab==="transaction")newTransaction("expense",true);else if(tab==="subscription")setEditor({kind:"subscription"});else if(tab==="assetOverview")setAssetMenu("add");else if(tab==="goal")setEditor({kind:"goal"});}}><Plus size={28} strokeWidth={2}/></button>}
    {header?.title && createPortal(tab==="settings"?<nav aria-label="財務導覽路徑" className="flex min-w-0 items-center gap-1 whitespace-nowrap overflow-x-auto"><button type="button" className="shrink-0" onClick={()=>{setSettingsPage("home");navigate(settingsOrigin.current);}}>{settingsOrigin.current==="assetOverview"?"資產":tabs[settingsOrigin.current]}</button><span aria-hidden="true" className="opacity-40">|</span>{settingsPage==="home"?<span aria-current="page">設定</span>:<><button type="button" className="shrink-0" onClick={()=>setSettingsPage("home")}>設定</button><span aria-hidden="true" className="opacity-40">|</span><span aria-current="page">{settingsTitles[settingsPage]}</span></>}</nav>:<h2 className="truncate" title={pageTitle}>{tab==="overview"?"總覽":tab==="transaction"?"收支":tab==="subscription"?"週期收支":tab==="assetOverview"?"資產":pageTitle}</h2>, header.title)}
    {header?.actions && createPortal(headerActions, header.actions)}
    {(!header?.title || !header.actions || tab==="settings" || tab==="analysis") && <header className="flex min-h-12 w-full min-w-0 items-center gap-2">
      {tab==="settings" && <button type="button" aria-label="返回" className="grid size-10 shrink-0 place-items-center" onClick={backSettings}><ArrowLeft size={20}/></button>}
      {tab==="analysis" && <button type="button" aria-label="返回資產" className="grid size-10 shrink-0 place-items-center" onClick={()=>navigate("assetOverview")}><ArrowLeft size={20}/></button>}
      {!header?.title && <h2 className="min-w-0 flex-1 break-words text-xl font-semibold">{pageTitle}</h2>}
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {tab==="settings"&&settingsPage==="products"&&<><button type="button" aria-label="全部更新" title="全部更新" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-zinc-500/10 disabled:opacity-40" disabled={quotesBusy||!quoteKey} onClick={()=>void refreshQuotes()}><RefreshCw size={19} className={quotesBusy?"animate-spin":""}/></button><button type="button" aria-label="新增商品" title="新增商品" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-zinc-500/10 disabled:opacity-40" onClick={()=>setEditor({kind:"instrument"})}><Plus size={22}/></button></>}
        {tab==="settings"&&settingsPage==="accounts"&&<button type="button" aria-label="新增帳戶" title="新增帳戶" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-zinc-500/10" onClick={()=>setEditor({kind:"account"})}><Plus size={22}/></button>}
        {!header?.actions && headerActions}
      </div>
    </header>}
    {tab!=="settings"&&<nav aria-label="財務功能" className="finance-bottom-nav">
      {navigation.map(group => {
        const Icon = group.title==="總覽"?LayoutDashboard:group.title==="收支"?Receipt:group.title==="週期款項"?CalendarClock:Wallet;
        const previous = lastGroupView[group.title];
        const firstView = group.title==="資產" ? "assetOverview" : previous && group.views.some(view=>view===previous) && shown(previous) ? previous : group.views.find(shown);
        return firstView && <button type="button" key={group.title} aria-pressed={activeGroup === group}
          className="min-h-12 min-w-0 rounded-xl px-1 text-sm"
          onClick={() => { navigate(firstView); setProblem(""); }} aria-label={group.title}><Icon size={18} aria-hidden="true"/><span>{group.title==="週期款項"?"週期收支":group.title}</span></button>;
      })}
    </nav>}
    {activeGroup && activeGroup.title!=="資產" && activeGroup.views.length > 1 && <nav aria-label={activeGroup.title + "檢視"} className="flex flex-wrap gap-1">
      {activeGroup.views.filter(shown).map(view => <button key={view} type="button" aria-pressed={tab === view}
        className={"min-h-10 px-3 text-sm border-b-2 "+(tab===view?"border-[var(--theme-accent)] font-semibold":"border-transparent opacity-70")} onClick={() => { rememberGroupView({...lastGroupView, [activeGroup.title]: view}); navigate(view); }}>{tabs[view]}</button>)}
    </nav>}
    {syncNotice&&<div role="alert" className={financeSoft+" flex flex-wrap items-center justify-between gap-2 text-sm"}><div className="min-w-0 flex-1"><strong>{syncNotice.title}</strong><p className="break-words text-xs opacity-75">{syncNotice.message}</p></div>{onRetry&&<button type="button" className={control} onClick={onRetry}>重新同步</button>}</div>}
    {withheld.size > 0 && <p className="rounded-xl bg-amber-500/10 p-3 text-sm" role="status">尚缺 {Array.from(withheld).join("、")} 匯率，合計暫未納入這些金額。</p>}
    {(tab === "overview" || tab === "instrument" || tab === "analysis") && totals.portfolios.some(item => item.market === null) && <p className="text-sm opacity-75">未填目前價格的持倉暫不納入淨資產。</p>}
    {problem && <p role="alert">{problem}</p>}
    {tab==="assetOverview"&&<>{netPanel}{shown("account")&&(()=>{const debt=false;return <section className="min-w-0 space-y-2"><div className="flex items-center justify-between"><h3 className="font-semibold">{debt?"負債帳戶":"資金帳戶"}</h3><strong>{write(debt?current.debts:fundsValue)}</strong></div>
        {accounts.filter(row=>isDebt(row.payload.type)===debt).length ? <ul className="divide-y divide-[var(--color-border)]">{accounts.filter(row=>isDebt(row.payload.type)===debt).map(row=>{
          const p=row.payload,value=current.balances.get(row.id)??BigInt(0),Icon=walletIcon(p.type,p.walletIcon);
          return <li key={row.id}><button type="button" className="flex min-h-20 w-full min-w-0 items-center gap-3 py-3 text-left" onClick={()=>openRecord(row)}>
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-zinc-500/10" style={{backgroundColor: p.color + "26"}}><Icon size={21}/></span>
            <span className="min-w-0 flex-1"><strong className="block break-words">{p.title}</strong><span className="block text-xs opacity-70">{accountKinds[p.type]} · {p.currency}{p.archived?" · 已封存":""}</span>
            {p.type==="card"&&<span className="block text-xs opacity-70">已使用 {write(value<BigInt(0)?-value:BigInt(0),p.currency)} / 額度 {write(BigInt(p.limit),p.currency)} · 結帳 {p.statementDay} 日 · 繳款 {p.paymentDay} 日</span>}</span>
            <strong className={moneyValue+" max-w-[44%] shrink-0 text-right text-lg"}>{write(value,p.currency)}</strong><ChevronRight size={16} className="shrink-0 opacity-50"/>
          </button></li>;
        })}</ul>:empty(debt?"負債帳戶":"資金帳戶")}
      </section>;})()}</>}
    {tab === "assetOverview" && shown("instrument") && <>
      <div className="flex items-center justify-between"><h3 className="font-semibold">投資</h3><strong>{investmentIncomplete?"估值未完整":write(investmentValue)}</strong><button type="button" className={financeLink} onClick={()=>setAssetHistory("trades")}>交易歷史 <ChevronRight size={14} className="inline"/></button></div>
      {current.portfolios.filter(item=>item.quantity>BigInt(0)).length ? <div className="space-y-2">{current.portfolios.filter(item=>item.quantity>BigInt(0)).map(item=>{
        const p=item.instrument.payload,profit=item.unrealized===null?null:item.unrealized+item.realized+item.dividends;
        return <button type="button" className={financeSurface+" flex w-full items-center gap-3 text-left"} key={item.instrument.id} onClick={()=>openRecord(item.instrument)}>
          <span className="min-w-0 flex-1"><strong className="block break-words">{p.title}</strong><span className="block text-xs opacity-70">持有 {hide?"••••":displayDecimal(item.quantity,6)} · {p.currency}{p.excludedFromNet?" · 已排除":""}</span></span>
          <span className="min-w-0 text-right"><strong className={moneyValue+" block text-xl"}>{item.market===null?"待填價格":write(item.market,p.currency)}</strong><span className={"block text-xs "+(profit===null?"":gainColor(profit))}>{profit===null?"待估值":gain(profit,p.currency)+(hide||!item.invested?"":"（"+displayDecimal(roundRatio(profit*BigInt(10000),item.invested),2)+"%）")}</span></span><ChevronRight size={16} className="shrink-0 opacity-50"/>
        </button>;
      })}</div>:empty("持有投資")}
    </>}

    {tab==="assetOverview"&&shown("debt")&&(()=>{const debt=true;return <section className="min-w-0 space-y-2"><div className="flex items-center justify-between"><h3 className="font-semibold">{debt?"負債帳戶":"資金帳戶"}</h3><strong>{write(debt?current.debts:fundsValue)}</strong></div>
        {accounts.filter(row=>isDebt(row.payload.type)===debt).length ? <ul className="divide-y divide-[var(--color-border)]">{accounts.filter(row=>isDebt(row.payload.type)===debt).map(row=>{
          const p=row.payload,value=current.balances.get(row.id)??BigInt(0),Icon=walletIcon(p.type,p.walletIcon);
          return <li key={row.id}><button type="button" className="flex min-h-20 w-full min-w-0 items-center gap-3 py-3 text-left" onClick={()=>openRecord(row)}>
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-zinc-500/10" style={{backgroundColor: p.color + "26"}}><Icon size={21}/></span>
            <span className="min-w-0 flex-1"><strong className="block break-words">{p.title}</strong><span className="block text-xs opacity-70">{accountKinds[p.type]} · {p.currency}{p.archived?" · 已封存":""}</span>
            {p.type==="card"&&<span className="block text-xs opacity-70">已使用 {write(value<BigInt(0)?-value:BigInt(0),p.currency)} / 額度 {write(BigInt(p.limit),p.currency)} · 結帳 {p.statementDay} 日 · 繳款 {p.paymentDay} 日</span>}</span>
            <strong className={moneyValue+" max-w-[44%] shrink-0 text-right text-lg"}>{write(value,p.currency)}</strong><ChevronRight size={16} className="shrink-0 opacity-50"/>
          </button></li>;
        })}</ul>:empty(debt?"負債帳戶":"資金帳戶")}
      </section>;})()}
    {tab === "assetOverview" && (() => {
        const type = "liability";
        const rows = latestAssetValues(records, today);
        return <section key={type} className={surface}><h3 className="font-semibold">其他負債</h3>
          {rowList(rows, row => row.kind === "asset" ? write(BigInt(row.payload.amount), row.payload.currency) + " ・" + row.payload.date : null,
            "其他負債")}
          {rows.map(row => <button key={row.id} type="button" className={control} onClick={() =>
            setEditor({kind:"asset",preset:{series:row.payload.series||row.id,title:row.payload.title,type:row.payload.type,currency:row.payload.currency,due:row.payload.due}})}>
            更新估值 · {row.payload.title}</button>)}
          {rows.length > 0 && <details><summary className="min-h-11">估值紀錄</summary>
            {rowList(financeRows(records, "asset").filter(row => row.payload.type === type).sort((a,b) => b.payload.date.localeCompare(a.payload.date)),
              row => row.kind === "asset" ? row.payload.date + " ・" + write(BigInt(row.payload.amount), row.payload.currency) : null, "估值")}
          </details>}
        </section>;
    })()}

    {assetMenu&&!editor&&<FinancePanel size="compact" aria-label={assetMenu==="debt"?"新增積欠":"新增資產"} dismissOnBackdrop onDismiss={()=>setAssetMenu(undefined)}>
      <header className="border-b border-[var(--color-border)] p-4 font-semibold">{assetMenu==="debt"?"新增積欠":"新增資產"}</header>
      <div className="min-h-0 space-y-1 overflow-y-auto p-3">
      {assetMenu==="add"&&<>{[{label:"新增投資",action:()=>{if(financeRows(records,"instrument").length)setEditor({kind:"trade"});else{setAssetMenu(undefined);openSettings("products");return;}setAssetMenu(undefined);}},{label:"新增帳戶",action:()=>{setAssetMenu(undefined);openSettings("accounts");}},{label:"新增積欠",action:()=>setAssetMenu("debt")},{label:"財務設定",action:()=>{setAssetMenu(undefined);openSettings();}}].map(item=><button key={item.label} type="button" className="min-h-11 w-full rounded-lg px-3 text-left hover:bg-zinc-500/10" onClick={item.action}>{item.label}</button>)}</>}
      {assetMenu==="debt"&&<>{[{label:"信用卡",kind:"account",type:"card"},{label:"貸款",kind:"account",type:"loan"},{label:"其他積欠",kind:"asset",type:"liability"}].map(item=><button key={item.type} type="button" className="min-h-11 w-full rounded-lg px-3 text-left hover:bg-zinc-500/10" onClick={()=>{setAssetMenu(undefined);setEditor({kind:item.kind==="asset"?"asset":"account",preset:{type:item.type}})}}>{item.label}</button>)}</>}

      </div>
    </FinancePanel>}
    {tab === "overview" && (() => {
      const panels: Record<OverviewSection, React.ReactNode> = {
      net: netPanel,
      cashFlow: <>
      <dl className="grid grid-cols-3 gap-2">
        {([["收入", totals.income], ["支出", totals.expense], ["結餘", totals.income - totals.expense]] as const).map(([label, amount]) =>
          <div key={label} className="min-w-0 px-2 py-3"><dt className="text-xs opacity-70 sm:text-sm">{isCurrentMonth?"本月":"所選月份"}{label}</dt><dd className={moneyValue+" mt-2 text-lg sm:text-2xl "+(amount===BigInt(0)?"":label==="支出"?expenseColor:amount>BigInt(0)?incomeColor:expenseColor)}>{write(amount)}</dd></div>)}
      </dl>
      {(totals.advanceOutflow>BigInt(0)||totals.reimbursements>BigInt(0))&&<p className="text-sm">
        已入帳收支淨額 {write(totals.cashIn-totals.cashOut)} · 已確認代墊 {write(totals.advanceOutflow)} · 已收返還款 {write(totals.reimbursements)}
      </p>}
      {totals.income > BigInt(0) && <p className="text-sm">所選月份儲蓄率 {hide ? "••••" :
        displayDecimal(roundRatio((totals.income - totals.expense) * BigInt(10000), totals.income), 2) + "%"}</p>}
      </>,
      recent: <section className="finance-overview-recent min-w-0 space-y-2 p-2"><header className="flex items-center justify-between gap-2"><h3 className="font-semibold">近期交易</h3><button type="button" className={financeLink} onClick={()=>navigate("transaction")}>查看全部</button></header>
        {recentRows.length ? <ul className="divide-y divide-[var(--color-border)]">{recentRows.slice(0,5).map(row=><li key={row.id}><p className="pt-2 text-xs opacity-70">{row.payload.date}</p>{transactionLine(row)}</li>)}</ul> : empty("交易")}
      </section>,
      budget: shown("budget") && <section aria-label="預算進度" className="min-w-0 space-y-1.5 px-2 pb-2">
        {overviewBudget?<><div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <select aria-label="切換預算" className="min-h-8 min-w-0 max-w-full bg-transparent text-sm font-medium" value={overviewBudget.id} onChange={e=>setOverviewBudgetId(e.target.value)}>{budgets.map(row=><option key={row.id} value={row.id}>{row.payload.title||(!row.payload.category?"整體預算":categoryLabel(row.payload.category)+"預算")}</option>)}</select>
          <span className="text-xs opacity-75 tabular-nums">{write(overviewBudgetSpent)} / {overviewBudgetLimit===null?"待設定匯率":write(overviewBudgetLimit)}</span><button type="button" aria-label="預算管理" className="min-h-8 px-2 text-lg" onClick={()=>setBudgetManage(true)}>⋯</button>
        </div>
        {!hide&&!unavailable&&overviewBudgetRatio!==null&&<div role="progressbar" aria-label="預算使用進度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Number(overviewBudgetRatio<BigInt(0)?BigInt(0):overviewBudgetRatio>BigInt(10000)?BigInt(10000):overviewBudgetRatio)/100} className="dictionary-progress"><div className={"dictionary-progress-fill "+(overviewBudgetLimit!==null&&overviewBudgetSpent>overviewBudgetLimit?"bg-[#b47c7e]":"bg-[#79988b]")} style={{width:Number(overviewBudgetRatio<BigInt(0)?BigInt(0):overviewBudgetRatio>BigInt(10000)?BigInt(10000):overviewBudgetRatio)/100+"%"}}/></div>}
        <div className="flex items-center justify-between gap-2 text-xs opacity-75"><span className={overviewBudgetLimit!==null&&overviewBudgetSpent>overviewBudgetLimit?expenseColor:""}>{overviewBudgetLimit===null?"待設定匯率":overviewBudgetSpent>overviewBudgetLimit?"已超出 "+write(overviewBudgetSpent-overviewBudgetLimit):"剩餘 "+write(overviewBudgetLimit-overviewBudgetSpent)}</span>{!hide&&!unavailable&&overviewBudgetRatio!==null&&<span>{displayDecimal(overviewBudgetRatio,2)}%</span>}</div>
        </>:<div className="flex items-center justify-between gap-2 text-sm"><span className="opacity-65">{unavailable?"等待財務資料":isCurrentMonth?"尚無本月預算":"所選月份尚無預算"}</span>{!unavailable&&<button type="button" className={financeLink} onClick={()=>allBudgets.length?setBudgetManage(true):setEditor({kind:"budget",preset:{month:today.slice(0,7)}})}>{allBudgets.length?"管理預算":"新增預算"}</button>}</div>}
      </section>,
      categories: <section className="min-w-0 space-y-3 p-2">
        <header className="flex items-center justify-between gap-2">
          <select aria-label="收入或支出" className="min-h-10 max-w-full bg-transparent font-semibold" value={overviewDirection} onChange={e=>setOverviewDirection(e.target.value==="income"?"income":"expense")}><option value="expense">{isCurrentMonth?"本月支出":"所選月份支出"}</option><option value="income">{isCurrentMonth?"本月收入":"所選月份收入"}</option></select>
          <select aria-label="統計層級" className="min-h-10 shrink-0 bg-transparent text-sm" value={categoryLevel} onChange={e=>setCategoryLevel(Number(e.target.value))}>{[1,2,3].map(level=><option key={level} value={level}>第 {level} 層</option>)}</select>
        </header>
        <div className="finance-overview-chart grid min-w-0 items-center gap-2">
          <svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[13rem]" role="img" aria-label={overviewDirection==="expense"?"支出分類比例圖":"收入分類比例圖"}>
            <circle cx="100" cy="100" r="73" fill="none" stroke="currentColor" strokeOpacity=".08" strokeWidth="24"/>
            {spendingTotal>BigInt(0)&&spending.map((item,index)=>{const size=Number(item.value*BigInt(100000)/spendingTotal)/1000,offset=Number(spending.slice(0,index).reduce((sum,x)=>sum+x.value,BigInt(0))*BigInt(100000)/spendingTotal)/1000;return <circle key={item.id} cx="100" cy="100" r="73" fill="none" stroke={item.color} strokeWidth="24" pathLength="100" strokeDasharray={size+" "+(100-size)} strokeDashoffset={-offset} transform="rotate(-90 100 100)" className="cursor-pointer" onClick={()=>selectStructure(item.id,item.label,overviewDirection,month)}/>})}
            <text x="100" y="93" textAnchor="middle" fontSize="11" fill="currentColor" opacity=".65">{overviewDirection==="expense"?"總支出":"總收入"}</text><text x="100" y="114" textAnchor="middle" fontSize="15" fontWeight="600" fill="currentColor">{write(overviewTotal)}</text>
          </svg>
          {breakdown.length?<ul className="min-w-0 divide-y divide-[var(--color-border)]">{breakdown.slice(0,5).map(({id,label,value,color})=><li key={id}><button type="button" className="flex w-full min-w-0 items-center gap-2 py-2 text-left" onClick={()=>selectStructure(id,label,overviewDirection,month)}><span className="size-2.5 shrink-0 rounded-full" style={{background:color}}/><span className="min-w-0 flex-1"><strong className="block break-words text-sm font-medium">{label}</strong>{value>BigInt(0)&&spendingTotal>BigInt(0)&&<span className="text-xs opacity-65">{displayDecimal(roundRatio(value*BigInt(10000),spendingTotal),2)}%</span>}</span><span className={moneyValue+" min-w-0 text-right text-sm"}>{write(value)}</span><ChevronRight size={14} className="shrink-0 opacity-50"/></button></li>)}</ul>:<p className="text-center text-sm opacity-70">{unavailable?"等待財務資料":overviewDirection==="expense"?"尚無支出":"尚無收入"}</p>}
        </div>
        <div className="flex justify-end"><button type="button" className={financeLink+" flex items-center gap-1"} onClick={()=>openStructure(overviewDirection,month)}>查看更多 <ChevronRight size={15}/></button></div>
      </section>,

      pending: <section className="min-w-0 space-y-2 p-2"><h3 className="font-semibold">待處理財務事項</h3>
        {!hidden.includes("subscription") && <>
        {pendingPeriods.filter(item=>item.date<=today).slice(0,5).map(item=><div key={item.row.id+":"+item.date} className="flex min-w-0 flex-wrap items-center gap-2 border-b border-[var(--color-border)] py-2">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-zinc-500/10"><CalendarClock size={19}/></span>
          <div className="min-w-0 flex-1"><strong className="block break-words">{item.terms.title}</strong><p className="text-xs opacity-70">{item.date}</p></div>
          <strong className={moneyValue+" max-w-[45%] text-right"}>{write(item.remaining,item.terms.currency)}</strong>
          <button type="button" className={financeLink+" w-full text-right"} disabled={busy} onClick={()=>setPayment(item.row)}>
            {paymentLabel(item.terms.type)}
          </button>
        </div>)}
        {!pendingPeriods.some(item=>item.date<=today)&&<FinanceEmpty title={unavailable?"等待財務資料":"目前沒有到期待處理款項"} loading={unavailable&&!localError&&cloudStatus?.state==="loading"}/>}
        <button type="button" className={financeLink} onClick={()=>navigate("subscription")}>查看全部待處理事項</button>
        </>}
        <ul>{pending.map(({ event, row }) => <li key={event.sourceId + ":" + event.date}>
          <button type="button" className="min-h-11 w-full text-left" onClick={() => edit(row)}>{localDateInput(new Date(event.date))} ・{event.title}</button>
        </li>)}</ul>
      </section>,
      goals: shown("goal") && <section className="min-w-0 space-y-2 p-2"><h3 className="font-semibold">財務目標</h3>
        {rowList(overviewGoals.slice(0, 3), row => row.kind === "goal" ? write(goalProgress(records, row, today, current.balances), row.payload.currency) + " / " + write(BigInt(row.payload.amount), row.payload.currency) : null, "財務目標")}
        <button type="button" className={financeLink} onClick={()=>navigate("goal")}>查看財務目標</button>
      </section>,
      };
      const enabled = orderedOverview(prefs).filter(item=>!item.hidden).map(item=>item.id);
      const hasPending = pending.length > 0 || (!hidden.includes("subscription") && pendingPeriods.some(item=>item.date<=today));
      const pendingAndGoals = <div className={"finance-overview-pair grid gap-4 border-t border-[var(--color-border)] pt-4 "+(enabled.includes("goals")&&panels.goals?"finance-overview-pair--two":"")}>{panels.pending}{enabled.includes("goals")&&panels.goals}</div>;
      return <div className="space-y-3">
        {enabled.includes("net") && panels.net}
        {panels.cashFlow}
        {enabled.includes("budget")&&panels.budget}
        {hasPending && pendingAndGoals}
        <div className={"finance-overview-activity grid gap-4 border-t border-[var(--color-border)] pt-3 "+(enabled.includes("categories")?"finance-overview-activity--two":"")}>
          {enabled.includes("categories") && panels.categories}
          {panels.recent}
        </div>
        {!hasPending && pendingAndGoals}
        <div className="grid gap-3 md:grid-cols-2">
          {enabled.filter(id=>!["net","cashFlow","pending","recent","categories","budget","goals"].includes(id)&&panels[id]).map(id=><div key={id} className="min-w-0">{panels[id]}</div>)}
        </div>
      </div>;
    })()}
    {tab === "analysis" && <>
      <ResponsiveFinanceFilters title="篩選分析期間"><div className="grid gap-2 sm:grid-cols-3">
        <OutlinedField label="分析期間"><select className={control} value={analysisRange} onChange={event => setAnalysisRange(event.target.value)}>
          <option value="1">本月</option><option value="3">近三個月</option><option value="6">近六個月</option>
          <option value="year">今年至今</option><option value="custom">自訂期間</option>
        </select></OutlinedField>
        {analysisRange === "custom" && <>
          <OutlinedField label="分析起日"><input className={control} type="date" value={analysisFrom} onChange={event => setAnalysisFrom(event.target.value)}/></OutlinedField>
          <OutlinedField label="分析迄日"><input className={control} type="date" value={analysisTo} onChange={event => setAnalysisTo(event.target.value)}/></OutlinedField>
        </>}
      </div></ResponsiveFinanceFilters>
      {report && fixedReport ? <>
      <p className="text-sm opacity-75">{reportFrom} 至 {reportTo} · {prefs.currency}</p>
      {!!report.missing.length && <p role="status">分析未納入缺少匯率的 {report.missing.join("、")}</p>}
      <dl className="grid gap-2 sm:grid-cols-3">
        <div className={financeSoft}><FinanceMetric label="已入帳週期支出" tone={expenseColor}>{write(fixedReport.expense)}</FinanceMetric></div>
        <div className={financeSoft}><FinanceMetric label="其他支出" tone={expenseColor}>{write(report.expense - fixedReport.expense)}</FinanceMetric></div>
        <div className={financeSoft}><FinanceMetric label="儲蓄率">{hide ? "••••" : unavailable||report.income <= BigInt(0) || report.missing.length
          ? "資料不足" : displayDecimal(roundRatio((report.income - report.expense) * BigInt(10000), report.income), 2) + "%"}</FinanceMetric></div>
      </dl>
      <section className={surface + " space-y-3"}><h3 className="font-semibold">收支趨勢</h3>
        {history.some(value=>value.income!==BigInt(0)||value.expense!==BigInt(0))?<>
        <p className="text-xs opacity-75">霧綠：收入 · 霧紅：支出 · 藍灰：負支出</p>
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(3rem,1fr))] gap-1">{history.slice(-12).map(value=><li key={value.start} className="min-w-0 text-center text-xs">
          {!hide&&<div className="flex h-40 items-end justify-center gap-1.5 border-b border-[var(--color-border)]" aria-hidden="true">
            <span className="w-4 rounded-t bg-[#79988b]" style={{height:Number(value.income*BigInt(100)/trendMax)+"%"}}/>
            <span className={value.expense < BigInt(0) ? "w-4 rounded-t bg-[#91a6ba]" : "w-4 rounded-t bg-[#c09294]"} style={{height:Math.abs(Number(value.expense*BigInt(100)/trendMax))+"%"}}/>
          </div>}
          <span>{value.start.slice(5,7)} 月</span>
          <span className="sr-only">收入 {write(value.income)} · 支出 {write(value.expense)}</span>
        </li>)}</ul>
        <details><summary className="min-h-11 cursor-pointer text-sm">查看收支金額</summary><ul className="text-sm">{history.map(value=><li key={value.start}>{value.start.slice(0,7)} · 收入 {write(value.income)} · 支出 {write(value.expense)}</li>)}</ul></details>
        </>:<p className="text-sm opacity-75">所選期間尚無收支紀錄。</p>}
      </section>
      <section className={financeSurface}><h3 className="font-semibold">每月結餘</h3>
        <ul className="divide-y divide-[var(--color-border)]">{history.map(item => <li key={item.start} className="flex justify-between gap-2 py-2">
          <span>{item.start.slice(0, 7)}</span><span>{write(item.income - item.expense)}</span>
        </li>)}</ul>
      </section>
      <div className="grid gap-3 lg:grid-cols-2">
        <section className={surface}><h3 className="font-semibold">支出分類</h3>
          {report.categories.size ? <ul className="divide-y divide-[var(--color-border)]">
            {[...report.categories].map(([label, value]) => <li className="flex justify-between gap-2 py-2" key={label}>
              <span style={{ borderInlineStart: "4px solid " + (categoryById.get(label)?.color ?? "transparent"), paddingInlineStart: 6 }}>{categoryLabel(label)}</span><span>{write(value)}{!hide && report.expense > BigInt(0) && " · " + String(value * BigInt(100) / report.expense) + "%"}</span>
            </li>)}</ul> : <p>所選期間尚無支出。</p>}
        </section>
        <section id="finance-net-trend" className={surface+" scroll-mt-4"}><h3 className="font-semibold">淨資產趨勢</h3>
          <ul className="divide-y divide-[var(--color-border)]">{history.map(item => <li key={item.start} className="flex justify-between gap-2 py-2">
            <span>{item.end}</span><span>{item.historyAvailable ? write(item.net) : "歷史資料不足"}</span>
          </li>)}</ul>
        </section>
        {shown("budget") && <section className={surface}><h3 className="font-semibold">預算使用趨勢</h3>
          {allBudgets.flatMap(row=>history.flatMap(item=>{const month=item.start.slice(0,7),budget=budgetAt(row.payload,month);return budget?[{id:row.id+"-"+month,payload:{...budget,month}}]:[]})).map(row => {
            const budget = row.payload, start = budget.month + "-01", end = civilAdvance(civilAdvance(start, "month", 1), "day", -1);
            const stats = financeTotals(records, start, end);
            const spent = budgetSpent(budget,stats,categories,folders);
            const limit = convertFinance(BigInt(budget.amount), budget.currency, prefs, end);
            return <div className="border-b border-[var(--color-border)] py-2" key={row.id}>{budget.month} · {budget.title} · {write(spent)}
              {limit !== null && <Progress value={spent} max={limit} hidden={hide}/>}</div>;
          })}
        </section>}
        {shown("instrument") && <section className={surface}><h3 className="font-semibold">投資績效</h3>
          {report.portfolios.length ? <ul className="divide-y divide-[var(--color-border)]">{report.portfolios.map(item => {
            const currency = item.instrument.payload.currency;
            const marketAvailable = reportTo >= today || !!item.instrument.payload.prices;
            return <li key={item.instrument.id} className="py-2">{item.instrument.payload.title} · 累計已實現 {write(item.realized, currency)}
              {" · 未實現 "}{marketAvailable && item.unrealized !== null ? write(item.unrealized, currency) : "缺少估值"}</li>;
          })}</ul> : <p>尚無投資商品。</p>}
        </section>}
      </div>
      </> : <p role="status">請選擇有效的期間，最多涵蓋十年。</p>}
    </>}
    {tab === "transaction" && <>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="grid size-10 place-items-center" aria-label="上一個月" onClick={()=>stepTransactionMonth(-1)}><ChevronLeft size={20}/></button>
        <strong className="text-lg tabular-nums">{transactionFrom?transactionFrom.slice(0,7).replace("-"," 年 ")+" 月":"全部期間"}</strong>
        <button type="button" className="grid size-10 place-items-center" aria-label="下一個月" onClick={()=>stepTransactionMonth(1)}><ChevronRight size={20}/></button>
      </div>
      {structureSelection&&<div className="flex items-center gap-2"><button type="button" className={control} onClick={()=>{setStructureSelection(undefined)}}><ArrowLeft size={16} className="inline"/> 全部交易</button><strong>{structureSelection.label}</strong></div>}
      <div className={financeSoft+" space-y-2"}>
        <dl className="grid grid-cols-3 gap-2">
          {([["收入",transactionSummary.income],["支出",transactionSummary.expense],["結餘",transactionSummary.income-transactionSummary.expense]] as const).map(([label,value])=><div key={label} className="min-w-0"><dt className="text-sm opacity-70">{label}</dt><dd className={moneyValue+" mt-1 text-lg sm:text-2xl "+(label==="支出"?expenseColor:label==="收入"?incomeColor:"")}>{write(value)}</dd></div>)}
        </dl>
        {transactionSummary.reimbursements>BigInt(0)&&<p className="text-xs opacity-75">另已收返還 {write(transactionSummary.reimbursements)}</p>}
        {transactionSummary.missingRates&&<p role="status" className="text-xs opacity-75">部分交易缺少匯率，未納入合計。</p>}
      </div>
      {transactionGroups.size ? [...transactionGroups].slice(0, visibleDays).map(([date, day]) =>
        <section key={date} className="min-w-0 space-y-2 pb-2">
          <header className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><strong className="text-2xl tabular-nums">{date.slice(8)}</strong><span className="text-xs opacity-65">{new Date(date+"T12:00:00").toLocaleDateString("zh-TW",{weekday:"long"})}</span></div><p className="text-right text-xs tabular-nums opacity-65">當日淨額 {(()=>{const s=cashFlowSummary(day);return (s.missingRates?"約 ":"")+write(s.income-s.expense)+(s.reimbursements>BigInt(0)?" · 返還 "+write(s.reimbursements):"")})()}</p></header>
          <ul className="divide-y divide-[color-mix(in_srgb,var(--surface-card-border)_45%,transparent)] rounded-xl bg-[var(--surface-card)] px-3 text-[var(--surface-card-ink)]">{day.map(row => {
            return <li key={row.id} className="flex items-center gap-2">
              {transactionLine(row)}
            </li>;
          })}</ul>
        </section>) : empty("交易")}
      {transactionGroups.size > visibleDays && button("顯示更多日期", () => setVisibleDays(visibleDays + 30))}
    </>}
    {budgetManage&&!editor&&<FinancePanel aria-label="預算管理" dismissOnBackdrop onDismiss={()=>setBudgetManage(false)}>
      <header className="flex items-center justify-between border-b border-[var(--color-border)] p-4"><h2 className="font-semibold">預算管理</h2><button type="button" aria-label="新增預算" className="grid size-10 place-items-center" onClick={()=>setEditor({kind:"budget",preset:{month:today.slice(0,7)}})}><Plus size={20}/></button></header>
      <div className="min-h-0 flex-1 divide-y divide-[var(--color-border)] overflow-y-auto p-4">{allBudgets.length?allBudgets.map(row=>{const mode=budgetMode(row.payload,month),spent=budgetSpent(row.payload,totals,categories,folders),limit=convertFinance(BigInt(row.payload.amount),row.payload.currency,prefs,last);return <div key={row.id} className="space-y-1 py-3"><button type="button" className="flex min-h-10 w-full items-center gap-2 text-left" onClick={()=>edit(row)}><strong className="flex-1">{row.payload.title}</strong><span className="text-xs opacity-70">{mode==="repeat"?"重複":mode==="once"?"僅本月":"關閉"}</span><ChevronRight size={16}/></button><p className="text-xs opacity-70">{mode==="off"?write(BigInt(row.payload.amount),row.payload.currency):write(spent)+" / "+(limit===null?"待設定匯率":write(limit))}</p>{mode!=="off"&&limit!==null&&<Progress value={spent} max={limit} hidden={hide}/>}</div>}):<p className="text-sm opacity-70">尚無預算</p>}</div>
    </FinancePanel>}
    {tab === "subscription" && <section aria-label="週期款項" className="finance-recurring space-y-4">
      <div aria-label="週期收支摘要" className="finance-recurring-summary grid min-w-0 grid-cols-2 px-3 py-3 sm:px-5 sm:py-4">
        {[{title:"待收款項",value:dueAmount("income"),tone:incomeColor,label:"待付",secondary:dueAmount("expense"),secondaryTone:expenseColor},{title:"每月預估支出",value:forecast("expense"),tone:"",label:"每年",secondary:forecast("expense",true),secondaryTone:""}].map((group,index)=>
          <section key={group.title} className={"min-w-0 space-y-2 "+(index===0?"finance-recurring-divider pr-3 sm:pr-5":"pl-3 sm:pl-5")}>
            <dl className="space-y-2"><div><dt className="finance-recurring-muted text-xs sm:text-sm">{group.title}</dt><dd className={moneyValue+" mt-1 text-xl sm:text-2xl "+group.tone}>{group.value}</dd></div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1"><dt className="finance-recurring-muted text-xs sm:text-sm">{group.label}</dt><dd className={moneyValue+" text-sm "+group.secondaryTone}>{group.secondary}</dd></div></dl>
          </section>
        )}
      </div>
      {!recurringMatches.length&&empty("週期款項")}
      {(["已逾期","今日到期","即將到期","共同分攤","尚未到期","已暫停","已結束"] as const).map(label=>{
        const group=recurringMatches.filter(row=>recurringOverviewGroup(row.payload,today)===label).sort((a,b)=>a.payload.next.localeCompare(b.payload.next)||a.payload.title.localeCompare(b.payload.title));
        if(!group.length)return null;
        return <section key={label} className="space-y-2">
          <h3 className={"finance-recurring-heading font-semibold "+(label==="已逾期"?expenseColor:"")}>{label}</h3>
          {group.map(row=>{
            const p=row.payload,shared=isSharedBilling(p),s=p.sharedBalance;
            const pending=pendingPeriods.find(item=>item.row.id===row.id);
            const balance=sharedPending.find(item=>item.row.id===row.id)?.balance;
            const legacy=legacyPending.find(item=>item.row.id===row.id);
            const terms=recurringTerms(p,p.next),amount=planAmount(p,p.next);
            const available=p.state==="active"&&(!p.until||p.next<=p.until);
            const automatic=automaticBilling(p),manual=available&&!automatic;
            const payer=shared&&s?.payer?s.members.find(m=>m.id===s.payer)?.name:undefined;
            const isIncome=terms.type==="income",isTransfer=terms.type==="transfer";
            const metrics:{label:string;value:bigint;color?:string}[]=[];
            const share=shared&&s?BigInt(s.selfShare):personalShare(p,p.next);
            if(shared&&balance){
              if(s?.payer||balance.payable>BigInt(0))metrics.push({label:"待付",value:balance.payable,color:expenseColor});
              if(!s?.payer||balance.outstanding>BigInt(0))metrics.push({label:s?.payer?"代收":"待收",value:balance.outstanding,color:incomeColor});
              if(balance.prepaid>BigInt(0))metrics.push({label:"預收",value:balance.prepaid});
              if(balance.advanced>BigInt(0))metrics.push({label:"預付",value:balance.advanced});
            }else if(pending&&pending.date<=today&&pending.remaining!==amount)metrics.push({label:isIncome?"待收":isTransfer?"待轉帳":"待付",value:pending.remaining,color:isIncome?incomeColor:expenseColor});
            if(!shared&&balance){if(balance.outstanding>BigInt(0))metrics.push({label:"舊分攤待收",value:balance.outstanding,color:incomeColor});if(balance.payable>BigInt(0))metrics.push({label:"舊分攤待付",value:balance.payable,color:expenseColor});if(balance.prepaid>BigInt(0))metrics.push({label:"舊分攤預收",value:balance.prepaid});if(balance.advanced>BigInt(0))metrics.push({label:"舊分攤預付",value:balance.advanced});}
            if(legacy)metrics.push({label:legacy.legacy.payload.type==="income"?"舊期別待收":"舊期別待付",value:legacy.balance.outstanding,color:legacy.legacy.payload.type==="income"?incomeColor:expenseColor});
            return <article key={row.id} className="finance-recurring-card relative min-w-0 space-y-2 p-3">
              <button type="button" aria-label={terms.title+" 查看詳情"} className="flex w-full min-w-0 items-center gap-3 text-left after:absolute after:inset-0 after:rounded-xl after:content-['']" onClick={()=>setRecurringDetail(row.id)}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg finance-recurring-icon"><CalendarClock size={18}/></span>
                <span className="min-w-0 flex-1 break-words"><strong>{terms.title}</strong><span className="block text-xs opacity-70">{recurringType[planType(p)]} · {cycleText(p)} · {automatic?"自動":"手動"}</span></span>
                <span className="max-w-[42%] shrink-0 text-right"><strong className={moneyValue+" block break-words text-lg"}>{write(amount,terms.currency)}</strong><span className="block text-xs opacity-70">{isIncome?"每期收入":isTransfer?"每期轉帳":"每期費用"}</span></span>
                <ChevronRight size={16} className="shrink-0 opacity-50"/>
              </button>
              {(share!==undefined||metrics.length>0)&&<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
                {share!==undefined&&<span className="min-w-0 break-words opacity-70">本人 {write(share,terms.currency)}{shared&&(" · "+(payer?payer+"代墊":s?.payTotal?"本人代墊":"未指定代墊者"))}</span>}
                {metrics.length>0&&<dl className="ml-auto flex min-w-0 flex-wrap justify-end gap-x-3 gap-y-1">{metrics.map((m,index)=><div key={m.label+index} className={"min-w-0 break-words "+(m.color??"")}><dt className="inline">{m.label} </dt><dd className="inline font-medium tabular-nums">{write(m.value,terms.currency)}</dd></div>)}</dl>}
              </div>}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={"text-xs "+(available&&p.next<today?"text-red-700 dark:text-red-300":"opacity-70")}>{available?(p.next<today?p.next+" 到期":(isIncome?"下次收款 ":isTransfer?"下次轉帳 ":"下次扣款 ")+p.next):p.state==="paused"?"已暫停":"已結束"}</span>
                <div className="relative z-10 flex flex-wrap gap-2">
                  {manual&&shared&&<button className="finance-recurring-action min-h-9 px-3 py-1.5 text-sm font-medium disabled:opacity-50" disabled={busy} onClick={async()=>{if(busy)return;if(s?.payTotal){setPayment(row);return;}if(!await confirmDialog({title:"確認扣款",message:"記錄本期共同費用並更新成員餘額？"}))return;setBusy(true);setProblem("");try{await repository.chargeSharedBalance(row,today);}catch(e){setProblem(e instanceof Error?e.message:"扣款失敗");}finally{setBusy(false);}}}>確認扣款</button>}
                  {manual&&!shared&&pending&&<button className="finance-recurring-action min-h-9 px-3 py-1.5 text-sm font-medium disabled:opacity-50" disabled={busy} onClick={()=>setPayment(row)}>{paymentLabel(terms.type)}</button>}
                  {legacy&&<button className="finance-recurring-action min-h-9 px-3 py-1.5 text-sm font-medium disabled:opacity-50" disabled={busy} onClick={()=>setLegacyPayment(row.id)}>結算舊期別</button>}
                </div>
              </div>
            </article>;
          })}
        </section>;
      })}

      {problem&&<p role="alert">{problem}</p>}
      {subscriptions.some(row=>row.payload.deleted&&(sharedPlanEvents(row,records).length||financeRows(records,"transaction").some(t=>t.payload.source.startsWith(row.id+"|"))||row.payload.skipped?.length))&&<details className="text-sm opacity-80"><summary className="cursor-pointer">已刪除方案的帳務紀錄</summary><div className="grid gap-2">{subscriptions.filter(row=>row.payload.deleted&&(sharedPlanEvents(row,records).length||financeRows(records,"transaction").some(t=>t.payload.source.startsWith(row.id+"|"))||row.payload.skipped?.length)).map(row=><button key={row.id} className="py-2 text-left" onClick={()=>setRecurringDetail(row.id)}>{row.payload.title} · 歷史紀錄 <ChevronRight className="inline" size={14}/></button>)}</div></details>}
      {!editor && !payment && !legacyPayment && !sharedDetail && subscriptions.filter(row=>row.id===recurringDetail).map(row=>{
        if(isSharedBilling(row.payload) && !row.payload.deleted && !row.payload.legacySettlement && !recurringHistory.some(item=>item.row.id===row.id)&&!legacyHistory.some(item=>item.payload.source.startsWith(row.id+"|"))) return <SharedPlanDetail key={row.id} row={row} records={records} repository={repository} close={()=>setRecurringDetail("")} hide={hide} edit={()=>edit(row)}/>;
        const {payload}=row, date=payload.next, terms=recurringTerms(payload,date);
        const deletableDate=!payload.deleted&&!payload.participants?.length&&payload.state==="active"&&(!payload.until||payload.next<=payload.until)?payload.next:undefined;
        const automatic=automaticBilling(payload),isIncome=terms.type==="income",isTransfer=terms.type==="transfer";
        const history=recurringDetailView==="history"||!!payload.deleted;
        const actions:RecurringAction[]=[];
        if(!payload.deleted){
          actions.push({kind:"edit",label:"編輯方案",run:()=>edit(row)});
          if(deletableDate&&!isSharedBilling(payload))actions.push({kind:"period",label:"調整本期",run:()=>setEditor({kind:"subscription",row,occurrence:payload.next})});
          if(automatic&&deletableDate)actions.push({kind:"skip",label:"跳過本期",run:()=>void (async()=>{if(busy||!await confirmDialog({title:"跳過本期",message:"跳過 "+deletableDate+" 的計費？"}))return;setBusy(true);setProblem("");try{await repository.skipRecurringFinance(row,deletableDate);}catch(error){setProblem(error instanceof Error?error.message:"無法跳過本期");}finally{setBusy(false);}})()});
          if(automatic&&payload.state!=="cancelled")actions.push({kind:payload.state==="paused"?"resume":"pause",label:payload.state==="paused"?"恢復方案":"暫停方案",run:()=>void updatePlanStatus(row,payload.state==="paused"?"active":"paused")});
          actions.push({kind:"delete",label:"刪除方案",run:()=>void deletePlan(row)});
        }
        const available=!payload.deleted&&payload.state==="active"&&(!payload.until||date<=payload.until);
        const currentHistory=recurringHistory.filter(item=>item.row.id===row.id);
        const oldHistory=legacyHistory.filter(item=>item.payload.source.startsWith(row.id+"|"));
        const hasSharedHistory=!!payload.sharedBalance&&sharedPlanEvents(row,records).length>0;
        return <RecurringDetailLayout key={row.id} title={terms.title} busy={busy} onDismiss={()=>setRecurringDetail("")} actions={actions}>
          <RecurringDetailSummary subtitle={recurringType[planType(payload)]+" · "+cycleText(payload)+" · "+(automatic?"自動":"手動")} metrics={[{label:isIncome?"每期收入":isTransfer?"每期轉帳":"每期費用",value:write(planAmount(payload,date),terms.currency)}]} dateLabel={(available&&date<today?"本期":"下次")+(isIncome?"收款日期":isTransfer?"轉帳日期":"扣款日期")} date={available?date:payload.deleted?"已刪除":payload.state==="paused"?"已暫停":"已結束"} overdue={available&&date<today} busy={busy} action={deletableDate&&!automatic&&!isSharedBilling(payload)?{label:paymentLabel(terms.type),run:()=>setPayment(row)}:undefined}/>
          {!payload.deleted&&<RecurringDetailTabs primary="方案資訊" history={history} onChange={value=>setRecurringDetailView(value?"history":"settle")}/>}
          {history?<>{currentHistory.map(historyEntry)}{oldHistory.map(legacyHistoryEntry)}
            {hasSharedHistory&&<button className={control} onClick={()=>setSharedDetail({id:row.id,history:true})}>分攤歷史紀錄</button>}
            {!currentHistory.length&&!oldHistory.length&&!hasSharedHistory&&<p className="text-sm opacity-70">尚無歷史紀錄。</p>}
          </>:<>
            {isSharedBilling(payload)&&<button className={control} onClick={()=>setSharedDetail({id:row.id})}>共同分攤明細</button>}
            {!isSharedBilling(payload)&&sharedPending.some(item=>item.row.id===row.id)&&<button className={control} onClick={()=>setSharedDetail({id:row.id})}>結清舊分攤款項</button>}
            {legacyPending.some(item=>item.row.id===row.id)&&<button className={control} onClick={()=>setLegacyPayment(row.id)}>結算既有期別</button>}
            <div><p className="text-sm opacity-70">年度預估</p><strong>{write(estimateRecurring(payload,date,isIncome?"income":"expense",true),terms.currency)}</strong></div>
          </>}
          {problem&&<p role="alert">{problem}</p>}
      </RecurringDetailLayout>;})}
    </section>}
    {sharedDetail&&subscriptions.filter(row=>row.id===sharedDetail.id&&row.payload.sharedBalance).map(row=><SharedPlanDetail key={row.id} row={row} records={records} repository={repository} close={()=>setSharedDetail(undefined)}
      hide={hide} initialView={sharedDetail.history?"history":"main"} edit={()=>{setSharedDetail(undefined);edit(row);}}/>)}
    {legacyPayment&&subscriptions.filter(row=>row.id===legacyPayment).map(row=><SettlementDialog key={row.id} row={settlementPlan(row)} records={records} repository={repository}
      hide={hide} close={()=>setLegacyPayment(undefined)}/>)}
    {payment && <RecurringPaymentDialog key={payment.id+payment.payload.next} row={payment} records={records} repository={repository} hidden={hide} close={()=>setPayment(undefined)}/>}
    {tab === "goal" && goalCards}
    {structureOpen&&!editor&&<FinancePanel aria-label="收支結構" dismissOnBackdrop onDismiss={()=>setStructureOpen(false)}>
      <header className="flex items-center gap-2 border-b border-[var(--color-border)] p-4"><button type="button" aria-label="返回" onClick={()=>setStructureOpen(false)}><ArrowLeft size={20}/></button><strong>收支結構</strong></header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex items-center justify-between"><button type="button" className={control} aria-label="上一個月" onClick={()=>setStructureMonth(civilAdvance(structureMonth+"-01","month",-1).slice(0,7))}><ChevronLeft size={18}/></button><strong>{structureMonth.replace("-"," 年 ")} 月</strong><button type="button" className={control} aria-label="下一個月" onClick={()=>setStructureMonth(civilAdvance(structureMonth+"-01","month",1).slice(0,7))}><ChevronRight size={18}/></button></div>
        <div className="flex border-b border-[var(--color-border)]">{(["income","expense"] as const).map(dir=><button type="button" key={dir} aria-pressed={structureDirection===dir} className={"flex-1 border-b-2 py-2 "+(structureDirection===dir?"border-[var(--theme-accent)] font-semibold":"border-transparent opacity-70")} onClick={()=>setStructureDirection(dir)}>{dir==="income"?"收入":"支出"}</button>)}</div>
        <div className="flex justify-center gap-1">{[1,2,3].map(level=><button key={level} type="button" className={financeTabClass(categoryLevel===level)} aria-pressed={categoryLevel===level} onClick={()=>setCategoryLevel(level)}>第{level}層</button>)}</div>
        {!hide&&structureTotal>BigInt(0)&&<svg viewBox="0 0 200 200" className="mx-auto w-full max-w-[15rem]" role="img" aria-label="收支分類比例">{structureBreakdown.filter(item=>item.value>BigInt(0)).map((item,index)=>{const positive=structureBreakdown.filter(x=>x.value>BigInt(0)),sum=positive.reduce((s,x)=>s+x.value,BigInt(0)),size=Number(item.value*BigInt(100000)/sum)/1000,offset=Number(positive.slice(0,index).reduce((s,x)=>s+x.value,BigInt(0))*BigInt(100000)/sum)/1000;return <circle key={item.id} cx="100" cy="100" r="73" fill="none" stroke={item.color??shareColors[index%shareColors.length]} strokeWidth="24" pathLength="100" strokeDasharray={size+" "+(100-size)} strokeDashoffset={-offset} transform="rotate(-90 100 100)" className="cursor-pointer" onClick={()=>selectStructure(item.id,item.label,structureDirection,structureMonth)}/>})}<text x="100" y="94" textAnchor="middle" fontSize="12" fill="currentColor">{structureDirection==="income"?"收入":"支出"}</text><text x="100" y="114" textAnchor="middle" fontSize="13" fill="currentColor">{write(structureTotal)}</text></svg>}
        {structureMissing&&<p role="status" className="text-xs opacity-70">部分交易缺少匯率，未納入金額合計。</p>}
        <p className="text-xs opacity-65">按個人實際負擔及收入統計；共同分攤、返還款可能與現金交易明細不同。</p>
        {structureBreakdown.length?<ul className="divide-y divide-[var(--color-border)]">{structureBreakdown.map((item,index)=><li key={item.id}><button type="button" className="flex w-full items-center gap-3 py-3 text-left" onClick={()=>selectStructure(item.id,item.label,structureDirection,structureMonth)}><span className="size-3 shrink-0 rounded-full" style={{background:item.color??shareColors[index%shareColors.length]}}/><span className="min-w-0 flex-1"><strong className="block">{item.label}</strong><span className="text-xs opacity-70">{structureRows.filter(row=>matchesStructure(row,structureDirection,item.id)).length} 筆紀錄</span></span><span className="text-right">{write(item.value)}</span><ChevronRight size={15}/></button></li>)}</ul>:empty("分類紀錄")}
      </div>
    </FinancePanel>}
    {assetHistory&&!editor&&<FinancePanel aria-label="投資交易歷史" dismissOnBackdrop onDismiss={()=>setAssetHistory(undefined)}>
      <header className="border-b border-[var(--color-border)] p-4 font-semibold">投資交易歷史</header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">{rowList(financeRows(records,"trade").sort((a,b)=>b.payload.date.localeCompare(a.payload.date)),row=>row.kind==="trade"?row.payload.date+" ・"+({buy:"買入",sell:"賣出",dividend:"股息"}[row.payload.type])+" ・"+(row.payload.type==="dividend"?"":(hide?"••••":displayDecimal(BigInt(row.payload.quantity),6))+" 單位 ・")+(row.payload.amount?write(BigInt(row.payload.amount),financeRows(records,"instrument").find(instrument=>instrument.id===row.payload.instrument)?.payload.currency??prefs.currency):""):"","投資交易")}</div>
    </FinancePanel>}
    {tab==="settings"&&<>
      {settingsPage==="home"&&<div className="mx-auto max-w-2xl space-y-5">
        {([{title:"資料管理",items:[["accounts","新增、編輯及封存帳戶"],["products","管理投資商品名稱、類型及幣別"],["categories","收入、支出分類及資料夾"]]},{title:"偏好設定",items:[["overview","總覽項目及排列順序"],["features","啟用或隱藏財務功能"],["currency","基準幣別及換算匯率"],["calendar","日曆顯示設定"]]}] as {title:string;items:[SettingsPage,string][]}[]).map(group=><section key={group.title} className="space-y-1"><h3 className="px-2 text-xs font-medium opacity-65">{group.title}</h3><div className="divide-y divide-[var(--color-border)]">{group.items.map(([id,description])=><button key={id} type="button" className="flex min-h-16 w-full items-center gap-3 px-2 py-2 text-left" onClick={()=>setSettingsPage(id)}><span className="min-w-0 flex-1"><strong className="block">{settingsTitles[id]}</strong><span className="block text-xs opacity-70">{description}</span></span><ChevronRight size={16}/></button>)}</div></section>)}
      </div>}
      {settingsPage==="accounts"&&<div className="mx-auto max-w-2xl space-y-3"><div className="divide-y divide-[var(--color-border)]">{accounts.map(row=><button key={row.id} type="button" className="flex min-h-14 w-full items-center gap-3 text-left" onClick={()=>edit(row)}><span className="min-w-0 flex-1"><strong className="block break-words">{row.payload.title}</strong><span className="text-xs opacity-70">{accountKinds[row.payload.type]} · {row.payload.currency}{row.payload.archived?" · 已封存":""}</span></span><ChevronRight size={16}/></button>)}</div></div>}
      {settingsPage==="products"&&<section className="mx-auto w-full min-w-0 max-w-3xl space-y-3" aria-label="投資商品清單">
        {quotesMessage&&<p role="status" className="break-words rounded-lg bg-zinc-500/5 px-3 py-2 text-sm opacity-75">{quotesMessage}</p>}
        <div className="divide-y divide-[var(--color-border)] overflow-hidden nexus-surface-card border">
          {financeRows(records,"instrument").map(row=>{const p=row.payload,linked=!!p.quoteSymbol,valuationDate=Object.keys(p.prices??{}).sort().at(-1);return <button key={row.id} type="button" className="flex min-h-20 w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-500/5 disabled:opacity-60" onClick={()=>edit(row)}>
            <span className="min-w-0 flex-1 space-y-1"><strong className="block break-words font-semibold">{linked?p.quoteSymbol:p.title}</strong>{linked&&<span className="block break-words text-xs opacity-75">{p.quoteName||p.title}</span>}<span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"><span className="opacity-60">{({stock:"股票",etf:"ETF",fund:"基金",other:"其他"})[p.type]}</span><span className={"inline-flex items-center gap-1 "+(linked?"text-[#4387CC]":"opacity-60")}>{linked?<Link size={12}/>:<Pencil size={12}/>} {linked?"自動估值":"手動估值"}</span></span></span>
            <span className="min-w-0 max-w-[46%] shrink-0 space-y-1 text-right"><strong className="block break-words text-lg font-semibold tabular-nums sm:text-xl">{hide?"••••":p.price?decimalText(BigInt(p.price),currencyDigits(p.currency)).replace(/\B(?=(\d{3})+(?!\d))/g,","):"未估值"} <span className="text-xs font-normal opacity-65">{p.currency}</span></strong>{valuationDate&&<span className="block text-xs tabular-nums opacity-55">{valuationDate}</span>}</span><ChevronRight size={16} className="shrink-0 opacity-35"/>
          </button>})}
          {!financeRows(records,"instrument").length&&<div className="px-4 py-8 text-center text-sm opacity-70">尚無投資商品</div>}
        </div>
      </section>}
      {settingsPage==="categories"&&<CategoryManager categories={categories} records={records} prefs={prefs} row={prefsRow} owner={owner} repository={repository}/>}
      {(settingsPage==="overview"||settingsPage==="features"||settingsPage==="currency"||settingsPage==="calendar")&&<div className="mx-auto max-w-2xl"><PreferenceEditor page={settingsPage} onClose={()=>setSettingsPage("home")} key={settingsPage+":"+(prefsRow?.revision??0)} prefs={prefs} row={prefsRow} owner={owner} repository={repository} hidden={hide} usedCurrencies={records.flatMap(row=>"currency" in row.payload?[row.payload.currency]:[])}/></div>}
    </>}
    {detailOpen && selectedRecord?.kind === "account" && !editor && <FinancePanel
      aria-label={selectedRecord.payload.title} size="compact" dismissOnBackdrop onDismiss={() => setDetailOpen(false)}>
      <div className="grid gap-4 overflow-y-auto px-5 py-7 text-center sm:px-8">
        <div className="relative flex min-h-11 items-center justify-center px-12">
          <h2 className="min-w-0 break-words text-xl font-semibold">{selectedRecord.payload.title}</h2>
          <button type="button" aria-label="編輯錢包" aria-haspopup="dialog" className="absolute right-0 top-0 grid size-11 shrink-0 place-items-center rounded-full hover:bg-zinc-500/10"
            onClick={() => edit(selectedRecord)}><Pencil size={17}/></button>
        </div>
        <p aria-label="目前餘額" className={moneyValue+" break-all text-3xl font-semibold"}>
          {write(current.balances.get(selectedRecord.id) ?? BigInt(0), selectedRecord.payload.currency)}
        </p>
        {!selectedRecord.payload.archived && current.balances.has(selectedRecord.id) &&
          <BalanceAdjustment key={selectedRecord.id} account={selectedRecord} balance={current.balances.get(selectedRecord.id)!}
            repository={repository} hidden={hide}/>}
      </div>
    </FinancePanel>}
    {detailOpen && selectedRecord && selectedRecord.kind !== "account" && !editor && <FinancePanel aria-label={text(selectedRecord)} dismissOnBackdrop={selectedRecord.kind==="transaction"||selectedRecord.kind==="instrument"}
      onDismiss={()=>setDetailOpen(false)}>
      <header className="shrink-0 border-b border-[var(--color-border)] p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2">{selectedRecord.kind==="transaction"&&<button type="button" className="grid size-10 place-items-center" aria-label="返回" onClick={()=>setDetailOpen(false)}><ArrowLeft size={20}/></button>}<h2 className="min-w-0 flex-1 break-words text-xl font-semibold">{selectedRecord.kind==="transaction"?"交易紀錄":text(selectedRecord)}</h2>{selectedRecord.kind==="transaction"&&<button type="button" className="grid size-10 place-items-center" aria-label="複製" onClick={()=>duplicateTransaction(selectedRecord)}><Copy size={18}/></button>}{selectedRecord.kind==="transaction"&&<button type="button" className="grid size-10 place-items-center" aria-label="編輯" onClick={()=>edit(selectedRecord)}><Pencil size={18}/></button>}{selectedRecord.kind==="transaction"&&<button type="button" className="grid size-10 place-items-center" aria-label="刪除" disabled={busy} onClick={()=>void deleteTransaction(selectedRecord)}><Trash2 size={18}/></button>}</div>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        {selectedRecord.kind === "transaction" && (() => {
          const p = selectedRecord.payload;
          return <><div className="flex items-center gap-3 py-3"><span className="grid size-12 shrink-0 place-items-center rounded-full" style={{background:categoryById.get(p.category)?.color??"#668377",color:"white"}}><Receipt size={23}/></span><h3 className="min-w-0 flex-1 break-words text-xl font-semibold">{p.title}</h3></div><dl className="space-y-3 [&>div]:grid [&>div]:grid-cols-[6rem_minmax(0,1fr)] [&>div]:gap-2 [&_dt]:text-sm [&_dt]:opacity-65">
            <div><dt>類型</dt><dd>{transactionKinds[p.type]}</dd></div>
            <div><dt>日期</dt><dd>{p.date}</dd></div>
            <div><dt>{p.target?"轉出金額":"金額"}</dt><dd className={moneyValue+" text-xl "+(p.type==="income"||p.type==="adjustment"&&BigInt(p.amount)>BigInt(0)?incomeColor:p.type==="expense"||p.type==="adjustment"&&BigInt(p.amount)<BigInt(0)?expenseColor:"")}>{transactionAmount(selectedRecord)}</dd></div>
            {p.target&&p.targetAmount&&<div><dt>轉入金額</dt><dd>{write(BigInt(p.targetAmount),accountsById.get(p.target)?.payload.currency)}</dd></div>}
            <div><dt>帳戶</dt><dd>{accountName(p.account)}{p.target&&" → "+accountName(p.target)}</dd></div>
            {p.category&&<div><dt>分類</dt><dd>{categoryLabel(p.category)}</dd></div>}
            {p.settlement&&<div><dt>結算對象</dt><dd>{p.settlement.person}</dd></div>}
            {p.interest&&BigInt(p.interest)>BigInt(0)&&<div><dt>利息</dt><dd>{write(BigInt(p.interest),accountsById.get(p.account)?.payload.currency)}</dd></div>}
          </dl></>;
        })()}
        {selectedRecord.kind === "asset" && <p>估值 {write(BigInt(selectedRecord.payload.amount), selectedRecord.payload.currency)} · {selectedRecord.payload.date}</p>}
        {selectedRecord.kind === "budget" && <>
          <p>{selectedRecord.payload.month} · {selectedRecord.payload.category ? categoryLabel(selectedRecord.payload.category) : "整體預算"}</p>
          <p>預算 {write(BigInt(selectedRecord.payload.amount), selectedRecord.payload.currency)}</p>
          <p>已用 {write(selectedRecord.payload.category ? totals.categories.get(selectedRecord.payload.category) ?? BigInt(0) : totals.expense)}</p>
        </>}
        {selectedRecord.kind === "instrument" && selectedPortfolio && (()=>{const item=selectedPortfolio,p=selectedRecord.payload,profit=item.unrealized===null?null:item.unrealized+item.realized+item.dividends;return <>
          <section className={financeSoft+" space-y-1"}><p className="text-sm opacity-70">目前市值</p><p className={moneyValue+" text-3xl"}>{item.market===null?"待填價格":write(item.market,p.currency)}</p><p className={profit===null?"":gainColor(profit)}>{profit===null?"待估值":gain(profit,p.currency)}</p></section>
          <div className="grid grid-cols-3 gap-2">{(["buy","sell","dividend"] as const).map(type=><button key={type} type="button" className={control} onClick={()=>{setDetailOpen(false);setEditor({kind:"trade",preset:{instrument:selectedRecord.id,type,date:today}});}}>{{buy:"買入",sell:"賣出",dividend:"股息"}[type]}</button>)}</div>
          <label className="flex items-center justify-between gap-3 border-y border-[var(--color-border)] py-3"><span>排除<span className="block text-xs opacity-70">此投資商品不計入淨資產</span></span><input type="checkbox" role="switch" checked={!!p.excludedFromNet} disabled={busy} onChange={async event=>{try{await repository.saveFinance({...selectedRecord,payload:{...p,excludedFromNet:event.target.checked}});}catch(error){await notifyDialog(error instanceof Error?error.message:"儲存失敗");}}}/></label>
          <dl className="space-y-3 [&>div]:flex [&>div]:justify-between [&>div]:gap-2 [&_dt]:opacity-70">
            <div><dt>持有數量</dt><dd>{hide?"••••":displayDecimal(item.quantity,6)}</dd></div><div><dt>購入成本</dt><dd>{write(item.cost,p.currency)}</dd></div>
            <div><dt>已實現損益</dt><dd className={gainColor(item.realized)}>{gain(item.realized,p.currency)}</dd></div><div><dt>未實現損益</dt><dd className={item.unrealized===null?"":gainColor(item.unrealized)}>{item.unrealized===null?"待估值":gain(item.unrealized,p.currency)}</dd></div>
            <div><dt>股息</dt><dd>{write(item.dividends,p.currency)}</dd></div><div><dt>含息報酬率</dt><dd>{hide?"••••":profit===null||!item.invested?"待估值":displayDecimal(roundRatio(profit*BigInt(10000),item.invested),2)+"%"}</dd></div>
          </dl>
          <h3 className="font-semibold">交易歷史</h3>{rowList(financeRows(records,"trade").filter(row=>row.payload.instrument===selectedRecord.id).sort((a,b)=>b.payload.date.localeCompare(a.payload.date)),row=>row.kind==="trade"?row.payload.date+" ・"+({buy:"買入",sell:"賣出",dividend:"股息"}[row.payload.type]):"","投資交易")}
        </>})()}
      </div>
      {selectedRecord.kind!=="transaction"&&<FinancePanelActions>
        <button type="button" className={control} onClick={()=>setDetailOpen(false)}>返回清單</button>
        {selectedRecord.kind!=="instrument"&&<button type="button" className={control} onClick={()=>edit(selectedRecord)}>編輯</button>}
        {selectedRecord.kind==="instrument"&&<button type="button" className={control} onClick={()=>{setDetailOpen(false);setEditor({kind:"instrument",row:selectedRecord,priceOnly:true});}}>更新價格</button>}
      </FinancePanelActions>}
    </FinancePanel>}
    {editor && <FinanceEditor key={editor.row?.id??editor.kind} editor={editor} base={prefs.currency} categories={prefs.categories} categorySettings={categories} categoryFolders={folders}
      date={anchor} hideAmounts={hide} repository={repository} records={records} owner={owner} close={()=>setEditor(undefined)} upload={upload} download={download}/>}

  </section>;
}
